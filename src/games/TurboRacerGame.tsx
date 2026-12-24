import { stageFor } from '../shared/arena/stage';
import { speedway, race } from '../shared/arena/arcade';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface TurboRacerGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Racer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  steerVisual: number;
  speed: number;
  nitro: number;
  nitroActive: number;
  lap: number;
  nextWaypoint: number;
  progress: number;
  finished: boolean;
  finishTime: number;
}

interface SmokePuff {
  x: number;
  y: number;
  r: number;
  life: number;
}

const CANVAS_W = 1200;
const CANVAS_H = 680;
const TOTAL_LAPS = 3;

const TRACK_WAYPOINTS = [
  { x: 600, y: 560 },
  { x: 960, y: 550 },
  { x: 1055, y: 405 },
  { x: 980, y: 195 },
  { x: 760, y: 140 },
  { x: 615, y: 275 },
  { x: 465, y: 145 },
  { x: 215, y: 165 },
  { x: 145, y: 365 },
  { x: 240, y: 540 },
];

const BOOST_PADS = [
  { x: 820, y: 555, angle: 0 },
  { x: 330, y: 155, angle: Math.PI },
];

const TREES = [
  { x: 72, y: 76, r: 26 },
  { x: 122, y: 56, r: 20 },
  { x: 1125, y: 82, r: 28 },
  { x: 1142, y: 140, r: 21 },
  { x: 615, y: 95, r: 24 },
  { x: 615, y: 405, r: 25 },
  { x: 420, y: 390, r: 22 },
  { x: 785, y: 395, r: 24 },
  { x: 74, y: 605, r: 25 },
  { x: 1120, y: 610, r: 26 },
];

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistanceToTrack(px: number, py: number): number {
  let best = Infinity;
  for (let i = 0; i < TRACK_WAYPOINTS.length; i++) {
    const a = TRACK_WAYPOINTS[i];
    const b = TRACK_WAYPOINTS[(i + 1) % TRACK_WAYPOINTS.length];
    const d = distToSegment(px, py, a.x, a.y, b.x, b.y);
    if (d < best) best = d;
  }
  return best;
}

