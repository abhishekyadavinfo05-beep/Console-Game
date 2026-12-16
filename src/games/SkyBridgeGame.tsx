import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { createStudioScene } from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface SkyBridgeGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface BridgeRunner {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vy: number;
  z: number;
  stars: number;
  stunTimer: number;
  mesh: THREE.Group;
  legs: [THREE.Mesh, THREE.Mesh];
}

interface HammerPendulum {
  pivot: THREE.Group;
  z: number;
  phase: number;
  speed: number;
}

const STAGE_LEN = 115;
const TOTAL_STAGES = 3;
const BRIDGE_HALF_W = 4.6;
const BOT_NAMES = ['Knight', 'Pixie', 'Wizard', 'Spark'];
const BOT_COLORS = ['#38BDF8', '#FB7185', '#A855F7', '#F59E0B'];

function createCobbleTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#D4B483';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle tile grid matching Image 2 bridge paving
  ctx.strokeStyle = 'rgba(120, 75, 35, 0.35)';
  ctx.lineWidth = 4;
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      ctx.fillStyle = (x / 64 + y / 64) % 2 === 0 ? '#DFC191' : '#CCA870';
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.strokeRect(x + 2, y + 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function buildPartyRunnerModel(colorHex: string, variant: number): {
  group: THREE.Group;
  legs: [THREE.Mesh, THREE.Mesh];
} {
  const group = new THREE.Group();
  const mainMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.35,
    clearcoat: 0.5,
  });

  // 1. Glowing colored square tile marker beneath feet (just like Image 2!)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.rotation.z = Math.PI / 4;
  ring.position.y = 0.04;
  group.add(ring);

  // 2. Cute legs
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.25, 4, 8), bootMat);
  legL.position.set(-0.22, 0.26, 0);
  const legR = legL.clone();
  legR.position.x = 0.22;
  group.add(legL, legR);

  // 3. Round chunky body / cloak
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 12), mainMat);
  body.scale.set(1, 1.15, 0.95);
  body.position.y = 0.85;
  body.castShadow = true;
  group.add(body);

  // 4. Eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  for (const ex of [-0.18, 0.18]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
    eye.position.set(ex, 1.02, -0.46);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), pupilMat);
    pup.position.set(ex, 1.02, -0.54);
    group.add(eye, pup);
  }

  // 5. Hat / Horns / Ears per character
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  if (variant % 3 === 0) {
    // Cowboy / wizard brimmed hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 12), accentMat);
    brim.position.y = 1.44;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.55, 10), accentMat);
    crown.position.y = 1.72;
    group.add(brim, crown);
  } else if (variant % 3 === 1) {
    // Bunny/cat ears
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 8), mainMat);
    earL.position.set(-0.28, 1.56, 0);
    earL.rotation.z = 0.22;
    const earR = earL.clone();
    earR.position.x = 0.28;
    earR.rotation.z = -0.22;
    group.add(earL, earR);
  } else {
    // Viking horns
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    hornL.position.set(-0.36, 1.46, 0);
    hornL.rotation.z = 0.55;
    const hornR = hornL.clone();
    hornR.position.x = 0.36;
    hornR.rotation.z = -0.55;
    group.add(hornL, hornR);
  }

  return { group, legs: [legL, legR] };
}

