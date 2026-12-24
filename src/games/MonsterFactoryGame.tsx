import { scenery, sparks, contact } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { createBrushedSteelPBR, createStudioScene } from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface MonsterFactoryGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface MonsterActor {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  carryingColor: string | null;
  score: number;
  mesh: THREE.Group;
  orbOnHead: THREE.Mesh;
}

interface EnergyOrb {
  x: number;
  z: number;
  colorHex: string;
  active: boolean;
  respawnTimer: number;
  mesh: THREE.Mesh;
}

const MATCH_SEC = 45;
const ARENA_W = 14;
const ARENA_D = 7.5;
const BOT_NAMES = ['ROWENA', 'CREATURE', 'MEDUSA', 'SKULLY'];
const BOT_COLORS = ['#EC4899', '#06B6D4', '#22C55E', '#F59E0B'];
const ORB_PALETTE = ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'];

function buildMonsterModel(colorHex: string): {
  group: THREE.Group;
  orbOnHead: THREE.Mesh;
} {
  const group = new THREE.Group();
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x161c26,
    metalness: 0.85,
    roughness: 0.3,
  });

  // Hover thruster base + glowing plasma repulsor ring
  const hoverBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.22, 16), chassisMat);
  hoverBase.position.y = 0.24;
  hoverBase.castShadow = true;
  const repulsor = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.44, 20),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.6,
      side: THREE.DoubleSide,
    })
  );
  repulsor.rotation.x = -Math.PI / 2;
  repulsor.position.y = 0.08;
  group.add(hoverBase, repulsor);

  // Armored mech torso + twin side manipulator arms
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.82, 12), armorMat);
  torso.position.y = 0.78;
  torso.castShadow = true;
  group.add(torso);

  for (const sx of [-0.52, 0.52]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.32), chassisMat);
    pod.position.set(sx, 0.86, 0.1);
    pod.castShadow = true;
    group.add(pod);
  }

  // Sleek Sensor Head + Glowing Optical Visor Strip
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.52), armorMat);
  head.position.y = 1.4;
  head.castShadow = true;
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.1, 0.1),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 3.0,
    })
  );
  visor.position.set(0, 1.4, 0.25);
  group.add(head, visor);

  // Magnetic Containment Cradle + Carried Plasma Orb
  const orbOnHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 16, 14),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8 })
  );
  orbOnHead.position.set(0, 2.25, 0);
  orbOnHead.visible = false;
  group.add(orbOnHead);

  return { group, orbOnHead };
}

