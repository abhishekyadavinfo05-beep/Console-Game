import { stageFor } from '../shared/arena/stage';
import { bunkers, combat, traces } from '../shared/arena/arcade';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface SkyStrikeGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Tank {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  fireCooldown: number;
  recoil: number;
  tripleTimer: number;
  kills: number;
  deaths: number;
  score: number;
  botTurn: number;
  botThink: number;
}

interface Shell {
  ownerId: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounces: number;
  life: number;
}

interface Crate {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  alive: boolean;
}

interface PowerUp {
  x: number;
  y: number;
  kind: 'TRIPLE' | 'SHIELD' | 'HEAL';
  life: number;
}

interface Explosion {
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
const MATCH_SECONDS = 75;

const WALLS = [
  { x: 260, y: 170, w: 60, h: 170 },
  { x: 880, y: 170, w: 60, h: 170 },
  { x: 260, y: 380, w: 60, h: 130 },
  { x: 880, y: 380, w: 60, h: 130 },
  { x: 520, y: 295, w: 160, h: 90 },
];

const SPAWNS = [
  { x: 110, y: 110, angle: 0.4 },
  { x: 1090, y: 110, angle: Math.PI - 0.4 },
  { x: 110, y: 570, angle: -0.4 },
  { x: 1090, y: 570, angle: -Math.PI + 0.4 },
  { x: 600, y: 95, angle: Math.PI / 2 },
  { x: 600, y: 585, angle: -Math.PI / 2 },
  { x: 110, y: 340, angle: 0 },
  { x: 1090, y: 340, angle: Math.PI },
];

function circleRectCollide(cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function SkyStrikeGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: SkyStrikeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [scoreboard, setScoreboard] = useState<
    Array<{ id: string; name: string; color: string; score: number; kills: number; alive: boolean }>
  >([]);

  const keyboardRef = useRef({ up: false, down: false, left: false, right: false, fire: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ') keyboardRef.current.fire = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ') keyboardRef.current.fire = false;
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
        name: 'Keyboard Tank',
        color: '#FF5A36',
        isBot: false,
      });
    }

    if (fillBots) {
      const botNames = ['Panzer (Bot)', 'Ironclad (Bot)', 'Valkyrie (Bot)'];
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

    const tanks: Tank[] = list.map((p, idx) => {
      const sp = SPAWNS[idx % SPAWNS.length];
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: p.isBot,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        vx: 0,
        vy: 0,
        hp: 3,
        maxHp: 3,
        alive: true,
        respawnTimer: 0,
        invulnTimer: 1.5,
        fireCooldown: 0,
        recoil: 0,
        tripleTimer: 0,
        kills: 0,
        deaths: 0,
        score: 0,
        botTurn: 0,
        botThink: 0,
      };
    });

    const crates: Crate[] = [
      { x: 420, y: 120, w: 38, h: 38, hp: 2, alive: true },
      { x: 742, y: 120, w: 38, h: 38, hp: 2, alive: true },
      { x: 420, y: 522, w: 38, h: 38, hp: 2, alive: true },
      { x: 742, y: 522, w: 38, h: 38, hp: 2, alive: true },
      { x: 581, y: 155, w: 38, h: 38, hp: 2, alive: true },
      { x: 581, y: 487, w: 38, h: 38, hp: 2, alive: true },
      { x: 165, y: 320, w: 38, h: 38, hp: 2, alive: true },
      { x: 997, y: 320, w: 38, h: 38, hp: 2, alive: true },
    ];

    // Pre-render desert industrial arena terrain
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = CANVAS_W;
    bgCanvas.height = CANVAS_H;
    const bCtx = bgCanvas.getContext('2d');
    if (bCtx) {
      const sandGrad = bCtx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 60, CANVAS_W / 2, CANVAS_H / 2, 740);
      sandGrad.addColorStop(0, '#3D352B');
      sandGrad.addColorStop(1, '#26211B');
      bCtx.fillStyle = sandGrad;
      bCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle sand speckles & industrial plates
      for (let i = 0; i < 1600; i++) {
        bCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
        bCtx.fillRect(Math.random() * CANVAS_W, Math.random() * CANVAS_H, 2, 2);
      }

      // Steel floor grates
      for (const gx of [150, 560, 970]) {
        bCtx.fillStyle = '#1E242B';
        bCtx.fillRect(gx, 300, 80, 80);
        bCtx.strokeStyle = '#334155';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(gx, 300, 80, 80);
        for (let line = 12; line < 80; line += 14) {
          bCtx.beginPath();
          bCtx.moveTo(gx + line, 304);
          bCtx.lineTo(gx + line, 376);
          bCtx.stroke();
        }
      }

      // Concrete bunker walls with 3D bevels
      for (const w of WALLS) {
        bCtx.fillStyle = 'rgba(0,0,0,0.45)';
        bCtx.fillRect(w.x + 6, w.y + 8, w.w, w.h);

        const wallGrad = bCtx.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
        wallGrad.addColorStop(0, '#64748B');
        wallGrad.addColorStop(1, '#334155');
        bCtx.fillStyle = wallGrad;
        bCtx.fillRect(w.x, w.y, w.w, w.h);

        bCtx.strokeStyle = '#94A3B8';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(w.x + 2, w.y + 2, w.w - 4, w.h - 4);
      }

      // Outer perimeter border
      bCtx.strokeStyle = '#475569';
      bCtx.lineWidth = 14;
      bCtx.strokeRect(7, 7, CANVAS_W - 14, CANVAS_H - 14);
    }

    const shells: Shell[] = [];
    const powerUps: PowerUp[] = [];
    const explosions: Explosion[] = [];
    const particles: Particle[] = [];
    const treads: Array<{ x: number; y: number; angle: number; alpha: number }> = [];

    let remaining = MATCH_SECONDS;
    let hudTimer = 0;
    let treadTimer = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    sound.go();

    const spawnExplosion = (x: number, y: number, color: string, maxR: number, count: number) => {
      explosions.push({ x, y, r: 8, maxR, life: 1, color });
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 240;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.3 + Math.random() * 0.35,
          maxLife: 0.65,
          color: i % 2 === 0 ? color : '#FBBF24',
          size: 2.5 + Math.random() * 4,
        });
      }
    };

    const fireShell = (tank: Tank) => {
      tank.fireCooldown = 0.42;
      tank.recoil = 6;
      const angles =
        tank.tripleTimer > 0
          ? [tank.angle - 0.16, tank.angle, tank.angle + 0.16]
          : [tank.angle];
      for (const a of angles) {
        shells.push({
          ownerId: tank.id,
          color: tank.color,
          x: tank.x + Math.cos(a) * 28,
          y: tank.y + Math.sin(a) * 28,
          vx: Math.cos(a) * 560,
          vy: Math.sin(a) * 560,
          bounces: 1,
          life: 2.2,
        });
      }
      sound.dash();
      if (!tank.isBot) onVibrate(tank.id, 25);
    };

    const stage = stageFor(canvasRef.current, 'warm');
    if (stage) {
      stage.floor(bgCanvas);
      bunkers(stage, WALLS);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      remaining -= dt;
      if (remaining <= 0) {
        sound.victory();
        const standings: GameStanding[] = [...tanks]
          .sort((a, b) => b.score - a.score)
          .map((t) => ({
            id: t.id,
            name: t.name,
            color: t.color,
            isBot: t.isBot,
            points: t.score,
            detail: `${t.kills} KOs · ${t.deaths} Deaths`,
          }));
        onGameOver(standings);
        return;
      }

      treadTimer += dt;

      for (let i = 0; i < tanks.length; i++) {
        const tank = tanks[i];
        if (!tank.alive) {
          tank.respawnTimer -= dt;
          if (tank.respawnTimer <= 0) {
            const sp = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
            tank.x = sp.x;
            tank.y = sp.y;
            tank.angle = sp.angle;
            tank.hp = tank.maxHp;
            tank.alive = true;
            tank.invulnTimer = 2.0;
            tank.tripleTimer = 0;
          }
          continue;
        }

        if (tank.invulnTimer > 0) tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);
        if (tank.fireCooldown > 0) tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
        if (tank.recoil > 0) tank.recoil = Math.max(0, tank.recoil - dt * 24);
        if (tank.tripleTimer > 0) tank.tripleTimer = Math.max(0, tank.tripleTimer - dt);

        let moveX = 0;
        let moveY = 0;
        let wantFire = false;

        if (tank.isBot) {
          tank.botThink -= dt;
          let targetTank: Tank | null = null;
          let bestD = Infinity;
          for (const other of tanks) {
            if (other.id === tank.id || !other.alive) continue;
            const d = Math.hypot(other.x - tank.x, other.y - tank.y);
            if (d < bestD) {
              bestD = d;
              targetTank = other;
            }
          }
          if (targetTank) {
            const desired = Math.atan2(targetTank.y - tank.y, targetTank.x - tank.x);
            moveX = Math.cos(desired) * 0.72;
            moveY = Math.sin(desired) * 0.72;
            if (tank.botThink <= 0) {
              tank.botThink = 0.55 + Math.random() * 0.5;
              if (bestD < 480) wantFire = true;
            }
          }
        } else {
          const input = inputsRef.current[tank.id];
          if (input && input.kind === 'analog') {
            moveX = input.dx ?? 0;
            moveY = input.dy ?? 0;
          }
          if (input?.firePending) {
            wantFire = true;
            input.firePending = false;
          }
          if (input && input.kind === 'button' && input.button === 'FIRE' && input.pressed) {
            wantFire = true;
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
            if (kb.fire) {
              wantFire = true;
              kb.fire = false;
            }
          }
        }

        const mag = Math.hypot(moveX, moveY);
        if (mag > 0.1) {
          const nx = moveX / Math.max(1, mag);
          const ny = moveY / Math.max(1, mag);
          tank.angle = Math.atan2(ny, nx);
          const speed = 215;
          const nextX = tank.x + nx * speed * dt;
          const nextY = tank.y + ny * speed * dt;

          const blockedByWall = (tx: number, ty: number) =>
            tx < 36 ||
            tx > CANVAS_W - 36 ||
            ty < 36 ||
            ty > CANVAS_H - 36 ||
            WALLS.some((w) => circleRectCollide(tx, ty, 20, w.x, w.y, w.w, w.h)) ||
            crates.some((c) => c.alive && circleRectCollide(tx, ty, 20, c.x, c.y, c.w, c.h));

          if (!blockedByWall(nextX, tank.y)) tank.x = nextX;
          if (!blockedByWall(tank.x, nextY)) tank.y = nextY;

          if (treadTimer > 0.08) {
            treads.push({ x: tank.x, y: tank.y, angle: tank.angle, alpha: 0.25 });
            if (treads.length > 220) treads.shift();
          }
        }

        if (wantFire && tank.fireCooldown <= 0) {
          fireShell(tank);
        }

        // Collect PowerUps
        for (let p = powerUps.length - 1; p >= 0; p--) {
          const pu = powerUps[p];
          if (Math.hypot(tank.x - pu.x, tank.y - pu.y) < 32) {
            if (pu.kind === 'TRIPLE') tank.tripleTimer = 9;
            else if (pu.kind === 'SHIELD') tank.invulnTimer = 5;
            else tank.hp = Math.min(tank.maxHp, tank.hp + 1);
            tank.score += 10;
            sound.success();
            if (!tank.isBot) onVibrate(tank.id, 40);
            powerUps.splice(p, 1);
          }
        }
      }

      if (treadTimer > 0.08) treadTimer = 0;

      // Update Shells
      for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i];
        s.life -= dt;
        if (s.life <= 0) {
          shells.splice(i, 1);
          continue;
        }

        const nextX = s.x + s.vx * dt;
        const nextY = s.y + s.vy * dt;

        // Arena wall bounce
        if (nextX < 18 || nextX > CANVAS_W - 18) {
          if (s.bounces > 0) {
            s.vx *= -1;
            s.bounces -= 1;
            sound.tick();
          } else {
            shells.splice(i, 1);
            continue;
          }
        } else if (nextY < 18 || nextY > CANVAS_H - 18) {
          if (s.bounces > 0) {
            s.vy *= -1;
            s.bounces -= 1;
            sound.tick();
          } else {
            shells.splice(i, 1);
            continue;
          }
        } else {
          s.x = nextX;
          s.y = nextY;
        }

        // Bunker wall collision
        let hitWall = false;
        for (const w of WALLS) {
          if (circleRectCollide(s.x, s.y, 5, w.x, w.y, w.w, w.h)) {
            hitWall = true;
            if (s.bounces > 0) {
              const prevX = s.x - s.vx * dt;
              if (prevX < w.x || prevX > w.x + w.w) s.vx *= -1;
              else s.vy *= -1;
              s.bounces -= 1;
              s.x += s.vx * dt * 1.5;
              s.y += s.vy * dt * 1.5;
              sound.tick();
            } else {
              spawnExplosion(s.x, s.y, '#94A3B8', 22, 6);
              shells.splice(i, 1);
            }
            break;
          }
        }
        if (hitWall && !shells[i]) continue;

        // Crate collision
        let hitCrate = false;
        for (const c of crates) {
          if (!c.alive) continue;
          if (circleRectCollide(s.x, s.y, 6, c.x, c.y, c.w, c.h)) {
            hitCrate = true;
            c.hp -= 1;
            spawnExplosion(s.x, s.y, '#D97706', 28, 10);
            if (c.hp <= 0) {
              c.alive = false;
              const owner = tanks.find((t) => t.id === s.ownerId);
              if (owner) owner.score += 10;
              sound.bump(1);
              if (Math.random() < 0.55) {
                const kinds: Array<'TRIPLE' | 'SHIELD' | 'HEAL'> = ['TRIPLE', 'SHIELD', 'HEAL'];
                powerUps.push({
                  x: c.x + c.w / 2,
                  y: c.y + c.h / 2,
                  kind: kinds[Math.floor(Math.random() * kinds.length)],
                  life: 14,
                });
              }
            }
            shells.splice(i, 1);
            break;
          }
        }
        if (hitCrate) continue;

        // Tank collision
        for (const tank of tanks) {
          if (!tank.alive || tank.id === s.ownerId) continue;
          if (Math.hypot(tank.x - s.x, tank.y - s.y) < 23) {
            if (tank.invulnTimer <= 0) {
              tank.hp -= 1;
              sound.bump(1.2);
              spawnExplosion(s.x, s.y, tank.color, 34, 14);
              if (!tank.isBot) onVibrate(tank.id, 65);
              const shooter = tanks.find((t) => t.id === s.ownerId);
              if (shooter) shooter.score += 15;

              if (tank.hp <= 0) {
                tank.alive = false;
                tank.respawnTimer = 2.6;
                tank.deaths += 1;
                if (shooter) {
                  shooter.kills += 1;
                  shooter.score += 40;
                }
                sound.knockout();
                spawnExplosion(tank.x, tank.y, '#EF4444', 68, 28);
                if (!tank.isBot) onVibrate(tank.id, [120, 40, 120]);
              }
            } else {
              spawnExplosion(s.x, s.y, '#38BDF8', 24, 6);
            }
            shells.splice(i, 1);
            break;
          }
        }
      }

      for (let i = explosions.length - 1; i >= 0; i--) {
        const ex = explosions[i];
        ex.life -= dt * 3;
        ex.r += (ex.maxR - ex.r) * dt * 10;
        if (ex.life <= 0) explosions.splice(i, 1);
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
      if (hudTimer >= 0.2) {
        hudTimer = 0;
        setTimeLeft(Math.max(0, Math.ceil(remaining)));
        setScoreboard(
          [...tanks]
            .sort((a, b) => b.score - a.score)
            .map((t) => ({
              id: t.id,
              name: t.name,
              color: t.color,
              score: t.score,
              kills: t.kills,
              alive: t.alive,
            }))
        );
        for (const t of tanks) {
          if (t.isBot || t.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'sky-strike',
              eliminated: !t.alive,
              roundScore: t.score,
              promptTitle: t.alive ? `HP ${t.hp}/${t.maxHp} · ${t.kills} KOs` : 'Respawning...',
              promptDetail: t.tripleTimer > 0 ? 'Triple Cannon Active!' : `${Math.ceil(remaining)}s left`,
            },
            t.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        combat(stage, tanks, shells, crates, powerUps);
        traces(stage, explosions);
        stage.particles(particles);
        stage.draw();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(bgCanvas, 0, 0);

          // Tank tread marks
          for (const tr of treads) {
            ctx.save();
            ctx.translate(tr.x, tr.y);
            ctx.rotate(tr.angle);
            ctx.fillStyle = `rgba(15, 12, 9, ${tr.alpha})`;
            ctx.fillRect(-10, -14, 16, 4);
            ctx.fillRect(-10, 10, 16, 4);
            ctx.restore();
          }

          // Wooden / Steel Crates
          for (const c of crates) {
            if (!c.alive) continue;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(c.x + 4, c.y + 5, c.w, c.h);
            ctx.fillStyle = '#92400E';
            ctx.fillRect(c.x, c.y, c.w, c.h);
            ctx.strokeStyle = '#D97706';
            ctx.lineWidth = 3;
            ctx.strokeRect(c.x + 2, c.y + 2, c.w - 4, c.h - 4);
            ctx.beginPath();
            ctx.moveTo(c.x + 4, c.y + 4);
            ctx.lineTo(c.x + c.w - 4, c.y + c.h - 4);
            ctx.stroke();
          }

          // PowerUps
          for (const pu of powerUps) {
            ctx.save();
            ctx.translate(pu.x, pu.y);
            const col = pu.kind === 'TRIPLE' ? '#F59E0B' : pu.kind === 'SHIELD' ? '#38BDF8' : '#10B981';
            ctx.fillStyle = `${col}33`;
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 15, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '700 12px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(pu.kind === 'TRIPLE' ? '3X' : pu.kind === 'SHIELD' ? 'SH' : '+HP', 0, 4);
            ctx.restore();
          }

          // Armored Tanks
          for (const tank of tanks) {
            if (!tank.alive) continue;
            ctx.save();
            ctx.translate(tank.x, tank.y);

            if (tank.invulnTimer > 0) {
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 2.5;
              ctx.setLineDash([6, 4]);
              ctx.beginPath();
              ctx.arc(0, 0, 29, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            ctx.save();
            ctx.rotate(tank.angle);

            // Shadow
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.roundRect(-20, -16, 40, 34, 6);
            ctx.fill();

            // Caterpillar treads
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(-19, -18, 38, 8);
            ctx.fillRect(-19, 10, 38, 8);

            // Armored Hull
            ctx.fillStyle = tank.color;
            ctx.beginPath();
            ctx.roundRect(-16, -13, 32, 26, 4);
            ctx.fill();

            // Cannon barrel with recoil
            ctx.fillStyle = '#CBD5E1';
            ctx.fillRect(6 - tank.recoil, -3.5, 24, 7);
            ctx.fillStyle = '#475569';
            ctx.fillRect(24 - tank.recoil, -4.5, 6, 9);

            // Turret Dome
            ctx.fillStyle = '#1E293B';
            ctx.beginPath();
            ctx.arc(0, 0, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#F8FAFC';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.restore();

            // HP Pips & Nameplate
            for (let h = 0; h < tank.maxHp; h++) {
              ctx.fillStyle = h < tank.hp ? '#10B981' : '#334155';
              ctx.fillRect(-14 + h * 10, -28, 8, 4);
            }
            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(tank.name, 0, -34);

            ctx.restore();
          }

          // Plasma Shells
          for (const s of shells) {
            ctx.save();
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Explosions & Particles
          for (const ex of explosions) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, ex.life * 0.65);
            ctx.strokeStyle = ex.color;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
            ctx.stroke();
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
      <div className="relative flex-1 bg-[#26211B] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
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
            <h3 className="font-display text-lg font-bold text-white">Tank Battle</h3>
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
                  {row.score} pts · {row.kills} KO
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1.5">
          <p className="font-medium text-slate-300">Controls</p>
          <p>Phone: Left thumbstick to drive &amp; aim, Fire button to shoot plasma shells.</p>
          <p>Keyboard fallback: WASD / Arrows + Space.</p>
        </div>
      </aside>
    </div>
  );
}