export function SkyBridgeGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: SkyBridgeGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    stage: 1,
    board: [] as { id: string; name: string; color: string; stars: number }[],
    callout: null as string | null,
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x60a5fa,
        fogColor: 0xbae6fd,
        fogNear: 55,
        fogFar: 220,
        fov: 60,
        keyColor: 0xfffbeb,
        keyIntensity: 2.3,
        hemiSky: 0x93c5fd,
        hemiGround: 0xe0f2fe,
        hemiIntensity: 1.1,
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Fluffy Cloud Sea below the Sky Bridge (Instanced)
    const cloudGeo = new THREE.SphereGeometry(1, 12, 10);
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const cloudCount = 65;
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cloudCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(
        side * (11 + (i % 6) * 5.5),
        -4 + (i % 5) * 2.2,
        -i * 4.5 + 15
      );
      const sc = 4.5 + (i % 4) * 2.1;
      dummy.scale.set(sc * 1.4, sc * 0.85, sc);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
    clouds.frustumCulled = false;
    scene.add(clouds);

    // Cobblestone Sky Bridge Deck
    const cobbleTex = createCobbleTexture(renderer);
    cobbleTex.repeat.set(2, 34);
    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(BRIDGE_HALF_W * 2, 0.8, STAGE_LEN + 30),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.78 })
    );
    bridgeDeck.position.set(0, -0.4, -STAGE_LEN / 2);
    bridgeDeck.receiveShadow = true;
    scene.add(bridgeDeck);

    // Colorful Terracotta & Grass Side Curbs
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.7 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 });
    for (const sx of [-(BRIDGE_HALF_W + 0.45), BRIDGE_HALF_W + 0.45]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, STAGE_LEN + 30), curbMat);
      curb.position.set(sx, -0.25, -STAGE_LEN / 2);
      const moss = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, STAGE_LEN + 30), mossMat);
      moss.position.set(sx, 0.35, -STAGE_LEN / 2);
      scene.add(curb, moss);
    }

    // Toy Castle Buildings at the Finish Line (Just like Image 2!)
    const castleColors = [0xef4444, 0xfacc15, 0x3b82f6, 0x22c55e, 0xa855f7];
    for (let c = 0; c < 7; c++) {
      const tw = new THREE.Group();
      const tx = -12 + c * 4;
      const th = 7 + (c % 3) * 3.5;
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, th, 3.4),
        new THREE.MeshStandardMaterial({ color: castleColors[c % castleColors.length], roughness: 0.45 })
      );
      tower.position.y = th / 2;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.5, 3.6, 4),
        new THREE.MeshStandardMaterial({ color: castleColors[(c + 1) % castleColors.length], roughness: 0.4 })
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = th + 1.8;
      tw.add(tower, roof);
      tw.position.set(tx, -0.2, -(STAGE_LEN + 6 + (c % 2) * 3));
      scene.add(tw);
    }

    // Swinging Toy Hammer Pendulums along the bridge
    const hammers: HammerPendulum[] = [];
    for (let h = 0; h < 6; h++) {
      const hz = -18 - h * 16;
      const pivot = new THREE.Group();
      pivot.position.set(0, 7.2, hz);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 1.6, 12),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })
      );
      hub.rotation.x = Math.PI / 2;

      const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 5.2, 8),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
      );
      arm.position.y = -2.6;

      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.82, 0.82, 2.8, 12),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      head.rotation.z = Math.PI / 2;
      head.position.y = -5.4;
      head.castShadow = true;

      pivot.add(hub, arm, head);
      scene.add(pivot);
      hammers.push({ pivot, z: hz, phase: h * 1.15, speed: 2.2 + (h % 3) * 0.45 });
    }

    // Build Runners
    const connected = players.filter((p) => p.connected);
    const runners: BridgeRunner[] = [];
    const addRunner = (id: string, name: string, color: string, isBot: boolean, idx: number) => {
      const model = buildPartyRunnerModel(color, idx);
      scene.add(model.group);
      runners.push({
        id,
        name,
        color,
        isBot,
        x: -2.4 + (idx % 4) * 1.6,
        y: 0,
        vy: 0,
        z: 3,
        stars: 0,
        stunTimer: 0,
        mesh: model.group,
        legs: model.legs,
      });
    };

    connected.forEach((p, idx) => addRunner(p.id, p.name, p.color, false, idx));
    if (fillBots) {
      let b = 0;
      while (runners.length < 4 && b < BOT_NAMES.length) {
        addRunner(`bot-${b}`, BOT_NAMES[b], BOT_COLORS[b % BOT_COLORS.length], true, runners.length);
        b++;
      }
    } else if (runners.length === 0) {
      addRunner('local-kb', 'Knight', '#38BDF8', false, 0);
    }

    const kb = { left: false, right: false, jump: false };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = true;
      if (!e.repeat && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) kb.jump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let stage = 1;
    let clock = 0;
    let stagePause = 0;
    let callout: string | null = null;
    let finished = false;
    let lastUiSync = 0;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'sky-bridge',
      promptTitle: 'Sky Bridge 3D · Stage 1/3',
      promptDetail: 'Swipe Left/Right to dodge · Swipe Up to Jump!',
    });

    const resetStagePositions = () => {
      runners.forEach((r, idx) => {
        r.x = -2.4 + (idx % 4) * 1.6;
        r.y = 0;
        r.vy = 0;
        r.z = 3;
        r.stunTimer = 0;
      });
    };

    const stopLoop = startLoop((dt, elapsed) => {
      if (finished) return;
      clock += dt;

      // Animate hammers
      for (const h of hammers) {
        h.pivot.rotation.z = Math.sin(elapsed * h.speed + h.phase) * 1.05;
      }

      if (stagePause > 0) {
        stagePause -= dt;
        if (stagePause <= 0) {
          callout = null;
          if (stage >= TOTAL_STAGES) {
            finished = true;
            sound.victory();
            const sorted = [...runners].sort((a, b) => b.stars - a.stars || a.z - b.z);
            onGameOver(
              sorted.map((r) => ({
                id: r.id,
                name: r.name,
                color: r.color,
                isBot: r.isBot,
                points: r.stars * 300 + Math.round(-r.z * 2),
                detail: `${r.stars} Stage Stars`,
              }))
            );
            return;
          }
          stage += 1;
          resetStagePositions();
          onSendHud({
            phase: 'PLAYING',
            activeGame: 'sky-bridge',
            promptTitle: `Sky Bridge 3D · Stage ${stage}/${TOTAL_STAGES}`,
            promptDetail: 'Swipe Left/Right to dodge · Swipe Up to Jump!',
          });
        }
        return;
      }

      for (let i = 0; i < runners.length; i++) {
        const r = runners[i];
        if (r.stunTimer > 0) {
          r.stunTimer -= dt;
        } else {
          let moveX = 0;
          let wantJump = false;

          if (r.isBot) {
            const aheadH = hammers.find((hm) => hm.z < r.z && hm.z > r.z - 8);
            if (aheadH) {
              const swingX = Math.sin(aheadH.pivot.rotation.z) * 5.2;
              moveX = swingX > r.x ? -0.9 : 0.9;
            } else {
              moveX = Math.sin(clock * 1.3 + i * 2) * 0.45;
            }
          } else {
            const inp = inputsRef.current[r.id];
            if (inp) {
              moveX = inp.dx ?? 0;
              if ((inp.dy ?? 0) < -0.45 || inp.jumpPending) {
                wantJump = true;
                inp.jumpPending = false;
              }
            }
            if (i === 0) {
              if (kb.left) moveX = -1;
              if (kb.right) moveX = 1;
              if (kb.jump) {
                wantJump = true;
                kb.jump = false;
              }
            }
          }

          if (wantJump && r.y <= 0.02) {
            r.vy = 10.5;
            sound.tick();
          }

          r.x = Math.max(-(BRIDGE_HALF_W - 0.8), Math.min(BRIDGE_HALF_W - 0.8, r.x + moveX * 6.5 * dt));
          const fwdSpeed = r.isBot ? 10.8 + (i % 3) * 0.65 : 12.2;
          r.z -= fwdSpeed * dt;
        }

        // Vertical jump physics
        r.vy -= 26 * dt;
        r.y += r.vy * dt;
        if (r.y < 0) {
          r.y = 0;
          r.vy = 0;
        }

        // Check hammer collision
        if (r.stunTimer <= 0 && r.y < 1.35) {
          for (const h of hammers) {
            if (Math.abs(r.z - h.z) < 1.45) {
              const headX = Math.sin(h.pivot.rotation.z) * 5.4;
              const headY = 7.2 - Math.cos(h.pivot.rotation.z) * 5.4;
              if (Math.abs(r.x - headX) < 1.6 && headY < 2.3) {
                r.stunTimer = 0.75;
                r.z += 3.5;
                r.vy = 6;
                sound.impact();
                if (!r.isBot) onVibrate(r.id, [50, 30, 50]);
              }
            }
          }
        }

        r.mesh.position.set(r.x, r.y, r.z);
        r.legs[0].rotation.x = Math.sin(elapsed * 14 + i) * 0.65;
        r.legs[1].rotation.x = -Math.sin(elapsed * 14 + i) * 0.65;

        // Check finish line
        if (r.z <= -STAGE_LEN) {
          r.stars += 1;
          callout = `${r.name} Wins Stage ${stage}!`;
          stagePause = 2.0;
          sound.lap();
          break;
        }
      }

      // Camera tracks pack
      const leadZ = Math.min(...runners.map((r) => r.z));
      camera.position.x = THREE.MathUtils.damp(camera.position.x, 0, 4, dt);
      camera.position.y = 6.2;
      camera.position.z = leadZ + 11.5;
      camera.lookAt(0, 1.4, leadZ - 14);

      if (clock - lastUiSync > 0.1) {
        lastUiSync = clock;
        const sorted = [...runners].sort((a, b) => b.stars - a.stars || a.z - b.z);
        setHud((prev) => ({
          ...prev,
          stage,
          callout,
          board: sorted.map((r) => ({ id: r.id, name: r.name, color: r.color, stars: r.stars })),
        }));
      }
    });

    return () => {
      stopLoop();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dispose();
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-[#0B0E14] overflow-hidden shadow-2xl">
      <div className="relative aspect-[16/9] w-full">
        <div ref={mountRef} className="w-full h-full" />

        {hud.webglError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0E1117] text-slate-300 text-sm">
            WebGL 3D context unavailable.
          </div>
        ) : (
          <div className="pointer-events-none absolute inset-0 p-4 flex flex-col justify-between">
            {/* Left Vertical Portrait Scoreboard (matching Image 2) */}
            <div className="space-y-1.5 w-44">
              {hud.board.map((row, idx) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between bg-white/90 text-slate-900 px-2.5 py-1.5 rounded-xl border-2 shadow-md"
                  style={{ borderColor: row.color }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display text-sm font-black w-4 text-slate-700">
                      {idx + 1}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="font-display text-xs font-extrabold truncate">{row.name}</span>
                  </div>
                  <span className="font-mono text-sm font-black text-amber-500">★ {row.stars}</span>
                </div>
              ))}
            </div>

            {hud.callout && (
              <div className="self-center bg-white text-slate-900 font-display text-2xl font-black px-6 py-2.5 rounded-2xl border-4 border-sky-400 shadow-2xl">
                {hud.callout}
              </div>
            )}

            <div className="flex items-end justify-between">
              <div className="font-display text-4xl font-black text-white drop-shadow-[0_3px_0_#0F172A]">
                {hud.stage}/{TOTAL_STAGES}
              </div>
              <div className="bg-sky-900/80 border border-white/25 px-3 py-1.5 rounded-xl text-xs font-semibold text-white">
                Dodge Swinging Hammers!
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Swipe Horizontal to Steer · Swipe Up to Jump</span>
        <span>Keyboard: A/D Move · W or Space Jump</span>
      </div>
    </div>
  );
}
