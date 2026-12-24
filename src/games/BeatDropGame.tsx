import { stageFor } from '../shared/arena/stage';
import { highway } from '../shared/arena/tables';
import { useEffect, useRef } from 'react';
import {
  ControllerButtonId,
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface BeatDropGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

type LaneKey = 'A' | 'B' | 'X' | 'Y';
const LANES: { key: LaneKey; color: string; glow: string; label: string; keyHint: string }[] = [
  { key: 'A', color: '#10B981', glow: 'rgba(16,185,129,0.45)', label: 'A', keyHint: '1' },
  { key: 'B', color: '#FF5A36', glow: 'rgba(255,90,54,0.45)', label: 'B', keyHint: '2' },
  { key: 'X', color: '#F59E0B', glow: 'rgba(245,158,11,0.45)', label: 'X', keyHint: '3' },
  { key: 'Y', color: '#3B82F6', glow: 'rgba(59,130,246,0.45)', label: 'Y', keyHint: '4' },
];

interface RhythmNote {
  id: number;
  lane: number; // 0..3
  targetTimeMs: number;
  resolvedBy: Record<string, 'PERFECT' | 'GOOD' | 'MISS'>;
}

interface RhythmPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  score: number;
  combo: number;
  maxCombo: number;
  lastJudge: string;
  judgeColor: string;
  judgeTimer: number;
}

