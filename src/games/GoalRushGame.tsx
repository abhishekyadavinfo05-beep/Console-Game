import { stageFor } from '../shared/arena/stage';
import { character, matchBall } from '../shared/arena/characters';
import { celebration, stadium } from '../shared/arena/outdoors';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface GoalRushGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Striker {
  id: string;
  name: string;
  color: string;
  team: 'LEFT' | 'RIGHT';
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  kickCooldown: number;
  kickFlash: number;
  goals: number;
  touches: number;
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
const PITCH_X = 90;
const PITCH_Y = 70;
const PITCH_W = CANVAS_W - 180;
const PITCH_H = CANVAS_H - 140;
const GOAL_H = 190;
const GOAL_TOP = CANVAS_H / 2 - GOAL_H / 2;
const GOAL_BOT = CANVAS_H / 2 + GOAL_H / 2;
const MATCH_SECONDS = 75;

export function GoalRushGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: GoalRushGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState({ leftScore: 0, rightScore: 0, timeLeft: MATCH_SECONDS, banner: 'Kick Off!' });
  const keyboardRef = useRef({ up: false, down: false, left: false, right: false, kick: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ') keyboardRef.current.kick = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ') keyboardRef.current.kick = false;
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
      list.push({ id: 'local_p1', name: 'Striker 1', color: '#FF5A36', isBot: false });
    }

    if (fillBots) {
      const botNames = ['Leo (Bot)', 'Maya (Bot)', 'Zidane (Bot)'];
      let bIdx = 0;
      while (list.length < 4) {
        list.push({
          id: `bot_${bIdx}`,
          name: botNames[bIdx % botNames.length],
          color: bIdx % 2 === 0 ? '#3B82F6' : '#F59E0B',
          isBot: true,
        });
        bIdx++;
      }
    }

    const strikers: Striker[] = list.map((p, idx) => {
      const team: 'LEFT' | 'RIGHT' = idx % 2 === 0 ? 'LEFT' : 'RIGHT';
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        team,
        isBot: p.isBot,
        x: team === 'LEFT' ? 350 : 850,
        y: 250 + ((idx % 2) * 180),
        vx: 0,
        vy: 0,
        angle: team === 'LEFT' ? 0 : Math.PI,
        kickCooldown: 0,
        kickFlash: 0,
        goals: 0,
        touches: 0,
      };
    });

    // Pre-render striped stadium pitch + corner floodlights
    const pitchCanvas = document.createElement('canvas');
    pitchCanvas.width = CANVAS_W;
    pitchCanvas.height = CANVAS_H;
    const pCtx = pitchCanvas.getContext('2d');
    if (pCtx) {
      pCtx.fillStyle = '#0B131E';
      pCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Striped Emerald Grass Pitch
      const stripeCount = 10;
      const stripeW = PITCH_W / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        pCtx.fillStyle = i % 2 === 0 ? '#14532D' : '#166534';
        pCtx.fillRect(PITCH_X + i * stripeW, PITCH_Y, stripeW + 1, PITCH_H);
      }

      // Crisp White Pitch Markings
      pCtx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
      pCtx.lineWidth = 3;
      pCtx.strokeRect(PITCH_X, PITCH_Y, PITCH_W, PITCH_H);

      // Halfway line & center circle
      pCtx.beginPath();
      pCtx.moveTo(CANVAS_W / 2, PITCH_Y);
      pCtx.lineTo(CANVAS_W / 2, PITCH_Y + PITCH_H);
      pCtx.stroke();

      pCtx.beginPath();
      pCtx.arc(CANVAS_W / 2, CANVAS_H / 2, 82, 0, Math.PI * 2);
      pCtx.stroke();

      // Penalty boxes
      pCtx.strokeRect(PITCH_X, CANVAS_H / 2 - 140, 120, 280);
      pCtx.strokeRect(PITCH_X + PITCH_W - 120, CANVAS_H / 2 - 140, 120, 280);

      // Left & Right Goal Nets
      for (const side of ['LEFT', 'RIGHT'] as const) {
        const gx = side === 'LEFT' ? PITCH_X - 42 : PITCH_X + PITCH_W;
        pCtx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        pCtx.fillRect(gx, GOAL_TOP, 42, GOAL_H);
        pCtx.strokeStyle = 'rgba(255,255,255,0.22)';
        pCtx.lineWidth = 1;
        for (let nx = gx; nx <= gx + 42; nx += 10) {
          pCtx.beginPath();
          pCtx.moveTo(nx, GOAL_TOP);
          pCtx.lineTo(nx, GOAL_BOT);
          pCtx.stroke();
        }
        for (let ny = GOAL_TOP; ny <= GOAL_BOT; ny += 12) {
          pCtx.beginPath();
          pCtx.moveTo(gx, ny);
          pCtx.lineTo(gx + 42, ny);
          pCtx.stroke();
        }
        pCtx.strokeStyle = side === 'LEFT' ? '#FF5A36' : '#3B82F6';
        pCtx.lineWidth = 4;
        pCtx.strokeRect(gx, GOAL_TOP, 42, GOAL_H);
      }
    }

    const ball = { x: CANVAS_W / 2, y: CANVAS_H / 2, vx: 0, vy: 0, r: 16, spin: 0, lastTouchId: '' };
    const particles: Particle[] = [];

    let leftScore = 0;
    let rightScore = 0;
    let remaining = MATCH_SECONDS;
    let goalFreeze = 1.2;
    let bannerText = 'Kick Off!';
    let hudTimer = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    const resetPositions = () => {
      ball.x = CANVAS_W / 2;
      ball.y = CANVAS_H / 2;
      ball.vx = 0;
      ball.vy = 0;
      ball.lastTouchId = '';
      let lIdx = 0;
      let rIdx = 0;
      strikers.forEach((s) => {
        if (s.team === 'LEFT') {
          s.x = 340 - Math.floor(lIdx / 2) * 124;
          s.y = CANVAS_H / 2 + (lIdx % 2 === 0 ? -75 : 75);
          s.angle = 0;
          lIdx++;
        } else {
          s.x = 860 + Math.floor(rIdx / 2) * 124;
          s.y = CANVAS_H / 2 + (rIdx % 2 === 0 ? -75 : 75);
          s.angle = Math.PI;
          rIdx++;
        }
        s.vx = 0;
        s.vy = 0;
      });
    };

    resetPositions();
    sound.go();

    const stage = stageFor(canvasRef.current, 'sport');
    if (stage) {
      stadium(stage, pitchCanvas);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (goalFreeze > 0) {
        goalFreeze -= dt;
        if (goalFreeze <= 0) bannerText = '';
      } else {
        remaining -= dt;
        if (remaining <= 0) {
          sound.victory();
          const winTeam = leftScore > rightScore ? 'LEFT' : rightScore > leftScore ? 'RIGHT' : 'DRAW';
          onGameOver(
            [...strikers]
              .sort((a, b) => b.goals * 40 + b.touches - (a.goals * 40 + a.touches))
              .map((s) => ({
                id: s.id,
                name: s.name,
                color: s.color,
                isBot: s.isBot,
                points: s.goals * 50 + s.touches * 5 + (s.team === winTeam ? 60 : 0),
                detail: `${s.team === 'LEFT' ? 'Coral' : 'Cobalt'} Team · ${s.goals} Goals`,
              }))
          );
          return;
        }

        // Update Strikers
        for (let i = 0; i < strikers.length; i++) {
          const s = strikers[i];
          if (s.kickCooldown > 0) s.kickCooldown = Math.max(0, s.kickCooldown - dt);
          if (s.kickFlash > 0) s.kickFlash = Math.max(0, s.kickFlash - dt);

          let mx = 0;
          let my = 0;
          let wantKick = false;

          if (s.isBot) {
            const targetGoalX = s.team === 'LEFT' ? PITCH_X + PITCH_W : PITCH_X;
            const behindBallX = ball.x + (s.team === 'LEFT' ? -34 : 34);
            // Leave space for a closer teammate and cover the route back to goal.
            const distance = Math.hypot(ball.x - s.x, ball.y - s.y);
            const cover = strikers.some(other=>other.team===s.team &&
              Math.hypot(ball.x-other.x,ball.y-other.y)+42 < distance);
            const ownGoal = s.team==='LEFT' ? PITCH_X : PITCH_X+PITCH_W;
            const tx = cover ? ownGoal+(ball.x-ownGoal)*.46 : distance<95 ? ball.x : behindBallX;
            const ty = cover ? CANVAS_H*.5+(ball.y-CANVAS_H*.5)*.63 : ball.y;
            const a = Math.atan2(ty - s.y, tx - s.x);
            mx = Math.cos(a) * 0.85;
            my = Math.sin(a) * 0.85;
            if (Math.hypot(ball.x - s.x, ball.y - s.y) < 56 && s.kickCooldown <= 0) {
              const goalAngle = Math.atan2(CANVAS_H / 2 - s.y, targetGoalX - s.x);
              s.angle = goalAngle;
              wantKick = true;
            }
          } else {
            const input = inputsRef.current[s.id];
            if (input && input.kind === 'analog') {
              mx = input.dx ?? 0;
              my = input.dy ?? 0;
            }
            if (input?.kickPending) {
              wantKick = true;
              input.kickPending = false;
            }
            if (input && input.kind === 'button' && input.button === 'KICK' && input.pressed) {
              wantKick = true;
              input.pressed = false;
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
              if (kb.kick) {
                wantKick = true;
                kb.kick = false;
              }
            }
          }

          const mag = Math.hypot(mx, my);
          if (mag > 0.08) {
            const nx = mx / Math.max(1, mag);
            const ny = my / Math.max(1, mag);
            s.vx += nx * 1050 * dt;
            s.vy += ny * 1050 * dt;
            if (!s.isBot || !wantKick) s.angle = Math.atan2(ny, nx);
          }

          if (wantKick && s.kickCooldown <= 0) {
            s.kickCooldown = 0.65;
            s.kickFlash = 0.22;
            s.vx += Math.cos(s.angle) * 260;
            s.vy += Math.sin(s.angle) * 260;
            sound.dash();
            if (Math.hypot(ball.x - s.x, ball.y - s.y) < 62) {
              const contactAngle = Math.atan2(ball.y - s.y, ball.x - s.x);
              const aim = Math.atan2(Math.sin(s.angle-contactAngle),Math.cos(s.angle-contactAngle));
              const ka = contactAngle + Math.max(-.9,Math.min(.9,aim))*.8;
              ball.vx = Math.cos(ka) * 680;
              ball.vy = Math.sin(ka) * 680;
              ball.lastTouchId = s.id;
              s.touches += 1;
              sound.bump(1.4);
              if (!s.isBot) onVibrate(s.id, 45);
            }
          }

          s.vx *= Math.pow(0.12, dt);
          s.vy *= Math.pow(0.12, dt);
          s.x = Math.max(PITCH_X + 22, Math.min(PITCH_X + PITCH_W - 22, s.x + s.vx * dt));
          s.y = Math.max(PITCH_Y + 22, Math.min(PITCH_Y + PITCH_H - 22, s.y + s.vy * dt));

          // Striker-Ball dribble collision
          const dx = ball.x - s.x;
          const dy = ball.y - s.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 38 && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            ball.x = s.x + nx * 39;
            ball.y = s.y + ny * 39;
            const closing = (s.vx-ball.vx)*nx + (s.vy-ball.vy)*ny;
            if (closing > 0) {
              ball.vx += nx*(closing*1.22+55);
              ball.vy += ny*(closing*1.22+55);
            }
            ball.lastTouchId = s.id;
            s.touches += 1;
          }
        }

        for (let i=0;i<strikers.length;i++) for(let j=i+1;j<strikers.length;j++){
          const a=strikers[i], b=strikers[j];
          const d=Math.hypot(a.x-b.x,a.y-b.y);
          if(d>=44)continue;
          const dx=d ? (a.x-b.x)/d : 1, dy=d ? (a.y-b.y)/d : 0;
          const push=(44-d)/2;
          for(const player of [a,b]){
            const dir=player===a ? 1 : -1;
            player.x=Math.max(PITCH_X+22,Math.min(PITCH_X+PITCH_W-22,player.x+push*dx*dir));
            player.y=Math.max(PITCH_Y+22,Math.min(PITCH_Y+PITCH_H-22,player.y+push*dy*dir));
          }
        }

        // Update Ball physics
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.vx *= Math.pow(0.45, dt);
        ball.vy *= Math.pow(0.45, dt);
        ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;

        if (Math.hypot(ball.vx, ball.vy) > 360) {
          particles.push({
            x: ball.x,
            y: ball.y,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40,
            life: 0.25,
            maxLife: 0.25,
            color: '#FBBF24',
            size: 5,
          });
        }

        // Top & Bottom pitch walls
        if (ball.y < PITCH_Y + ball.r) {
          ball.y = PITCH_Y + ball.r;
          ball.vy = Math.abs(ball.vy) * 0.85;
          sound.tick();
        } else if (ball.y > PITCH_Y + PITCH_H - ball.r) {
          ball.y = PITCH_Y + PITCH_H - ball.r;
          ball.vy = -Math.abs(ball.vy) * 0.85;
          sound.tick();
        }

        // Goal Check or Side Bounce
        const inGoalY = ball.y > GOAL_TOP + 8 && ball.y < GOAL_BOT - 8;
        if (ball.x < PITCH_X + ball.r) {
          if (inGoalY) {
            rightScore += 1;
            const scorer = strikers.find((s) => s.id === ball.lastTouchId);
            if (scorer && scorer.team === 'RIGHT') scorer.goals += 1;
            bannerText = 'GOAL! Cobalt Scores!';
            goalFreeze = 1.6;
            sound.victory();
            resetPositions();
          } else {
            ball.x = PITCH_X + ball.r;
            ball.vx = Math.abs(ball.vx) * 0.85;
            sound.tick();
          }
        } else if (ball.x > PITCH_X + PITCH_W - ball.r) {
          if (inGoalY) {
            leftScore += 1;
            const scorer = strikers.find((s) => s.id === ball.lastTouchId);
            if (scorer && scorer.team === 'LEFT') scorer.goals += 1;
            bannerText = 'GOAL! Coral Scores!';
            goalFreeze = 1.6;
            sound.victory();
            resetPositions();
          } else {
            ball.x = PITCH_X + PITCH_W - ball.r;
            ball.vx = -Math.abs(ball.vx) * 0.85;
            sound.tick();
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].life -= dt;
        if (particles[i].life <= 0) particles.splice(i, 1);
      }

      hudTimer += dt;
      if (hudTimer >= 0.18) {
        hudTimer = 0;
        setHud({
          leftScore,
          rightScore,
          timeLeft: Math.max(0, Math.ceil(remaining)),
          banner: bannerText,
        });
        for (const s of strikers) {
          if (s.isBot || s.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'goal-rush',
              cooldownPct: s.kickCooldown / 0.65,
              promptTitle: `${s.team === 'LEFT' ? 'Coral' : 'Cobalt'} Team · ${leftScore} - ${rightScore}`,
              promptDetail: `${Math.ceil(remaining)}s left · ${s.goals} Goals`,
            },
            s.id
          );
        }
      }

      if (stage) {
        stage.begin(now);
        strikers.forEach((p, i) => character(stage, p, i, 'striker', p.kickFlash / .22));
        matchBall(stage, ball);
        stage.particles(particles);
        if (goalFreeze > 0 && bannerText.startsWith('GOAL')) {
          celebration(stage, goalFreeze, bannerText.includes('Coral') ? 0xff5631 : 0x277fff);
        }
        stage.draw();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(pitchCanvas, 0, 0);

          for (const pt of particles) {
            ctx.globalAlpha = pt.life / pt.maxLife;
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;

          // Strikers
          for (const s of strikers) {
            ctx.save();
            ctx.translate(s.x, s.y);

            if (s.kickFlash > 0) {
              ctx.strokeStyle = '#FBBF24';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(0, 0, 29, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = 'rgba(0,0,0,0.42)';
            ctx.beginPath();
            ctx.arc(0, 6, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = s.team === 'LEFT' ? '#FF5A36' : '#3B82F6';
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(0, 0, 15, 0, Math.PI * 2);
            ctx.fill();

            ctx.save();
            ctx.rotate(s.angle);
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.moveTo(19, 0);
            ctx.lineTo(10, -5);
            ctx.lineTo(10, 5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText(s.name, 0, -28);
            ctx.restore();
          }

          // Soccer Ball
          ctx.save();
          ctx.translate(ball.x, ball.y);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.arc(3, 6, ball.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.rotate(ball.spin);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();
          for (let k = 0; k < 5; k++) {
            const ka = (k * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(Math.cos(ka) * 11, Math.sin(ka) * 11, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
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
    <div className="flex flex-col gap-4 w-full">
      <div className="bg-[#161B22] border border-white/10 rounded-xl px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-[#FF5A36]" />
          <span className="font-display font-bold text-white">Coral Team</span>
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{hud.leftScore}</span>
        </div>
        <span className="font-mono text-lg font-bold text-amber-400 tabular-nums">{hud.timeLeft}s</span>
        <div className="flex items-center gap-3">
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{hud.rightScore}</span>
          <span className="font-display font-bold text-white">Cobalt Team</span>
          <span className="w-3 h-3 rounded-full bg-[#3B82F6]" />
        </div>
      </div>

      <div className="relative bg-[#0B131E] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-full object-contain max-h-[68vh]"
        />
        {hud.banner && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="px-8 py-4 rounded-2xl bg-[#0E1117]/92 border border-white/15 shadow-2xl">
              <p className="font-display text-3xl md:text-4xl font-bold text-white">{hud.banner}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
