import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import {
  buildSupercarMesh,
  createAsphaltPBR,
  createStudioScene,
} from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface GtHorizonGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Racer3D {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  z: number;
  x: number;
  speed: number;
  nitroEnergy: number;
  nitroActive: boolean;
  hitTimer: number;
  finished: boolean;
  finishTime: number;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  flame: THREE.Mesh;
}

interface TrafficCar {
  z: number;
  x: number;
  speed: number;
  mesh: THREE.Group;
}

const TRACK_DISTANCE = 3000;
const ROAD_HALF_W = 8.4;
const BOT_NAMES = ['Veloce', 'Apex', 'TurboAI', 'Drift'];
const BOT_COLORS = ['#38BDF8', '#F59E0B', '#A855F7', '#10B981'];

function buildSupercarModel(colorHex: string): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  flame: THREE.Mesh;
} {
  const { group, wheels } = buildSupercarMesh(colorHex, { wing: true });

  // Twin plasma nitro exhaust flare
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 1.5, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.set(0, 0.36, 2.85);
  flame.visible = false;
  group.add(flame);

  return { group, wheels, flame };
}

export function GtHorizonGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: GtHorizonGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    banner: 'Ready...' as string | null,
    rankText: '1st',
    speedKmh: 0,
    nitroPct: 100,
    distPct: 0,
    clockSec: 0,
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x0f172a,
        fogColor: 0x4c1d3d,
        fogNear: 65,
        fogFar: 250,
        fov: 62,
        keyColor: 0xffb36b,
        keyIntensity: 2.6,
        hemiSky: 0xfb923c,
        hemiGround: 0x111827,
        hemiIntensity: 0.85,
        bloomStrength: 0.42,
        bloomThreshold: 0.82,
        skyDome: {
          zenithColor: 0x090d1f,
          horizonColor: 0x9a3412,
          sunColor: 0xfde047,
          sunDir: [0, 0.14, -0.99],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Distant Sunset Mountain Ridge Silhouettes
    const ridgeGeo = new THREE.ConeGeometry(28, 36, 5);
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x161224, roughness: 0.95, flatShading: true });
    for (let m = 0; m < 18; m++) {
      const side = m % 2 === 0 ? -1 : 1;
      const peak = new THREE.Mesh(ridgeGeo, ridgeMat);
      peak.position.set(side * (42 + (m % 4) * 18), 14, -180 + (m % 6) * 28);
      peak.scale.set(1.2 + (m % 3) * 0.4, 0.7 + (m % 4) * 0.35, 1.3);
      peak.rotation.y = m * 0.7;
      scene.add(peak);
    }

    // Wet-sheen Highway Asphalt + Side Terrain
    const roadPBR = createAsphaltPBR(renderer, { wetSheen: true });
    const roadTex = roadPBR.map;
    roadTex.repeat.set(1, 14);
    roadPBR.bumpMap.repeat.set(1, 14);
    roadPBR.roughnessMap.repeat.set(1, 14);
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF_W * 2, 340),
      new THREE.MeshStandardMaterial({
        map: roadTex,
        bumpMap: roadPBR.bumpMap,
        bumpScale: 0.035,
        roughnessMap: roadPBR.roughnessMap,
        roughness: 0.52,
        metalness: 0.25,
      })
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0.02, -120);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    const desertGround = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 340),
      new THREE.MeshStandardMaterial({ color: 0x151220, roughness: 0.95 })
    );
    desertGround.rotation.x = -Math.PI / 2;
    desertGround.position.set(0, 0, -120);
    scene.add(desertGround);

    // Metallic Highway Guardrails + Overhead Neon Gantries
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.26 });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.75, 340), railMat);
      rail.position.set(side * (ROAD_HALF_W + 0.3), 0.55, -120);
      scene.add(rail);
    }

    const gantryCount = 10;
    const gantries: THREE.Group[] = [];
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.28 });
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0xff5a36,
      emissive: 0xff5a36,
      emissiveIntensity: 2.8,
    });
    for (let i = 0; i < gantryCount; i++) {
      const g = new THREE.Group();
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.2, 0.45), gantryMat);
      pL.position.set(-ROAD_HALF_W - 0.8, 3.1, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.2, 0.45), gantryMat);
      pR.position.set(ROAD_HALF_W + 0.8, 3.1, 0);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_W * 2 + 2.2, 0.5, 0.5), gantryMat);
      topBar.position.set(0, 6.2, 0);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_W * 2, 0.14, 0.54), neonMat);
      strip.position.set(0, 5.95, 0);
      g.add(pL, pR, topBar, strip);
      scene.add(g);
      gantries.push(g);
    }

    // Racers
    const connected = players.filter((p) => p.connected);
    const racers: Racer3D[] = connected.map((p, idx) => {
      const model = buildSupercarModel(p.color);
      scene.add(model.group);
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
        z: 0,
        x: (idx - (connected.length - 1) / 2) * 3.1,
        speed: 0,
        nitroEnergy: 100,
        nitroActive: false,
        hitTimer: 0,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        wheels: model.wheels,
        flame: model.flame,
      };
    });

    if (fillBots) {
      let b = 0;
      while (racers.length < 4 && b < BOT_NAMES.length) {
        const model = buildSupercarModel(BOT_COLORS[b % BOT_COLORS.length]);
        scene.add(model.group);
        racers.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          z: 0,
          x: -5.2 + racers.length * 3.4,
          speed: 0,
          nitroEnergy: 100,
          nitroActive: false,
          hitTimer: 0,
          finished: false,
          finishTime: 0,
          mesh: model.group,
          wheels: model.wheels,
          flame: model.flame,
        });
        b++;
      }
    } else if (racers.length === 0) {
      const model = buildSupercarModel('#FF5A36');
      scene.add(model.group);
      racers.push({
        id: 'local-kb',
        name: 'Host Driver',
        color: '#FF5A36',
        isBot: false,
        z: 0,
        x: 0,
        speed: 0,
        nitroEnergy: 100,
        nitroActive: false,
        hitTimer: 0,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        wheels: model.wheels,
        flame: model.flame,
      });
    }

    // Highway Traffic Cars
    const traffic: TrafficCar[] = [];
    const trafficColors = ['#64748B', '#E2E8F0', '#94A3B8'];
    for (let z = 130; z < TRACK_DISTANCE - 120; z += 78) {
      const lanes = [-5.8, -1.9, 1.9, 5.8];
      const lx = lanes[Math.floor(Math.random() * lanes.length)];
      const m = buildSupercarModel(trafficColors[Math.floor(Math.random() * trafficColors.length)]);
      scene.add(m.group);
      traffic.push({ z, x: lx, speed: 34, mesh: m.group });
    }

    const kb = { left: false, right: false, nitro: false };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = true;
      if (e.code === 'Space' || e.code === 'ShiftLeft') kb.nitro = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = false;
      if (e.code === 'Space' || e.code === 'ShiftLeft') kb.nitro = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let countdown = 2.6;
    let started = false;
    let raceClock = 0;
    let finishedAll = false;
    let lastHudSync = 0;
    let lastUiSync = 0;

    sound.tick();
    onSendHud({
      phase: 'PLAYING',
      activeGame: 'gt-horizon',
      promptTitle: 'GT Horizon 3D',
      promptDetail: 'Steer around traffic and hold NITRO!',
    });

    const stopLoop = startLoop((dt, elapsed) => {
      if (finishedAll) return;

      if (!started) {
        countdown -= dt;
        if (countdown <= 0) {
          started = true;
          sound.go();
        }
      } else {
        raceClock += dt;

        // Move traffic forward
        for (const tc of traffic) {
          tc.z += tc.speed * dt;
        }

        for (let i = 0; i < racers.length; i++) {
          const r = racers[i];
          if (r.finished) {
            r.speed = Math.max(0, r.speed - 45 * dt);
            r.z += r.speed * dt;
            continue;
          }
          if (r.hitTimer > 0) r.hitTimer = Math.max(0, r.hitTimer - dt);

          let steer = 0;
          let gas = true;
          let wantNitro = false;

          if (r.isBot) {
            let targetX = r.x;
            for (const tc of traffic) {
              const dz = tc.z - r.z;
              if (dz > 0 && dz < 42 && Math.abs(tc.x - r.x) < 2.6) {
                targetX = tc.x > 0 ? -4.8 : 4.8;
                break;
              }
            }
            steer = THREE.MathUtils.clamp((targetX - r.x) * 0.42, -1, 1);
            if (r.nitroEnergy > 45 && Math.random() < 0.015) wantNitro = true;
          } else {
            const inp = inputsRef.current[r.id];
            if (inp && inp.kind === 'steer') {
              steer = THREE.MathUtils.clamp(inp.steerAngle ?? 0, -1, 1);
              gas = inp.gas !== false;
              wantNitro = Boolean(inp.nitro);
            }
            if (i === 0) {
              if (kb.left) steer = -1;
              if (kb.right) steer = 1;
              if (kb.nitro) wantNitro = true;
            }
          }

          if (wantNitro && r.nitroEnergy > 5) {
            r.nitroActive = true;
            r.nitroEnergy = Math.max(0, r.nitroEnergy - 32 * dt);
          } else {
            r.nitroActive = false;
            r.nitroEnergy = Math.min(100, r.nitroEnergy + 14 * dt);
          }

          const targetSpeed = r.hitTimer > 0 ? 32 : r.nitroActive ? 105 : gas ? 74 : 38;
          r.speed += (targetSpeed - r.speed) * Math.min(1, dt * 3.2);
          r.z += r.speed * dt;
          r.x = THREE.MathUtils.clamp(r.x + steer * 13 * dt, -ROAD_HALF_W + 1.2, ROAD_HALF_W - 1.2);

          // Traffic collision check
          for (const tc of traffic) {
            if (Math.abs(tc.z - r.z) < 4.1 && Math.abs(tc.x - r.x) < 1.95 && r.hitTimer <= 0) {
              r.hitTimer = 0.9;
              r.speed *= 0.45;
              if (!r.isBot) {
                sound.bump(1.2);
                onVibrate(r.id, [80, 30, 80]);
              }
            }
          }

          if (r.z >= TRACK_DISTANCE && !r.finished) {
            r.finished = true;
            r.finishTime = raceClock;
            sound.lap();
          }

          r.mesh.rotation.y = THREE.MathUtils.lerp(r.mesh.rotation.y, -steer * 0.16, Math.min(1, dt * 10));
          r.flame.visible = r.nitroActive;
          if (r.nitroActive) {
            r.flame.scale.setScalar(0.85 + Math.sin(elapsed * 40) * 0.2);
          }
          for (const w of r.wheels) {
            w.rotation.x -= r.speed * dt * 0.5;
          }
        }
      }

      const hero = racers[0];
      const baseZ = hero.z;
      roadTex.offset.y = -(baseZ * 0.04) % 1;
      roadPBR.bumpMap.offset.y = roadTex.offset.y;
      roadPBR.roughnessMap.offset.y = roadTex.offset.y;

      for (const r of racers) {
        const relZ = -(r.z - baseZ);
        r.mesh.position.set(r.x, 0, relZ);
        r.mesh.visible = relZ < 22 && relZ > -220;
      }

      for (const tc of traffic) {
        const relZ = -(tc.z - baseZ);
        tc.mesh.position.set(tc.x, 0, relZ);
        tc.mesh.visible = relZ < 22 && relZ > -220;
      }

      for (let i = 0; i < gantryCount; i++) {
        const span = 240;
        const gz = -((((i * (span / gantryCount)) - baseZ) % span + span) % span) + 20;
        gantries[i].position.set(0, 0, gz);
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, hero.x * 0.65, 8, dt);
      camera.position.y = 3.8;
      camera.position.z = 9.5;
      camera.lookAt(hero.x * 0.4, 1.1, -24);

      const targetFov = hero.nitroActive ? 74 : 62;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, dt);
        camera.updateProjectionMatrix();
      }

      const sorted = [...racers].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.z - a.z;
      });
      const rankIdx = sorted.findIndex((r) => r.id === hero.id) + 1;
      const suffix = rankIdx === 1 ? 'st' : rankIdx === 2 ? 'nd' : rankIdx === 3 ? 'rd' : 'th';

      if (performance.now() - lastUiSync > 90) {
        lastUiSync = performance.now();
        setHud({
          banner: started ? null : `Starting in ${Math.max(1, Math.ceil(countdown))}...`,
          rankText: `${rankIdx}${suffix}`,
          speedKmh: Math.round(hero.speed * 3.1),
          nitroPct: Math.round(hero.nitroEnergy),
          distPct: Math.min(100, Math.round((hero.z / TRACK_DISTANCE) * 100)),
          clockSec: raceClock,
          webglError: false,
        });
      }

      if (performance.now() - lastHudSync > 420) {
        lastHudSync = performance.now();
        for (const r of racers) {
          if (r.isBot) continue;
          const pos = sorted.findIndex((s) => s.id === r.id) + 1;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'gt-horizon',
              rank: pos,
              cooldownPct: r.nitroEnergy / 100,
              promptTitle: `#${pos} · ${Math.round(r.speed * 3.1)} km/h`,
              promptDetail: 'Steer & hold Nitro on open straights',
            },
            r.id
          );
        }
      }

      const humansDone = racers.filter((r) => !r.isBot).every((r) => r.finished);
      if ((humansDone && racers.some((r) => r.finished)) || raceClock > 68) {
        finishedAll = true;
        sound.victory();
        onGameOver(
          sorted.map((r, idx) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            isBot: r.isBot,
            points: Math.max(100, 1000 - idx * 160),
            detail: r.finished
              ? `${r.finishTime.toFixed(1)}s Finish`
              : `${Math.round((r.z / TRACK_DISTANCE) * 100)}% Distance`,
          }))
        );
      }
    });

    return () => {
      stopLoop();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dispose();
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  if (hud.webglError) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#161B22] p-12 text-center space-y-2">
        <p className="font-display text-xl font-bold text-white">3D Highway Unavailable</p>
        <p className="text-sm text-slate-400">WebGL context could not be initialized on this browser.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#1E1035] shadow-2xl aspect-[16/9]">
        <div ref={mountRef} className="w-full h-full" />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="bg-[#0B1020]/80 border border-white/15 rounded-xl px-4 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold text-amber-300">
                <span>NITRO</span>
                <span className="font-mono text-white tabular-nums">{hud.distPct}%</span>
              </div>
              <div className="w-36 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-100"
                  style={{ width: `${hud.nitroPct}%` }}
                />
              </div>
            </div>

            <div className="bg-[#0B1020]/80 border border-white/15 rounded-xl px-4 py-2 text-right">
              <div className="flex items-baseline justify-end gap-2">
                <span className="font-display text-2xl font-extrabold text-[#FF5A36]">
                  {hud.rankText}
                </span>
                <span className="font-mono text-sm font-bold text-white tabular-nums">
                  {hud.speedKmh} km/h
                </span>
              </div>
              <p className="font-mono text-xs text-slate-300 tabular-nums">
                {hud.clockSec.toFixed(2)}s
              </p>
            </div>
          </div>

          {hud.banner && (
            <div className="self-center bg-[#0B1020]/85 border border-white/20 px-8 py-4 rounded-2xl">
              <p className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                {hud.banner}
              </p>
            </div>
          )}
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: LEFT / RIGHT Steer + NITRO | Keyboard fallback: A/D or Arrows, Space Nitro
      </p>
    </div>
  );
}
