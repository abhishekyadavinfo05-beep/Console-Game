import { scenery, sparks, contact } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { createSnowPBR, createStudioScene } from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface FrostShredGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface RiderState {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  z: number;
  x: number; // -8 to +8 world units
  speed: number;
  airY: number;
  airVy: number;
  spinAngle: number;
  trickActive: boolean;
  trickScore: number;
  boostTimer: number;
  crashTimer: number;
  finished: boolean;
  finishTime: number;
  mesh: THREE.Group;
  scarf: THREE.Mesh;
}

interface SlopeProp {
  z: number;
  x: number;
  kind: 'ARCH' | 'RAMP' | 'CUBE' | 'ROCK';
  collected?: boolean;
  mesh: THREE.Object3D;
}

const TRACK_LENGTH = 2400;
const HALF_WIDTH = 9.5;
const BOT_NAMES = ['Celine', 'Shredder', 'Frosty', 'Alpine'];
const BOT_COLORS = ['#EC4899', '#38BDF8', '#A855F7', '#F59E0B'];

function buildSnowboarderModel(colorHex: string): { group: THREE.Group; scarf: THREE.Mesh } {
  const group = new THREE.Group();
  const accent = new THREE.Color(colorHex);

  // 1. Carved Snowboard (ExtrudeGeometry)
  const boardShape = new THREE.Shape();
  boardShape.moveTo(-0.32, -1.05);
  boardShape.quadraticCurveTo(0, -1.32, 0.32, -1.05);
  boardShape.lineTo(0.32, 1.05);
  boardShape.quadraticCurveTo(0, 1.32, -0.32, 1.05);
  boardShape.closePath();
  const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  boardGeo.rotateX(Math.PI / 2);
  const boardMat = new THREE.MeshPhysicalMaterial({
    color: accent,
    roughness: 0.2,
    metalness: 0.35,
    clearcoat: 0.9,
  });
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.position.y = 0.08;
  board.castShadow = true;
  group.add(board);

  // 2. Boots & Legs
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
  for (const lz of [-0.36, 0.36]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.34), bootMat);
    boot.position.set(0, 0.2, lz);
    boot.castShadow = true;
    group.add(boot);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.56, 8), legMat);
    leg.position.set(0, 0.54, lz);
    leg.castShadow = true;
    group.add(leg);
  }

  // 3. Winter Jacket Torso
  const jacketMat = new THREE.MeshStandardMaterial({
    color: accent,
    roughness: 0.55,
    metalness: 0.08,
  });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.52, 6, 12), jacketMat);
  torso.position.set(0, 1.12, 0);
  torso.castShadow = true;
  group.add(torso);

  // 4. Arms reaching for balance
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.48, 4, 8), jacketMat);
    arm.position.set(side * 0.44, 1.18, 0);
    arm.rotation.z = side * 0.95;
    arm.castShadow = true;
    group.add(arm);
  }

  // 5. Helmet & Reflective Ski Goggles
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.18,
    clearcoat: 1.0,
  });
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), helmetMat);
  helmet.position.set(0, 1.72, 0);
  helmet.castShadow = true;
  group.add(helmet);

  const goggleMat = new THREE.MeshPhysicalMaterial({
    color: 0x06b6d4,
    metalness: 0.85,
    roughness: 0.1,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.25,
  });
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.18), goggleMat);
  goggles.position.set(0, 1.73, -0.2);
  group.add(goggles);

  // 6. Flowing Scarf
  const scarf = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.08, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.6 })
  );
  scarf.position.set(0.08, 1.46, 0.42);
  group.add(scarf);

  return { group, scarf };
}

