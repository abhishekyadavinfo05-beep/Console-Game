import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface SmashVolleyGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Athlete {
  id: string;
  name: string;
  color: string;
  team: 'LEFT' | 'RIGHT';
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  hits: number;
}

const CANVAS_W = 1200;
const CANVAS_H = 680;
const FLOOR_Y = 595;
const NET_X = CANVAS_W / 2;
const NET_TOP = 420;
const WIN_POINTS = 7;

export function SmashVolleyGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: SmashVolleyGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scores, setScores] = useState({ left: 0, right: 0, banner: 'Serve!' });
  const keyboardRef = useRef({ left: false, right: false, jump: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.jump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.jump = false;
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
      list.push({ id: 'local_p1', name: 'Spike P1', color: '#FF5A36', isBot: false });
    }
    if (fillBots) {
      const botNames = ['Nova (Bot)', 'Bolt (Bot)', 'Rex (Bot)'];
      let idx = 0;
      while (list.length < 4) {
        list.push({ id: `bot_${idx}`, name: botNames[idx % botNames.length], color: idx % 2 === 0 ? '#3B82F6' : '#F59E0B', isBot: true });
        idx++;
      }
    }

    const athletes: Athlete[] = list.map((p, idx) => {
      const team: 'LEFT' | 'RIGHT' = idx % 2 === 0 ? 'LEFT' : 'RIGHT';
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        team,
        isBot: p.isBot,
        x: team === 'LEFT' ? 280 : 920,
        y: FLOOR_Y - 24,
        vx: 0,
        vy: 0,
        onGround: true,
        hits: 0,
      };
    });

    const ball = { x: 300, y: 210, vx: 120, vy: 0, r: 20 };
    let leftScore = 0;
    let rightScore = 0;
    let servePause = 1.0;
    let bannerText = 'Serve!';
    let hudTimer = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    const resetServe = (side: 'LEFT' | 'RIGHT') => {
      ball.x = side === 'LEFT' ? 300 : 900;
      ball.y = 190;
      ball.vx = side === 'LEFT' ? 90 : -90;
      ball.vy = 0;
      servePause = 1.0;
    };

    sound.go();

    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (servePause > 0) {
        servePause -= dt;
        if (servePause <= 0) bannerText = '';
      } else {
        for (let i = 0; i < athletes.length; i++) {
          const a = athletes[i];
          let moveX = 0;
          let wantJump = false;

          if (a.isBot) {
            const onMySide = a.team === 'LEFT' ? ball.x < NET_X + 20 : ball.x > NET_X - 20;
            const homeX = a.team === 'LEFT' ? 300 : 900;
            const targetX = onMySide ? ball.x : homeX;
            moveX = Math.max(-1, Math.min(1, (targetX - a.x) * 0.025));
            if (onMySide && Math.abs(ball.x - a.x) < 70 && ball.y > 320 && ball.y < 520 && a.onGround) {
              wantJump = true;
            }
          } else {
            const input = inputsRef.current[a.id];
            if (input && input.kind === 'analog') moveX = input.dx ?? 0;
            if (input?.jumpPending) {
              wantJump = true;
              input.jumpPending = false;
            }
            if (i === 0) {
              const kb = keyboardRef.current;
              moveX = (kb.right ? 1 : 0) - (kb.left ? 1 : 0);
              if (kb.jump) {
                wantJump = true;
                kb.jump = false;
              }
            }
          }

          a.vx = moveX * 360;
          if (wantJump && a.onGround) {
            a.vy = -590;
            a.onGround = false;
            sound.dash();
          }

          a.vy += 1280 * dt;
          a.x += a.vx * dt;
          a.y += a.vy * dt;

          const minX = a.team === 'LEFT' ? 40 : NET_X + 34;
          const maxX = a.team === 'LEFT' ? NET_X - 34 : CANVAS_W - 40;
          a.x = Math.max(minX, Math.min(maxX, a.x));

          if (a.y >= FLOOR_Y - 24) {
            a.y = FLOOR_Y - 24;
            a.vy = 0;
            a.onGround = true;
          }

          // Ball collision
          const dx = ball.x - a.x;
          const dy = ball.y - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 46 && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            ball.x = a.x + nx * 47;
            ball.y = a.y + ny * 47;
            const spikeBoost = !a.onGround ? 1.25 : 1;
            ball.vx = nx * 460 * spikeBoost + a.vx * 0.45;
            ball.vy = Math.min(-340, ny * 540 * spikeBoost);
            a.hits += 1;
            sound.bump(spikeBoost);
            if (!a.isBot) onVibrate(a.id, 30);
          }
        }

        // Ball gravity & bounds
        ball.vy += 860 * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        if (ball.x < ball.r) {
          ball.x = ball.r;
          ball.vx = Math.abs(ball.vx) * 0.9;
        } else if (ball.x > CANVAS_W - ball.r) {
          ball.x = CANVAS_W - ball.r;
          ball.vx = -Math.abs(ball.vx) * 0.9;
        }
        if (ball.y < ball.r) {
          ball.y = ball.r;
          ball.vy = Math.abs(ball.vy) * 0.85;
        }

        // Net collision
        if (Math.abs(ball.x - NET_X) < ball.r + 6 && ball.y > NET_TOP - ball.r) {
          if (ball.y < NET_TOP + 12) {
            ball.y = NET_TOP - ball.r;
            ball.vy = -Math.abs(ball.vy) * 0.8;
          } else {
            ball.vx = ball.x < NET_X ? -Math.abs(ball.vx) : Math.abs(ball.vx);
            ball.x = ball.x < NET_X ? NET_X - ball.r - 6 : NET_X + ball.r + 6;
          }
          sound.tick();
        }

        // Floor point scored
        if (ball.y >= FLOOR_Y - ball.r) {
          if (ball.x < NET_X) {
            rightScore += 1;
            bannerText = 'Point Cobalt!';
            resetServe('RIGHT');
          } else {
            leftScore += 1;
            bannerText = 'Point Coral!';
            resetServe('LEFT');
          }
          sound.success();
          if (leftScore >= WIN_POINTS || rightScore >= WIN_POINTS) {
            sound.victory();
            const winTeam = leftScore >= WIN_POINTS ? 'LEFT' : 'RIGHT';
            onGameOver(
              [...athletes]
                .sort((a, b) => (a.team === winTeam ? -1 : 1))
                .map((a) => ({
                  id: a.id,
                  name: a.name,
                  color: a.color,
                  isBot: a.isBot,
                  points: (a.team === winTeam ? 100 : 40) + a.hits * 5,
                  detail: `${a.team === 'LEFT' ? 'Coral' : 'Cobalt'} Team · ${a.hits} Hits`,
                }))
            );
            return;
          }
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.16) {
        hudTimer = 0;
        setScores({ left: leftScore, right: rightScore, banner: bannerText });
        for (const a of athletes) {
          if (a.isBot || a.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'smash-volley',
              promptTitle: `${a.team === 'LEFT' ? 'Coral' : 'Cobalt'} · ${leftScore} - ${rightScore}`,
              promptDetail: `First to ${WIN_POINTS} wins`,
            },
            a.id
          );
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bgGrad.addColorStop(0, '#090D16');
        bgGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Court floor
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, FLOOR_Y, CANVAS_W, CANVAS_H - FLOOR_Y);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, FLOOR_Y);
        ctx.lineTo(CANVAS_W, FLOOR_Y);
        ctx.stroke();

        // Holographic Net
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(NET_X, NET_TOP);
        ctx.lineTo(NET_X, FLOOR_Y);
        ctx.stroke();

        // Athletes
        for (const a of athletes) {
          ctx.save();
          ctx.translate(a.x, a.y);
          ctx.fillStyle = a.team === 'LEFT' ? '#FF5A36' : '#3B82F6';
          ctx.beginPath();
          ctx.arc(0, 0, 26, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = a.color;
          ctx.beginPath();
          ctx.arc(0, -6, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(a.name, 0, -28);
          ctx.restore();
        }

        // Electric Energy Ball
        ctx.save();
        ctx.translate(ball.x, ball.y);
        const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 30);
        glow.addColorStop(0, 'rgba(251, 191, 36, 0.7)');
        glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FEF3C7';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="flex flex-col gap-4 w-full">
      <div className="bg-[#161B22] border border-white/10 rounded-xl px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-[#FF5A36]" />
          <span className="font-display font-bold text-white">Coral Team</span>
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{scores.left}</span>
        </div>
        <span className="text-xs font-medium text-slate-400">First to {WIN_POINTS}</span>
        <div className="flex items-center gap-3">
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{scores.right}</span>
          <span className="font-display font-bold text-white">Cobalt Team</span>
          <span className="w-3 h-3 rounded-full bg-[#3B82F6]" />
        </div>
      </div>

      <div className="relative bg-[#090D16] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-full object-contain max-h-[68vh]" />
        {scores.banner && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="px-8 py-4 rounded-2xl bg-[#0E1117]/92 border border-white/15 shadow-2xl">
              <p className="font-display text-3xl font-bold text-white">{scores.banner}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