export function TurboRacerGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: TurboRacerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [banner, setBanner] = useState<string | null>('Lights Ready...');
  const [raceOrder, setRaceOrder] = useState<
    Array<{ id: string; name: string; color: string; lap: number; finished: boolean }>
  >([]);

  const keyboardRef = useRef({ left: false, right: false, gas: false, nitro: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.gas = true;
      if (e.key === ' ') keyboardRef.current.nitro = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.gas = false;
      if (e.key === ' ') keyboardRef.current.nitro = false;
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
    const baseParticipants: Array<{ id: string; name: string; color: string; isBot: boolean }> =
      activeHumans.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
      }));

    if (baseParticipants.length === 0) {
      baseParticipants.push({
        id: 'local_p1',
        name: 'Keyboard Driver',
        color: '#FF5A36',
        isBot: false,
      });
    }

    if (fillBots) {
      const botNames = ['Apex (Bot)', 'Drift (Bot)', 'Turbo (Bot)'];
      const botColors = ['#94A3B8', '#38BDF8', '#A78BFA'];
      let bIdx = 0;
      while (baseParticipants.length < 4) {
        baseParticipants.push({
          id: `bot_${bIdx}`,
          name: botNames[bIdx % botNames.length],
          color: botColors[bIdx % botColors.length],
          isBot: true,
        });
        bIdx++;
      }
    }

    const racers: Racer[] = baseParticipants.map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      x: 560 - Math.floor(idx / 2) * 38,
      y: 542 + (idx % 2 === 0 ? -18 : 18),
      vx: 0,
      vy: 0,
      angle: 0,
      steerVisual: 0,
      speed: 0,
      nitro: 1,
      nitroActive: 0,
      lap: 1,
      nextWaypoint: 1,
      progress: 0,
      finished: false,
      finishTime: 0,
    }));

    // Pre-render rich static circuit scenery (turf, tarmac grain, curbs, trees, grandstand)
    const trackCanvas = document.createElement('canvas');
    trackCanvas.width = CANVAS_W;
    trackCanvas.height = CANVAS_H;
    const tCtx = trackCanvas.getContext('2d');
    if (tCtx) {
      // Rich multi-tone grass base
      const turfGrad = tCtx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 100, CANVAS_W / 2, CANVAS_H / 2, 720);
      turfGrad.addColorStop(0, '#1B3325');
      turfGrad.addColorStop(1, '#102117');
      tCtx.fillStyle = turfGrad;
      tCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle grass mowing stripes & speckles
      tCtx.fillStyle = 'rgba(255,255,255,0.018)';
      for (let x = 0; x < CANVAS_W; x += 48) {
        if ((x / 48) % 2 === 0) tCtx.fillRect(x, 0, 24, CANVAS_H);
      }

      const drawTrackPath = () => {
        tCtx.beginPath();
        TRACK_WAYPOINTS.forEach((wp, i) => {
          if (i === 0) tCtx.moveTo(wp.x, wp.y);
          else tCtx.lineTo(wp.x, wp.y);
        });
        tCtx.closePath();
      };
      tCtx.lineJoin = 'round';
      tCtx.lineCap = 'round';

      // Gravel runoff verge
      drawTrackPath();
      tCtx.strokeStyle = '#3B372D';
      tCtx.lineWidth = 142;
      tCtx.stroke();

      // Red & White FIA Curbs
      drawTrackPath();
      tCtx.strokeStyle = '#DC2626';
      tCtx.lineWidth = 124;
      tCtx.stroke();

      drawTrackPath();
      tCtx.strokeStyle = '#F8FAFC';
      tCtx.lineWidth = 124;
      tCtx.setLineDash([22, 22]);
      tCtx.stroke();
      tCtx.setLineDash([]);

      // Asphalt base
      drawTrackPath();
      tCtx.strokeStyle = '#242A34';
      tCtx.lineWidth = 104;
      tCtx.stroke();

      // Rubberized racing groove inside asphalt
      drawTrackPath();
      tCtx.strokeStyle = '#1B2028';
      tCtx.lineWidth = 58;
      tCtx.stroke();

      // Asphalt grain speckles along circuit
      for (let i = 0; i < 2200; i++) {
        const rx = Math.random() * CANVAS_W;
        const ry = Math.random() * CANVAS_H;
        if (minDistanceToTrack(rx, ry) < 52) {
          tCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.18)';
          tCtx.fillRect(rx, ry, 2, 2);
        }
      }

      // Dashed center lane markers
      drawTrackPath();
      tCtx.strokeStyle = 'rgba(255,255,255,0.14)';
      tCtx.lineWidth = 2;
      tCtx.setLineDash([16, 22]);
      tCtx.stroke();
      tCtx.setLineDash([]);

      // Checkered Start/Finish line
      tCtx.save();
      tCtx.translate(TRACK_WAYPOINTS[0].x, TRACK_WAYPOINTS[0].y);
      for (let row = -50; row < 50; row += 10) {
        for (let col = -10; col < 10; col += 10) {
          tCtx.fillStyle = (Math.floor(row / 10) + Math.floor(col / 10)) % 2 === 0 ? '#FFFFFF' : '#0F172A';
          tCtx.fillRect(col, row, 10, 10);
        }
      }
      tCtx.restore();

      // Grandstand bleachers along main straight bottom
      tCtx.save();
      tCtx.fillStyle = 'rgba(0,0,0,0.4)';
      tCtx.fillRect(465, 636, 280, 32);
      tCtx.fillStyle = '#334155';
      tCtx.fillRect(460, 630, 280, 30);
      tCtx.fillStyle = '#475569';
      tCtx.fillRect(460, 630, 280, 10);
      const seatColors = ['#FF5A36', '#3B82F6', '#F59E0B', '#10B981', '#F8FAFC'];
      for (let sx = 472; sx < 732; sx += 11) {
        tCtx.fillStyle = seatColors[Math.floor(Math.random() * seatColors.length)];
        tCtx.beginPath();
        tCtx.arc(sx, 646, 3, 0, Math.PI * 2);
        tCtx.fill();
      }
      tCtx.restore();

      // Detailed Pine Trees with shadows
      for (const tree of TREES) {
        tCtx.fillStyle = 'rgba(0,0,0,0.38)';
        tCtx.beginPath();
        tCtx.arc(tree.x + 6, tree.y + 8, tree.r, 0, Math.PI * 2);
        tCtx.fill();

        const g1 = tCtx.createRadialGradient(tree.x - 6, tree.y - 6, 3, tree.x, tree.y, tree.r);
        g1.addColorStop(0, '#22C55E');
        g1.addColorStop(0.6, '#15803D');
        g1.addColorStop(1, '#14532D');
        tCtx.fillStyle = g1;
        tCtx.beginPath();
        tCtx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
        tCtx.fill();
      }
    }

    const skids: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }> = [];
    const smokes: SmokePuff[] = [];

    let countdown = 2.0;
    let raceStarted = false;
    let raceClock = 0;
    let hudTimer = 0;
    let finishWait = -1;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    sound.tick();

    const stage = stageFor(canvasRef.current, 'sport');
    if (stage) {
      stage.floor(trackCanvas, .17);
      speedway(stage, TREES, BOOST_PADS);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!raceStarted) {
        countdown -= dt;
        setBanner(`Starting in ${Math.max(1, Math.ceil(countdown))}...`);
        if (countdown <= 0) {
          raceStarted = true;
          setBanner(null);
          sound.go();
        }
      } else {
        raceClock += dt;

        for (let i = 0; i < racers.length; i++) {
          const car = racers[i];
          if (car.finished) {
            car.speed *= Math.pow(0.2, dt);
            car.x += Math.cos(car.angle) * car.speed * dt;
            car.y += Math.sin(car.angle) * car.speed * dt;
            continue;
          }

          let steer = 0;
          let gas = false;
          let wantNitro = false;

          if (car.isBot) {
            const wp = TRACK_WAYPOINTS[car.nextWaypoint];
            const desiredAngle = Math.atan2(wp.y - car.y, wp.x - car.x);
            let diff = desiredAngle - car.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            steer = Math.max(-1, Math.min(1, diff * 2.1));
            gas = true;
            if (Math.abs(diff) < 0.2 && car.nitro > 0.85 && Math.random() < 0.03) {
              wantNitro = true;
            }
          } else {
            const input = inputsRef.current[car.id];
            if (input && input.kind === 'steer') {
              steer = Math.max(-1, Math.min(1, input.steerAngle ?? 0));
              gas = Boolean(input.gas);
              wantNitro = Boolean(input.nitro);
            }
            if (i === 0) {
              const kb = keyboardRef.current;
              if (kb.left) steer = -1;
              if (kb.right) steer = 1;
              if (kb.gas) gas = true;
              if (kb.nitro) wantNitro = true;
            }
          }

          car.steerVisual += (steer - car.steerVisual) * Math.min(1, dt * 14);

          car.nitro = Math.min(1, car.nitro + dt * 0.14);
          if (wantNitro && car.nitro > 0.35 && car.nitroActive <= 0) {
            car.nitroActive = 0.78;
            car.nitro = Math.max(0, car.nitro - 0.55);
            sound.dash();
            if (!car.isBot) onVibrate(car.id, 45);
          }
          if (car.nitroActive > 0) car.nitroActive = Math.max(0, car.nitroActive - dt);

          const distTrack = minDistanceToTrack(car.x, car.y);
          const offRoad = distTrack > 54;

          const topSpeed = (car.nitroActive > 0 ? 455 : 330) * (offRoad ? 0.58 : 1) * (car.isBot ? 0.92 : 1);
          const accel = gas ? (car.nitroActive > 0 ? 530 : 335) : 0;

          if (gas || car.nitroActive > 0) {
            car.speed = Math.min(topSpeed, car.speed + accel * dt);
          } else {
            car.speed = Math.max(0, car.speed - 210 * dt);
          }

          const turnRate = 3.15 * (0.4 + Math.min(1, car.speed / 220) * 0.6);
          car.angle += steer * turnRate * dt;

          const prevX = car.x;
          const prevY = car.y;

          const targetVx = Math.cos(car.angle) * car.speed;
          const targetVy = Math.sin(car.angle) * car.speed;
          const grip = offRoad ? 4.5 : 8.5;
          car.vx += (targetVx - car.vx) * Math.min(1, grip * dt);
          car.vy += (targetVy - car.vy) * Math.min(1, grip * dt);

          car.x = Math.max(36, Math.min(CANVAS_W - 36, car.x + car.vx * dt));
          car.y = Math.max(36, Math.min(CANVAS_H - 36, car.y + car.vy * dt));

          if ((Math.abs(steer) > 0.55 && car.speed > 195) || offRoad) {
            skids.push({ x1: prevX, y1: prevY, x2: car.x, y2: car.y, alpha: offRoad ? 0.25 : 0.42 });
            if (skids.length > 320) skids.shift();
            if (Math.random() < 0.45) {
              smokes.push({
                x: car.x - Math.cos(car.angle) * 14,
                y: car.y - Math.sin(car.angle) * 14,
                r: 4 + Math.random() * 4,
                life: 0.45,
              });
            }
          }

          for (const pad of BOOST_PADS) {
            if (Math.hypot(car.x - pad.x, car.y - pad.y) < 34 && car.nitroActive <= 0.1) {
              car.nitroActive = 0.65;
              sound.dash();
              if (!car.isBot) onVibrate(car.id, 30);
            }
          }

          const wp = TRACK_WAYPOINTS[car.nextWaypoint];
          if (Math.hypot(car.x - wp.x, car.y - wp.y) < 92) {
            car.nextWaypoint = (car.nextWaypoint + 1) % TRACK_WAYPOINTS.length;
            if (car.nextWaypoint === 1) {
              if (car.lap >= TOTAL_LAPS) {
                car.finished = true;
                car.finishTime = raceClock;
                sound.success();
                if (!car.isBot) onVibrate(car.id, [60, 40, 80]);
              } else {
                car.lap += 1;
                sound.lap();
                if (!car.isBot) onVibrate(car.id, 40);
              }
            }
          }

          const nextWp = TRACK_WAYPOINTS[car.nextWaypoint];
          const wpDist = Math.hypot(car.x - nextWp.x, car.y - nextWp.y);
          car.progress =
            (car.finished ? TOTAL_LAPS + 1 : car.lap) * 1000 +
            ((car.nextWaypoint === 0 ? TRACK_WAYPOINTS.length : car.nextWaypoint) * 80 - wpDist * 0.1);
        }

        for (let i = 0; i < racers.length; i++) {
          for (let j = i + 1; j < racers.length; j++) {
            const a = racers[i];
            const b = racers[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 28 && dist > 0.01) {
              const nx = dx / dist;
              const ny = dy / dist;
              const push = (28 - dist) * 0.5;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;
            }
          }
        }

        const humanRacers = racers.filter((r) => !r.isBot);
        const allFinished =
          racers.every((r) => r.finished) ||
          (humanRacers.length > 0 && humanRacers.every((r) => r.finished) && finishWait > 2.5);
        if (racers.some((r) => r.finished) && finishWait < 0) {
          finishWait = 0;
        }
        if (finishWait >= 0) finishWait += dt;

        if (allFinished || finishWait > 5.0) {
          sound.victory();
          const sorted = [...racers].sort((a, b) => {
            if (a.finished && b.finished) return a.finishTime - b.finishTime;
            if (a.finished) return -1;
            if (b.finished) return 1;
            return b.progress - a.progress;
          });
          const ptsTable = [100, 75, 55, 40, 30, 20, 15, 10];
          const standings: GameStanding[] = sorted.map((r, idx) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            isBot: r.isBot,
            points: ptsTable[idx] ?? 10,
            detail: r.finished ? `${r.finishTime.toFixed(1)}s · Finished` : `Lap ${r.lap}/${TOTAL_LAPS}`,
          }));
          onGameOver(standings);
          return;
        }
      }

      for (let i = smokes.length - 1; i >= 0; i--) {
        smokes[i].life -= dt;
        smokes[i].r += dt * 14;
        if (smokes[i].life <= 0) smokes.splice(i, 1);
      }

      hudTimer += dt;
      if (hudTimer >= 0.18) {
        hudTimer = 0;
        const sorted = [...racers].sort((a, b) => b.progress - a.progress);
        setRaceOrder(
          sorted.map((r) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            lap: r.lap,
            finished: r.finished,
          }))
        );

        sorted.forEach((r, idx) => {
          if (r.isBot || r.id === 'local_p1') return;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'turbo-racer',
              rank: idx + 1,
              lap: r.lap,
              totalLaps: TOTAL_LAPS,
              cooldownPct: r.nitro,
              promptTitle: r.finished ? `Finished #${idx + 1}!` : `Pos #${idx + 1} · Lap ${r.lap}/${TOTAL_LAPS}`,
            },
            r.id
          );
        });
      }

      if (stage) {
        stage.begin(now);
        race(stage, racers, smokes);
        stage.draw();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(trackCanvas, 0, 0);

          // Boost chevron strips
          for (const pad of BOOST_PADS) {
            ctx.save();
            ctx.translate(pad.x, pad.y);
            ctx.rotate(pad.angle);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
            ctx.strokeStyle = '#34D399';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-26, -18, 52, 36, 7);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#6EE7B7';
            ctx.font = '700 14px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('>>>', 0, 5);
            ctx.restore();
          }

          // Skid marks
          for (const sk of skids) {
            ctx.strokeStyle = `rgba(12, 14, 18, ${sk.alpha})`;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(sk.x1, sk.y1);
            ctx.lineTo(sk.x2, sk.y2);
            ctx.stroke();
          }

          // Tire drift smoke
          for (const sm of smokes) {
            ctx.fillStyle = `rgba(226, 232, 240, ${sm.life * 0.6})`;
            ctx.beginPath();
            ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
            ctx.fill();
          }

          // Open-Wheel Formula Cars
          for (const car of racers) {
            ctx.save();
            ctx.translate(car.x, car.y);
            ctx.rotate(car.angle);

            // Nitro flame
            if (car.nitroActive > 0) {
              ctx.fillStyle = '#38BDF8';
              ctx.beginPath();
              ctx.moveTo(-19, -4);
              ctx.lineTo(-36 - Math.random() * 10, 0);
              ctx.lineTo(-19, 4);
              ctx.closePath();
              ctx.fill();
            }

            // Drop shadow
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.roundRect(-18, -11, 38, 25, 6);
            ctx.fill();

            // Rear wheels
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(-15, -13, 9, 5);
            ctx.fillRect(-15, 8, 9, 5);

            // Front steerable wheels
            for (const wy of [-11, 11]) {
              ctx.save();
              ctx.translate(10, wy);
              ctx.rotate(car.steerVisual * 0.4);
              ctx.fillStyle = '#0F172A';
              ctx.fillRect(-4, -2.5, 8, 5);
              ctx.restore();
            }

            // Rear wing spoiler
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(-19, -11, 5, 22);

            // Sculpted body chassis
            const bodyGrad = ctx.createLinearGradient(-16, -9, 18, 9);
            bodyGrad.addColorStop(0, car.color);
            bodyGrad.addColorStop(1, '#F8FAFC');
            ctx.fillStyle = car.color;
            ctx.beginPath();
            ctx.moveTo(-16, -7);
            ctx.lineTo(6, -8);
            ctx.lineTo(19, -3);
            ctx.lineTo(19, 3);
            ctx.lineTo(6, 8);
            ctx.lineTo(-16, 7);
            ctx.closePath();
            ctx.fill();

            // Front wing
            ctx.fillStyle = '#F8FAFC';
            ctx.fillRect(15, -10, 4, 20);

            // Cockpit & driver helmet
            ctx.fillStyle = '#0F172A';
            ctx.beginPath();
            ctx.ellipse(-2, 0, 6, 4.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(-1, 0, 3.2, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();

            // Nameplate
            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
            const lw = ctx.measureText(car.name).width + 10;
            ctx.beginPath();
            ctx.roundRect(car.x - lw / 2, car.y - 31, lw, 16, 4);
            ctx.fill();
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(car.name, car.x, car.y - 19);
          }

          // Overhead Start/Finish Steel Gantry Bridge (drawn above cars!)
          ctx.save();
          ctx.translate(TRACK_WAYPOINTS[0].x, TRACK_WAYPOINTS[0].y);
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(4, -64, 16, 128);
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(-6, -66, 12, 132);
          ctx.fillStyle = '#FF5A36';
          ctx.fillRect(-4, -54, 8, 108);
          ctx.restore();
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
      <div className="relative flex-1 bg-[#102117] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-full object-contain max-h-[72vh]"
        />
        {banner && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="px-8 py-4 rounded-2xl bg-[#0E1117]/92 border border-white/15 shadow-2xl">
              <p className="font-display text-3xl md:text-4xl font-bold text-white">{banner}</p>
            </div>
          </div>
        )}
      </div>

      <aside className="w-full lg:w-72 shrink-0 bg-[#161B22] rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-3 mb-4">
            <h3 className="font-display text-lg font-bold text-white">Live Race Order</h3>
            <span className="font-mono text-xs text-slate-400 tabular-nums">{TOTAL_LAPS} Laps</span>
          </div>
          <div className="space-y-2.5">
            {raceOrder.map((row, idx) => (
              <div
                key={row.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#1F2630] border border-white/10"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs text-slate-400 w-5 tabular-nums">
                    #{idx + 1}
                  </span>
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="text-sm font-medium text-white truncate">{row.name}</span>
                </div>
                <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0 ml-2">
                  {row.finished ? 'FIN' : `L${row.lap}/${TOTAL_LAPS}`}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1.5">
          <p className="font-medium text-slate-300">Controls</p>
          <p>Phone: Left/Right steer paddles + Gas & Nitro triggers.</p>
          <p>Keyboard fallback: Arrow keys / WASD + Space.</p>
        </div>
      </aside>
    </div>
  );
}
