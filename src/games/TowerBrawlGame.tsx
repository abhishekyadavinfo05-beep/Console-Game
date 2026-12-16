import { useEffect, useRef } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface TowerBrawlGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  isMain?: boolean;
}

interface Fighter {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  radius: number;
  grounded: boolean;
  jumpsLeft: number;
  stocks: number;
  damagePct: number;
  attackTimer: number;
  attackCooldown: number;
  invulnTimer: number;
  kos: number;
  lastHitBy: string | null;
  lastHitTime: number;
  respawnTimer: number;
  botThinkTimer: number;
  botTargetId: string | null;
}

interface Spark {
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
const CANVAS_H = 660;
const GRAVITY = 1520;
const PLATFORMS: Platform[] = [
  { x: 240, y: 500, w: 720, h: 32, isMain: true },
  { x: 180, y: 365, w: 230, h: 18 },
  { x: 790, y: 365, w: 230, h: 18 },
  { x: 470, y: 245, w: 260, h: 18 },
];
const BOT_NAMES = ['Brawler', 'Titan', 'Valkyrie', 'Kage'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

export function TowerBrawlGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: TowerBrawlGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const fighters: Fighter[] = [];
    const spawnXs = [360, 840, 520, 680, 290, 910, 440, 760];

    connected.forEach((p, idx) => {
      fighters.push({
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
        x: spawnXs[idx % spawnXs.length],
        y: 220,
        vx: 0,
        vy: 0,
        facing: idx % 2 === 0 ? 1 : -1,
        radius: 22,
        grounded: false,
        jumpsLeft: 2,
        stocks: 3,
        damagePct: 0,
        attackTimer: 0,
        attackCooldown: 0,
        invulnTimer: 1.4,
        kos: 0,
        lastHitBy: null,
        lastHitTime: 0,
        respawnTimer: 0,
        botThinkTimer: 0,
        botTargetId: null,
      });
    });

    if (fillBots) {
      let b = 0;
      while (fighters.length < 4 && b < BOT_NAMES.length) {
        const idx = fighters.length;
        fighters.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          x: spawnXs[idx % spawnXs.length],
          y: 220,
          vx: 0,
          vy: 0,
          facing: idx % 2 === 0 ? 1 : -1,
          radius: 22,
          grounded: false,
          jumpsLeft: 2,
          stocks: 3,
          damagePct: 0,
          attackTimer: 0,
          attackCooldown: 0,
          invulnTimer: 1.4,
          kos: 0,
          lastHitBy: null,
          lastHitTime: 0,
          respawnTimer: 0,
          botThinkTimer: 0,
          botTargetId: null,
        });
        b++;
      }
    } else if (fighters.length === 0) {
      fighters.push({
        id: 'local-kb',
        name: 'Host Knight',
        color: '#EF4444',
        isBot: false,
        x: 420,
        y: 220,
        vx: 0,
        vy: 0,
        facing: 1,
        radius: 22,
        grounded: false,
        jumpsLeft: 2,
        stocks: 3,
        damagePct: 0,
        attackTimer: 0,
        attackCooldown: 0,
        invulnTimer: 1.4,
        kos: 0,
        lastHitBy: null,
        lastHitTime: 0,
        respawnTimer: 0,
        botThinkTimer: 0,
        botTargetId: null,
      });
    }

    const keysDown = new Set<string>();
    let kbJumpQueued = false;
    let kbAttackQueued = false;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!keysDown.has(e.code)) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') kbJumpQueued = true;
        if (e.code === 'Space' || e.code === 'KeyF' || e.code === 'Enter') kbAttackQueued = true;
      }
      keysDown.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keysDown.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const sparks: Spark[] = [];
    const startTime = performance.now();
    let lastTime = startTime;
    let lastHudSync = 0;
    let screenShake = 0;
    let finished = false;
    let rafId = 0;

    const spawnHitSparks = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 340;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
          size: 3 + Math.random() * 4,
        });
      }
    };

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'tower-brawl',
      promptTitle: 'Tower Brawl · 3 Stocks',
      promptDetail: 'Move, Double-Jump & Smash rivals off the sky tower!',
    });

    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.035, (now - lastTime) / 1000);
      lastTime = now;

      const elapsedSec = (now - startTime) / 1000;
      const matchTimeLeft = Math.max(0, Math.ceil(90 - elapsedSec));
      screenShake = Math.max(0, screenShake - dt * 28);

      // Update fighters
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        if (f.stocks <= 0) continue;

        if (f.respawnTimer > 0) {
          f.respawnTimer -= dt;
          if (f.respawnTimer <= 0) {
            f.x = 460 + Math.random() * 280;
            f.y = 110;
            f.vx = 0;
            f.vy = 0;
            f.damagePct = 0;
            f.jumpsLeft = 2;
            f.invulnTimer = 1.6;
          }
          continue;
        }

        f.invulnTimer = Math.max(0, f.invulnTimer - dt);
        f.attackTimer = Math.max(0, f.attackTimer - dt);
        f.attackCooldown = Math.max(0, f.attackCooldown - dt);

        let moveX = 0;
        let wantJump = false;
        let wantAttack = false;

        if (f.isBot) {
          f.botThinkTimer -= dt;
          const enemies = fighters.filter(
            (o) => o.id !== f.id && o.stocks > 0 && o.respawnTimer <= 0
          );
          if (enemies.length > 0) {
            if (f.botThinkTimer <= 0 || !f.botTargetId) {
              f.botThinkTimer = 0.4 + Math.random() * 0.45;
              const pick = enemies[Math.floor(Math.random() * enemies.length)];
              f.botTargetId = pick.id;
            }
            const target = enemies.find((e) => e.id === f.botTargetId) ?? enemies[0];
            // Stay near center if dangerously near ledge
            if (f.x < 280) moveX = 1;
            else if (f.x > 920) moveX = -1;
            else {
              const dx = target.x - f.x;
              if (Math.abs(dx) > 42) moveX = dx > 0 ? 1 : -1;
            }
            if (f.y > 460 && f.jumpsLeft > 0) wantJump = true;
            else if (target.y < f.y - 65 && f.grounded && Math.random() < 0.05) wantJump = true;
            if (Math.hypot(target.x - f.x, target.y - f.y) < 78 && f.attackCooldown <= 0) {
              wantAttack = true;
            }
          }
        } else {
          const inp = inputsRef.current[f.id];
          if (inp) {
            if (inp.dx !== undefined) moveX = Math.abs(inp.dx) > 0.15 ? Math.sign(inp.dx) * Math.min(1, Math.abs(inp.dx)) : 0;
            if (inp.steerAngle !== undefined && Math.abs(inp.steerAngle) > 0.1) moveX = inp.steerAngle;
            if (inp.jumpPending) {
              wantJump = true;
              inp.jumpPending = false;
            }
            if (inp.attackPending || inp.boostPending || inp.firePending) {
              wantAttack = true;
              inp.attackPending = false;
              inp.boostPending = false;
              inp.firePending = false;
            }
          }
          if (i === 0) {
            if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) moveX = -1;
            if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) moveX = 1;
            if (kbJumpQueued) {
              wantJump = true;
              kbJumpQueued = false;
            }
            if (kbAttackQueued) {
              wantAttack = true;
              kbAttackQueued = false;
            }
          }
        }

        if (Math.abs(moveX) > 0.1) {
          f.facing = moveX > 0 ? 1 : -1;
        }

        // Horizontal accel
        const targetVx = moveX * 365;
        f.vx += (targetVx - f.vx) * Math.min(1, dt * (f.grounded ? 14 : 7.5));

        if (wantJump && f.jumpsLeft > 0) {
          f.vy = f.grounded ? -640 : -570;
          f.grounded = false;
          f.jumpsLeft -= 1;
          sound.dash();
          spawnHitSparks(f.x, f.y + f.radius, '#E2E8F0', 6);
        }

        if (wantAttack && f.attackCooldown <= 0) {
          f.attackTimer = 0.22;
          f.attackCooldown = 0.45;
          f.vx += f.facing * 230;
          sound.bump(0.8);

          // Check melee hit against nearby opponents
          for (const other of fighters) {
            if (other.id === f.id || other.stocks <= 0 || other.respawnTimer > 0 || other.invulnTimer > 0) continue;
            const dx = other.x - f.x;
            const dy = other.y - f.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 84 && Math.sign(dx || f.facing) === f.facing) {
              other.damagePct = Math.min(280, other.damagePct + 24);
              const knockScale = 1 + other.damagePct / 75;
              other.vx = f.facing * 390 * knockScale;
              other.vy = -310 * knockScale;
              other.grounded = false;
              other.lastHitBy = f.id;
              other.lastHitTime = now;
              screenShake = 8;
              sound.bump(1.3);
              spawnHitSparks((f.x + other.x) / 2, (f.y + other.y) / 2, f.color, 18);
              if (!other.isBot) onVibrate(other.id, [45, 25, 45]);
              if (!f.isBot) onVibrate(f.id, 30);
            }
          }
        }

        // Gravity
        f.vy += GRAVITY * dt;

        const prevBottom = f.y + f.radius;
        f.x += f.vx * dt;
        f.y += f.vy * dt;

        // One-way platform landing
        f.grounded = false;
        if (f.vy >= 0) {
          for (const plat of PLATFORMS) {
            if (
              f.x >= plat.x - 10 &&
              f.x <= plat.x + plat.w + 10 &&
              prevBottom <= plat.y + 10 &&
              f.y + f.radius >= plat.y
            ) {
              f.y = plat.y - f.radius;
              f.vy = 0;
              f.grounded = true;
              f.jumpsLeft = 2;
              break;
            }
          }
        }

        // Ring-out KO bounds
        if (f.y > CANVAS_H + 65 || f.x < -90 || f.x > CANVAS_W + 90 || f.y < -160) {
          f.stocks -= 1;
          sound.knockout();
          screenShake = 11;
          spawnHitSparks(
            Math.max(40, Math.min(CANVAS_W - 40, f.x)),
            Math.max(40, Math.min(CANVAS_H - 40, f.y)),
            f.color,
            26
          );
          if (f.lastHitBy && now - f.lastHitTime < 5500) {
            const attacker = fighters.find((a) => a.id === f.lastHitBy);
            if (attacker) attacker.kos += 1;
          }
          if (!f.isBot) onVibrate(f.id, [90, 40, 120]);
          if (f.stocks > 0) {
            f.respawnTimer = 1.1;
          }
        }
      }

      // Sparks update
      for (let s = sparks.length - 1; s >= 0; s--) {
        const sp = sparks[s];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) sparks.splice(s, 1);
      }

      // Periodic HUD sync
      if (now - lastHudSync > 420) {
        lastHudSync = now;
        for (const f of fighters) {
          if (f.isBot) continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'tower-brawl',
              eliminated: f.stocks <= 0,
              promptTitle: f.stocks > 0 ? `${f.stocks} Stocks · ${Math.round(f.damagePct)}% DMG` : 'Eliminated!',
              promptDetail: 'Move + Jump & Smash rivals off ledges',
            },
            f.id
          );
        }
      }

      // RENDER SKY CASTLE ARENA
      ctx.save();
      if (screenShake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * screenShake,
          (Math.random() - 0.5) * screenShake
        );
      }

      const skyGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      skyGrad.addColorStop(0, '#0E172A');
      skyGrad.addColorStop(0.55, '#1E293B');
      skyGrad.addColorStop(1, '#311D3F');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Distant floating monoliths & clouds
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(90, 160, 75, 420);
      ctx.fillRect(1020, 190, 90, 390);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let c = 0; c < 4; c++) {
        const cx = ((c * 340 + elapsedSec * 14) % (CANVAS_W + 240)) - 120;
        const cy = 110 + (c % 2) * 80;
        ctx.beginPath();
        ctx.roundRect(cx, cy, 180, 26, 13);
        ctx.fill();
      }

      // Platforms
      for (const plat of PLATFORMS) {
        if (plat.isMain) {
          const stone = ctx.createLinearGradient(0, plat.y, 0, plat.y + plat.h + 40);
          stone.addColorStop(0, '#475569');
          stone.addColorStop(1, '#1E293B');
          ctx.fillStyle = stone;
          ctx.beginPath();
          ctx.roundRect(plat.x, plat.y, plat.w, plat.h + 18, 10);
          ctx.fill();

          ctx.fillStyle = '#10B981';
          ctx.beginPath();
          ctx.roundRect(plat.x, plat.y, plat.w, 8, [8, 8, 0, 0]);
          ctx.fill();
        } else {
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.roundRect(plat.x, plat.y, plat.w, plat.h, 8);
          ctx.fill();
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(plat.x + 4, plat.y, plat.w - 8, 4);
        }
      }

      // Sparks
      for (const sp of sparks) {
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Fighters
      for (const f of fighters) {
        if (f.stocks <= 0 || f.respawnTimer > 0) continue;
        if (f.invulnTimer > 0 && Math.floor(now / 80) % 2 === 0) continue;

        ctx.save();
        ctx.translate(f.x, f.y);

        // Melee smash arc
        if (f.attackTimer > 0) {
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 7;
          ctx.beginPath();
          const startA = f.facing === 1 ? -0.9 : Math.PI - 0.9;
          const endA = f.facing === 1 ? 0.9 : Math.PI + 0.9;
          ctx.arc(f.facing * 12, 0, 46, startA, endA);
          ctx.stroke();
        }

        // Body
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Visor / eyes showing facing
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(f.facing * 4 - 9, -8, 18, 9, 4);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(f.facing * 7, -3.5, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Nameplate above head
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 13px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(f.name, 0, -f.radius - 10);
        ctx.restore();
      }

      ctx.restore();

      // HUD Top Banner + Bottom Fighter Cards
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(0, 0, CANVAS_W, 50);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 19px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('TOWER BRAWL · SKY CASTLE', 24, 32);

      ctx.textAlign = 'right';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText(`${matchTimeLeft}s`, CANVAS_W - 24, 32);

      const cardW = 210;
      const gap = 18;
      const totalCardsW = fighters.length * cardW + (fighters.length - 1) * gap;
      const startCardsX = (CANVAS_W - totalCardsW) / 2;

      fighters.forEach((f, idx) => {
        const cx = startCardsX + idx * (cardW + gap);
        const cy = CANVAS_H - 82;
        ctx.fillStyle = f.stocks > 0 ? 'rgba(15, 23, 42, 0.9)' : 'rgba(15, 23, 42, 0.45)';
        ctx.strokeStyle = f.stocks > 0 ? f.color : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, 66, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 14px Outfit, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(f.name, cx + 14, cy + 24);

        ctx.fillStyle = f.damagePct > 100 ? '#EF4444' : '#F8FAFC';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(f.stocks > 0 ? `${Math.round(f.damagePct)}%` : 'KO', cx + cardW - 14, cy + 26);

        // Stock pips
        for (let s = 0; s < 3; s++) {
          ctx.fillStyle = s < f.stocks ? f.color : 'rgba(255,255,255,0.15)';
          ctx.beginPath();
          ctx.arc(cx + 22 + s * 18, cy + 47, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 12px Outfit, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${f.kos} KOs`, cx + cardW - 14, cy + 51);
      });

      const aliveCount = fighters.filter((f) => f.stocks > 0).length;
      if ((fighters.length > 1 && aliveCount <= 1) || (fighters.length === 1 && aliveCount === 0) || matchTimeLeft <= 0) {
        finished = true;
        sound.victory();
        const sorted = [...fighters].sort((a, b) => {
          if (b.stocks !== a.stocks) return b.stocks - a.stocks;
          if (b.kos !== a.kos) return b.kos - a.kos;
          return a.damagePct - b.damagePct;
        });
        onGameOver(
          sorted.map((f) => ({
            id: f.id,
            name: f.name,
            color: f.color,
            isBot: f.isBot,
            points: f.stocks * 250 + f.kos * 180,
            detail: `${f.stocks} Stocks · ${f.kos} KOs`,
          }))
        );
        return;
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0E172A] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block aspect-[1200/660]"
        />
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: Stick to move + JUMP & SMASH · Keyboard fallback: A/D or Arrows, W/Up jump, Space smash
      </p>
    </div>
  );
}
