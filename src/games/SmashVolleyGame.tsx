import { stageFor } from '../shared/arena/stage';
import { character, matchBall } from '../shared/arena/characters';
import { landscape } from '../shared/arena/outdoors';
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
        x: team === 'LEFT' ? 185 + Math.floor(idx / 2)*105 : 1015 - Math.floor(idx / 2)*105,
        y: FLOOR_Y - 24,
        vx: 0,
        vy: 0,
        onGround: true,
        hits: 0,
      };
    });

    const ball = { x: 300, y: 210, vx: 120, vy: 0, r: 20 };
    // Each defender gets one read per shot. A harder spike reduces the
    // reaction window and makes it harder to predict the landing point.
    const reads = athletes.map(() => ({ delay: 0, error: 0 }));
    let rally = 0;
    let contactDelay = 0;
    const readShot = () => {
      const spread = Math.min(120, 40 + rally*13);
      for(const read of reads){
        read.delay = .14 + Math.random()*.26;
        read.error = (Math.random()-.5)*2*spread;
      }
    };
    readShot();
    let leftScore = 0;
    let rightScore = 0;
    let servePause = 1.0;
    let bannerText = 'Serve!';
    let hudTimer = 0;
    let cancelled = false;
    let lastTime = performance.now();
    let rafId = 0;

    const resetServe = (side: 'LEFT' | 'RIGHT') => {
      rally = 0;
      readShot();
      ball.x = side === 'LEFT' ? 300 : 900;
      ball.y = 190;
      ball.vx = side === 'LEFT' ? 90 : -90;
      ball.vy = 0;
      servePause = 1.0;
    };

    sound.go();

    const stage = stageFor(canvasRef.current, 'beach');
    if (stage) {
      landscape(stage, true);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (servePause > 0) {
        servePause -= dt;
        if (servePause <= 0) bannerText = '';
      } else {
        contactDelay -= dt;
        const timeToFloor = (ball.vy + Math.sqrt(ball.vy**2+1720*Math.max(0,FLOOR_Y-45-ball.y))) / 860;
        const landing = Math.max(45, Math.min(CANVAS_W-45,ball.x+timeToFloor*ball.vx));
        for (let i = 0; i < athletes.length; i++) {
          const a = athletes[i];
          let moveX = 0;
          let wantJump = false;

          if (a.isBot) {
            const read=reads[i];
            read.delay -= dt;
            const onMySide = a.team === 'LEFT' ? landing < NET_X : landing > NET_X;
            const homeX = a.team === 'LEFT' ? 185 + Math.floor(i / 2)*105 : 1015 - Math.floor(i / 2)*105;
            const nearest = !athletes.some(other => other.team===a.team &&
              Math.abs(landing-other.x)+20<Math.abs(landing-a.x));
            const defending = onMySide && nearest && read.delay<=0;
            const targetX = defending ? landing + read.error : homeX;
            moveX = Math.max(-1, Math.min(1, (targetX - a.x) * 0.024));
            if(defending && ball.vy>0 && Math.abs(ball.x-a.x)<64 && ball.y>318 && ball.y<470 && a.onGround) {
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
              if (kb.left || kb.right) moveX = (kb.right ? 1 : 0) - (kb.left ? 1 : 0);
              if (kb.jump) {
                wantJump = true;
                kb.jump = false;
              }
            }
          }

          a.vx += (moveX*360 - a.vx) * (1-Math.exp(-24*dt));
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
          const dy = ball.y - (a.y - 16);
          const dist = Math.hypot(dx, dy);
          if (contactDelay <= 0 && dist < 46 && dist > .01 && ball.vy > a.vy - 40) {
            const nx = dx / dist;
            const side = a.team==='LEFT' ? 1 : -1;
            ball.x = a.x + nx*35;
            ball.y = a.y - 61;
            const spikeBoost = a.onGround ? 1 : 1.25;
            // Aim beyond the net. Running into the ball drives a deeper shot.
            const target = NET_X + side*(175+Math.random()*225) + nx*102 + a.vx*.24;
            ball.vy = a.onGround ? -620 : -495;
            const travel = (-ball.vy + Math.sqrt(ball.vy**2+1720*(FLOOR_Y-45-ball.y)))/860;
            ball.vx = (target-ball.x)/travel;
            rally++;
            contactDelay = .22;
            readShot();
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
                .sort((a, b) => a.team === b.team ? b.hits-a.hits : a.team === winTeam ? -1 : 1)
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

      if (stage) {
        stage.begin(now);
        athletes.forEach((p, i) => character(stage, { ...p, y: p.y + 24, angle: p.team === 'LEFT' ? .45 : Math.PI - .45 }, i, 'volley', p.onGround ? 0 : 1));
        if(!servePause && rally>0) {
          for(let j=1;j<=9;j++)
            stage.dot(ball.x-ball.vx*j*.008,stage.y(ball.y-ball.vy*j*.008),8,14-j,0xffa341);
          stage.tag('Rally '+rally,NET_X,90);
        }
        matchBall(stage, ball, true);
        stage.draw();
      } else {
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
