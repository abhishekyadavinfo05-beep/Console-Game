import { stageFor } from '../shared/arena/stage';
import { landscape, rampart, siege } from '../shared/arena/outdoors';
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

    const launchX = (shooter: SiegePlayer) => shooter.team === 'GREEN' ? 294 : W-294;
    const launchSpeed = (power: number) => 10 + power * 10;
    const launchBoulder = (shooter: SiegePlayer, angle: number, power: number) => {
      const originX = launchX(shooter);
      const originY = GROUND_Y - 120;
      const body = Matter.Bodies.circle(originX, originY, 17, {
        density: 0.0085,
        restitution: 0.35,
        friction: 0.5,
      });
      const spd = launchSpeed(power);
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
      aimX = mx;
      aimY = my;
    };
    let aimX=0, aimY=0;
    const onPointerMove = (e:PointerEvent) => {
      if (!dragAim) return;
      const rect = canvas.getBoundingClientRect();
      aimX=(e.clientX-rect.left)*W/rect.width;
      aimY=(e.clientY-rect.top)*H/rect.height;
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
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let physicsTime = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const stage = stageFor(canvasRef.current, 'dusk');
    if (stage) {
      landscape(stage);
      rampart(stage, 0, GROUND_Y, W, 80);
    }
    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.035, (now - lastTime) / 1000);
      lastTime = now;

      physicsTime += dt;
      while (physicsTime >= 1 / 60) {
        Matter.Engine.update(engine, 1000 / 60);
        physicsTime -= 1 / 60;
      }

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
            launchBoulder(shooter, targetAngle, 0.64 + Math.random() * 0.21);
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

      if (stage) {
        stage.begin(now);
        siege(stage, blocks, trailDots, explosions);
        stage.draw(explosions.length ? 8 : 0);
      } else {
        // === CINEMATIC MEDIEVAL SIEGE SCENE ===
        const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
        skyGrad.addColorStop(0, '#0F172A');
        skyGrad.addColorStop(0.45, '#1E293B');
        skyGrad.addColorStop(0.78, '#7C2D12');
        skyGrad.addColorStop(1, '#F59E0B');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, H);

        // Low Sun Horizon Glow
        const sunGlow = ctx.createRadialGradient(W * 0.5, GROUND_Y - 110, 12, W * 0.5, GROUND_Y - 110, 320);
        sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
        sunGlow.addColorStop(0.45, 'rgba(249, 115, 22, 0.22)');
        sunGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = sunGlow;
        ctx.fillRect(0, 0, W, GROUND_Y);

        // Distant Mountain Range Silhouettes
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(0, GROUND_Y);
        ctx.lineTo(140, GROUND_Y - 125);
        ctx.lineTo(310, GROUND_Y - 58);
        ctx.lineTo(520, GROUND_Y - 155);
        ctx.lineTo(740, GROUND_Y - 72);
        ctx.lineTo(960, GROUND_Y - 140);
        ctx.lineTo(W, GROUND_Y - 50);
        ctx.lineTo(W, GROUND_Y);
        ctx.closePath();
        ctx.fill();

        // Atmospheric Clouds Lit by Sunset
        ctx.fillStyle = 'rgba(253, 186, 116, 0.14)';
        for (const [cx, cy, rw] of [
          [210, 130, 180],
          [600, 102, 230],
          [950, 148, 195],
        ]) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, rw * 0.5, 18, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 35, cy + 8, rw * 0.36, 13, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Midground Ridge & Ruined Ramparts
        ctx.fillStyle = '#162032';
        ctx.beginPath();
        ctx.moveTo(0, GROUND_Y);
        ctx.quadraticCurveTo(320, GROUND_Y - 64, 620, GROUND_Y);
        ctx.quadraticCurveTo(920, GROUND_Y - 52, W, GROUND_Y);
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.fill();

        // Stratified Fortress Ground Deck
        const turfGrad = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 14);
        turfGrad.addColorStop(0, '#365314');
        turfGrad.addColorStop(1, '#1A2E05');
        ctx.fillStyle = turfGrad;
        ctx.fillRect(0, GROUND_Y, W, 14);

        const earthGrad = ctx.createLinearGradient(0, GROUND_Y + 14, 0, H);
        earthGrad.addColorStop(0, '#292524');
        earthGrad.addColorStop(1, '#0C0A09');
        ctx.fillStyle = earthGrad;
        ctx.fillRect(0, GROUND_Y + 14, W, H - (GROUND_Y + 14));

        // Glowing Parabolic Smoke/Ember Trail
        for (let t = 0; t < trailDots.length; t++) {
          const d = trailDots[t];
          const fade = 0.25 + (t / Math.max(1, trailDots.length)) * 0.65;
          ctx.fillStyle = `rgba(251, 146, 60, ${fade})`;
          ctx.beginPath();
          ctx.arc(d.x, d.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Draw Realistic Shaded Siege Structures, Powder Kegs, Molten Shot & Knights
        for (const b of blocks) {
          if (b.alive === false) continue;
          ctx.save();
          ctx.translate(b.body.position.x, b.body.position.y);
          ctx.rotate(b.body.angle);

          if (b.material === 'boulder') {
            const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
            halo.addColorStop(0, 'rgba(249, 115, 22, 0.55)');
            halo.addColorStop(1, 'rgba(249, 115, 22, 0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, 28, 0, Math.PI * 2);
            ctx.fill();

            const ironGrad = ctx.createRadialGradient(-5, -5, 2, 0, 0, 17);
            ironGrad.addColorStop(0, '#94A3B8');
            ironGrad.addColorStop(0.45, '#334155');
            ironGrad.addColorStop(1, '#0F172A');
            ctx.fillStyle = ironGrad;
            ctx.beginPath();
            ctx.arc(0, 0, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#F97316';
            ctx.lineWidth = 2;
            ctx.stroke();
          } else if (b.material === 'hero') {
            const teamGlow = b.team === 'GREEN' ? '#10B981' : '#8B5CF6';
            const armorGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 14);
            armorGrad.addColorStop(0, '#CBD5E1');
            armorGrad.addColorStop(0.55, '#475569');
            armorGrad.addColorStop(1, '#0F172A');
            ctx.fillStyle = armorGrad;
            ctx.beginPath();
            ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
            ctx.fill();

            // Helmet Crest Plume
            ctx.fillStyle = teamGlow;
            ctx.beginPath();
            ctx.arc(0, -11, 5.5, Math.PI, 0);
            ctx.fill();

            // Glowing Steel Visor Slit
            ctx.fillStyle = '#020617';
            ctx.fillRect(-8, -3, 16, 4.5);
            ctx.fillStyle = teamGlow;
            ctx.fillRect(-6, -2, 12, 2.2);

            ctx.strokeStyle = teamGlow;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
            ctx.stroke();
          } else if (b.material === 'tnt') {
            // Iron-Banded Volatile Powder Keg
            const kegGrad = ctx.createLinearGradient(-b.w / 2, 0, b.w / 2, 0);
            kegGrad.addColorStop(0, '#451A03');
            kegGrad.addColorStop(0.5, '#78350F');
            kegGrad.addColorStop(1, '#451A03');
            ctx.fillStyle = kegGrad;
            ctx.beginPath();
            ctx.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, 4);
            ctx.fill();

            // Steel Hoops + Warning Ember Core
            ctx.fillStyle = '#334155';
            ctx.fillRect(-b.w / 2, -b.h / 2 + 3, b.w, 4);
            ctx.fillRect(-b.w / 2, b.h / 2 - 7, b.w, 4);
            ctx.fillStyle = '#EF4444';
            ctx.beginPath();
            ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
          } else if (b.material === 'stone') {
            // Weathered Ashlar Masonry Block
            const stGrad = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
            stGrad.addColorStop(0, '#64748B');
            stGrad.addColorStop(1, '#334155');
            ctx.fillStyle = stGrad;
            ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            ctx.fillRect(-b.w / 2 + 1, -b.h / 2 + 1, b.w - 2, 2);
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
          } else {
            // Reinforced Oak Timber Beam
            const woodGrad = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
            woodGrad.addColorStop(0, '#92400E');
            woodGrad.addColorStop(1, '#451A03');
            ctx.fillStyle = woodGrad;
            ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(-b.w / 2 + 2, -b.h / 2 + 2, 4, 4);
            ctx.fillRect(b.w / 2 - 6, -b.h / 2 + 2, 4, 4);
            ctx.strokeStyle = '#1C1917';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
          }
          ctx.restore();
        }

        // Multi-layered Fireball & Shockwave Explosions
        for (const ex of explosions) {
          const p = Math.min(1, ex.age / 0.55);
          const rad = 20 + ex.age * 175;
          const exGrad = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, rad);
          exGrad.addColorStop(0, `rgba(254, 249, 195, ${Math.max(0, 1 - p)})`);
          exGrad.addColorStop(0.45, `rgba(249, 115, 22, ${Math.max(0, 0.85 - p * 0.85)})`);
          exGrad.addColorStop(1, 'rgba(124, 45, 18, 0)');
          ctx.fillStyle = exGrad;
          ctx.beginPath();
          ctx.arc(ex.x, ex.y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (dragAim && phase === 'AIM') {
        const dx = dragAim.dx-aimX, dy=dragAim.dy-aimY;
        const length=Math.hypot(dx,dy);
        let x=launchX(roster[turnIdx]), y=GROUND_Y-120;
        const speed=launchSpeed(Math.min(1,length/140));
        let vx=dx*speed/Math.max(1,length), vy=dy*speed/Math.max(1,length);
        ctx.fillStyle='#ffebae';
        for(let j=0;length>15 && j<80 && y<GROUND_Y;j++){
          vx*=.99; vy=vy*.99 + engine.gravity.y*engine.gravity.scale*(1000/60)**2;
          x+=vx; y+=vy;
          if(j%3===0){ctx.beginPath(); ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();}
        }
      }

      // Sleek Dark Slate Scoreboard
      ctx.fillStyle = 'rgba(11, 15, 23, 0.88)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 220, 14, 440, 56, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 216, 18, 146, 48, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(139, 92, 246, 0.85)';
      ctx.beginPath();
      ctx.roundRect(W / 2 + 70, 18, 146, 48, 8);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`GREEN · ${greenAlive} LEFT`, W / 2 - 143, 47);
      ctx.fillText(`PURPLE · ${purpleAlive} LEFT`, W / 2 + 143, 47);
      ctx.fillStyle = '#FBBF24';
      ctx.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('BEST OF 5', W / 2, 33);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px "JetBrains Mono", monospace';
      ctx.fillText(`${greenRounds} - ${purpleRounds}`, W / 2, 57);

      // Active Turn Pill
      const shooter = roster[turnIdx];
      ctx.fillStyle = 'rgba(11, 15, 23, 0.88)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 140, 78, 280, 28, 8);
      ctx.fill();
      ctx.fillStyle = shooter.color;
      ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`TURN: ${shooter.name.toUpperCase()} (${shooter.team})`, W / 2, 97);

      if (roundBanner) {
        ctx.fillStyle = 'rgba(11, 15, 23, 0.92)';
        ctx.beginPath();
        ctx.roundRect(W / 2 - 210, H / 2 - 42, 420, 84, 16);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#FBBF24';
        ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(roundBanner, W / 2, H / 2 + 10);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      stage?.dispose();
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-[#0B0E14] overflow-hidden shadow-2xl">
      <div className="aspect-[16/9] w-full bg-[#070B12]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full h-full block cursor-crosshair touch-none" />
      </div>
      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Drag Slingshot Back & Release to Fire Boulders</span>
        <span>Desktop: Drag Anywhere on Battlefield to Launch</span>
      </div>
    </div>
  );
}