function buildIceArch(): THREE.Group {
  const arch = new THREE.Group();
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: 0.38,
    thickness: 1.2,
    ior: 1.31,
    flatShading: true,
  });
  const blocks = [
    [-7.6, 1.5, 2.2],
    [-6.6, 4.4, 2.0],
    [-4.3, 6.7, 2.0],
    [-1.4, 7.9, 2.1],
    [1.4, 7.9, 2.1],
    [4.3, 6.7, 2.0],
    [6.6, 4.4, 2.0],
    [7.6, 1.5, 2.2],
  ];
  for (const [bx, by, sz] of blocks) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), iceMat);
    rock.position.set(bx, by, 0);
    rock.rotation.set(bx * 0.2, by * 0.15, 0.2);
    rock.castShadow = true;
    rock.receiveShadow = true;
    arch.add(rock);
  }
  return arch;
}

function buildWoodRamp(): THREE.Group {
  const ramp = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(5.6, 0);
  shape.lineTo(5.6, 1.75);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-1.7, 0, 2.8);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, woodMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  ramp.add(mesh);

  const lip = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 0.14, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xbe185d, emissiveIntensity: 0.4 })
  );
  lip.position.set(0, 1.75, -2.55);
  ramp.add(lip);
  return ramp;
}

export function FrostShredGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: FrostShredGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hudState, setHudState] = useState({
    banner: 'Dropping in 3...' as string | null,
    rankText: '1st',
    speedKmh: 0,
    trickScore: 0,
    boostPct: 0,
    clockSec: 0,
    callout: null as string | null,
    progressList: [] as { id: string; name: string; color: string; pct: number }[],
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x1b2347,
        fogColor: 0x7a4870,
        fogNear: 52,
        fogFar: 225,
        fov: 64,
        keyColor: 0xffe4d6,
        keyIntensity: 2.5,
        hemiSky: 0xf472b6,
        hemiGround: 0x1e3a8a,
        hemiIntensity: 0.88,
        bloomStrength: 0.34,
        bloomThreshold: 0.86,
        skyDome: {
          zenithColor: 0x151e3d,
          horizonColor: 0xc26586,
          sunColor: 0xfde68a,
          sunDir: [0.3, 0.22, -0.92],
        },
      });
    } catch {
      setHudState((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, isSoftwareGl, startLoop, dispose } = studio;

    // Shimmering Groomed Alpine Snow Slope (PBR)
    const snowPBR = createSnowPBR(renderer);
    const snowTex = snowPBR.map;
    snowTex.repeat.set(2, 14);
    snowPBR.bumpMap.repeat.set(2, 14);
    snowPBR.roughnessMap.repeat.set(2, 14);
    const groundMat = new THREE.MeshStandardMaterial({
      map: snowTex,
      bumpMap: snowPBR.bumpMap,
      bumpScale: 0.06,
      roughnessMap: snowPBR.roughnessMap,
      roughness: 0.56,
      metalness: 0.08,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2.8, 320), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -110);
    ground.receiveShadow = true;
    scene.add(ground);

    const range = scenery(scene);
    const powder = sparks(scene);
    for(const side of [-1,1]) for(let i=0;i<17;i++){
      const x=side*(46+(i%4)*14), z=-10-i*11, h=25+((i*17)%39);
      range.put('tip',i%2?0x626a9c:0x9ea4ca,x,h*.32,z,56,h,48,i);
      range.put('tip',0xf2faff,x,h*.655,z,19,h*.35,17,i);
    }
    range.finish(false);
    // Side Alpine Safety Nets / Orange Snow Fences
    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.65,
      transparent: true,
      opacity: 0.78,
    });
    for (const side of [-1, 1]) {
      const fence = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.25, 320), fenceMat);
      fence.position.set(side * (HALF_WIDTH + 0.6), 0.62, -110);
      scene.add(fence);
    }

    // Instanced Snow-Capped Alpine Pine Trees flanking the slope
    const treeCount = 60;
    const treeConeGeo = new THREE.ConeGeometry(1.7, 5.4, 8);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x162d3d, roughness: 0.88, flatShading: true });
    const capGeo = new THREE.ConeGeometry(1.15, 2.2, 8);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe2eef8, roughness: 0.65, flatShading: true });
    const pineTrees = new THREE.InstancedMesh(treeConeGeo, treeMat, treeCount);
    const snowCaps = new THREE.InstancedMesh(capGeo, capMat, treeCount);
    pineTrees.frustumCulled = false;
    snowCaps.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const treeData: { x: number; z: number; scale: number }[] = [];
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (HALF_WIDTH + 2.5 + Math.random() * 9);
      const tz = -i * 4.5;
      const sc = 0.85 + Math.random() * 0.55;
      treeData.push({ x: tx, z: tz, scale: sc });
      dummy.position.set(tx, 2.5 * sc, tz);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      pineTrees.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 4.3 * sc, tz);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      snowCaps.setMatrixAt(i, dummy.matrix);
    }
    pineTrees.instanceMatrix.needsUpdate = true;
    snowCaps.instanceMatrix.needsUpdate = true;
    scene.add(pineTrees, snowCaps);

    // Falling Snow Particles
    const snowCount = isSoftwareGl ? 120 : 280;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 32;
      snowPositions[i * 3 + 1] = Math.random() * 14;
      snowPositions[i * 3 + 2] = -Math.random() * 65 + 10;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowPts = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.2, transparent: true, opacity: 0.8 })
    );
    scene.add(snowPts);

    // Build Slope Course Props (Ice Arches, Wooden Ramps, Boost Cubes, Rocks)
    const props: SlopeProp[] = [];
    const cubeMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      clearcoat: 1,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.85,
      flatShading: true,
    });

    for (let z = 110; z < TRACK_LENGTH - 90; z += 44) {
      const idx = Math.floor(z / 44);
      if (idx % 4 === 0) {
        const arch = buildIceArch();
        scene.add(arch);
        props.push({ z, x: 0, kind: 'ARCH', mesh: arch });
      }
      if (idx % 2 === 1) {
        const rx = ((idx * 37) % 10) - 5;
        const ramp = buildWoodRamp();
        scene.add(ramp);
        props.push({ z, x: rx, kind: 'RAMP', mesh: ramp });

        const cube = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.35, 1.35), cubeMat);
        scene.add(cube);
        props.push({ z: z + 9, x: rx, kind: 'CUBE', mesh: cube });
      } else {
        const bx = (((idx * 53) % 14) - 7);
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
        rock.castShadow = true;
        scene.add(rock);
        props.push({ z: z + 14, x: bx, kind: 'ROCK', mesh: rock });
      }
    }

    // Finish Line Banner Gate
    const finishGroup = new THREE.Group();
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.4 });
    const leftP = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 12), pillarMat);
    leftP.position.set(-HALF_WIDTH, 4, 0);
    const rightP = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 12), pillarMat);
    rightP.position.set(HALF_WIDTH, 4, 0);
    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_WIDTH * 2 + 1, 1.8, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0xec4899, emissiveIntensity: 0.35 })
    );
    crossbar.position.set(0, 7.6, 0);
    finishGroup.add(leftP, rightP, crossbar);
    scene.add(finishGroup);

    // Riders Setup
    const connected = players.filter((p) => p.connected);
    const riders: RiderState[] = connected.map((p, idx) => {
      const model = buildSnowboarderModel(p.color);
      scene.add(model.group);
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
        z: 0,
        x: (idx - (connected.length - 1) / 2) * 2.4,
        speed: 0,
        airY: 0,
        airVy: 0,
        spinAngle: 0,
        trickActive: false,
        trickScore: 0,
        boostTimer: 0,
        crashTimer: 0,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        scarf: model.scarf,
      };
    });

    if (fillBots) {
      let b = 0;
      while (riders.length < 4 && b < BOT_NAMES.length) {
        const model = buildSnowboarderModel(BOT_COLORS[b % BOT_COLORS.length]);
        scene.add(model.group);
        riders.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          z: 0,
          x: -5 + riders.length * 3.2,
          speed: 0,
          airY: 0,
          airVy: 0,
          spinAngle: 0,
          trickActive: false,
          trickScore: 0,
          boostTimer: 0,
          crashTimer: 0,
          finished: false,
          finishTime: 0,
          mesh: model.group,
          scarf: model.scarf,
        });
        b++;
      }
    } else if (riders.length === 0) {
      const model = buildSnowboarderModel('#38BDF8');
      scene.add(model.group);
      riders.push({
        id: 'local-kb',
        name: 'Host Rider',
        color: '#38BDF8',
        isBot: false,
        z: 0,
        x: 0,
        speed: 0,
        airY: 0,
        airVy: 0,
        spinAngle: 0,
        trickActive: false,
        trickScore: 0,
        boostTimer: 0,
        crashTimer: 0,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        scarf: model.scarf,
      });
    }

    const kb = { left: false, right: false, jump: false, trick: false };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = true;
      if (!e.repeat && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) kb.jump = true;
      if (!e.repeat && (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'KeyT')) kb.trick = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let countdown = 2.6;
    let started = false;
    let raceClock = 0;
    let finishedAll = false;
    let calloutText: string | null = null;
    let calloutTimer = 0;
    let lastHudSync = 0;
    let lastUiSync = 0;

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'frost-shred',
      promptTitle: 'Frost Shred 3D',
      promptDetail: 'Carve < > · Hit ramps + JUMP & TRICK!',
    });

    sound.tick();

    const shadows = riders.map(()=>contact(scene,.68,1.23));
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
        if (calloutTimer > 0) {
          calloutTimer -= dt;
          if (calloutTimer <= 0) calloutText = null;
        }

        for (let i = 0; i < riders.length; i++) {
          const r = riders[i];
          if (r.finished) {
            r.speed = Math.max(0, r.speed - 36 * dt);
            r.z += r.speed * dt;
            continue;
          }

          if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
          if (r.crashTimer > 0) r.crashTimer = Math.max(0, r.crashTimer - dt);

          let steer = 0;
          let wantJump = false;
          let wantTrick = false;

          if (r.isBot) {
            let targetX = Math.sin(elapsed * 1.1 + i * 1.4) * 4.5;
            for (const pr of props) {
              const dz = pr.z - r.z;
              if (dz > 0 && dz < 32 && pr.kind === 'ROCK' && Math.abs(pr.x - r.x) < 2.2) {
                targetX = pr.x > 0 ? -4.8 : 4.8;
                break;
              }
            }
            steer = THREE.MathUtils.clamp((targetX - r.x) * 0.45, -1, 1);
            if (r.airY > 1.8 && !r.trickActive) wantTrick = true;
          } else {
            const inp = inputsRef.current[r.id];
            if (inp && inp.kind === 'steer') {
              steer = THREE.MathUtils.clamp(inp.steerAngle ?? 0, -1, 1);
            }
            if (inp?.jumpPending) {
              wantJump = true;
              inp.jumpPending = false;
            }
            if (inp?.trickPending) {
              wantTrick = true;
              inp.trickPending = false;
            }
            if (i === 0) {
              if (kb.left) steer = -1;
              if (kb.right) steer = 1;
              if (kb.jump) {
                wantJump = true;
                kb.jump = false;
              }
              if (kb.trick) {
                wantTrick = true;
                kb.trick = false;
              }
            }
          }

          if (wantJump && r.airY <= 0.05) {
            r.airVy = 11.5;
            sound.dash();
          }

          if (wantTrick && r.airY > 0.7 && !r.trickActive) {
            r.trickActive = true;
            r.trickScore += 250;
            r.boostTimer = Math.max(r.boostTimer, 1.4);
            if (i === 0) {
              calloutText = 'FULL-SHIFTY! +250';
              calloutTimer = 1.4;
              sound.success();
            }
            if (!r.isBot) onVibrate(r.id, [30, 20, 45]);
          }

          // Vertical physics
          if (r.airY > 0 || r.airVy > 0) {
            r.airY += r.airVy * dt;
            r.airVy -= 26 * dt;
            if (r.trickActive) {
              r.spinAngle += dt * 11;
            }
            if (r.airY <= 0) {
              r.airY = 0;
              r.airVy = 0;
              r.spinAngle = 0;
              r.trickActive = false;
            }
          }

          const topSpeed = r.crashTimer > 0 ? 19 : r.boostTimer > 0 ? 64 : 44;
          r.speed += (topSpeed - r.speed) * Math.min(1, dt * 3.5);
          r.z += r.speed * dt;
          r.x = THREE.MathUtils.clamp(r.x + steer * 13 * dt, -HALF_WIDTH + 0.9, HALF_WIDTH - 0.9);

          // Collisions with course props
          for (const pr of props) {
            if (Math.abs(pr.z - r.z) < 2.4 && Math.abs(pr.x - r.x) < 2.2) {
              if (pr.kind === 'RAMP' && r.airY < 0.8) {
                r.airVy = 15.5;
                sound.dash();
              } else if (pr.kind === 'CUBE' && !pr.collected) {
                pr.collected = true;
                pr.mesh.visible = false;
                r.boostTimer = 2.1;
                r.trickScore += 150;
                if (i === 0) {
                  calloutText = 'CUBE BOOST! +150';
                  calloutTimer = 1.1;
                  sound.lap();
                }
                if (!r.isBot) onVibrate(r.id, 30);
              } else if (pr.kind === 'ROCK' && r.airY < 1.1 && r.crashTimer <= 0) {
                r.crashTimer = 0.85;
                r.speed *= 0.45;
                if (!r.isBot) {
                  sound.bump(1.1);
                  onVibrate(r.id, [75, 30, 75]);
                }
              }
            }
          }

          if (r.z >= TRACK_LENGTH && !r.finished) {
            r.finished = true;
            r.finishTime = raceClock;
            sound.lap();
          }

          // Animate rider lean & scarf
          r.mesh.rotation.z = THREE.MathUtils.lerp(r.mesh.rotation.z, -steer * 0.45, Math.min(1, dt * 10));
          r.mesh.rotation.y = r.spinAngle;
          r.scarf.rotation.x = Math.sin(elapsed * 18 + i) * 0.25;
        }
      }

      // Position world relative to Lead Human Player (Camera Hero)
      const camHero = riders[0];
      const baseZ = camHero.z;

      // Scroll Snow Texture + bump/roughness maps seamlessly
      const snowOffsetY = (baseZ * snowTex.repeat.y/320) % 1;
      snowTex.offset.y = snowOffsetY;
      snowPBR.bumpMap.offset.y = snowOffsetY;
      snowPBR.roughnessMap.offset.y = snowOffsetY;

      // Position Riders in Camera-Relative Space (forward is -Z)
      for (const r of riders) {
        const relZ = -(r.z - baseZ);
        r.mesh.position.set(r.x, r.airY, relZ);
        r.mesh.visible = relZ < 24 && relZ > -220;
      }

      riders.forEach((r,i) => {
        shadows[i].position.set(r.x,.03,baseZ-r.z);
        shadows[i].material.opacity=.36/(1+.4*r.airY);
        if(r.airY<.04 && r.speed>6 && Math.abs(baseZ-r.z)<28)
          powder.emit(r.x,.15,baseZ-r.z+.55,0xdef9ff,2,.087,2.8);
      });
      powder.update(dt,dt*camHero.speed);

      // Position Props in Camera-Relative Space
      for (const pr of props) {
        const relZ = -(pr.z - baseZ);
        if (relZ < 20 && relZ > -220) {
          if (!pr.collected) pr.mesh.visible = true;
          const yPos = pr.kind === 'CUBE' ? 1.5 + Math.sin(elapsed * 4 + pr.z) * 0.35 : pr.kind === 'ROCK' ? 0.9 : 0;
          pr.mesh.position.set(pr.x, yPos, relZ);
          if (pr.kind === 'CUBE') {
            pr.mesh.rotation.y = elapsed * 2.4;
            pr.mesh.rotation.x = elapsed * 1.4;
          }
        } else {
          pr.mesh.visible = false;
        }
      }

      // Finish Gate
      const finRelZ = -(TRACK_LENGTH - baseZ);
      finishGroup.position.set(0, 0, finRelZ);
      finishGroup.visible = finRelZ < 25 && finRelZ > -240;

      // Wrap Instanced Pine Trees + Snow Caps
      for (let i = 0; i < treeCount; i++) {
        const td = treeData[i];
        const worldRel = -(((td.z * -1 - baseZ) % 270 + 270) % 270) + 20;
        dummy.position.set(td.x, 2.5 * td.scale, worldRel);
        dummy.scale.setScalar(td.scale);
        dummy.updateMatrix();
        pineTrees.setMatrixAt(i, dummy.matrix);

        dummy.position.set(td.x, 4.3 * td.scale, worldRel);
        dummy.scale.setScalar(td.scale);
        dummy.updateMatrix();
        snowCaps.setMatrixAt(i, dummy.matrix);
      }
      pineTrees.instanceMatrix.needsUpdate = true;
      snowCaps.instanceMatrix.needsUpdate = true;

      // Snow particles drift
      const posAttr = snowGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < snowCount; i++) {
        let sy = posAttr.getY(i) - dt * 5.2;
        let sz = posAttr.getZ(i) + dt * (camHero.speed * 0.5 + 8);
        if (sy < 0) sy = 14;
        if (sz > 12) sz = -55;
        posAttr.setY(i, sy);
        posAttr.setZ(i, sz);
      }
      posAttr.needsUpdate = true;

      // Smooth 3D Chase Camera + Speed FOV
      const targetCamX = camHero.x * 0.62;
      const targetCamY = 3.65 + camHero.airY * 0.65;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 7, dt);
      camera.position.z = 8.35;
      camera.lookAt(camHero.x * 0.45, 1.4 + camHero.airY * 0.5, -13);
      camera.rotateZ(camHero.mesh.rotation.z*.073);

      const targetFov = camHero.boostTimer > 0 ? 75 : 64;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, dt);
        camera.updateProjectionMatrix();
      }

      // Rank & HUD Updates
      const sorted = [...riders].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.z - a.z;
      });
      const rankIdx = sorted.findIndex((r) => r.id === camHero.id) + 1;
      const suffix = rankIdx === 1 ? 'st' : rankIdx === 2 ? 'nd' : rankIdx === 3 ? 'rd' : 'th';

      if (performance.now() - lastUiSync > 90) {
        lastUiSync = performance.now();
        setHudState({
          banner: started ? null : `Dropping in ${Math.max(1, Math.ceil(countdown))}...`,
          rankText: `${rankIdx}${suffix}`,
          speedKmh: Math.round(camHero.speed * 3.4),
          trickScore: camHero.trickScore,
          boostPct: Math.min(1, camHero.boostTimer / 2.1),
          clockSec: raceClock,
          callout: calloutText,
          progressList: riders.map((r) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            pct: Math.min(1, r.z / TRACK_LENGTH),
          })),
          webglError: false,
        });
      }

      if (performance.now() - lastHudSync > 420) {
        lastHudSync = performance.now();
        for (const r of riders) {
          if (r.isBot) continue;
          const pos = sorted.findIndex((s) => s.id === r.id) + 1;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'frost-shred',
              rank: pos,
              roundScore: r.trickScore,
              promptTitle: `#${pos} · ${Math.round(r.speed * 3.4)} km/h`,
              promptDetail: r.airY > 0.6 ? 'TAP TRICK NOW!' : 'Steer < > · Jump off ramps',
            },
            r.id
          );
        }
      }

      const humansDone = riders.filter((r) => !r.isBot).every((r) => r.finished);
      if ((humansDone && riders.some((r) => r.finished)) || raceClock > 72) {
        finishedAll = true;
        sound.victory();
        onGameOver(
          sorted.map((r, idx) => ({
            id: r.id,
            name: r.name,
            color: r.color,
            isBot: r.isBot,
            points: Math.max(100, 1000 - idx * 140) + r.trickScore,
            detail: r.finished
              ? `${r.finishTime.toFixed(1)}s · ${r.trickScore} Trick Pts`
              : `${Math.round((r.z / TRACK_LENGTH) * 100)}% Slope`,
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

  if (hudState.webglError) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#161B22] p-12 text-center space-y-2">
        <p className="font-display text-xl font-bold text-white">3D Slope Unavailable</p>
        <p className="text-sm text-slate-400">WebGL context could not be initialized on this browser.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#1E1B4B] shadow-2xl aspect-[16/9]">
        <div ref={mountRef} className="w-full h-full" />

        {/* AirConsole-Style Broadcast HUD (solid/rgba only, zero backdrop-blur) */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            {/* Boost + Tricks */}
            <div className="bg-[#0B1120]/80 border border-white/15 rounded-xl px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold text-amber-300">
                <span>BOOST</span>
                <span className="font-mono tabular-nums text-white">{hudState.trickScore} pts</span>
              </div>
              <div className="w-36 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-all duration-100"
                  style={{ width: `${Math.round(hudState.boostPct * 100)}%` }}
                />
              </div>
            </div>

            {/* Position + Speed + Clock */}
            <div className="bg-[#0B1120]/80 border border-white/15 rounded-xl px-4 py-2 text-right">
              <div className="flex items-baseline justify-end gap-2">
                <span className="font-display text-2xl font-extrabold text-pink-400">
                  {hudState.rankText}
                </span>
                <span className="font-mono text-sm font-bold text-white tabular-nums">
                  {hudState.speedKmh} km/h
                </span>
              </div>
              <p className="font-mono text-xs text-slate-300 tabular-nums">
                {hudState.clockSec.toFixed(2)}s
              </p>
            </div>
          </div>

          {/* Left Vertical Finish Progress Meter */}
          <div className="absolute left-4 top-1/2 -translate-y-1/2 h-56 w-7 flex flex-col items-center justify-between py-2 bg-[#0B1120]/75 border border-white/15 rounded-full">
            <span className="text-[11px] font-bold text-white">FIN</span>
            <div className="relative flex-1 w-1 bg-white/20 rounded-full my-1.5">
              {hudState.progressList.map((p) => (
                <span
                  key={p.id}
                  className="absolute left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow"
                  style={{
                    backgroundColor: p.color,
                    bottom: `${Math.round(p.pct * 100)}%`,
                  }}
                />
              ))}
            </div>
            <span className="text-[10px] font-bold text-slate-400">GO</span>
          </div>

          {/* Center Countdown / Air Trick Callout */}
          {hudState.banner && (
            <div className="self-center bg-[#0B1120]/85 border border-white/20 px-8 py-4 rounded-2xl">
              <p className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                {hudState.banner}
              </p>
            </div>
          )}

          {hudState.callout && (
            <div className="self-center mb-6">
              <p className="font-display text-3xl sm:text-4xl font-extrabold text-cyan-300 drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
                {hudState.callout}
              </p>
            </div>
          )}
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: &lt; &gt; Steer · Purple TRICK · Pink JUMP | Keyboard fallback: Left/Right, Space jump, E trick
      </p>
    </div>
  );
}