const CANVAS_W = 1200;
const CANVAS_H = 660;
const MATCH_DURATION_MS = 55000;
const NOTE_TRAVEL_MS = 1850;
const HIT_Y = 535;
const START_Y = 70;
const BOT_NAMES = ['SynthAI', 'PulseBot', 'Groove', 'Tempo'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

export function BeatDropGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: BeatDropGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const roster: RhythmPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      score: 0,
      combo: 0,
      maxCombo: 0,
      lastJudge: 'READY',
      judgeColor: '#94A3B8',
      judgeTimer: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (roster.length < 4 && b < BOT_NAMES.length) {
        roster.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          score: 0,
          combo: 0,
          maxCombo: 0,
          lastJudge: 'READY',
          judgeColor: '#94A3B8',
          judgeTimer: 0,
        });
        b++;
      }
    } else if (roster.length === 0) {
      roster.push({
        id: 'local-kb',
        name: 'Host DJ',
        color: '#EC4899',
        isBot: false,
        score: 0,
        combo: 0,
        maxCombo: 0,
        lastJudge: 'READY',
        judgeColor: '#94A3B8',
        judgeTimer: 0,
      });
    }

    // Build deterministic upbeat 124 BPM rhythm chart
    const notes: RhythmNote[] = [];
    const beatMs = 480;
    let idCounter = 1;
    for (let t = 2200; t < MATCH_DURATION_MS - 1500; t += beatMs) {
      const patternStep = Math.floor(t / beatMs);
      const primaryLane = (patternStep * 3 + (patternStep % 5)) % 4;
      notes.push({
        id: idCounter++,
        lane: primaryLane,
        targetTimeMs: t,
        resolvedBy: {},
      });
      // Occasional double-time syncopated offbeat note after 12s
      if (t > 12000 && patternStep % 4 === 2) {
        notes.push({
          id: idCounter++,
          lane: (primaryLane + 2) % 4,
          targetTimeMs: t + beatMs * 0.5,
          resolvedBy: {},
        });
      }
    }

    const startTime = performance.now();
    let lastBeatPulse = -1;
    let lastHudSync = 0;
    const laneFlash = [0, 0, 0, 0];
    let finished = false;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'beat-drop',
      promptTitle: 'Beat Drop · Tap A B X Y',
      promptDetail: 'Hit buttons when notes cross the glowing target line!',
      roundScore: 0,
    });

    const handleHit = (playerId: string, laneIdx: number, elapsedMs: number) => {
      const rp = roster.find((p) => p.id === playerId);
      if (!rp) return;

      laneFlash[laneIdx] = 1;

      // Find closest unresolved note in this lane within 210ms
      let bestNote: RhythmNote | null = null;
      let bestDiff = Infinity;
      for (const n of notes) {
        if (n.lane !== laneIdx || n.resolvedBy[playerId]) continue;
        const diff = Math.abs(n.targetTimeMs - elapsedMs);
        if (diff <= 215 && diff < bestDiff) {
          bestDiff = diff;
          bestNote = n;
        }
      }

      if (!bestNote) {
        rp.combo = 0;
        rp.lastJudge = 'EARLY';
        rp.judgeColor = '#94A3B8';
        rp.judgeTimer = 0.55;
        return;
      }

      if (bestDiff <= 95) {
        bestNote.resolvedBy[playerId] = 'PERFECT';
        rp.combo += 1;
        rp.maxCombo = Math.max(rp.maxCombo, rp.combo);
        const mult = Math.min(4, 1 + Math.floor(rp.combo / 6));
        rp.score += 150 * mult;
        rp.lastJudge = `PERFECT x${mult}`;
        rp.judgeColor = '#10B981';
        rp.judgeTimer = 0.7;
        if (!rp.isBot) {
          sound.success();
          onVibrate(rp.id, 24);
        }
      } else {
        bestNote.resolvedBy[playerId] = 'GOOD';
        rp.combo += 1;
        rp.maxCombo = Math.max(rp.maxCombo, rp.combo);
        const mult = Math.min(4, 1 + Math.floor(rp.combo / 6));
        rp.score += 80 * mult;
        rp.lastJudge = `GOOD x${mult}`;
        rp.judgeColor = '#F59E0B';
        rp.judgeTimer = 0.7;
        if (!rp.isBot) {
          sound.tick();
          onVibrate(rp.id, 15);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const keyMap: Record<string, number> = {
        '1': 0,
        a: 0,
        A: 0,
        '2': 1,
        b: 1,
        B: 1,
        '3': 2,
        x: 2,
        X: 2,
        '4': 3,
        y: 3,
        Y: 3,
      };
      const laneIdx = keyMap[e.key];
      if (laneIdx === undefined) return;
      const firstHuman = roster.find((p) => !p.isBot);
      if (firstHuman) {
        handleHit(firstHuman.id, laneIdx, performance.now() - startTime);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    let lastTime = startTime;
    let rafId = 0;

    const stage = stageFor(canvasRef.current, 'night');
    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now - startTime;

      // Quarter-note synth pulse
      const beatIndex = Math.floor(elapsed / beatMs);
      if (beatIndex > lastBeatPulse && elapsed < MATCH_DURATION_MS) {
        lastBeatPulse = beatIndex;
        if (beatIndex % 2 === 0) sound.tick();
      }

      // Consume phone inputs
      for (const rp of roster) {
        if (rp.isBot) continue;
        const inp = inputsRef.current[rp.id];
        if (inp && inp.kind === 'button' && inp.pressed && inp.button) {
          const idx = ['A', 'B', 'X', 'Y'].indexOf(inp.button as ControllerButtonId);
          if (idx !== -1) {
            handleHit(rp.id, idx, elapsed);
          }
          inputsRef.current[rp.id] = { kind: 'analog', dx: 0, dy: 0 };
        }
      }

      // Update bots + expire missed notes
      for (const n of notes) {
        // Bot automatic hit right near targetTimeMs
        if (Math.abs(n.targetTimeMs - elapsed) < 40) {
          for (const rp of roster) {
            if (rp.isBot && !n.resolvedBy[rp.id]) {
              const hitRoll = Math.random();
              if (hitRoll < 0.85) {
                const offset = hitRoll < 0.55 ? 25 : 130;
                handleHit(rp.id, n.lane, n.targetTimeMs + offset);
              } else {
                n.resolvedBy[rp.id] = 'MISS';
                rp.combo = 0;
              }
            }
          }
        }

        // Missed note check for all players
        if (elapsed - n.targetTimeMs > 220) {
          for (const rp of roster) {
            if (!n.resolvedBy[rp.id]) {
              n.resolvedBy[rp.id] = 'MISS';
              rp.combo = 0;
              rp.lastJudge = 'MISS';
              rp.judgeColor = '#EF4444';
              rp.judgeTimer = 0.5;
            }
          }
        }
      }

      for (let i = 0; i < 4; i++) {
        laneFlash[i] = Math.max(0, laneFlash[i] - dt * 4.2);
      }
      for (const rp of roster) {
        if (rp.judgeTimer > 0) rp.judgeTimer = Math.max(0, rp.judgeTimer - dt);
      }

      // Sync HUD every 400ms
      if (now - lastHudSync > 400) {
        lastHudSync = now;
        for (const rp of roster) {
          if (rp.isBot) continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'beat-drop',
              promptTitle: rp.combo > 1 ? `Combo x${rp.combo}!` : 'Keep the Beat!',
              promptDetail: 'Match falling notes to A, B, X, Y',
              roundScore: rp.score,
            },
            rp.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        highway(stage, LANES, notes, laneFlash, elapsed, NOTE_TRAVEL_MS, START_Y, HIT_Y);
        stage.draw();
      } else {
        // RENDER HIGHWAY
        const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bg.addColorStop(0, '#0B0D18');
        bg.addColorStop(0.6, '#15122B');
        bg.addColorStop(1, '#1E1130');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Animated equalizer bars in background
        const beatPhase = (elapsed % beatMs) / beatMs;
        const pulse = 1 - beatPhase;
        for (let i = 0; i < 24; i++) {
          const bx = 50 + i * 48;
          const barH = 30 + Math.abs(Math.sin(i * 0.7 + elapsed * 0.004)) * 90 * (0.4 + pulse * 0.6);
          ctx.fillStyle = i % 2 === 0 ? 'rgba(236, 72, 153, 0.14)' : 'rgba(59, 130, 246, 0.14)';
          ctx.fillRect(bx, CANVAS_H - barH, 28, barH);
        }

        // 4-Lane Synth Highway
        const highwayW = 540;
        const laneW = highwayW / 4;
        const hx = (CANVAS_W - highwayW) / 2;

        ctx.fillStyle = 'rgba(11, 15, 25, 0.88)';
        ctx.fillRect(hx, START_Y, highwayW, CANVAS_H - START_Y - 24);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 2;
        ctx.strokeRect(hx, START_Y, highwayW, CANVAS_H - START_Y - 24);

        for (let l = 0; l < 4; l++) {
          const lx = hx + l * laneW;
          if (laneFlash[l] > 0) {
            ctx.fillStyle = LANES[l].glow.replace('0.45', String(0.25 * laneFlash[l]));
            ctx.fillRect(lx, START_Y, laneW, CANVAS_H - START_Y - 24);
          }
          if (l > 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.09)';
            ctx.beginPath();
            ctx.moveTo(lx, START_Y);
            ctx.lineTo(lx, CANVAS_H - 24);
            ctx.stroke();
          }
        }

        // Target Receptor Line
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(hx, HIT_Y);
        ctx.lineTo(hx + highwayW, HIT_Y);
        ctx.stroke();

        for (let l = 0; l < 4; l++) {
          const cx = hx + l * laneW + laneW / 2;
          const lane = LANES[l];
          ctx.save();
          ctx.fillStyle = laneFlash[l] > 0.1 ? lane.color : '#141927';
          ctx.strokeStyle = lane.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(cx, HIT_Y, 34 + laneFlash[l] * 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 22px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lane.label, cx, HIT_Y);
          ctx.restore();
        }

        // Falling Notes
        for (const n of notes) {
          const dtMs = n.targetTimeMs - elapsed;
          if (dtMs < -220 || dtMs > NOTE_TRAVEL_MS) continue;
          const progress = 1 - dtMs / NOTE_TRAVEL_MS;
          const ny = START_Y + progress * (HIT_Y - START_Y);
          const cx = hx + n.lane * laneW + laneW / 2;
          const lane = LANES[n.lane];

          ctx.save();
          ctx.shadowColor = lane.color;
          ctx.shadowBlur = 18;
          ctx.fillStyle = lane.color;
          ctx.beginPath();
          ctx.roundRect(cx - 42, ny - 14, 84, 28, 12);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 15px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lane.label, cx, ny);
          ctx.restore();
        }
      }

      // Top Track Progress Bar
      const timeLeft = Math.max(0, Math.ceil((MATCH_DURATION_MS - elapsed) / 1000));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(0, 0, CANVAS_W, 56);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 20px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('BEAT DROP · SYNTH HIGHWAY', 28, 35);

      ctx.textAlign = 'right';
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(`${timeLeft}s`, CANVAS_W - 28, 35);

      // Left & Right Player Combo Cards
      const sorted = [...roster].sort((a, b) => b.score - a.score);
      sorted.forEach((rp, idx) => {
        const onLeft = idx % 2 === 0;
        const cardX = onLeft ? 28 : CANVAS_W - 280;
        const cardY = 86 + Math.floor(idx / 2) * 124;

        ctx.save();
        ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, 252, 102, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = rp.color;
        ctx.beginPath();
        ctx.arc(cardX + 22, cardY + 28, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 16px Outfit, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(rp.name, cardX + 38, cardY + 34);

        ctx.font = '700 24px "JetBrains Mono", monospace';
        ctx.fillText(`${rp.score} pts`, cardX + 20, cardY + 72);

        if (rp.judgeTimer > 0) {
          ctx.fillStyle = rp.judgeColor;
          ctx.font = '800 14px Outfit, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(rp.lastJudge, cardX + 236, cardY + 72);
        } else if (rp.combo > 1) {
          ctx.fillStyle = '#FDE047';
          ctx.font = '700 14px Outfit, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`${rp.combo} COMBO`, cardX + 236, cardY + 72);
        }
        ctx.restore();
      });

      if (elapsed >= MATCH_DURATION_MS) {
        finished = true;
        sound.victory();
        onGameOver(
          sorted.map((rp) => ({
            id: rp.id,
            name: rp.name,
            color: rp.color,
            isBot: rp.isBot,
            points: rp.score,
            detail: `Max Combo ${rp.maxCombo}x`,
          }))
        );
        return;
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      stage?.dispose();
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0B0D18] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block aspect-[1200/660]"
        />
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone players tap A, B, X, Y on the beat · Keyboard fallback: keys 1, 2, 3, 4
      </p>
    </div>
  );
}
