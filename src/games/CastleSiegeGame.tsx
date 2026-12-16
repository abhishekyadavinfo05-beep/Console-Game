import { useEffect, useRef } from 'react';
import Matter from 'matter-js';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface CastleSiegeGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface BlockMeta {
  body: Matter.Body;
  w: number;
  h: number;
  material: 'wood' | 'stone' | 'tnt' | 'hero' | 'boulder';
  team?: 'GREEN' | 'PURPLE';
  exploded?: boolean;
  alive?: boolean;
}

interface SiegePlayer {
  id: string;
  name: string;
  color: string;
  team: 'GREEN' | 'PURPLE';
  isBot: boolean;
  damageDealt: number;
}

const W = 1200;
const H = 660;
const GROUND_Y = 585;
const BOT_NAMES = ['Slinger', 'Archon', 'Catapult', 'Boulders'];

export function CastleSiegeGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: CastleSiegeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const roster: SiegePlayer[] = connected.map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: idx % 2 === 0 ? '#22C55E' : '#A855F7',
      team: idx % 2 === 0 ? 'GREEN' : 'PURPLE',
      isBot: false,
      damageDealt: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (roster.length < 4 && b < BOT_NAMES.length) {
        const idx = roster.length;
        roster.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: idx % 2 === 0 ? '#22C55E' : '#A855F7',
          team: idx % 2 === 0 ? 'GREEN' : 'PURPLE',
          isBot: true,
          damageDealt: 0,
        });
        b++;
      }
    } else if (roster.length < 2) {
      if (roster.length === 0) {
        roster.push({
          id: 'local-green',
          name: 'ANJA',
          color: '#22C55E',
          team: 'GREEN',
          isBot: false,
          damageDealt: 0,
        });
      }
      roster.push({
        id: 'bot-cpu',
        name: 'CELINE',
        color: '#A855F7',
        team: 'PURPLE',
        isBot: true,
        damageDealt: 0,
      });
    }

    const engine = Matter.Engine.create({ gravity: { x: 0, y: 1.05 } });
    const ground = Matter.Bodies.rectangle(W / 2, GROUND_Y + 40, W + 400, 80, {
      isStatic: true,
      friction: 0.9,
      restitution: 0.15,
    });
    Matter.Composite.add(engine.world, ground);

    let blocks: BlockMeta[] = [];
    const explosions: { x: number; y: number; age: number }[] = [];
    const trailDots: { x: number; y: number }[] = [];

    const buildFortress = (baseX: number, team: 'GREEN' | 'PURPLE') => {
      const addRect = (
        x: number,
        y: number,
        w: number,
        h: number,
        material: BlockMeta['material'],
        tTeam?: 'GREEN' | 'PURPLE'
      ) => {
        const body = Matter.Bodies.rectangle(x, y, w, h, {
          density: material === 'stone' ? 0.004 : 0.0022,
          friction: 0.7,
          restitution: 0.1,
        });
        Matter.Composite.add(engine.world, body);
        blocks.push({ body, w, h, material, team: tTeam, alive: true });
      };

      // Two-story castle bay
      addRect(baseX - 58, GROUND_Y - 45, 20, 90, 'wood');
      addRect(baseX + 58, GROUND_Y - 45, 20, 90, 'wood');
      addRect(baseX, GROUND_Y - 100, 145, 18, 'stone');

      // Second story + TNT crate + 3 castle defenders
      addRect(baseX - 42, GROUND_Y - 148, 18, 78, 'wood');
      addRect(baseX + 42, GROUND_Y - 148, 18, 78, 'wood');
      addRect(baseX, GROUND_Y - 196, 112, 16, 'wood');
      addRect(baseX, GROUND_Y - 34, 34, 34, 'tnt', team);

      // 3 defenders inside/atop castle
      addRect(baseX - 24, GROUND_Y - 125, 24, 24, 'hero', team);
      addRect(baseX + 24, GROUND_Y - 125, 24, 24, 'hero', team);
      addRect(baseX, GROUND_Y - 220, 26, 26, 'hero', team);
    };

    const resetRoundWorld = () => {
      for (const b of blocks) {
        Matter.Composite.remove(engine.world, b.body);
      }
      blocks = [];
      trailDots.length = 0;
      buildFortress(200, 'GREEN');
      buildFortress(W - 200, 'PURPLE');
    };

    resetRoundWorld();

    let greenRounds = 0;
    let purpleRounds = 0;
    let turnIdx = 0;
    let phase: 'AIM' | 'FLYING' | 'ROUND_END' = 'AIM';
    let activeBoulder: BlockMeta | null = null;
    let flightTimer = 0;
    let pauseTimer = 0;
    let botTimer = 1.1;
    let dragAim: { dx: number; dy: number } | null = null;
    let finished = false;
    let roundBanner: string | null = null;

    const triggerTntExplosion = (cx: number, cy: number) => {
      explosions.push({ x: cx, y: cy, age: 0 });
      sound.impact();
      for (const b of blocks) {
        if (b.material === 'boulder') continue;
        const dx = b.body.position.x - cx;
        const dy = b.body.position.y - cy;
        const d = Math.hypot(dx, dy);
        if (d < 165 && d > 1) {
          const force = (1 - d / 165) * 0.18;
          Matter.Body.applyForce(b.body, b.body.position, {
            x: (dx / d) * force,
            y: (dy / d) * force - 0.04,
          });
        }
      }
    };

    const syncTurnHud = () => {
      const shooter = roster[turnIdx];
      for (const p of roster) {
        if (p.isBot) continue;
        const isMe = p.id === shooter.id && phase === 'AIM';
        onSendHud(
          {
            phase: 'PLAYING',
            activeGame: 'castle-siege',
            myTurn: isMe,
            lockedOut: !isMe,
            promptTitle: isMe ? `YOUR TURN ${p.name.toUpperCase()}!` : `${shooter.name} Aiming...`,
            promptDetail: isMe
              ? 'Drag slingshot on your phone to launch boulder!'
              : `Green ${greenRounds} - ${purpleRounds} Purple`,
          },
          p.id
        );
      }
    };

    syncTurnHud();

    const launchBoulder = (shooter: SiegePlayer, angle: number, power: number) => {
      const originX = shooter.team === 'GREEN' ? 255 : W - 255;
      const originY = GROUND_Y - 120;
      const body = Matter.Bodies.circle(originX, originY, 17, {
        density: 0.0085,
        restitution: 0.35,
        friction: 0.5,
      });
      const spd = 13 + power * 18;
      Matter.Body.setVelocity(body, {
        x: Math.cos(angle) * spd,
        y: Math.sin(angle) * spd,
      });
      Matter.Composite.add(engine.world, body);
      activeBoulder = { body, w: 34, h: 34, material: 'boulder' };
      blocks.push(activeBoulder);
      trailDots.length = 0;
      phase = 'FLYING';
      flightTimer = 0;
      sound.dash();
      if (!shooter.isBot) onVibrate(shooter.id, 30);
      syncTurnHud();
    };

    // Mouse drag aiming directly on Big Screen for quick local play
    const onPointerDown = (e: PointerEvent) => {
      if (phase !== 'AIM' || roster[turnIdx].isBot) return;
      const rect = canvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * W;
      const my = ((e.clientY - rect.top) / rect.height) * H;
      dragAim = { dx: mx, dy: my };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!dragAim || phase !== 'AIM' || roster[turnIdx].isBot) {
        dragAim = null;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * W;
      const my = ((e.clientY - rect.top) / rect.height) * H;
      const vx = dragAim.dx - mx;
      const vy = dragAim.dy - my;
      dragAim = null;
      if (Math.hypot(vx, vy) > 15) {
        const ang = Math.atan2(vy, vx);
        const pwr = Math.min(1, Math.hypot(vx, vy) / 140);
        launchBoulder(roster[turnIdx], ang, pwr);
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    let lastTime = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.035, (now - lastTime) / 1000);
      lastTime = now;

      Matter.Engine.update(engine, dt * 1000);

      // Update TNT & Defender Knockouts
      for (const b of blocks) {
        if (b.material === 'tnt' && !b.exploded && b.body.speed > 2.8) {
          b.exploded = true;
          triggerTntExplosion(b.body.position.x, b.body.position.y);
          Matter.Composite.remove(engine.world, b.body);
          b.alive = false;
        }
        if (b.material === 'hero' && b.alive) {
          if (b.body.speed > 3.6 || b.body.position.y > GROUND_Y - 14 || Math.abs(b.body.angle) > 1.1) {
            b.alive = false;
            sound.success();
            const shooter = roster[turnIdx];
            if (shooter.team !== b.team) shooter.damageDealt += 1;
          }
        }
      }

      // Check Explosions aging
      for (let i = explosions.length - 1; i >= 0; i--) {
        explosions[i].age += dt;
        if (explosions[i].age > 0.55) explosions.splice(i, 1);
      }

      const greenAlive = blocks.filter((b) => b.material === 'hero' && b.team === 'GREEN' && b.alive).length;
      const purpleAlive = blocks.filter((b) => b.material === 'hero' && b.team === 'PURPLE' && b.alive).length;

      if (phase === 'AIM') {
        const shooter = roster[turnIdx];
        if (shooter.isBot) {
          botTimer -= dt;
          if (botTimer <= 0) {
            const targetAngle = shooter.team === 'GREEN' ? -0.62 - Math.random() * 0.25 : Math.PI + 0.62 + Math.random() * 0.25;
            launchBoulder(shooter, targetAngle, 0.72 + Math.random() * 0.22);
          }
        } else {
          const inp = inputsRef.current[shooter.id];
          if (inp && (inp.kind === 'sling' || inp.kind === 'putt') && inp.puttPower) {
            let ang = inp.puttAngle ?? -0.7;
            // Ensure team fires toward enemy castle if phone drag points opposite
            if (shooter.team === 'GREEN' && Math.cos(ang) < 0) ang = -Math.PI - ang;
            if (shooter.team === 'PURPLE' && Math.cos(ang) > 0) ang = -Math.PI - ang;
            const pwr = Math.max(0.25, Math.min(1, inp.puttPower));
            inputsRef.current[shooter.id] = { kind: 'analog', dx: 0, dy: 0 };
            launchBoulder(shooter, ang, pwr);
          }
        }
      } else if (phase === 'FLYING') {
        flightTimer += dt;
        if (activeBoulder && flightTimer < 2.2 && Math.floor(flightTimer * 30) % 2 === 0) {
          trailDots.push({
            x: activeBoulder.body.position.x,
            y: activeBoulder.body.position.y,
          });
        }
        if (
          flightTimer > 3.8 ||
          !activeBoulder ||
          activeBoulder.body.position.x < -80 ||
          activeBoulder.body.position.x > W + 80
        ) {
          if (greenAlive === 0 || purpleAlive === 0) {
            if (purpleAlive === 0) greenRounds += 1;
            else purpleRounds += 1;
            roundBanner = purpleAlive === 0 ? 'GREEN WINS ROUND!' : 'PURPLE WINS ROUND!';
            phase = 'ROUND_END';
            pauseTimer = 2.0;
          } else {
            turnIdx = (turnIdx + 1) % roster.length;
            phase = 'AIM';
            botTimer = 1.0;
            syncTurnHud();
          }
        }
      } else if (phase === 'ROUND_END') {
        pauseTimer -= dt;
        if (pauseTimer <= 0) {
          roundBanner = null;
          if (greenRounds >= 3 || purpleRounds >= 3) {
            finished = true;
            sound.victory();
            const winTeam = greenRounds >= 3 ? 'GREEN' : 'PURPLE';
            const sorted = [...roster].sort(
              (a, b) =>
                (b.team === winTeam ? 1 : 0) - (a.team === winTeam ? 1 : 0) ||
                b.damageDealt - a.damageDealt
            );
            onGameOver(
              sorted.map((p) => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isBot: p.isBot,
                points: (p.team === winTeam ? 800 : 300) + p.damageDealt * 150,
                detail: `${p.team} Team · ${p.damageDealt} KOs`,
              }))
            );
            return;
          }
          resetRoundWorld();
          turnIdx = 0;
          phase = 'AIM';
          botTimer = 1.0;
          syncTurnHud();
        }
      }

      // === RENDER AIRCONSOLE CASTLE SIEGE SCENE (matching Image 5) ===
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, '#93C5FD');
      skyGrad.addColorStop(0.7, '#DBEAFE');
      skyGrad.addColorStop(1, '#FEF3C7');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      // Soft Clouds
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const [cx, cy, cr] of [
        [240, 140, 42],
        [620, 110, 52],
        [940, 155, 44],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.arc(cx + cr * 0.7, cy + 8, cr * 0.75, 0, Math.PI * 2);
        ctx.arc(cx - cr * 0.7, cy + 10, cr * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rolling Olive Hills matching Image 5
      ctx.fillStyle = '#65A30D';
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.quadraticCurveTo(320, 380, 620, GROUND_Y);
      ctx.quadraticCurveTo(920, 395, W, GROUND_Y);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.fill();

      ctx.fillStyle = '#4D7C0F';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(0, GROUND_Y + 10, W, H - GROUND_Y);

      // Dotted Parabolic Trail
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const d of trailDots) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw Physics Blocks & Heroes
      for (const b of blocks) {
        if (b.alive === false) continue;
        ctx.save();
        ctx.translate(b.body.position.x, b.body.position.y);
        ctx.rotate(b.body.angle);

        if (b.material === 'boulder') {
          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.arc(0, 0, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else if (b.material === 'hero') {
          ctx.fillStyle = b.team === 'GREEN' ? '#22C55E' : '#A855F7';
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(-4, -3, 3.5, 0, Math.PI * 2);
          ctx.arc(4, -3, 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (b.material === 'tnt') {
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
          ctx.fillStyle = '#FEF08A';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('TNT', 0, 4);
        } else {
          ctx.fillStyle = b.material === 'stone' ? '#475569' : '#92400E';
          ctx.strokeStyle = '#1E293B';
          ctx.lineWidth = 2;
          ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
          ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
        }
        ctx.restore();
      }

      // Explosions
      for (const ex of explosions) {
        const rad = 18 + ex.age * 165;
        ctx.fillStyle = `rgba(249, 115, 22, ${Math.max(0, 0.85 - ex.age * 1.6)})`;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Top Center BEST OF 5 Scoreboard matching Image 5
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(W / 2 - 220, 14, 440, 56);
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(W / 2 - 220, 14, 150, 56);
      ctx.fillStyle = '#A855F7';
      ctx.fillRect(W / 2 + 70, 14, 150, 56);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`GREEN (${greenAlive} Alive)`, W / 2 - 145, 47);
      ctx.fillText(`PURPLE (${purpleAlive} Alive)`, W / 2 + 145, 47);
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('BEST OF 5', W / 2, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(`${greenRounds} - ${purpleRounds}`, W / 2, 58);

      // Active Turn Banner
      const shooter = roster[turnIdx];
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(W / 2 - 140, 78, 280, 28);
      ctx.fillStyle = shooter.color;
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(`TURN: ${shooter.name.toUpperCase()} (${shooter.team})`, W / 2, 97);

      if (roundBanner) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(W / 2 - 210, H / 2 - 42, 420, 84);
        ctx.fillStyle = '#FACC15';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillText(roundBanner, W / 2, H / 2 + 10);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-[#0B0E14] overflow-hidden shadow-2xl">
      <div className="aspect-[16/9] w-full bg-[#070B12]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full h-full block cursor-crosshair" />
      </div>
      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Drag Slingshot Back & Release to Fire Boulders</span>
        <span>Desktop: Drag Anywhere on Battlefield to Launch</span>
      </div>
    </div>
  );
}
