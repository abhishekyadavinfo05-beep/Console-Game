import { stageFor } from '../shared/arena/stage';
import { kitchen, cook } from '../shared/arena/tables';
import { useEffect, useRef } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface KitchenRushGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

type HeldItem = 'NONE' | 'RAW_PATTY' | 'COOKED_BURGER' | 'SALAD_BOWL';

interface Chef {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  holding: HeldItem;
  score: number;
  ordersServed: number;
  botTarget: 'CRATE_PATTY' | 'GRILL' | 'CRATE_SALAD' | 'SERVE';
}

interface GrillSlot {
  x: number;
  y: number;
  state: 'EMPTY' | 'COOKING' | 'READY';
  progress: number; // 0..1
}

const CANVAS_W = 1200;
const CANVAS_H = 660;
const MATCH_SEC = 75;
const BOT_NAMES = ['ChefLeo', 'SousBot', 'Bistro', 'Sizzle'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

const STATIONS = {
  pattyCrate: { x: 185, y: 185, label: 'RAW PATTY' },
  saladCrate: { x: 185, y: 475, label: 'FRESH SALAD' },
  serveCounter: { x: 1015, y: 330, label: 'SERVE WINDOW' },
};

export function KitchenRushGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: KitchenRushGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const connected = players.filter((p) => p.connected);
    const chefs: Chef[] = connected.map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      x: 430 + (idx % 2) * 140,
      y: 230 + Math.floor(idx / 2) * 120,
      vx: 0,
      vy: 0,
      facing: 0,
      holding: 'NONE',
      score: 0,
      ordersServed: 0,
      botTarget: 'CRATE_PATTY',
    }));

    if (fillBots) {
      let b = 0;
      while (chefs.length < 4 && b < BOT_NAMES.length) {
        const idx = chefs.length;
        chefs.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          x: 430 + (idx % 2) * 140,
          y: 230 + Math.floor(idx / 2) * 120,
          vx: 0,
          vy: 0,
          facing: 0,
          holding: 'NONE',
          score: 0,
          ordersServed: 0,
          botTarget: b % 2 === 0 ? 'CRATE_PATTY' : 'CRATE_SALAD',
        });
        b++;
      }
    } else if (chefs.length === 0) {
      chefs.push({
        id: 'local-kb',
        name: 'Host Chef',
        color: '#FB923C',
        isBot: false,
        x: 500,
        y: 330,
        vx: 0,
        vy: 0,
        facing: 0,
        holding: 'NONE',
        score: 0,
        ordersServed: 0,
        botTarget: 'CRATE_PATTY',
      });
    }

    const grills: GrillSlot[] = [
      { x: 600, y: 205, state: 'EMPTY', progress: 0 },
      { x: 600, y: 455, state: 'EMPTY', progress: 0 },
    ];

    const orders: ('COOKED_BURGER' | 'SALAD_BOWL')[] = [
      'COOKED_BURGER',
      'SALAD_BOWL',
      'COOKED_BURGER',
    ];

    const keysDown = new Set<string>();
    let kbAction = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!keysDown.has(e.code) && (e.code === 'Space' || e.code === 'Enter')) {
        kbAction = true;
      }
      keysDown.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keysDown.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const startTime = performance.now();
    let lastTime = startTime;
    let lastHudSync = 0;
    let finished = false;
    let rafId = 0;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'kitchen-rush',
      promptTitle: 'Kitchen Rush',
      promptDetail: 'Move with Stick + Tap ACTION to grab, grill & serve!',
    });

    const performAction = (c: Chef) => {
      // 1. Near Patty Crate
      if (Math.hypot(c.x - STATIONS.pattyCrate.x, c.y - STATIONS.pattyCrate.y) < 92) {
        if (c.holding === 'NONE') {
          c.holding = 'RAW_PATTY';
          sound.tick();
          if (!c.isBot) onVibrate(c.id, 18);
          return;
        }
      }
      // 2. Near Salad Crate
      if (Math.hypot(c.x - STATIONS.saladCrate.x, c.y - STATIONS.saladCrate.y) < 92) {
        if (c.holding === 'NONE') {
          c.holding = 'SALAD_BOWL';
          sound.tick();
          if (!c.isBot) onVibrate(c.id, 18);
          return;
        }
      }
      // 3. Near Grills
      for (const g of grills) {
        if (Math.hypot(c.x - g.x, c.y - g.y) < 88) {
          if (c.holding === 'RAW_PATTY' && g.state === 'EMPTY') {
            c.holding = 'NONE';
            g.state = 'COOKING';
            g.progress = 0;
            sound.dash();
            if (!c.isBot) onVibrate(c.id, 22);
            return;
          }
          if (c.holding === 'NONE' && g.state === 'READY') {
            c.holding = 'COOKED_BURGER';
            g.state = 'EMPTY';
            g.progress = 0;
            sound.success();
            if (!c.isBot) onVibrate(c.id, 24);
            return;
          }
        }
      }
      // 4. Near Serve Window
      if (Math.hypot(c.x - STATIONS.serveCounter.x, c.y - STATIONS.serveCounter.y) < 105) {
        if (c.holding === 'COOKED_BURGER' || c.holding === 'SALAD_BOWL') {
          const matchIdx = orders.indexOf(c.holding);
          const pts = matchIdx !== -1 ? 260 : 120;
          if (matchIdx !== -1) {
            orders.splice(matchIdx, 1);
            orders.push(Math.random() < 0.55 ? 'COOKED_BURGER' : 'SALAD_BOWL');
          }
          c.holding = 'NONE';
          c.score += pts;
          c.ordersServed += 1;
          sound.lap();
          if (!c.isBot) onVibrate(c.id, [35, 25, 45]);
        }
      }
    };

    const stage = stageFor(canvasRef.current, 'warm');
    if (stage) {
      kitchen(stage);
    }
    const frame = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeLeft = Math.max(0, Math.ceil(MATCH_SEC - (now - startTime) / 1000));

      // Update grills
      for (const g of grills) {
        if (g.state === 'COOKING') {
          g.progress += dt / 2.6;
          if (g.progress >= 1) {
            g.progress = 1;
            g.state = 'READY';
            sound.tick();
          }
        }
      }

      // Update chefs
      for (let i = 0; i < chefs.length; i++) {
        const c = chefs[i];
        let dx = 0;
        let dy = 0;
        let wantAct = false;

        if (c.isBot) {
          let tx = STATIONS.pattyCrate.x;
          let ty = STATIONS.pattyCrate.y;

          if (c.holding === 'COOKED_BURGER' || c.holding === 'SALAD_BOWL') {
            tx = STATIONS.serveCounter.x - 45;
            ty = STATIONS.serveCounter.y;
          } else if (c.holding === 'RAW_PATTY') {
            const g = grills.find((gr) => gr.state === 'EMPTY') ?? grills[0];
            tx = g.x;
            ty = g.y;
          } else {
            const readyGrill = grills.find((gr) => gr.state === 'READY');
            if (readyGrill) {
              tx = readyGrill.x;
              ty = readyGrill.y;
            } else if (orders[0] === 'SALAD_BOWL') {
              tx = STATIONS.saladCrate.x + 45;
              ty = STATIONS.saladCrate.y;
            } else {
              tx = STATIONS.pattyCrate.x + 45;
              ty = STATIONS.pattyCrate.y;
            }
          }

          const dist = Math.hypot(tx - c.x, ty - c.y);
          if (dist > 34) {
            dx = (tx - c.x) / dist;
            dy = (ty - c.y) / dist;
          } else {
            wantAct = true;
          }
        } else {
          const inp = inputsRef.current[c.id];
          if (inp) {
            dx = inp.dx ?? 0;
            dy = inp.dy ?? 0;
            if (inp.boostPending || inp.firePending || inp.kickPending || inp.attackPending) {
              wantAct = true;
              inp.boostPending = false;
              inp.firePending = false;
              inp.kickPending = false;
              inp.attackPending = false;
            }
          }
          if (i === 0) {
            if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) dx = -1;
            if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) dx = 1;
            if (keysDown.has('ArrowUp') || keysDown.has('KeyW')) dy = -1;
            if (keysDown.has('ArrowDown') || keysDown.has('KeyS')) dy = 1;
            if (kbAction) {
              wantAct = true;
              kbAction = false;
            }
          }
        }

        const mag = Math.hypot(dx, dy);
        if (mag > 0.1) {
          const ndx = dx / Math.max(1, mag);
          const ndy = dy / Math.max(1, mag);
          c.vx = ndx * 290;
          c.vy = ndy * 290;
          c.facing = Math.atan2(ndy, ndx);
        } else {
          c.vx *= 0.72;
          c.vy *= 0.72;
        }

        c.x = Math.max(145, Math.min(CANVAS_W - 145, c.x + c.vx * dt));
        c.y = Math.max(115, Math.min(CANVAS_H - 95, c.y + c.vy * dt));

        if (wantAct) performAction(c);
      }

      if (now - lastHudSync > 420) {
        lastHudSync = now;
        for (const c of chefs) {
          if (c.isBot) continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'kitchen-rush',
              roundScore: c.score,
              promptTitle:
                c.holding === 'NONE'
                  ? 'Hands Empty · Grab Food'
                  : `Holding: ${c.holding.replace('_', ' ')}`,
              promptDetail: `Orders Served: ${c.ordersServed}`,
            },
            c.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        cook(stage, chefs, grills);
        stage.draw();
      } else {
        // RENDER STYLIZED KITCHEN FLOOR
        ctx.fillStyle = '#292524';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Checkerboard warm diner floor tiles
        const tile = 56;
        for (let y = 90; y < CANVAS_H - 50; y += tile) {
          for (let x = 90; x < CANVAS_W - 90; x += tile) {
            const even = ((Math.floor(x / tile) + Math.floor(y / tile)) % 2) === 0;
            ctx.fillStyle = even ? '#FEF3C7' : '#FDE68A';
            ctx.fillRect(x, y, tile, tile);
          }
        }

        // Ingredient Crates (Left)
        const drawCrate = (x: number, y: number, title: string, accent: string) => {
          ctx.fillStyle = '#78350F';
          ctx.beginPath();
          ctx.roundRect(x - 52, y - 52, 104, 104, 14);
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(x, y - 8, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 12px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(title, x, y + 36);
        };
        drawCrate(STATIONS.pattyCrate.x, STATIONS.pattyCrate.y, 'RAW PATTY', '#EF4444');
        drawCrate(STATIONS.saladCrate.x, STATIONS.saladCrate.y, 'SALAD', '#22C55E');

        // Center Island Grills
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(530, 145, 140, 370, 16);
        ctx.fill();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 4;
        ctx.stroke();

        for (const g of grills) {
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.roundRect(g.x - 44, g.y - 44, 88, 88, 12);
          ctx.fill();

          if (g.state === 'COOKING') {
            ctx.fillStyle = '#B91C1C';
            ctx.beginPath();
            ctx.arc(g.x, g.y, 24, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(g.x, g.y, 35, -Math.PI / 2, -Math.PI / 2 + g.progress * Math.PI * 2);
            ctx.stroke();
          } else if (g.state === 'READY') {
            ctx.fillStyle = '#F59E0B';
            ctx.beginPath();
            ctx.arc(g.x, g.y, 25, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#10B981';
            ctx.font = '800 12px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('READY!', g.x, g.y + 42);
          } else {
            ctx.fillStyle = '#64748B';
            ctx.font = '700 11px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('GRILL', g.x, g.y + 4);
          }
        }

        // Serve Window (Right)
        ctx.fillStyle = '#0F766E';
        ctx.beginPath();
        ctx.roundRect(STATIONS.serveCounter.x - 54, STATIONS.serveCounter.y - 110, 108, 220, 16);
        ctx.fill();
        ctx.strokeStyle = '#5EEAD4';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 14px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SERVE', STATIONS.serveCounter.x, STATIONS.serveCounter.y - 8);
        ctx.fillText('HERE', STATIONS.serveCounter.x, STATIONS.serveCounter.y + 12);

        // Chefs
        for (const c of chefs) {
          ctx.save();
          ctx.translate(c.x, c.y);

          // Shadow
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          ctx.ellipse(0, 12, 24, 14, 0, 0, Math.PI * 2);
          ctx.fill();

          // Body + Chef Hat
          ctx.fillStyle = c.color;
          ctx.beginPath();
          ctx.arc(0, 0, 23, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(0, -4, 12, 0, Math.PI * 2);
          ctx.fill();

          // Held item badge in hands
          if (c.holding !== 'NONE') {
            const hx = Math.cos(c.facing) * 26;
            const hy = Math.sin(c.facing) * 26;
            ctx.fillStyle =
              c.holding === 'RAW_PATTY'
                ? '#EF4444'
                : c.holding === 'COOKED_BURGER'
                ? '#F59E0B'
                : '#22C55E';
            ctx.beginPath();
            ctx.arc(hx, hy, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          ctx.fillStyle = '#0F172A';
          ctx.font = '700 12px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(c.name, 0, -30);
          ctx.restore();
        }
      }

      // Top Order Tickets & Clock
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(0, 0, CANVAS_W, 74);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 19px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('KITCHEN RUSH · ORDERS:', 24, 44);

      orders.forEach((ord, idx) => {
        const tx = 295 + idx * 170;
        ctx.fillStyle = ord === 'COOKED_BURGER' ? '#F59E0B' : '#22C55E';
        ctx.beginPath();
        ctx.roundRect(tx, 16, 152, 42, 10);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '800 13px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ord === 'COOKED_BURGER' ? 'GRILL BURGER' : 'FRESH SALAD', tx + 76, 42);
      });

      ctx.fillStyle = timeLeft <= 10 ? '#EF4444' : '#FFFFFF';
      ctx.font = '700 26px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${timeLeft}s`, CANVAS_W - 26, 46);

      // Bottom Scoreboard
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(0, CANVAS_H - 52, CANVAS_W, 52);
      chefs.forEach((c, idx) => {
        const sx = 40 + idx * 285;
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(sx, CANVAS_H - 26, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 15px Outfit, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${c.name}: ${c.score} pts`, sx + 16, CANVAS_H - 21);
      });

      if (timeLeft <= 0) {
        finished = true;
        sound.victory();
        const sorted = [...chefs].sort((a, b) => b.score - a.score);
        onGameOver(
          sorted.map((c) => ({
            id: c.id,
            name: c.name,
            color: c.color,
            isBot: c.isBot,
            points: c.score,
            detail: `${c.ordersServed} Orders Served`,
          }))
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
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#292524] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block aspect-[1200/660]"
        />
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: Stick to move + DASH to pick up/grill/serve | Keyboard fallback: WASD/Arrows + Space
      </p>
    </div>
  );
}
