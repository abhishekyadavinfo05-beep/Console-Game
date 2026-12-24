import { stageFor } from '../shared/arena/stage';
import { gems, vault, rails } from '../shared/arena/arcade';
import { character } from '../shared/arena/characters';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface LaserMazeGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Agent {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  angle: number;
  alive: boolean;
  dashTimer: number;
  dashCooldown: number;
  score: number;
  gems: number;
}

interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  warnTimer: number;
  activeTimer: number;
  angle: number;
  spinSpeed: number;
  pivotX: number;
  pivotY: number;
  isSpinner: boolean;
}

const CANVAS_W = 1200;
const CANVAS_H = 680;
const PAD = 60;
const MATCH_SECONDS = 55;

function distPointToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function LaserMazeGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: LaserMazeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [scoreboard, setScoreboard] = useState<
    Array<{ id: string; name: string; color: string; score: number; alive: boolean }>
  >([]);
  const keyboardRef = useRef({ up: false, down: false, left: false, right: false, dash: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ') keyboardRef.current.dash = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ') keyboardRef.current.dash = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const activeHumans = players.filter((p) => p.connected);
    const list: Array<{ id: string; name: string; color: string; isBot: boolean }> =
      activeHumans.map((p) => ({ id: p.id, name: p.name, color: p.color, isBot: false }));

    if (list.length === 0) {
      list.push({ id: 'local_p1', name: 'Vault Agent', color: '#06B6D4', isBot: false });
    }
    if (fillBots) {
      const botNames = ['Cipher (Bot)', 'Ghost (Bot)', 'Phantom (Bot)'];
      const botColors = ['#94A3B8', '#EC4899', '#F59E0B'];
      let idx = 0;
      while (list.length < 4) {
        list.push({ id: `bot_${idx}`, name: botNames[idx % botNames.length], color: botColors[idx % botColors.length], isBot: true });
        idx++;
      }
    }

    const agents: Agent[] = list.map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      x: 240 + (idx % 4) * 230,
      y: idx < 4 ? 190 : 490,
      angle: 0,
      alive: true,
      dashTimer: 0,
      dashCooldown: 0,
      score: 0,
      gems: 0,
    }));

    // Pre-render brushed-steel vault floor
    const vaultCanvas = document.createElement('canvas');
    vaultCanvas.width = CANVAS_W;
    vaultCanvas.height = CANVAS_H;
    const vCtx = vaultCanvas.getContext('2d');
    if (vCtx) {
      vCtx.fillStyle = '#090D14';
      vCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const floorGrad = vCtx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 40, CANVAS_W / 2, CANVAS_H / 2, 650);
      floorGrad.addColorStop(0, '#334155');
      floorGrad.addColorStop(1, '#1E293B');
      vCtx.fillStyle = floorGrad;
      vCtx.fillRect(PAD, PAD, CANVAS_W - PAD * 2, CANVAS_H - PAD * 2);

      // Steel tile grid
      vCtx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      vCtx.lineWidth = 2;
      for (let tx = PAD; tx <= CANVAS_W - PAD; tx += 90) {
        vCtx.beginPath();
        vCtx.moveTo(tx, PAD);
        vCtx.lineTo(tx, CANVAS_H - PAD);
        vCtx.stroke();
      }
      for (let ty = PAD; ty <= CANVAS_H - PAD; ty += 90) {
        vCtx.beginPath();
        vCtx.moveTo(PAD, ty);
        vCtx.lineTo(CANVAS_W - PAD, ty);
        vCtx.stroke();
      }

      // Central circular vault hatch
      vCtx.strokeStyle = '#475569';
      vCtx.lineWidth = 10;
      vCtx.beginPath();
      vCtx.arc(CANVAS_W / 2, CANVAS_H / 2, 125, 0, Math.PI * 2);
      vCtx.stroke();

      vCtx.strokeStyle = '#64748B';
      vCtx.lineWidth = 4;
      vCtx.strokeRect(PAD, PAD, CANVAS_W - PAD * 2, CANVAS_H - PAD * 2);
    }

    const beams: LaserBeam[] = [
      {
        x1: 0, y1: 0, x2: 0, y2: 0,
        warnTimer: 1.0, activeTimer: 99,
        angle: 0, spinSpeed: 0.52,
        pivotX: CANVAS_W / 2, pivotY: CANVAS_H / 2,
        isSpinner: true,
      },
    ];
    const diamonds: Array<{ x: number; y: number }> = [];
    const spawnDiamond = () => {
      diamonds.push({
        x: PAD + 55 + Math.random() * (CANVAS_W - PAD * 2 - 110),
        y: PAD + 55 + Math.random() * (CANVAS_H - PAD * 2 - 110),
      });
    };
    spawnDiamond();
    spawnDiamond();
    spawnDiamond();

    let remaining = MATCH_SECONDS;
    let beamSpawnTimer = 1.8;
    let hudTimer = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    sound.go();

    const stage = stageFor(canvasRef.current, 'night');
    if (stage) {
      stage.floor(vaultCanvas, .3, .52, .35);
      rails(stage, PAD);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      remaining -= dt;

      beamSpawnTimer -= dt;
      if (beamSpawnTimer <= 0) {
        beamSpawnTimer = Math.max(1.1, 2.2 - (MATCH_SECONDS - remaining) * 0.02);
        const horiz = Math.random() > 0.5;
        if (horiz) {
          const y = PAD + 45 + Math.random() * (CANVAS_H - PAD * 2 - 90);
          beams.push({
            x1: PAD, y1: y, x2: CANVAS_W - PAD, y2: y,
            warnTimer: 0.9, activeTimer: 1.9,
            angle: 0, spinSpeed: 0, pivotX: 0, pivotY: 0, isSpinner: false,
          });
        } else {
          const x = PAD + 45 + Math.random() * (CANVAS_W - PAD * 2 - 90);
          beams.push({
            x1: x, y1: PAD, x2: x, y2: CANVAS_H - PAD,
            warnTimer: 0.9, activeTimer: 1.9,
            angle: 0, spinSpeed: 0, pivotX: 0, pivotY: 0, isSpinner: false,
          });
        }
      }

      while (diamonds.length < 4) spawnDiamond();

      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        if (b.warnTimer > 0) {
          b.warnTimer -= dt;
        } else {
          b.activeTimer -= dt;
          if (b.isSpinner) {
            b.angle += b.spinSpeed * dt;
            const len = 560;
            b.x1 = b.pivotX - Math.cos(b.angle) * len;
            b.y1 = b.pivotY - Math.sin(b.angle) * len;
            b.x2 = b.pivotX + Math.cos(b.angle) * len;
            b.y2 = b.pivotY + Math.sin(b.angle) * len;
          }
          if (b.activeTimer <= 0) beams.splice(i, 1);
        }
      }

      let aliveCount = 0;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (!a.alive) continue;
        aliveCount++;
        a.score += dt * 4;
        if (a.dashTimer > 0) a.dashTimer = Math.max(0, a.dashTimer - dt);
        if (a.dashCooldown > 0) a.dashCooldown = Math.max(0, a.dashCooldown - dt);

        let mx = 0;
        let my = 0;
        let wantDash = false;

        if (a.isBot) {
          let vx = 0;
          let vy = 0;
          for (const b of beams) {
            const d = distPointToSeg(a.x, a.y, b.x1, b.y1, b.x2, b.y2);
            if (d < 65) {
              vx += (Math.random() - 0.5) * 3;
              vy += (Math.random() - 0.5) * 3;
              if (d < 28 && a.dashCooldown <= 0) wantDash = true;
            }
          }
          if (diamonds.length > 0 && Math.hypot(vx, vy) < 0.2) {
            const d0 = diamonds[0];
            const ang = Math.atan2(d0.y - a.y, d0.x - a.x);
            mx = Math.cos(ang) * 0.85;
            my = Math.sin(ang) * 0.85;
          } else {
            const len = Math.max(1, Math.hypot(vx, vy));
            mx = vx / len;
            my = vy / len;
          }
        } else {
          const input = inputsRef.current[a.id];
          if (input && input.kind === 'analog') {
            mx = input.dx ?? 0;
            my = input.dy ?? 0;
          }
          if (input?.boostPending) {
            wantDash = true;
            input.boostPending = false;
          }
          if (i === 0) {
            const kb = keyboardRef.current;
            const kx = (kb.right ? 1 : 0) - (kb.left ? 1 : 0);
            const ky = (kb.down ? 1 : 0) - (kb.up ? 1 : 0);
            if (kx !== 0 || ky !== 0) {
              const len = Math.hypot(kx, ky);
              mx = kx / len;
              my = ky / len;
            }
            if (kb.dash) {
              wantDash = true;
              kb.dash = false;
            }
          }
        }

        if (wantDash && a.dashCooldown <= 0) {
          a.dashTimer = 0.42;
          a.dashCooldown = 1.9;
          sound.dash();
          if (!a.isBot) onVibrate(a.id, 30);
        }

        const mag = Math.hypot(mx, my);
        const speed = a.dashTimer > 0 ? 410 : 270;
        if (mag > 0.08) {
          const nx = mx / Math.max(1, mag);
          const ny = my / Math.max(1, mag);
          a.x = Math.max(PAD + 20, Math.min(CANVAS_W - PAD - 20, a.x + nx * speed * dt));
          a.y = Math.max(PAD + 20, Math.min(CANVAS_H - PAD - 20, a.y + ny * speed * dt));
          a.angle = Math.atan2(ny, nx);
        }

        for (let d = diamonds.length - 1; d >= 0; d--) {
          if (Math.hypot(a.x - diamonds[d].x, a.y - diamonds[d].y) < 30) {
            a.score += 25;
            a.gems += 1;
            sound.success();
            if (!a.isBot) onVibrate(a.id, 30);
            diamonds.splice(d, 1);
          }
        }

        if (a.dashTimer <= 0) {
          for (const b of beams) {
            if (b.warnTimer > 0) continue;
            if (distPointToSeg(a.x, a.y, b.x1, b.y1, b.x2, b.y2) < 16) {
              a.alive = false;
              sound.knockout();
              if (!a.isBot) onVibrate(a.id, [120, 40, 120]);
              break;
            }
          }
        }
      }

      if (remaining <= 0 || aliveCount === 0) {
        sound.victory();
        onGameOver(
          [...agents]
            .sort((a, b) => b.score - a.score)
            .map((a) => ({
              id: a.id,
              name: a.name,
              color: a.color,
              isBot: a.isBot,
              points: Math.round(a.score),
              detail: `${a.gems} Diamonds`,
            }))
        );
        return;
      }

      hudTimer += dt;
      if (hudTimer >= 0.18) {
        hudTimer = 0;
        setTimeLeft(Math.max(0, Math.ceil(remaining)));
        setScoreboard(
          [...agents]
            .sort((a, b) => b.score - a.score)
            .map((a) => ({ id: a.id, name: a.name, color: a.color, score: Math.round(a.score), alive: a.alive }))
        );
        for (const a of agents) {
          if (a.isBot || a.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'laser-maze',
              eliminated: !a.alive,
              cooldownPct: a.dashCooldown / 1.9,
              promptTitle: a.alive ? `${Math.round(a.score)} pts · ${a.gems} Gems` : 'Tripped Laser!',
              promptDetail: `${Math.ceil(remaining)}s left`,
            },
            a.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        gems(stage, diamonds, 0x34e5ff);
        vault(stage, beams);
        agents.forEach((p,i) => {
          if (p.alive) character(stage, p, i, 'pilot', p.dashTimer>0 ? 1 : 0, 0, .78);
        });
        stage.draw();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(vaultCanvas, 0, 0);

          for (const d of diamonds) {
            ctx.save();
            ctx.translate(d.x, d.y);
            ctx.fillStyle = '#22D3EE';
            ctx.beginPath();
            ctx.moveTo(0, -12);
            ctx.lineTo(11, 0);
            ctx.lineTo(0, 12);
            ctx.lineTo(-11, 0);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#ECFEFF';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }

          for (const b of beams) {
            ctx.save();
            if (b.warnTimer > 0) {
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
              ctx.lineWidth = 3;
              ctx.setLineDash([10, 10]);
            } else {
              ctx.strokeStyle = '#EF4444';
              ctx.shadowColor = '#EF4444';
              ctx.shadowBlur = 14;
              ctx.lineWidth = 7;
            }
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
            ctx.restore();
          }

          for (const a of agents) {
            if (!a.alive) continue;
            ctx.save();
            ctx.translate(a.x, a.y);
            if (a.dashTimer > 0) {
              ctx.strokeStyle = '#22D3EE';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(0, 0, 22, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.fillStyle = a.color;
            ctx.beginPath();
            ctx.arc(0, 0, 16, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#0F172A';
            ctx.beginPath();
            ctx.arc(Math.cos(a.angle) * 6, Math.sin(a.angle) * 6, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(a.name, 0, -22);
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      stage?.dispose();
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="flex flex-col lg:flex-row gap-6 w-full h-full items-stretch">
      <div className="relative flex-1 bg-[#090D14] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-full object-contain max-h-[72vh]" />
      </div>
      <aside className="w-full lg:w-72 shrink-0 bg-[#161B22] rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-3 mb-4">
            <h3 className="font-display text-lg font-bold text-white">Laser Maze</h3>
            <span className="font-mono text-sm font-bold text-cyan-400 tabular-nums">{timeLeft}s</span>
          </div>
          <div className="space-y-2.5">
            {scoreboard.map((row) => (
              <div key={row.id} className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${row.alive ? 'bg-[#1F2630] border-white/10' : 'bg-[#13171D] border-white/5 opacity-55'}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                  <span className="text-sm font-medium text-white truncate">{row.name}</span>
                </div>
                <span className="font-mono text-xs text-slate-300 tabular-nums">{row.score} pts</span>
              </div>
            ))}
          </div>
        </div>
        <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1">
          <p className="font-medium text-slate-300">Controls</p>
          <p>Phone: Analog stick + Phase Dash button.</p>
          <p>Keyboard fallback: WASD / Arrows + Space.</p>
        </div>
      </aside>
    </div>
  );
}
