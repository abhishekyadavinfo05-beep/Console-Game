import { stageFor } from '../shared/arena/stage';
import { grid, trailGrid } from '../shared/arena/tables';
import { useEffect, useRef } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface SnakeClashGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

type Dir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface Snake {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  body: { x: number; y: number }[];
  dir: Dir;
  nextDir: Dir;
  grow: number;
  alive: boolean;
  roundWins: number;
  orbs: number;
}

const GRID_W = 56;
const GRID_H = 32;
const CELL = 20;
const CANVAS_W = GRID_W * CELL; // 1120
const CANVAS_H = GRID_H * CELL; // 640
const TOTAL_ROUNDS = 3;
const STEP_MS = 95;
const BOT_NAMES = ['TronAI', 'Viper', 'NeonCoil', 'Cyber'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

const OPPOSITE: Record<Dir, Dir> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

const DELTA: Record<Dir, { dx: number; dy: number }> = {
  UP: { dx: 0, dy: -1 },
  DOWN: { dx: 0, dy: 1 },
  LEFT: { dx: -1, dy: 0 },
  RIGHT: { dx: 1, dy: 0 },
};

export function SnakeClashGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: SnakeClashGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const snakes: Snake[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      body: [],
      dir: 'RIGHT',
      nextDir: 'RIGHT',
      grow: 0,
      alive: true,
      roundWins: 0,
      orbs: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (snakes.length < 4 && b < BOT_NAMES.length) {
        snakes.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          body: [],
          dir: 'LEFT',
          nextDir: 'LEFT',
          grow: 0,
          alive: true,
          roundWins: 0,
          orbs: 0,
        });
        b++;
      }
    } else if (snakes.length === 0) {
      snakes.push({
        id: 'local-kb',
        name: 'Host Rider',
        color: '#06B6D4',
        isBot: false,
        body: [],
        dir: 'RIGHT',
        nextDir: 'RIGHT',
        grow: 0,
        alive: true,
        roundWins: 0,
        orbs: 0,
      });
    }

    let round = 1;
    let roundPauseTimer = 0;
    let orbs: { x: number; y: number }[] = [];
    let finished = false;

    const spawnOrb = () => {
      orbs.push({
        x: 3 + Math.floor(Math.random() * (GRID_W - 6)),
        y: 3 + Math.floor(Math.random() * (GRID_H - 6)),
      });
    };

    const startRound = (rNum: number) => {
      round = rNum;
      roundPauseTimer = 0;
      const spawns: { x: number; y: number; dir: Dir }[] = [
        { x: 9, y: 8, dir: 'RIGHT' },
        { x: GRID_W - 10, y: GRID_H - 9, dir: 'LEFT' },
        { x: GRID_W - 10, y: 8, dir: 'LEFT' },
        { x: 9, y: GRID_H - 9, dir: 'RIGHT' },
        { x: 28, y: 5, dir: 'DOWN' },
        { x: 28, y: GRID_H - 6, dir: 'UP' },
      ];
      snakes.forEach((s, idx) => {
        const sp = spawns[idx % spawns.length];
        const d = DELTA[sp.dir];
        s.dir = sp.dir;
        s.nextDir = sp.dir;
        s.alive = true;
        s.grow = 0;
        s.body = [
          { x: sp.x, y: sp.y },
          { x: sp.x - d.dx, y: sp.y - d.dy },
          { x: sp.x - d.dx * 2, y: sp.y - d.dy * 2 },
          { x: sp.x - d.dx * 3, y: sp.y - d.dy * 3 },
        ];
      });
      orbs = [];
      for (let i = 0; i < 6; i++) spawnOrb();
      sound.go();
      onSendHud({
        phase: 'PLAYING',
        activeGame: 'snake-clash',
        eliminated: false,
        promptTitle: `Round ${round} of ${TOTAL_ROUNDS}`,
        promptDetail: 'Use the 4-Way D-Pad to steer your light trail!',
      });
    };

    startRound(1);

    const onKeyDown = (e: KeyboardEvent) => {
      const firstHuman = snakes.find((s) => !s.isBot);
      if (!firstHuman || !firstHuman.alive) return;
      const keyDir: Record<string, Dir> = {
        ArrowUp: 'UP',
        KeyW: 'UP',
        ArrowDown: 'DOWN',
        KeyS: 'DOWN',
        ArrowLeft: 'LEFT',
        KeyA: 'LEFT',
        ArrowRight: 'RIGHT',
        KeyD: 'RIGHT',
      };
      const d = keyDir[e.code];
      if (d && OPPOSITE[firstHuman.dir] !== d) {
        firstHuman.nextDir = d;
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const isOccupied = (x: number, y: number) => {
      if (x < 0 || x >= GRID_W || y < 0 || y >= GRID_H) return true;
      for (const s of snakes) {
        if (!s.alive) continue;
        for (const seg of s.body) {
          if (seg.x === x && seg.y === y) return true;
        }
      }
      return false;
    };

    let lastStep = performance.now();
    let lastTime = lastStep;
    let rafId = 0;

    const stage = stageFor(canvasRef.current, 'night');
    if (stage) {
      grid(stage, CELL);
    }
    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Always collect queued phone D-Pad inputs smoothly between ticks
      for (const s of snakes) {
        if (s.isBot || !s.alive) continue;
        const inp = inputsRef.current[s.id];
        if (inp && inp.kind === 'button' && inp.pressed && inp.button) {
          const btn = inp.button;
          if (btn === 'UP' || btn === 'DOWN' || btn === 'LEFT' || btn === 'RIGHT') {
            if (OPPOSITE[s.dir] !== btn) {
              s.nextDir = btn;
            }
          }
          inputsRef.current[s.id] = { kind: 'analog', dx: 0, dy: 0 };
        }
      }

      if (roundPauseTimer > 0) {
        roundPauseTimer -= dt;
        if (roundPauseTimer <= 0) {
          if (round < TOTAL_ROUNDS) {
            startRound(round + 1);
          } else {
            finished = true;
            sound.victory();
            const sorted = [...snakes].sort((a, b) => {
              if (b.roundWins !== a.roundWins) return b.roundWins - a.roundWins;
              return b.orbs - a.orbs;
            });
            onGameOver(
              sorted.map((s) => ({
                id: s.id,
                name: s.name,
                color: s.color,
                isBot: s.isBot,
                points: s.roundWins * 300 + s.orbs * 35,
                detail: `${s.roundWins} Wins · ${s.orbs} Orbs`,
              }))
            );
            return;
          }
        }
      } else if (now - lastStep >= STEP_MS) {
        lastStep = now;

        // Bot AI choice
        for (const s of snakes) {
          if (!s.isBot || !s.alive) continue;
          const head = s.body[0];
          const dirs: Dir[] = (['UP', 'DOWN', 'LEFT', 'RIGHT'] as Dir[]).filter(
            (d) => OPPOSITE[s.dir] !== d
          );
          const safeDirs = dirs.filter((d) => {
            const p = DELTA[d];
            return !isOccupied(head.x + p.dx, head.y + p.dy);
          });
          if (safeDirs.length > 0) {
            if (safeDirs.includes(s.dir) && Math.random() < 0.84) {
              s.nextDir = s.dir;
            } else {
              // Steer toward nearest orb if safe
              let best = safeDirs[Math.floor(Math.random() * safeDirs.length)];
              if (orbs.length > 0) {
                const targetOrb = orbs[0];
                let bestDist = Infinity;
                for (const d of safeDirs) {
                  const p = DELTA[d];
                  const dist = Math.hypot(head.x + p.dx - targetOrb.x, head.y + p.dy - targetOrb.y);
                  if (dist < bestDist) {
                    bestDist = dist;
                    best = d;
                  }
                }
              }
              s.nextDir = best;
            }
          }
        }

        // Advance snakes
        const nextHeads: { snake: Snake; x: number; y: number }[] = [];
        for (const s of snakes) {
          if (!s.alive) continue;
          s.dir = s.nextDir;
          const d = DELTA[s.dir];
          nextHeads.push({
            snake: s,
            x: s.body[0].x + d.dx,
            y: s.body[0].y + d.dy,
          });
        }

        // Check collisions
        for (const nh of nextHeads) {
          const s = nh.snake;
          if (nh.x < 0 || nh.x >= GRID_W || nh.y < 0 || nh.y >= GRID_H) {
            s.alive = false;
            continue;
          }
          for (const other of snakes) {
            if (!other.alive) continue;
            for (let k = 0; k < other.body.length; k++) {
              if (other.body[k].x === nh.x && other.body[k].y === nh.y) {
                s.alive = false;
                break;
              }
            }
            if (!s.alive) break;
          }
          // Head-to-head check
          for (const nh2 of nextHeads) {
            if (nh2.snake.id !== s.id && nh2.x === nh.x && nh2.y === nh.y) {
              s.alive = false;
            }
          }
          if (!s.alive) {
            sound.knockout();
            if (!s.isBot) {
              onVibrate(s.id, [90, 40, 100]);
              onSendHud(
                {
                  phase: 'PLAYING',
                  activeGame: 'snake-clash',
                  eliminated: true,
                  promptTitle: 'Crashed!',
                  promptDetail: 'Next round starting shortly...',
                },
                s.id
              );
            }
          }
        }

        // Commit moves for survivors
        for (const nh of nextHeads) {
          const s = nh.snake;
          if (!s.alive) continue;
          s.body.unshift({ x: nh.x, y: nh.y });

          const orbIdx = orbs.findIndex((o) => o.x === nh.x && o.y === nh.y);
          if (orbIdx !== -1) {
            orbs.splice(orbIdx, 1);
            s.grow += 2;
            s.orbs += 1;
            spawnOrb();
            if (!s.isBot) {
              sound.success();
              onVibrate(s.id, 18);
            }
          }

          if (s.grow > 0) {
            s.grow -= 1;
          } else {
            s.body.pop();
          }
        }

        const aliveSnakes = snakes.filter((s) => s.alive);
        if ((snakes.length > 1 && aliveSnakes.length <= 1) || (snakes.length === 1 && aliveSnakes.length === 0)) {
          if (aliveSnakes.length === 1) {
            aliveSnakes[0].roundWins += 1;
            sound.lap();
          }
          roundPauseTimer = 1.8;
        }
      }

      if (stage) {
        stage.begin(now);
        trailGrid(stage, snakes, orbs, Math.min(1, (now-lastStep)/STEP_MS));
        stage.draw();
      } else {
        // RENDER CYBER LIGHT-CYCLE GRID
        ctx.fillStyle = '#070B12';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        ctx.strokeStyle = 'rgba(6, 182, 212, 0.08)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= CANVAS_W; x += CELL) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, CANVAS_H);
          ctx.stroke();
        }
        for (let y = 0; y <= CANVAS_H; y += CELL) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CANVAS_W, y);
          ctx.stroke();
        }

        // Energy Orbs
        for (const orb of orbs) {
          ctx.save();
          ctx.shadowColor = '#FDE047';
          ctx.shadowBlur = 14;
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(orb.x * CELL + CELL / 2, orb.y * CELL + CELL / 2, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Light trails
        for (const s of snakes) {
          if (!s.alive) continue;
          ctx.save();
          ctx.shadowColor = s.color;
          ctx.shadowBlur = 12;
          for (let k = s.body.length - 1; k >= 0; k--) {
            const seg = s.body[k];
            ctx.fillStyle = k === 0 ? '#FFFFFF' : s.color;
            ctx.beginPath();
            ctx.roundRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL - 4, CELL - 4, k === 0 ? 6 : 4);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Score Header
      ctx.fillStyle = 'rgba(7, 11, 18, 0.82)';
      ctx.fillRect(0, 0, CANVAS_W, 44);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 17px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`SNAKE CLASH · ROUND ${round}/${TOTAL_ROUNDS}`, 20, 28);

      snakes.forEach((s, idx) => {
        const rx = CANVAS_W - 20 - idx * 175;
        ctx.textAlign = 'right';
        ctx.fillStyle = s.alive ? s.color : '#64748B';
        ctx.font = '700 14px Outfit, sans-serif';
        ctx.fillText(`${s.name}: ${s.roundWins}W`, rx, 28);
      });

      if (roundPauseTimer > 0) {
        const winner = snakes.find((s) => s.alive);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 260, CANVAS_W, 110);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 34px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(winner ? `${winner.name} Survives Round ${round}!` : 'Double Crash!', CANVAS_W / 2, 326);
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
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#070B12] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block aspect-[1120/640]"
        />
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: 4-Way D-Pad · Keyboard fallback: Arrow Keys or WASD
      </p>
    </div>
  );
}
