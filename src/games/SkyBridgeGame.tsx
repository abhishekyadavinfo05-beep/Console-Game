import { balloons, scenery, sparks } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import {
  buildArmoredRunnerMesh,
  createBrushedSteelPBR,
  createStoneMasonryPBR,
  createStudioScene,
} from '../shared/threeEngine';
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

function buildPartyRunnerModel(colorHex: string): {
  group: THREE.Group;
  legs: [THREE.Mesh, THREE.Mesh];
} {
  const { group, leftLeg, rightLeg } = buildArmoredRunnerMesh(colorHex);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  return { group, legs: [leftLeg, rightLeg] };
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
        skyColor: 0x2b6cb0,
        fogColor: 0xd8e8f8,
        fogNear: 60,
        fogFar: 230,
        fov: 58,
        keyColor: 0xfff3d6,
        keyIntensity: 2.45,
        hemiSky: 0x93c5fd,
        hemiGround: 0x94a3b8,
        hemiIntensity: 0.9,
        bloomStrength: 0.28,
        bloomThreshold: 0.86,
        skyDome: {
          zenithColor: 0x1262eb,
          horizonColor: 0x49ceff,
          sunColor: 0xffe4b5,
          sunDir: [0.42, 0.32, -0.85],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Sunlit Cloud Sea below the Sky Bridge (Instanced)
    const cloudGeo = new THREE.SphereGeometry(1, 14, 12);
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.96 });
    const cloudCount = 65;
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cloudCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(
        side * (23 + (i % 6) * 5.5),
        -14 + (i % 5) * 2.4,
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

    // Weathered Stone Masonry Sky Bridge Deck
    const stonePBR = createStoneMasonryPBR(renderer);
    stonePBR.map.repeat.set(2, 30);
    stonePBR.bumpMap.repeat.set(2, 30);
    stonePBR.roughnessMap.repeat.set(2, 30);
    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(BRIDGE_HALF_W * 2, 0.85, STAGE_LEN + 30),
      new THREE.MeshStandardMaterial({
        map: stonePBR.map,
        bumpMap: stonePBR.bumpMap,
        bumpScale: 0.08,
        roughnessMap: stonePBR.roughnessMap,
        roughness: 0.88,
      })
    );
    bridgeDeck.position.set(0, -0.42, -STAGE_LEN / 2);
    bridgeDeck.receiveShadow = true;
    scene.add(bridgeDeck);

    const park = scenery(scene);
    const glitter = sparks(scene);
    for(let i=0;i<47;i++){
      const z=9-i*3;
      for(let lane=-1;lane<2;lane++) {
        park.put('pad',(lane+i)%2?0x17b9dd:0x2094f4,lane*3.06,-.12,z,3.05,.38,2.98);
      }
      for(const side of [-1,1]) {
        if (i%3===0) park.put('block',0xfefcf5,side*.64,.076,z,1.54,.02,.38,-side*.6);
        if (i%5===0) balloons(park,side*(13+i%7),3+i%9,z,i%2?0xff4264:0xffca13,1);
      }
    }
    for(let i=0;i<6;i++) {
      const z=-18-i*16;
      for(const side of [-1,1]) {
        park.put('pole',0xff2a85,side*5.2,3.3,z,.65,6.6,.65);
        park.put('ball',0xffdc18,side*5.2,6.52,z,1.18,1.18,1.18);
      }
      park.put('pole',0x6646ed,0,6.48,z,.57,10.4,.57,0,Math.PI/2);
    }
    park.finish();
    // Padded safety rails
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xcd2355, roughness: 0.88 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0xffbc00, roughness: 0.92 });
    for (const sx of [-(BRIDGE_HALF_W + 0.45), BRIDGE_HALF_W + 0.45]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, STAGE_LEN + 30), curbMat);
      curb.position.set(sx, -0.24, -STAGE_LEN / 2);
      const moss = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.2, STAGE_LEN + 30), mossMat);
      moss.position.set(sx, 0.36, -STAGE_LEN / 2);
      scene.add(curb, moss);
    }

    // Medieval Limestone Citadel Keep at Finish Line
    const citadelWallMat = new THREE.MeshStandardMaterial({
      color: 0xffbc47,
      roughness: 0.9,
    });
    const slateRoofMat = new THREE.MeshStandardMaterial({
      color: 0xc32ee5,
      roughness: 0.65,
      metalness: 0.2,
    });
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
    });
    for (let c = 0; c < 7; c++) {
      const tw = new THREE.Group();
      const tx = -12 + c * 4;
      const th = 7.5 + (c % 3) * 3.8;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, th, 8), citadelWallMat);
      tower.position.y = th / 2;
      tower.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.8, 8), slateRoofMat);
      roof.position.y = th + 1.9;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.95, 0.2), windowGlowMat);
      win.position.set(0, th * 0.65, 1.82);
      tw.add(tower, roof, win);
      tw.position.set(tx, -0.2, -(STAGE_LEN + 6 + (c % 2) * 3));
      scene.add(tw);
    }

    // Swinging Brushed-Steel Battle Pendulums along the bridge
    const steelPBR = createBrushedSteelPBR(renderer);
    const steelMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      bumpScale: 0.03,
      roughnessMap: steelPBR.roughnessMap,
      metalness: 0.85,
      roughness: 0.28,
    });
    const hammers: HammerPendulum[] = [];
    for (let h = 0; h < 6; h++) {
      const hz = -18 - h * 16;
      const pivot = new THREE.Group();
      pivot.position.set(0, 6.48, hz);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 16), steelMat);
      hub.rotation.x = Math.PI / 2;

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 5.2, 12), steelMat);
      arm.position.y = -2.6;

      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 2.8, 24), new THREE.MeshStandardMaterial({color:0xf42679, roughness:.38}));
      head.rotation.z = Math.PI / 2;
      head.position.y = -5.4;
      head.castShadow = true;

      const edgeBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.87, 0.87, 0.35, 18),
        new THREE.MeshStandardMaterial({ color: 0xffdb26, roughness:.4 })
      );
      edgeBand.rotation.z = Math.PI / 2;
      edgeBand.position.y = -5.4;

      pivot.add(hub, arm, head, edgeBand);
      for(const side of [-1,1]) {
        const stripe=edgeBand.clone();
        stripe.position.x=side*1.16;
        pivot.add(stripe);
      }
      scene.add(pivot);
      hammers.push({ pivot, z: hz, phase: h * 1.15, speed: 2.2 + (h % 3) * 0.45 });
    }

    // Build Runners
    const connected = players.filter((p) => p.connected);
    const runners: BridgeRunner[] = [];
    const addRunner = (id: string, name: string, color: string, isBot: boolean, idx: number) => {
      const model = buildPartyRunnerModel(color);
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
        r.z = 3 + Math.floor(idx / 4)*1.5;
        r.stunTimer = 0;
      });
    };

    resetStagePositions();
    const stopLoop = startLoop((dt, elapsed) => {
      if (finished) return;
      clock += dt;
      glitter.update(dt);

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

        for(let j=0;j<i;j++){
          const other=runners[j];
          if(Math.abs(other.z-r.z)<.92 && Math.abs(other.x-r.x)<.95 && Math.abs(other.y-r.y)<1) {
            const away = other.x>r.x ? -1 : 1;
            r.x = THREE.MathUtils.clamp(other.x+away*.95,-3.8,3.8);
          }
        }
        // Vertical jump physics
        r.vy -= 26 * dt;
        r.y += r.vy * dt;
        if (r.y < 0) {
          r.y = 0;
          r.vy = 0;
        }

        // Check hammer collision
        if (r.stunTimer <= 0 && r.y < 2.1) {
          for (const h of hammers) {
            if (Math.abs(r.z - h.z) < 1.45) {
              const headX = Math.sin(h.pivot.rotation.z) * 5.4;
              const headY = 6.48 - Math.cos(h.pivot.rotation.z) * 5.4;
              if (Math.abs(r.x - headX) < 1.6 && headY < r.y + 2.12 && headY > r.y - .8) {
                glitter.emit(r.x,r.y+1,r.z,0xffea44,24,.12,5);
                r.stunTimer = 0.75;
                r.z += 3.5;
                r.vy = 6;
                sound.impact();
                if (!r.isBot) onVibrate(r.id, [50, 30, 50]);
              }
            }
          }
        }

        r.mesh.position.set(r.x, r.y+.085+Math.abs(Math.sin(elapsed*14+i))*.055, r.z);
        r.mesh.rotation.z = r.stunTimer > 0 ? r.stunTimer*Math.PI*2/.75 : .06*Math.sin(elapsed*14+i);
        r.mesh.rotation.x = THREE.MathUtils.clamp(r.vy*.033,-.34,.24);
        r.mesh.getObjectByName('leftArm')!.rotation.x = -r.legs[0].rotation.x;
        r.mesh.getObjectByName('rightArm')!.rotation.x = r.legs[0].rotation.x;
        r.legs[0].rotation.x = Math.sin(elapsed * 14 + i) * 0.65;
        r.legs[1].rotation.x = -Math.sin(elapsed * 14 + i) * 0.65;

        // Check finish line
        if (r.z <= -STAGE_LEN) {
          glitter.emit(r.x,2,r.z,0xffea44,75,.24,11);
          r.stars += 1;
          callout = `${r.name} Wins Stage ${stage}!`;
          stagePause = 2.0;
          sound.lap();
          break;
        }
      }

      // Camera tracks pack
      const leadZ = runners[0].z;
      studio.keyLight.target.position.z = leadZ-10;
      studio.keyLight.position.z = leadZ+16;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, runners[0].x*.42, 4, dt);
      camera.position.y = 4.45 + runners[0].y*.23;
      camera.position.z = leadZ + 8.4;
      camera.lookAt(0, .84, leadZ - 11);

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