export function MonsterFactoryGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: MonsterFactoryGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    timeLeft: MATCH_SEC,
    callout: null as string | null,
    cards: [] as { id: string; name: string; color: string; score: number }[],
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x0b101b,
        fogColor: 0x13192b,
        fogNear: 28,
        fogFar: 68,
        fov: 48,
        keyColor: 0xe2e8f0,
        keyIntensity: 2.1,
        hemiSky: 0x38bdf8,
        hemiGround: 0x1e1b4b,
        hemiIntensity: 0.9,
        bloomStrength: 0.48,
        bloomThreshold: 0.8,
        skyDome: false,
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;
    camera.position.set(0, 8.8, 17.5);
    camera.lookAt(0, 1.8, -1);

    // Industrial Brushed-Steel Reactor Floor & Bulkhead Wall
    const steelPBR = createBrushedSteelPBR(renderer);
    steelPBR.map.repeat.set(6, 3);
    steelPBR.bumpMap.repeat.set(6, 3);
    steelPBR.roughnessMap.repeat.set(6, 3);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 18),
      new THREE.MeshStandardMaterial({
        map: steelPBR.map,
        bumpMap: steelPBR.bumpMap,
        bumpScale: 0.04,
        roughnessMap: steelPBR.roughnessMap,
        metalness: 0.72,
        roughness: 0.35,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(36, 13, 1),
      new THREE.MeshStandardMaterial({
        map: steelPBR.map,
        bumpMap: steelPBR.bumpMap,
        bumpScale: 0.04,
        color: 0x475569,
        metalness: 0.75,
        roughness: 0.4,
      })
    );
    wall.position.set(0, 6.5, -5.8);
    scene.add(wall);

    const refinery = scenery(scene);
    const motes = sparks(scene);
    for(let i=-6;i<=6;i++){
      const x=2*i;
      refinery.put('pole',0x668298,x,6,-4.93,.33,12,.33);
      for(let j=0;j<4;j++) {
        refinery.put('pole',0x303644,x,j*3+1,-4.93,.46,.24,.46);
        refinery.put('block',j%2?0x17e1eb:0xe48c20,x+1,j*3+1,-5.1,1.8,.085,.15);
      }
    }
    for(let i=-18;i<=18;i++) {
      refinery.put('block',i%2?0xffb816:0x201a26,i*.64,.02,-1,.35,.03,.45,.51);
    }
    refinery.finish();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.25 });
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 30, 10), goldMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 1.55, -4.6);
    scene.add(rail);

    // Volumetric Plasma Containment Reactors
    const cyanTankMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    for (const tx of [-10.5, 10.5]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 5.2, 20), cyanTankMat);
      tank.position.set(tx, 3.0, -4.5);
      scene.add(tank);
    }

    // Two Industrial Turbine Hoppers overhead
    const pipeMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      metalness: 0.85,
      roughness: 0.26,
    });
    const drums: THREE.Mesh[] = [];
    const hopperPositions = [-4.2, 4.2];
    for (const hx of hopperPositions) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 4.6, 18), pipeMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(hx, 4.5, -2.5);
      scene.add(drum);
      drums.push(drum);

      const pad = new THREE.Mesh(
        new THREE.RingGeometry(1.05, 1.4, 28),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 2.2,
          side: THREE.DoubleSide,
        })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(hx, 0.04, -2.5);
      scene.add(pad);
    }

    // Spawn 16 Glowing Plasma Energy Cores
    const orbs: EnergyOrb[] = [];
    const orbGeo = new THREE.SphereGeometry(0.42, 16, 14);
    for (let i = 0; i < 16; i++) {
      const col = ORB_PALETTE[i % ORB_PALETTE.length];
      const ox = -9 + (i % 8) * 2.55;
      const oz = 1.2 + Math.floor(i / 8) * 2.6;
      const m = new THREE.Mesh(
        orbGeo,
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(col),
          emissive: new THREE.Color(col),
          emissiveIntensity: 1.5,
          clearcoat: 1.0,
          roughness: 0.12,
        })
      );
      m.position.set(ox, 0.44, oz);
      m.castShadow = true;
      scene.add(m);
      orbs.push({ x: ox, z: oz, colorHex: col, active: true, respawnTimer: 0, mesh: m });
    }

    // Build Collector Drones
    const connected = players.filter((p) => p.connected);
    const actors: MonsterActor[] = [];
    const addActor = (id: string, name: string, color: string, isBot: boolean, idx: number) => {
      const model = buildMonsterModel(color);
      scene.add(model.group);
      contact(model.group,.61,.48);
      actors.push({
        id,
        name,
        color,
        isBot,
        x: -6 + idx * 4,
        z: 1.5,
        vx: 0,
        vz: 0,
        carryingColor: null,
        score: 0,
        mesh: model.group,
        orbOnHead: model.orbOnHead,
      });
    };

    connected.forEach((p, idx) => addActor(p.id, p.name, p.color, false, idx));
    if (fillBots) {
      let b = 0;
      while (actors.length < 4 && b < BOT_NAMES.length) {
        addActor(`bot-${b}`, BOT_NAMES[b], BOT_COLORS[b % BOT_COLORS.length], true, actors.length);
        b++;
      }
    } else if (actors.length === 0) {
      addActor('local-kb', 'ROWENA', '#EC4899', false, 0);
    }

    const keys = new Set<string>();
    let kbThrow = false;
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) kbThrow = true;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let clock = 0;
    let callout: string | null = null;
    let calloutTimer = 0;
    let finished = false;
    let lastUiSync = 0;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'monster-factory',
      promptTitle: 'Monster Factory 3D',
      promptDetail: 'Run over colored orbs, then step onto gold pads & tap THROW!',
    });

    const stopLoop = startLoop((dt) => {
      if (finished) return;
      clock += dt;
      const timeLeft = Math.max(0, Math.ceil(MATCH_SEC - clock));
      if (calloutTimer > 0) {
        calloutTimer -= dt;
        if (calloutTimer <= 0) callout = null;
      }

      drums.forEach((d, idx) => {
        d.rotation.x += (idx === 0 ? 1.8 : -1.8) * dt;
      });

      camera.position.x = Math.sin(clock*.45)*.72;
      camera.lookAt(0,1.65,-1);
      motes.update(dt);
      // Respawn orbs
      for (const orb of orbs) {
        orb.mesh.position.y=.5+Math.sin(clock*4+orb.x)*.14;
        if (!orb.active) {
          orb.respawnTimer -= dt;
          if (orb.respawnTimer <= 0) {
            orb.active = true;
            orb.mesh.visible = true;
          }
        }
      }

      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        let dx = 0;
        let dz = 0;
        let wantThrow = false;

        if (a.isBot) {
          if (!a.carryingColor) {
            const avail = orbs.find((o) => o.active);
            if (avail) {
              const dist = Math.hypot(avail.x - a.x, avail.z - a.z);
              if (dist > 0.2) {
                dx = (avail.x - a.x) / dist;
                dz = (avail.z - a.z) / dist;
              }
            }
          } else {
            const hx = hopperPositions[i % hopperPositions.length];
            const dist = Math.hypot(hx - a.x, -2.5 - a.z);
            if (dist > 0.9) {
              dx = (hx - a.x) / dist;
              dz = (-2.5 - a.z) / dist;
            } else {
              wantThrow = true;
            }
          }
        } else {
          const inp = inputsRef.current[a.id];
          if (inp) {
            dx = inp.dx ?? 0;
            dz = inp.dy ?? 0;
            if (inp.boostPending || inp.firePending || inp.attackPending) {
              wantThrow = true;
              inp.boostPending = false;
              inp.firePending = false;
              inp.attackPending = false;
            }
          }
          if (i === 0) {
            if (keys.has('ArrowLeft') || keys.has('KeyA')) dx = -1;
            if (keys.has('ArrowRight') || keys.has('KeyD')) dx = 1;
            if (keys.has('ArrowUp') || keys.has('KeyW')) dz = -1;
            if (keys.has('ArrowDown') || keys.has('KeyS')) dz = 1;
            if (kbThrow) {
              wantThrow = true;
              kbThrow = false;
            }
          }
        }

        const mag = Math.hypot(dx, dz);
        if (mag > 0.1) {
          const speed = a.isBot ? 6.2 : 7.8;
          a.vx = THREE.MathUtils.damp(a.vx,dx/Math.max(1,mag)*speed,22,dt);
          a.vz = THREE.MathUtils.damp(a.vz,dz/Math.max(1,mag)*speed,22,dt);
          a.mesh.rotation.y = Math.atan2(a.vx, a.vz);
        } else {
          a.vx *= Math.exp(-20*dt);
          a.vz *= Math.exp(-20*dt);
        }

        a.x = Math.max(-(ARENA_W * 0.8), Math.min(ARENA_W * 0.8, a.x + a.vx * dt));
        a.z = Math.max(-3.6, Math.min(ARENA_D * 0.7, a.z + a.vz * dt));
        a.mesh.position.set(a.x, 0, a.z);

        // Auto-pickup orb if empty handed
        if (!a.carryingColor) {
          for (const orb of orbs) {
            if (orb.active && Math.hypot(orb.x - a.x, orb.z - a.z) < 1.05) {
              orb.active = false;
              orb.respawnTimer = 3.2;
              orb.mesh.visible = false;
              a.carryingColor = orb.colorHex;
              a.orbOnHead.visible = true;
              (a.orbOnHead.material as THREE.MeshStandardMaterial).color.set(orb.colorHex);
              (a.orbOnHead.material as THREE.MeshStandardMaterial).emissive.set(orb.colorHex);
              sound.tick();
              break;
            }
          }
        }

        // Throw / Deliver orb when near hopper pad (or auto-score when stepping inside pad)
        if (a.carryingColor) {
          const nearHopper = hopperPositions.some((hx) => Math.hypot(hx - a.x, -2.5 - a.z) < 1.65);
          if (nearHopper && (wantThrow || mag > 0.1)) {
            motes.emit(a.x,1.76,a.z,new THREE.Color(a.carryingColor).getHex(),26,.15,5);
            a.carryingColor = null;
            a.orbOnHead.visible = false;
            a.score += 1;
            callout = `${a.name} +1`;
            calloutTimer = 0.8;
            sound.success();
            if (!a.isBot) onVibrate(a.id, 25);
          }
        }
      }

      if (clock - lastUiSync > 0.1) {
        lastUiSync = clock;
        setHud((prev) => ({
          ...prev,
          timeLeft,
          callout,
          cards: actors.map((a) => ({ id: a.id, name: a.name, color: a.color, score: a.score })),
        }));
      }

      if (timeLeft <= 0) {
        finished = true;
        sound.victory();
        const sorted = [...actors].sort((a, b) => b.score - a.score);
        onGameOver(
          sorted.map((a) => ({
            id: a.id,
            name: a.name,
            color: a.color,
            isBot: a.isBot,
            points: a.score * 100,
            detail: `${a.score} Orbs Fed`,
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
            <div className="flex items-start justify-between">
              <div className="bg-black/65 border border-purple-400/50 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-purple-200">
                Collect Colored Orbs · Feed Overhead Pipes!
              </div>
              <div className="bg-[#1E1B4B] border-2 border-amber-400 px-4 py-1.5 rounded-xl font-mono text-2xl font-black text-amber-300 tabular-nums">
                00:{String(hud.timeLeft).padStart(2, '0')}
              </div>
            </div>

            {hud.callout && (
              <div className="self-center font-display text-3xl font-black text-amber-300 drop-shadow-[0_3px_0_#1E1B4B]">
                {hud.callout}
              </div>
            )}

            {/* Bottom Player Medallion Bar matching Image 3 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {hud.cards.map((c) => (
                <div
                  key={c.id}
                  className="bg-black/75 border-2 rounded-2xl px-3 py-2 flex items-center justify-between"
                  style={{ borderColor: c.color }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: c.color }}
                    />
                    <span className="font-display text-xs font-extrabold text-white truncate">
                      {c.name}
                    </span>
                  </div>
                  <span className="font-mono text-base font-black text-amber-400 tabular-nums">
                    {c.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Analog Stick to Run + Throw Orb</span>
        <span>Keyboard: WASD / Arrows + Space</span>
      </div>
    </div>
  );
}
