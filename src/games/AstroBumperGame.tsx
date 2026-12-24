import { stageFor } from '../shared/arena/stage';
import { satellite, traces } from '../shared/arena/arcade';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';

export interface GameStanding {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  points: number;
  detail: string;
}

interface AstroBumperGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Pod {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  alive: boolean;
  fallScale: number;
  fallSpin: number;
  dashCooldown: number;
  dashTimer: number;
  lastHitBy: string | null;
  lastHitTime: number;
  roundWins: number;
  kos: number;
  botTargetAngle: number;
  botThinkTimer: number;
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

interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  color: string;
}

const BOT_NAMES = ['Orbit', 'Vega', 'Nova', 'Pulse', 'Quasar', 'Zenith'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];
const TOTAL_ROUNDS = 3;
const CANVAS_W = 1200;
const CANVAS_H = 680;
const ARENA_CX = CANVAS_W / 2;
const ARENA_CY = CANVAS_H / 2;
const INITIAL_ARENA_R = 295;
const MIN_ARENA_R = 128;

export function AstroBumperGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: AstroBumperGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hudState, setHudState] = useState<{
    round: number;
    banner: string | null;
    scoreboard: Array<{ id: string; name: string; color: string; wins: number; kos: number; alive: boolean; isBot: boolean }>;
  }>({
    round: 1,
    banner: 'Round 1 — Ready!',
    scoreboard: [],
  });

  const keyboardRef = useRef({ up: false, down: false, left: false, right: false, dash: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = true;
      if (e.key === ' ') keyboardRef.current.dash = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keyboardRef.current.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keyboardRef.current.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyboardRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyboardRef.current.right = false;
      if (e.key === ' ') keyboardRef.current.dash = false;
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
    const participants: Array<{ id: string; name: string; color: string; isBot: boolean }> =
      activeHumans.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
      }));

    if (participants.length === 0) {
      participants.push({
        id: 'local_p1',
        name: 'Keyboard Pilot',
        color: '#FF5A36',
        isBot: false,
      });
    }

    if (fillBots) {
      const targetCount = Math.max(4, participants.length);
      let botIdx = 0;
      while (participants.length < targetCount && participants.length < 8) {
        participants.push({
          id: `bot_${botIdx}`,
          name: `${BOT_NAMES[botIdx % BOT_NAMES.length]} (Bot)`,
          color: BOT_COLORS[botIdx % BOT_COLORS.length],
          isBot: true,
        });
        botIdx++;
      }
    }

    const pods: Pod[] = participants.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      x: ARENA_CX,
      y: ARENA_CY,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 25,
      alive: true,
      fallScale: 1,
      fallSpin: 0,
      dashCooldown: 0,
      dashTimer: 0,
      lastHitBy: null,
      lastHitTime: 0,
      roundWins: 0,
      kos: 0,
      botTargetAngle: 0,
      botThinkTimer: 0,
    }));

    // Pre-render static deep-space background onto offscreen canvas for crisp 60fps performance
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = CANVAS_W;
    bgCanvas.height = CANVAS_H;
    const bgCtx = bgCanvas.getContext('2d');
    if (bgCtx) {
      const spaceGrad = bgCtx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
      spaceGrad.addColorStop(0, '#070A12');
      spaceGrad.addColorStop(0.5, '#0B101D');
      spaceGrad.addColorStop(1, '#090D16');
      bgCtx.fillStyle = spaceGrad;
      bgCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Soft cosmic nebula washes
      const neb1 = bgCtx.createRadialGradient(220, 140, 20, 220, 140, 320);
      neb1.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
      neb1.addColorStop(1, 'rgba(56, 189, 248, 0)');
      bgCtx.fillStyle = neb1;
      bgCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const neb2 = bgCtx.createRadialGradient(980, 520, 20, 980, 520, 340);
      neb2.addColorStop(0, 'rgba(255, 90, 54, 0.12)');
      neb2.addColorStop(1, 'rgba(255, 90, 54, 0)');
      bgCtx.fillStyle = neb2;
      bgCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Distant crescent planet
      bgCtx.save();
      bgCtx.beginPath();
      bgCtx.arc(1045, 115, 62, 0, Math.PI * 2);
      const pGrad = bgCtx.createLinearGradient(990, 65, 1095, 165);
      pGrad.addColorStop(0, '#334155');
      pGrad.addColorStop(0.55, '#1E293B');
      pGrad.addColorStop(1, '#070A12');
      bgCtx.fillStyle = pGrad;
      bgCtx.fill();
      bgCtx.restore();

      for (let i = 0; i < 160; i++) {
        const sx = Math.random() * CANVAS_W;
        const sy = Math.random() * CANVAS_H;
        const sr = 0.5 + Math.random() * 1.7;
        bgCtx.fillStyle = `rgba(241, 245, 249, ${0.2 + Math.random() * 0.75})`;
        bgCtx.beginPath();
        bgCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        bgCtx.fill();
      }
    }

    const particles: Particle[] = [];
    const shockwaves: Shockwave[] = [];

    let round = 1;
    let roundElapsed = 0;
    let roundState: 'COUNTDOWN' | 'ACTIVE' | 'ROUND_END' | 'MATCH_OVER' = 'COUNTDOWN';
    let stateTimer = 1.6;
    let arenaRadius = INITIAL_ARENA_R;
    let bannerText: string | null = 'Round 1 — Get Ready!';
    let lastCountdownTick = 3;
    let hudSyncAccum = 0;
    let screenShake = 0;

    function spawnRoundPositions() {
      arenaRadius = INITIAL_ARENA_R;
      const spawnDist = 175;
      pods.forEach((pod, idx) => {
        const theta = (idx / pods.length) * Math.PI * 2 - Math.PI / 2;
        pod.x = ARENA_CX + Math.cos(theta) * spawnDist;
        pod.y = ARENA_CY + Math.sin(theta) * spawnDist;
        pod.vx = 0;
        pod.vy = 0;
        pod.angle = theta + Math.PI;
        pod.alive = true;
        pod.fallScale = 1;
        pod.fallSpin = 0;
        pod.dashCooldown = 0;
        pod.dashTimer = 0;
        pod.lastHitBy = null;
        pod.lastHitTime = 0;
      });
    }

    function emitParticles(x: number, y: number, color: string, count: number, speed = 220) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.35 + Math.random() * 0.85) * speed;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 0.3 + Math.random() * 0.32,
          maxLife: 0.62,
          color,
          size: 2 + Math.random() * 3.5,
        });
      }
    }

    spawnRoundPositions();
    sound.tick();

    let lastTime = performance.now();
    let rafId = 0;
    let cancelled = false;

    const pushUiSnapshot = () => {
      setHudState({
        round,
        banner: bannerText,
        scoreboard: [...pods]
          .sort((a, b) => b.roundWins * 10 + b.kos - (a.roundWins * 10 + a.kos))
          .map((p) => ({
            id: p.id,
            name: p.name,
            color: p.color,
            wins: p.roundWins,
            kos: p.kos,
            alive: p.alive,
            isBot: p.isBot,
          })),
      });
    };
    pushUiSnapshot();

    const stage = stageFor(canvasRef.current, 'night');
    if (stage) {
      stage.scene.background = stage.texture(bgCanvas);
    }
    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 28);

      if (roundState === 'COUNTDOWN') {
        stateTimer -= dt;
        const secLeft = Math.ceil(stateTimer * 1.5);
        if (secLeft !== lastCountdownTick && secLeft > 0) {
          lastCountdownTick = secLeft;
          sound.tick();
        }
        bannerText = `Round ${round} — ${Math.max(1, Math.ceil(stateTimer))}`;
        if (stateTimer <= 0) {
          roundState = 'ACTIVE';
          roundElapsed = 0;
          bannerText = null;
          sound.go();
          pushUiSnapshot();
        }
      } else if (roundState === 'ACTIVE') {
        roundElapsed += dt;
        if (roundElapsed > 5.5) {
          arenaRadius = Math.max(MIN_ARENA_R, INITIAL_ARENA_R - (roundElapsed - 5.5) * 7.5);
        }

        for (let i = 0; i < pods.length; i++) {
          const pod = pods[i];
          if (!pod.alive) {
            if (pod.fallScale > 0) {
              pod.fallScale = Math.max(0, pod.fallScale - dt * 2.2);
              pod.fallSpin += dt * 9;
              pod.x += pod.vx * dt;
              pod.y += pod.vy * dt;
            }
            continue;
          }

          if (pod.dashCooldown > 0) pod.dashCooldown = Math.max(0, pod.dashCooldown - dt);
          if (pod.dashTimer > 0) pod.dashTimer = Math.max(0, pod.dashTimer - dt);

          let moveX = 0;
          let moveY = 0;
          let wantDash = false;

          if (pod.isBot) {
            const distFromCenter = Math.hypot(pod.x - ARENA_CX, pod.y - ARENA_CY);
            if (distFromCenter > arenaRadius * 0.66) {
              pod.botTargetAngle = Math.atan2(ARENA_CY - pod.y, ARENA_CX - pod.x);
            } else {
              pod.botThinkTimer -= dt;
              if (pod.botThinkTimer <= 0) {
                pod.botThinkTimer = 0.24 + Math.random() * 0.35;
                let nearest: Pod | null = null;
                let bestD = Infinity;
                for (const other of pods) {
                  if (other.id === pod.id || !other.alive) continue;
                  const d = Math.hypot(other.x - pod.x, other.y - pod.y);
                  if (d < bestD) {
                    bestD = d;
                    nearest = other;
                  }
                }
                if (nearest) {
                  pod.botTargetAngle = Math.atan2(nearest.y - pod.y, nearest.x - pod.x);
                  if (bestD < 140 && pod.dashCooldown <= 0 && distFromCenter < arenaRadius * 0.7) {
                    wantDash = true;
                  }
                }
              }
            }
            moveX = Math.cos(pod.botTargetAngle) * 0.86;
            moveY = Math.sin(pod.botTargetAngle) * 0.86;
          } else {
            const input = inputsRef.current[pod.id];
            if (input && input.kind === 'analog') {
              moveX = input.dx ?? 0;
              moveY = input.dy ?? 0;
            }
            if (input?.boostPending) {
              wantDash = true;
              input.boostPending = false;
            }
            if (input && input.kind === 'button' && input.button === 'BOOST' && input.pressed) {
              wantDash = true;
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
              if (kb.dash) {
                wantDash = true;
                kb.dash = false;
              }
            }
          }

          const mag = Math.hypot(moveX, moveY);
          if (mag > 0.08) {
            const nx = moveX / Math.max(1, mag);
            const ny = moveY / Math.max(1, mag);
            const accel = 940;
            pod.vx += nx * accel * dt;
            pod.vy += ny * accel * dt;
            pod.angle = Math.atan2(ny, nx);

            // Subtle thruster trail particles
            if (Math.random() < 0.45) {
              particles.push({
                x: pod.x - Math.cos(pod.angle) * (pod.radius - 2),
                y: pod.y - Math.sin(pod.angle) * (pod.radius - 2),
                vx: -Math.cos(pod.angle) * 70 + (Math.random() - 0.5) * 35,
                vy: -Math.sin(pod.angle) * 70 + (Math.random() - 0.5) * 35,
                life: 0.18,
                maxLife: 0.22,
                color: pod.dashTimer > 0 ? '#FBBF24' : pod.color,
                size: pod.dashTimer > 0 ? 4 : 2.5,
              });
            }
          }

          if (wantDash && pod.dashCooldown <= 0) {
            const dashDirX = mag > 0.15 ? moveX / mag : Math.cos(pod.angle);
            const dashDirY = mag > 0.15 ? moveY / mag : Math.sin(pod.angle);
            pod.vx += dashDirX * 500;
            pod.vy += dashDirY * 500;
            pod.dashCooldown = 1.65;
            pod.dashTimer = 0.24;
            sound.dash();
            emitParticles(pod.x, pod.y, pod.color, 14, 210);
            shockwaves.push({ x: pod.x, y: pod.y, r: pod.radius, maxR: 62, life: 1, color: pod.color });
            if (!pod.isBot) onVibrate(pod.id, 35);
          }

          const damping = Math.pow(0.14, dt);
          pod.vx *= damping;
          pod.vy *= damping;

          const maxSpeed = pod.dashTimer > 0 ? 660 : 400;
          const speed = Math.hypot(pod.vx, pod.vy);
          if (speed > maxSpeed) {
            pod.vx = (pod.vx / speed) * maxSpeed;
            pod.vy = (pod.vy / speed) * maxSpeed;
          }

          pod.x += pod.vx * dt;
          pod.y += pod.vy * dt;
        }

        // Elastic Pod-to-Pod collisions
        for (let i = 0; i < pods.length; i++) {
          const a = pods[i];
          if (!a.alive) continue;
          for (let j = i + 1; j < pods.length; j++) {
            const b = pods[j];
            if (!b.alive) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minDist = a.radius + b.radius;
            if (dist < minDist && dist > 0.001) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = minDist - dist;
              a.x -= nx * (overlap * 0.5);
              a.y -= ny * (overlap * 0.5);
              b.x += nx * (overlap * 0.5);
              b.y += ny * (overlap * 0.5);

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                const restitution = 1.3;
                const dashBoostA = a.dashTimer > 0 ? 1.5 : 1;
                const dashBoostB = b.dashTimer > 0 ? 1.5 : 1;
                const jImpulse = -(1 + restitution) * velAlongNormal * 0.5;
                a.vx -= jImpulse * nx * dashBoostB;
                a.vy -= jImpulse * ny * dashBoostB;
                b.vx += jImpulse * nx * dashBoostA;
                b.vy += jImpulse * ny * dashBoostA;

                a.lastHitBy = b.id;
                a.lastHitTime = now;
                b.lastHitBy = a.id;
                b.lastHitTime = now;

                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                const impactStrength = Math.min(1.6, Math.abs(velAlongNormal) / 280);
                screenShake = Math.max(screenShake, impactStrength * 5);
                sound.bump(impactStrength);
                emitParticles(mx, my, '#FBBF24', 16, 280);
                shockwaves.push({ x: mx, y: my, r: 8, maxR: 72, life: 1, color: '#FBBF24' });
                if (!a.isBot) onVibrate(a.id, [45, 20, 35]);
                if (!b.isBot) onVibrate(b.id, [45, 20, 35]);
              }
            }
          }
        }

        let aliveCount = 0;
        let lastAlive: Pod | null = null;
        for (const pod of pods) {
          if (!pod.alive) continue;
          const distFromCenter = Math.hypot(pod.x - ARENA_CX, pod.y - ARENA_CY);
          if (distFromCenter > arenaRadius + 6) {
            pod.alive = false;
            screenShake = Math.max(screenShake, 7);
            sound.knockout();
            emitParticles(pod.x, pod.y, pod.color, 24, 250);
            shockwaves.push({ x: pod.x, y: pod.y, r: 12, maxR: 90, life: 1, color: '#EF4444' });
            if (!pod.isBot) onVibrate(pod.id, [120, 50, 120]);
            if (pod.lastHitBy && now - pod.lastHitTime < 4500) {
              const attacker = pods.find((p) => p.id === pod.lastHitBy);
              if (attacker) attacker.kos += 1;
            }
            pushUiSnapshot();
          } else {
            aliveCount++;
            lastAlive = pod;
          }
        }

        if (aliveCount <= 1) {
          roundState = 'ROUND_END';
          stateTimer = 2.4;
          if (lastAlive) {
            lastAlive.roundWins += 1;
            bannerText = `${lastAlive.name} wins Round ${round}!`;
          } else {
            bannerText = `Draw Round!`;
          }
          sound.success();
          pushUiSnapshot();
        }
      } else if (roundState === 'ROUND_END') {
        stateTimer -= dt;
        if (stateTimer <= 0) {
          if (round >= TOTAL_ROUNDS) {
            roundState = 'MATCH_OVER';
            sound.victory();
            const standings: GameStanding[] = [...pods]
              .sort((a, b) => b.roundWins * 3 + b.kos - (a.roundWins * 3 + a.kos))
              .map((p) => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isBot: p.isBot,
                points: p.roundWins * 3 + p.kos,
                detail: `${p.roundWins} Round Wins · ${p.kos} KOs`,
              }));
            onGameOver(standings);
            return;
          } else {
            round += 1;
            roundState = 'COUNTDOWN';
            stateTimer = 1.6;
            lastCountdownTick = 3;
            spawnRoundPositions();
            pushUiSnapshot();
          }
        }
      }

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.16) {
        hudSyncAccum = 0;
        for (const pod of pods) {
          if (pod.isBot || pod.id === 'local_p1') continue;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'astro-bumper',
              eliminated: !pod.alive,
              cooldownPct: Math.max(0, Math.min(1, pod.dashCooldown / 1.65)),
              roundScore: pod.roundWins * 3 + pod.kos,
              promptTitle: pod.alive ? `Round ${round} of ${TOTAL_ROUNDS}` : 'Knocked Out!',
              promptDetail: pod.alive ? `${pod.kos} KOs · ${pod.roundWins} Wins` : 'Waiting for next round',
            },
            pod.id
          );
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.93;
        pt.vy *= 0.93;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt * 2.8;
        sw.r += (sw.maxR - sw.r) * dt * 10;
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }

      if (stage) {
        stage.begin(now);
        satellite(stage, arenaRadius, pods);
        traces(stage, shockwaves);
        stage.particles(particles);
        stage.draw(screenShake);
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.save();
          if (screenShake > 0.2) {
            ctx.translate(
              (Math.random() - 0.5) * screenShake,
              (Math.random() - 0.5) * screenShake
            );
          }

          ctx.drawImage(bgCanvas, 0, 0);

          // Original deck boundary ring
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
          ctx.lineWidth = 2;
          ctx.setLineDash([10, 10]);
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, INITIAL_ARENA_R, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // 3D Station Underside Rim
          ctx.fillStyle = '#090D16';
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY + 16, arenaRadius + 4, 0, Math.PI * 2);
          ctx.fill();

          const rimGrad = ctx.createLinearGradient(ARENA_CX - arenaRadius, ARENA_CY, ARENA_CX + arenaRadius, ARENA_CY);
          rimGrad.addColorStop(0, '#1E293B');
          rimGrad.addColorStop(0.5, '#475569');
          rimGrad.addColorStop(1, '#1E293B');
          ctx.fillStyle = rimGrad;
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY + 8, arenaRadius, 0, Math.PI * 2);
          ctx.fill();

          // Main Brushed-Steel Orbital Deck
          const deckGrad = ctx.createRadialGradient(
            ARENA_CX - 60,
            ARENA_CY - 70,
            25,
            ARENA_CX,
            ARENA_CY,
            arenaRadius
          );
          deckGrad.addColorStop(0, '#334155');
          deckGrad.addColorStop(0.55, '#1E293B');
          deckGrad.addColorStop(1, '#0F172A');
          ctx.fillStyle = deckGrad;
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, arenaRadius, 0, Math.PI * 2);
          ctx.fill();

          // Radial structural hull seams
          ctx.save();
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, arenaRadius - 8, 0, Math.PI * 2);
          ctx.clip();
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1.5;
          for (let a = 0; a < 8; a++) {
            const theta = (a * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(ARENA_CX, ARENA_CY);
            ctx.lineTo(ARENA_CX + Math.cos(theta) * arenaRadius, ARENA_CY + Math.sin(theta) * arenaRadius);
            ctx.stroke();
          }
          // Concentric plating rings & core reactor glow
          for (const frac of [0.32, 0.65]) {
            ctx.beginPath();
            ctx.arc(ARENA_CX, ARENA_CY, arenaRadius * frac, 0, Math.PI * 2);
            ctx.stroke();
          }
          const coreGlow = ctx.createRadialGradient(ARENA_CX, ARENA_CY, 2, ARENA_CX, ARENA_CY, 56);
          coreGlow.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
          coreGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = coreGlow;
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, 56, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Hazard Perimeter Ring
          const isShrinking = roundState === 'ACTIVE' && roundElapsed > 5.5;
          ctx.strokeStyle = isShrinking ? '#F59E0B' : '#475569';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, arenaRadius - 4, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 7;
          ctx.setLineDash([14, 14]);
          ctx.beginPath();
          ctx.arc(ARENA_CX, ARENA_CY, arenaRadius - 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Shockwaves
          for (const sw of shockwaves) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, sw.life * 0.7);
            ctx.strokeStyle = sw.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Pods
          for (const pod of pods) {
            if (!pod.alive && pod.fallScale <= 0) continue;
            ctx.save();
            ctx.translate(pod.x, pod.y);
            ctx.scale(pod.fallScale, pod.fallScale);
            if (!pod.alive) ctx.rotate(pod.fallSpin);

            // Ground shadow
            if (pod.alive) {
              ctx.fillStyle = 'rgba(0,0,0,0.48)';
              ctx.beginPath();
              ctx.arc(0, 7, pod.radius + 1, 0, Math.PI * 2);
              ctx.fill();
            }

            // Dash plasma aura
            if (pod.dashTimer > 0) {
              ctx.strokeStyle = '#FBBF24';
              ctx.lineWidth = 3.5;
              ctx.beginPath();
              ctx.arc(0, 0, pod.radius + 7, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Metallic bumper ring
            const ringGrad = ctx.createLinearGradient(-pod.radius, -pod.radius, pod.radius, pod.radius);
            ringGrad.addColorStop(0, '#475569');
            ringGrad.addColorStop(0.5, '#1E293B');
            ringGrad.addColorStop(1, '#0F172A');
            ctx.fillStyle = ringGrad;
            ctx.beginPath();
            ctx.arc(0, 0, pod.radius, 0, Math.PI * 2);
            ctx.fill();

            // Colored armored hull with specular gradient
            const hullGrad = ctx.createRadialGradient(-7, -7, 3, 0, 0, pod.radius - 4);
            hullGrad.addColorStop(0, '#FFFFFF');
            hullGrad.addColorStop(0.28, pod.color);
            hullGrad.addColorStop(1, '#0F172A');
            ctx.fillStyle = hullGrad;
            ctx.beginPath();
            ctx.arc(0, 0, pod.radius - 4, 0, Math.PI * 2);
            ctx.fill();

            // Rotating turret & twin rear thrusters
            ctx.save();
            ctx.rotate(pod.angle);
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(-pod.radius - 1, -9, 6, 6);
            ctx.fillRect(-pod.radius - 1, 3, 6, 6);

            // Front ramming wedge
            ctx.fillStyle = '#F8FAFC';
            ctx.beginPath();
            ctx.moveTo(pod.radius - 4, 0);
            ctx.lineTo(5, -8);
            ctx.lineTo(8, 0);
            ctx.lineTo(5, 8);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            // Tinted cockpit canopy
            const glassGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, 9);
            glassGrad.addColorStop(0, '#BAE6FD');
            glassGrad.addColorStop(0.5, '#0284C7');
            glassGrad.addColorStop(1, '#0F172A');
            ctx.fillStyle = glassGrad;
            ctx.beginPath();
            ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
            ctx.fill();

            if (pod.alive) {
              ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
              const labelW = ctx.measureText(pod.name).width + 12;
              ctx.beginPath();
              ctx.roundRect(-labelW / 2, -pod.radius - 26, labelW, 18, 5);
              ctx.fill();
              ctx.fillStyle = '#F8FAFC';
              ctx.fillText(pod.name, 0, -pod.radius - 13);
            }

            ctx.restore();
          }

          // Particles
          for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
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
      <div className="relative flex-1 bg-[#070A12] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-full object-contain max-h-[72vh]"
        />
        {hudState.banner && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="px-8 py-4 rounded-2xl bg-[#0E1117]/92 border border-white/15 shadow-2xl">
              <p className="font-display text-3xl md:text-4xl font-bold tracking-tight text-white">
                {hudState.banner}
              </p>
            </div>
          </div>
        )}
      </div>

      <aside className="w-full lg:w-72 shrink-0 bg-[#161B22] rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-3 mb-4">
            <h3 className="font-display text-lg font-bold text-white">Match Standings</h3>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              Round {hudState.round}/{TOTAL_ROUNDS}
            </span>
          </div>
          <div className="space-y-2.5">
            {hudState.scoreboard.map((row) => (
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
                  {row.wins}W · {row.kos} KO
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1.5">
          <p className="font-medium text-slate-300">Controls</p>
          <p>Phone: Left thumbstick to steer, Boost button to slam rivals.</p>
          <p>Keyboard fallback: WASD / Arrows + Space.</p>
        </div>
      </aside>
    </div>
  );
}
