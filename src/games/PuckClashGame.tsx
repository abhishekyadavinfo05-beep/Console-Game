import { stageFor } from '../shared/arena/stage';
import { grid, hockey } from '../shared/arena/tables';
import { useEffect, useRef } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface PuckClashGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Striker {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  team: 'LEFT' | 'RIGHT';
  x: number;
  y: number;
  vx: number;
  vy: number;
  dashTimer: number;
  dashCd: number;
  touches: number;
}

const CANVAS_W = 1200;
const CANVAS_H = 660;
const ARENA = { x: 80, y: 80, w: 1040, h: 500 };
const GOAL_TOP = ARENA.y + 150;
const GOAL_BOTTOM = ARENA.y + ARENA.h - 150;
const MATCH_SEC = 70;
const BOT_NAMES = ['PuckBot', 'Glider', 'TurboPuck', 'Striker'];
const BOT_COLORS = ['#38BDF8', '#F59E0B', '#A855F7', '#FB7185'];

export function PuckClashGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: PuckClashGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const strikers: Striker[] = connected.map((p, idx) => {
      const team = idx % 2 === 0 ? 'LEFT' : 'RIGHT';
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
        team,
        x: team === 'LEFT' ? 280 : CANVAS_W - 280,
        y: 230 + Math.floor(idx / 2) * 160,
        vx: 0,
        vy: 0,
        dashTimer: 0,
        dashCd: 0,
        touches: 0,
      };
    });

    if (fillBots) {
      let b = 0;
      while (strikers.length < 4 && b < BOT_NAMES.length) {
        const idx = strikers.length;
        const team = idx % 2 === 0 ? 'LEFT' : 'RIGHT';
        strikers.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          team,
          x: team === 'LEFT' ? 280 : CANVAS_W - 280,
          y: 230 + Math.floor(idx / 2) * 160,
          vx: 0,
          vy: 0,
          dashTimer: 0,
          dashCd: 0,
          touches: 0,
        });
        b++;
      }
    } else if (strikers.length === 0) {
      strikers.push({
        id: 'local-kb',
        name: 'Host Ace',
        color: '#06B6D4',
        isBot: false,
        team: 'LEFT',
        x: 280,
        y: 330,
        vx: 0,
        vy: 0,
        dashTimer: 0,
        dashCd: 0,
        touches: 0,
      });
    }

    const puck = { x: CANVAS_W / 2, y: CANVAS_H / 2, vx: 0, vy: 0, r: 16 };
    const bumpers = [
      { x: CANVAS_W / 2, y: ARENA.y + 110, r: 28 },
      { x: CANVAS_W / 2, y: ARENA.y + ARENA.h - 110, r: 28 },
    ];
    let leftGoals = 0;
    let rightGoals = 0;
    let goalBannerTimer = 0;
    let goalBannerText = '';

    const keysDown = new Set<string>();
    let kbDash = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!keysDown.has(e.code) && e.code === 'Space') kbDash = true;
      keysDown.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keysDown.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const startTime = performance.now();
    let lastTime = startTime;
    let finished = false;
    let rafId = 0;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'puck-clash',
      promptTitle: 'Puck Clash · Arena Hockey',
      promptDetail: 'Stick to skate + DASH to slam the neon puck!',
    });

    const resetPuck = () => {
      puck.x = CANVAS_W / 2;
      puck.y = CANVAS_H / 2;
      puck.vx = (Math.random() - 0.5) * 200;
      puck.vy = (Math.random() - 0.5) * 200;
    };

    const stage = stageFor(canvasRef.current, 'night');
    if (stage) {
      grid(stage, 40);
    }
    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;
      const timeLeft = Math.max(0, Math.ceil(MATCH_SEC - (now - startTime) / 1000));

      if (goalBannerTimer > 0) goalBannerTimer = Math.max(0, goalBannerTimer - dt);

      // Update Strikers
      for (let i = 0; i < strikers.length; i++) {
        const s = strikers[i];
        if (s.dashTimer > 0) s.dashTimer = Math.max(0, s.dashTimer - dt);
        if (s.dashCd > 0) s.dashCd = Math.max(0, s.dashCd - dt);

        let dx = 0;
        let dy = 0;
        let wantDash = false;

        if (s.isBot) {
          const targetX = puck.x + (s.team === 'LEFT' ? -35 : 35);
          const targetY = puck.y;
          const dist = Math.hypot(targetX - s.x, targetY - s.y);
          if (dist > 10) {
            dx = (targetX - s.x) / dist;
            dy = (targetY - s.y) / dist;
          }
          if (Math.hypot(puck.x - s.x, puck.y - s.y) < 85 && s.dashCd <= 0) {
            wantDash = true;
          }
        } else {
          const inp = inputsRef.current[s.id];
          if (inp) {
            dx = inp.dx ?? 0;
            dy = inp.dy ?? 0;
            if (inp.boostPending || inp.kickPending || inp.firePending) {
              wantDash = true;
              inp.boostPending = false;
              inp.kickPending = false;
              inp.firePending = false;
            }
          }
          if (i === 0) {
            if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) dx = -1;
            if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) dx = 1;
            if (keysDown.has('ArrowUp') || keysDown.has('KeyW')) dy = -1;
            if (keysDown.has('ArrowDown') || keysDown.has('KeyS')) dy = 1;
            if (kbDash) {
              wantDash = true;
              kbDash = false;
            }
          }
        }

        if (wantDash && s.dashCd <= 0) {
          s.dashTimer = 0.22;
          s.dashCd = 0.9;
          const mag = Math.hypot(dx, dy) || 1;
          s.vx = (dx / mag) * 620;
          s.vy = (dy / mag) * 620;
          if (!s.isBot) {
            sound.dash();
            onVibrate(s.id, 22);
          }
        } else if (s.dashTimer <= 0) {
          const mag = Math.hypot(dx, dy);
          if (mag > 0.1) {
            s.vx = (dx / Math.max(1, mag)) * 330;
            s.vy = (dy / Math.max(1, mag)) * 330;
          } else {
            s.vx *= 0.85;
            s.vy *= 0.85;
          }
        }

        s.x = Math.max(ARENA.x + 24, Math.min(ARENA.x + ARENA.w - 24, s.x + s.vx * dt));
        s.y = Math.max(ARENA.y + 24, Math.min(ARENA.y + ARENA.h - 24, s.y + s.vy * dt));

        // Striker-Puck Collision
        const pdx = puck.x - s.x;
        const pdy = puck.y - s.y;
        const dist = Math.hypot(pdx, pdy);
        if (dist < 24 + puck.r && dist > 0.01) {
          const nx = pdx / dist;
          const ny = pdy / dist;
          puck.x = s.x + nx * (24 + puck.r + 1);
          puck.y = s.y + ny * (24 + puck.r + 1);
          const hitPower = s.dashTimer > 0 ? 740 : 460;
          puck.vx = nx * hitPower + s.vx * 0.35;
          puck.vy = ny * hitPower + s.vy * 0.35;
          s.touches += 1;
          sound.bump(s.dashTimer > 0 ? 1.2 : 0.7);
          if (!s.isBot) onVibrate(s.id, 24);
        }
      }

      // Puck Movement & Friction
      puck.x += puck.vx * dt;
      puck.y += puck.vy * dt;
      puck.vx *= Math.pow(0.68, dt);
      puck.vy *= Math.pow(0.68, dt);

      // Center bumpers bounce
      for (const b of bumpers) {
        const bdx = puck.x - b.x;
        const bdy = puck.y - b.y;
        const d = Math.hypot(bdx, bdy);
        if (d < b.r + puck.r && d > 0.01) {
          const nx = bdx / d;
          const ny = bdy / d;
          puck.x = b.x + nx * (b.r + puck.r + 1);
          puck.y = b.y + ny * (b.r + puck.r + 1);
          const spd = Math.max(380, Math.hypot(puck.vx, puck.vy) * 1.15);
          puck.vx = nx * spd;
          puck.vy = ny * spd;
          sound.tick();
        }
      }

      // Wall & Goal Checks
      if (puck.y - puck.r < ARENA.y) {
        puck.y = ARENA.y + puck.r;
        puck.vy = Math.abs(puck.vy) * 0.92;
      } else if (puck.y + puck.r > ARENA.y + ARENA.h) {
        puck.y = ARENA.y + ARENA.h - puck.r;
        puck.vy = -Math.abs(puck.vy) * 0.92;
      }

      const inGoalMouth = puck.y > GOAL_TOP && puck.y < GOAL_BOTTOM;
      if (puck.x - puck.r < ARENA.x) {
        if (inGoalMouth) {
          rightGoals += 1;
          goalBannerText = 'RIGHT TEAM SCORES!';
          goalBannerTimer = 1.5;
          sound.lap();
          resetPuck();
        } else {
          puck.x = ARENA.x + puck.r;
          puck.vx = Math.abs(puck.vx) * 0.92;
        }
      } else if (puck.x + puck.r > ARENA.x + ARENA.w) {
        if (inGoalMouth) {
          leftGoals += 1;
          goalBannerText = 'LEFT TEAM SCORES!';
          goalBannerTimer = 1.5;
          sound.lap();
          resetPuck();
        } else {
          puck.x = ARENA.x + ARENA.w - puck.r;
          puck.vx = -Math.abs(puck.vx) * 0.92;
        }
      }

      if (stage) {
        stage.begin(now);
        hockey(stage, strikers, puck, bumpers);
        stage.draw();
      } else {
        // RENDER NEON PUCK ARENA
        ctx.fillStyle = '#070E18';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.fillStyle = '#0C1A2B';
        ctx.beginPath();
        ctx.roundRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 28);
        ctx.fill();
        ctx.strokeStyle = '#06B6D4';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Center line & circle
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(CANVAS_W / 2, ARENA.y);
        ctx.lineTo(CANVAS_W / 2, ARENA.y + ARENA.h);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(CANVAS_W / 2, CANVAS_H / 2, 75, 0, Math.PI * 2);
        ctx.stroke();

        // Goals
        ctx.fillStyle = '#FF5A36';
        ctx.fillRect(ARENA.x - 10, GOAL_TOP, 14, GOAL_BOTTOM - GOAL_TOP);
        ctx.fillStyle = '#3B82F6';
        ctx.fillRect(ARENA.x + ARENA.w - 4, GOAL_TOP, 14, GOAL_BOTTOM - GOAL_TOP);

        // Center Bumpers
        for (const b of bumpers) {
          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 5;
          ctx.stroke();
        }

        // Strikers
        for (const s of strikers) {
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 24, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = s.team === 'LEFT' ? '#FF5A36' : '#3B82F6';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 12px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(s.name, s.x, s.y - 31);
        }

        // Puck
        ctx.save();
        ctx.shadowColor = '#FACC15';
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Header Scoreboard
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 26px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`ORANGE ${leftGoals}  —  ${rightGoals} BLUE`, CANVAS_W / 2, 48);

      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${timeLeft}s`, CANVAS_W - 84, 48);

      if (goalBannerTimer > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 275, CANVAS_W, 96);
        ctx.fillStyle = '#FDE047';
        ctx.font = '800 36px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(goalBannerText, CANVAS_W / 2, 336);
      }

      if (timeLeft <= 0) {
        finished = true;
        sound.victory();
        const winningTeam = leftGoals >= rightGoals ? 'LEFT' : 'RIGHT';
        const sorted = [...strikers].sort((a, b) => {
          const aWin = a.team === winningTeam ? 1 : 0;
          const bWin = b.team === winningTeam ? 1 : 0;
          if (bWin !== aWin) return bWin - aWin;
          return b.touches - a.touches;
        });
        onGameOver(
          sorted.map((s) => {
            const teamScore = s.team === 'LEFT' ? leftGoals : rightGoals;
            return {
              id: s.id,
              name: s.name,
              color: s.color,
              isBot: s.isBot,
              points: teamScore * 200 + s.touches * 15,
              detail: `${s.team} Team (${teamScore} Goals)`,
            };
          })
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
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#070E18] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block aspect-[1200/660]"
        />
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: Analog Stick + DASH shot | Keyboard fallback: WASD/Arrows + Space
      </p>
    </div>
  );
}
