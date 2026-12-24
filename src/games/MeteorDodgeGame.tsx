import { stageFor } from '../shared/arena/stage';
import { gems, barrage, traces, rails } from '../shared/arena/arcade';
import { character } from '../shared/arena/characters';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface MeteorDodgeGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Runner {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  alive: boolean;
  jumpTimer: number;
  jumpCooldown: number;
  score: number;
  cores: number;
  survivedSec: number;
}

interface Meteor {
  tx: number;
  ty: number;
  radius: number;
  delay: number;
  maxDelay: number;
  impacted: boolean;
}

interface Core {
  x: number;
  y: number;
  spin: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  color: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const CANVAS_W = 1200;
const CANVAS_H = 680;
const MATCH_SECONDS = 55;
const DECK_PAD = 64;

export function MeteorDodgeGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: MeteorDodgeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [scoreboard, setScoreboard] = useState<
    Array<{ id: string; name: string; color: string; score: number; cores: number; alive: boolean }>
  >([]);

  const keyboardRef = useRef({ up: false, down: false, left: false, right: false, jump: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ') keyboardRef.current.jump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ') keyboardRef.current.jump = false;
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
      activeHumans.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
      }));

    if (list.length === 0) {
      list.push({
        id: 'local_p1',
        name: 'Keyboard Runner',
        color: '#FF5A36',
        isBot: false,
      });
    }

    if (fillBots) {
      const botNames = ['Flare (Bot)', 'Cinder (Bot)', 'Comet (Bot)'];
      const botColors = ['#94A3B8', '#38BDF8', '#A78BFA'];
      let bIdx = 0;
      while (list.length < 4) {
        list.push({
          id: `bot_${bIdx}`,
          name: botNames[bIdx % botNames.length],
          color: botColors[bIdx % botColors.length],
          isBot: true,
        });
        bIdx++;
      }
    }

    const runners: Runner[] = list.map((p, idx) => {
      const angle = (idx / list.length) * Math.PI * 2;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: p.isBot,
        x: CANVAS_W / 2 + Math.cos(angle) * 140,
        y: CANVAS_H / 2 + Math.sin(angle) * 110,
        vx: 0,
        vy: 0,
        angle: 0,
        alive: true,
        jumpTimer: 0,
        jumpCooldown: 0,
        score: 0,
        cores: 0,
        survivedSec: 0,
      };
    });

    // Pre-render fractured volcanic basalt ground over molten magma
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = CANVAS_W;
    bgCanvas.height = CANVAS_H;
    const bCtx = bgCanvas.getContext('2d');
    if (bCtx) {
      bCtx.fillStyle = '#180B08';
      bCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Glowing magma fissures under deck
      const magmaGlow = bCtx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 120, CANVAS_W / 2, CANVAS_H / 2, 680);
      magmaGlow.addColorStop(0, 'rgba(234, 88, 12, 0.22)');
      magmaGlow.addColorStop(1, 'rgba(239, 68, 68, 0.5)');
      bCtx.fillStyle = magmaGlow;
      bCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Basalt platform
      const platGrad = bCtx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 40, CANVAS_W / 2, CANVAS_H / 2, 580);
      platGrad.addColorStop(0, '#27272A');
      platGrad.addColorStop(1, '#18181B');
      bCtx.fillStyle = platGrad;
      bCtx.beginPath();
      bCtx.roundRect(DECK_PAD, DECK_PAD, CANVAS_W - DECK_PAD * 2, CANVAS_H - DECK_PAD * 2, 28);
      bCtx.fill();

      // Cracked volcanic veins
      bCtx.strokeStyle = 'rgba(249, 115, 22, 0.26)';
      bCtx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        let cx = DECK_PAD + 60 + Math.random() * (CANVAS_W - DECK_PAD * 2 - 120);
        let cy = DECK_PAD + 60 + Math.random() * (CANVAS_H - DECK_PAD * 2 - 120);
        bCtx.beginPath();
        bCtx.moveTo(cx, cy);
        for (let seg = 0; seg < 4; seg++) {
          cx += (Math.random() - 0.5) * 90;
          cy += (Math.random() - 0.5) * 70;
          bCtx.lineTo(cx, cy);
        }
        bCtx.stroke();
      }

      bCtx.strokeStyle = '#F97316';
      bCtx.lineWidth = 4;
      bCtx.beginPath();
      bCtx.roundRect(DECK_PAD, DECK_PAD, CANVAS_W - DECK_PAD * 2, CANVAS_H - DECK_PAD * 2, 28);
      bCtx.stroke();
    }

    const meteors: Meteor[] = [];
    const cores: Core[] = [];
    const rings: ShockRing[] = [];
    const particles: Particle[] = [];
    const craters: Array<{ x: number; y: number; r: number }> = [];

    const spawnCore = () => {
      cores.push({
        x: DECK_PAD + 60 + Math.random() * (CANVAS_W - DECK_PAD * 2 - 120),
        y: DECK_PAD + 60 + Math.random() * (CANVAS_H - DECK_PAD * 2 - 120),
        spin: Math.random() * Math.PI * 2,
      });
    };
    spawnCore();
    spawnCore();
    spawnCore();

    let remaining = MATCH_SECONDS;
    let meteorSpawnAccum = 0;
    let hudTimer = 0;
    let elapsed = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    sound.go();

    const finishMatch = () => {
      sound.victory();
      const standings: GameStanding[] = [...runners]
        .sort((a, b) => b.score - a.score)
        .map((r) => ({
          id: r.id,
          name: r.name,
          color: r.color,
          isBot: r.isBot,
          points: Math.round(r.score),
          detail: `${r.cores} Cores · ${Math.round(r.survivedSec)}s Survived`,
        }));
      onGameOver(standings);
    };

    const stage = stageFor(canvasRef.current, 'warm');
    if (stage) {
      stage.floor(bgCanvas);
      rails(stage, DECK_PAD);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      elapsed += dt;
      remaining -= dt;

      // Spawn meteors with escalating pace
      const spawnInterval = Math.max(0.26, 0.72 - elapsed * 0.0085);
      meteorSpawnAccum += dt;
      if (meteorSpawnAccum >= spawnInterval) {
        meteorSpawnAccum = 0;
        const maxD = Math.max(0.75, 1.2 - elapsed * 0.006);
        meteors.push({
          tx: DECK_PAD + 45 + Math.random() * (CANVAS_W - DECK_PAD * 2 - 90),
          ty: DECK_PAD + 45 + Math.random() * (CANVAS_H - DECK_PAD * 2 - 90),
          radius: 44 + Math.random() * 24,
          delay: maxD,
          maxDelay: maxD,
          impacted: false,
        });
      }

      while (cores.length < 4) spawnCore();

      // Update Runners
      let aliveCount = 0;
      for (let i = 0; i < runners.length; i++) {
        const r = runners[i];
        if (!r.alive) continue;
        aliveCount++;
        r.survivedSec += dt;
        r.score += dt * 4;

        if (r.jumpTimer > 0) r.jumpTimer = Math.max(0, r.jumpTimer - dt);
        if (r.jumpCooldown > 0) r.jumpCooldown = Math.max(0, r.jumpCooldown - dt);

        let moveX = 0;
        let moveY = 0;
        let wantJump = false;

        if (r.isBot) {
          // Bot avoids active meteor target circles and seeks nearest energy core
          let evadeX = 0;
          let evadeY = 0;
          for (const m of meteors) {
            const d = Math.hypot(r.x - m.tx, r.y - m.ty);
            if (d < m.radius + 55) {
              const push = (m.radius + 55 - d) / (m.radius + 55);
              evadeX += ((r.x - m.tx) / Math.max(1, d)) * push * 2.5;
              evadeY += ((r.y - m.ty) / Math.max(1, d)) * push * 2.5;
              if (m.delay < 0.25 && d < m.radius && r.jumpCooldown <= 0) {
                wantJump = true;
              }
            }
          }
          if (Math.hypot(evadeX, evadeY) > 0.25) {
            moveX = evadeX;
            moveY = evadeY;
          } else if (cores.length > 0) {
            let bestCore = cores[0];
            let bestD = Infinity;
            for (const c of cores) {
              const d = Math.hypot(c.x - r.x, c.y - r.y);
              if (d < bestD) {
                bestD = d;
                bestCore = c;
              }
            }
            const a = Math.atan2(bestCore.y - r.y, bestCore.x - r.x);
            moveX = Math.cos(a) * 0.85;
            moveY = Math.sin(a) * 0.85;
          }
        } else {
          const input = inputsRef.current[r.id];
          if (input && input.kind === 'analog') {
            moveX = input.dx ?? 0;
            moveY = input.dy ?? 0;
          }
          if (input?.jumpPending) {
            wantJump = true;
            input.jumpPending = false;
          }
          if (input && input.kind === 'button' && input.button === 'JUMP' && input.pressed) {
            wantJump = true;
            input.pressed = false;
          }
          if (i === 0) {
            const kb = keyboardRef.current;
            const kx = (kb.right ? 1 : 0) - (kb.left ? 1 : 0);
            const ky = (kb.down ? 1 : 0) - (kb.up ? 1 : 0);
            if (kx !== 0 || ky !== 0) {
              const len = Math.hypot(kx, ky);
              moveX = kx / len;
              moveY = ky / len;
            }
            if (kb.jump) {
              wantJump = true;
              kb.jump = false;
            }
          }
        }

        if (wantJump && r.jumpCooldown <= 0) {
          r.jumpTimer = 0.45;
          r.jumpCooldown = 2.0;
          sound.dash();
          rings.push({ x: r.x, y: r.y, r: 10, maxR: 46, life: 1, color: '#38BDF8' });
          if (!r.isBot) onVibrate(r.id, 30);
        }

        const mag = Math.hypot(moveX, moveY);
        const speed = r.jumpTimer > 0 ? 410 : 280;
        if (mag > 0.08) {
          const nx = moveX / Math.max(1, mag);
          const ny = moveY / Math.max(1, mag);
          r.vx = nx * speed;
          r.vy = ny * speed;
          r.angle = Math.atan2(ny, nx);
        } else {
          r.vx *= 0.8;
          r.vy *= 0.8;
        }

        r.x = Math.max(DECK_PAD + 20, Math.min(CANVAS_W - DECK_PAD - 20, r.x + r.vx * dt));
        r.y = Math.max(DECK_PAD + 20, Math.min(CANVAS_H - DECK_PAD - 20, r.y + r.vy * dt));

        // Collect golden energy cores
        for (let c = cores.length - 1; c >= 0; c--) {
          if (Math.hypot(r.x - cores[c].x, r.y - cores[c].y) < 30) {
            r.score += 25;
            r.cores += 1;
            sound.success();
            if (!r.isBot) onVibrate(r.id, 35);
            cores.splice(c, 1);
          }
        }
      }

      for (const c of cores) c.spin += dt * 3;

      // Update Meteors
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.delay -= dt;
        if (m.delay <= 0) {
          // Impact!
          sound.bump(1.3);
          rings.push({ x: m.tx, y: m.ty, r: 10, maxR: m.radius + 16, life: 1, color: '#F97316' });
          craters.push({ x: m.tx, y: m.ty, r: m.radius * 0.55 });
          if (craters.length > 25) craters.shift();

          for (let p = 0; p < 18; p++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 80 + Math.random() * 220;
            particles.push({
              x: m.tx,
              y: m.ty,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              life: 0.35 + Math.random() * 0.3,
              maxLife: 0.65,
              color: p % 2 === 0 ? '#F97316' : '#FBBF24',
              size: 3 + Math.random() * 4,
            });
          }

          for (const r of runners) {
            if (!r.alive || r.jumpTimer > 0) continue;
            if (Math.hypot(r.x - m.tx, r.y - m.ty) < m.radius) {
              r.alive = false;
              sound.knockout();
              if (!r.isBot) onVibrate(r.id, [140, 40, 140]);
            }
          }

          meteors.splice(i, 1);
        }
      }

      if (remaining <= 0 || aliveCount === 0) {
        finishMatch();
        return;
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.life -= dt * 3;
        rg.r += (rg.maxR - rg.r) * dt * 11;
        if (rg.life <= 0) rings.splice(i, 1);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.92;
        pt.vy *= 0.92;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      hudTimer += dt;
      if (hudTimer >= 0.18) {
        hudTimer = 0;
        setTimeLeft(Math.max(0, Math.ceil(remaining)));
        setScoreboard(
          [...runners]
            .sort((a, b) => b.score - a.score)
            .map((r) => ({
              id: r.id,
              name: r.name,
              color: r.color,
              score: Math.round(r.score),
              cores: r.cores,
              alive: r.alive,
            }))
        );
        for (const r of runners) {
          if (r.isBot || r.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'meteor-dodge',
              eliminated: !r.alive,
              cooldownPct: r.jumpCooldown / 2.0,
              roundScore: Math.round(r.score),
              promptTitle: r.alive ? `${Math.round(r.score)} pts · ${r.cores} Cores` : 'Hit by Meteor!',
              promptDetail: r.alive ? `${Math.ceil(remaining)}s remaining` : 'Spectating survivors',
            },
            r.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        gems(stage, cores, 0xffae18);
        barrage(stage, meteors, craters);
        traces(stage, rings);
        runners.forEach((r,i) => {
          if (r.alive) character(stage, r, i, 'pilot', 0, Math.sin(r.jumpTimer / .45 * Math.PI)*68, .82);
        });
        stage.particles(particles);
        stage.draw();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(bgCanvas, 0, 0);

          // Scorch craters
          for (const cr of craters) {
            const g = ctx.createRadialGradient(cr.x, cr.y, 2, cr.x, cr.y, cr.r);
            g.addColorStop(0, 'rgba(0,0,0,0.6)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2);
            ctx.fill();
          }

          // Golden Energy Cores
          for (const c of cores) {
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.rotate(c.spin);
            const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
            glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
            glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FBBF24';
            ctx.beginPath();
            ctx.moveTo(0, -12);
            ctx.lineTo(10, 0);
            ctx.lineTo(0, 12);
            ctx.lineTo(-10, 0);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#FEF3C7';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }

          // Meteor Target Warnings + Incoming Meteor Fireballs
          for (const m of meteors) {
            const progress = 1 - m.delay / m.maxDelay;
            ctx.save();
            ctx.fillStyle = `rgba(239, 68, 68, ${0.12 + progress * 0.25})`;
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(m.tx, m.ty, m.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(m.tx, m.ty, m.radius * progress, 0, Math.PI * 2);
            ctx.strokeStyle = '#FBBF24';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Falling meteor streak from upper right
            const distSky = (1 - progress) * 420;
            const mx = m.tx + distSky * 0.45;
            const my = m.ty - distSky;

            const tailGrad = ctx.createLinearGradient(mx, my, mx + 35, my - 75);
            tailGrad.addColorStop(0, '#F97316');
            tailGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
            ctx.strokeStyle = tailGrad;
            ctx.lineWidth = 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + 35, my - 75);
            ctx.stroke();

            ctx.fillStyle = '#FDBA74';
            ctx.beginPath();
            ctx.arc(mx, my, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Shock Rings
          for (const rg of rings) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, rg.life * 0.75);
            ctx.strokeStyle = rg.color;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Jetpack Runners
          for (const r of runners) {
            if (!r.alive) continue;
            const scale = r.jumpTimer > 0 ? 1.28 : 1;
            ctx.save();
            ctx.translate(r.x, r.y);
            ctx.scale(scale, scale);

            // Ground shadow
            ctx.fillStyle = r.jumpTimer > 0 ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.5)';
            ctx.beginPath();
            ctx.arc(0, r.jumpTimer > 0 ? 14 : 6, 16, 0, Math.PI * 2);
            ctx.fill();

            if (r.jumpTimer > 0) {
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(0, 0, 22, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.save();
            ctx.rotate(r.angle);
            // Jetpack twin nozzles
            ctx.fillStyle = '#F97316';
            ctx.fillRect(-17, -8, 6, 5);
            ctx.fillRect(-17, 3, 6, 5);

            // Suit body
            ctx.fillStyle = r.color;
            ctx.beginPath();
            ctx.arc(0, 0, 16, 0, Math.PI * 2);
            ctx.fill();

            // Helmet visor
            ctx.fillStyle = '#E0F2FE';
            ctx.beginPath();
            ctx.arc(6, 0, 8, -0.9, 0.9);
            ctx.fill();
            ctx.restore();

            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(r.name, 0, -24);
            ctx.restore();
          }

          for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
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
      <div className="relative flex-1 bg-[#180B08] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-full object-contain max-h-[72vh]"
        />
      </div>

      <aside className="w-full lg:w-72 shrink-0 bg-[#161B22] rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-3 mb-4">
            <h3 className="font-display text-lg font-bold text-white">Meteor Dodge</h3>
            <span className="font-mono text-sm font-bold text-amber-400 tabular-nums">
              {timeLeft}s
            </span>
          </div>
          <div className="space-y-2.5">
            {scoreboard.map((row) => (
              <div
                key={row.id}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${
                  row.alive
                    ? 'bg-[#1F2630] border-white/10'
                    : 'bg-[#13171D] border-white/5 opacity-55'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="text-sm font-medium text-white truncate">{row.name}</span>
                </div>
                <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0 ml-2">
                  {row.score} pts
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1.5">
          <p className="font-medium text-slate-300">Controls</p>
          <p>Phone: Left thumbstick to run, Phase Jump button to dodge blasts.</p>
          <p>Keyboard fallback: WASD / Arrows + Space.</p>
        </div>
      </aside>
    </div>
  );
}
