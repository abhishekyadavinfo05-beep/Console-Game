import { scenery, sparks, contact } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import {
  createLavaPBR,
  createStoneMasonryPBR,
  createStudioScene,
  createTurfPBR,
} from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface PocketGolfGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface Wall3D {
  x: number;
  z: number;
  w: number;
  d: number;
}

interface LavaHole {
  title: string;
  par: number;
  length: number;
  width: number;
  tee: { x: number; z: number };
  cup: { x: number; z: number };
  walls: Wall3D[];
}

const HOLES: LavaHole[] = [
  {
    title: 'SLEEPY MOUNTAIN',
    par: 3,
    length: 34,
    width: 9.5,
    tee: { x: 0, z: 13 },
    cup: { x: 0, z: -13 },
    walls: [{ x: 0, z: 0, w: 3.4, d: 1.2 }],
  },
  {
    title: 'MAGMA BEND',
    par: 4,
    length: 40,
    width: 10.5,
    tee: { x: -2.8, z: 15 },
    cup: { x: 2.8, z: -15 },
    walls: [
      { x: -1.6, z: 4, w: 4.5, d: 1.1 },
      { x: 1.6, z: -5, w: 4.5, d: 1.1 },
    ],
  },
  {
    title: 'CALDERA CROWN',
    par: 4,
    length: 42,
    width: 10.5,
    tee: { x: 0, z: 16 },
    cup: { x: 0, z: -16 },
    walls: [
      { x: -2.6, z: 3, w: 2.8, d: 1.2 },
      { x: 2.6, z: 3, w: 2.8, d: 1.2 },
      { x: 0, z: -6.5, w: 3.2, d: 1.2 },
    ],
  },
];

interface GolfPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number; // 0 = -Z (straight down fairway)
  strokes: number;
  totalStrokes: number;
  sunk: boolean;
  sinkOrder: number;
}

const BOT_NAMES = ['BogeyBot', 'LavaPutt', 'MagmaPro', 'Eagle'];
const BOT_COLORS = ['#38BDF8', '#F59E0B', '#A855F7', '#FB7185'];

export function PocketGolfGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: PocketGolfGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    holeIdx: 0,
    holeTitle: HOLES[0].title,
    par: HOLES[0].par,
    activeName: 'Player 1',
    activeColor: '#FF5A36',
    strokes: 0,
    statusText: 'Shoot',
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x221518,
        fogColor: 0x451a14,
        fogNear: 38,
        fogFar: 145,
        fov: 54,
        keyColor: 0xffedd5,
        keyIntensity: 2.25,
        hemiSky: 0xfdba74,
        hemiGround: 0x7c2d12,
        hemiIntensity: 0.9,
        bloomStrength: 0.46,
        bloomThreshold: 0.78,
        skyDome: {
          zenithColor: 0x1a1116,
          horizonColor: 0x9a3412,
          sunColor: 0xfb923c,
          sunDir: [0.3, 0.25, -0.92],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Animated Molten Lava Sea surrounding the Volcano Golf Island
    const lavaPBR = createLavaPBR(renderer);
    lavaPBR.map.repeat.set(9, 9);
    lavaPBR.emissiveMap.repeat.set(9, 9);
    lavaPBR.bumpMap.repeat.set(9, 9);
    const lavaMat = new THREE.MeshStandardMaterial({
      map: lavaPBR.map,
      emissive: 0xffffff,
      emissiveMap: lavaPBR.emissiveMap,
      emissiveIntensity: 1.5,
      bumpMap: lavaPBR.bumpMap,
      bumpScale: 0.08,
      roughness: 0.45,
    });
    const lavaSea = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), lavaMat);
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.y = -1.2;
    scene.add(lavaSea);

    const turfPBR = createTurfPBR(renderer);
    turfPBR.map.repeat.set(2, 5);
    turfPBR.bumpMap.repeat.set(2, 5);
    turfPBR.roughnessMap.repeat.set(2, 5);
    const turfMat = new THREE.MeshStandardMaterial({
      map: turfPBR.map,
      bumpMap: turfPBR.bumpMap,
      bumpScale: 0.04,
      roughnessMap: turfPBR.roughnessMap,
      roughness: 0.85,
    });

    const basaltPBR = createStoneMasonryPBR(renderer);
    basaltPBR.map.repeat.set(1, 6);
    basaltPBR.bumpMap.repeat.set(1, 6);
    const borderMat = new THREE.MeshStandardMaterial({
      map: basaltPBR.map,
      bumpMap: basaltPBR.bumpMap,
      bumpScale: 0.06,
      color: 0x57534e,
      roughness: 0.88,
    });

    // Jagged Obsidian Volcanic Rocks around the fairway perimeter
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.9,
      flatShading: true,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 48);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 48; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(
        side * (8.5 + (i % 5) * 3.8),
        -0.4 + (i % 3) * 0.9,
        -26 + Math.floor(i / 2) * 2.4
      );
      dummy.scale.set(2.4 + (i % 3), 1.8 + (i % 4) * 1.1, 2.8 + (i % 2));
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.frustumCulled = false;
    scene.add(rocks);

    const peaks=scenery(scene);
    const embers=sparks(scene,3);
    for(const side of [-1,1]){
      const x=side*17;
      peaks.put('tip',0x452e42,x,7,-37,36,22,32);
      peaks.put('tip',0xff4416,x,16.1,-37,7,4.3,6);
      for(let i=0;i<16;i++){
        const h=1+i*13%7;
        peaks.put('pole',0x322335,side*(9+i%2),h/2-1,18-2.6*i,1.7,h,1.7);
        peaks.put('pole',0xf47115,side*(9+i%2),h-1,18-2.6*i,1.6,.12,1.6);
      }
    }
    peaks.finish();
    // Fairway Course Group (rebuilt per hole)
    const courseGroup = new THREE.Group();
    scene.add(courseGroup);

    // Roster
    const connected = players.filter((p) => p.connected);
    const roster: GolfPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      x: 0,
      z: 13,
      vx: 0,
      vz: 0,
      aimAngle: 0,
      strokes: 0,
      totalStrokes: 0,
      sunk: false,
      sinkOrder: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (roster.length < 4 && b < BOT_NAMES.length) {
        roster.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          x: 0,
          z: 13,
          vx: 0,
          vz: 0,
          aimAngle: 0,
          strokes: 0,
          totalStrokes: 0,
          sunk: false,
          sinkOrder: 0,
        });
        b++;
      }
    } else if (roster.length === 0) {
      roster.push({
        id: 'local-kb',
        name: 'Player 1',
        color: '#FF5A36',
        isBot: false,
        x: 0,
        z: 13,
        vx: 0,
        vz: 0,
        aimAngle: 0,
        strokes: 0,
        totalStrokes: 0,
        sunk: false,
        sinkOrder: 0,
      });
    }

    // Golf Ball Mesh + Aim Chevron Indicator
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.9 })
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);
    const shadow=contact(scene,.36,.32,.025);
    const seam=new THREE.Mesh(new THREE.TorusGeometry(.275,.012,5,32),new THREE.MeshStandardMaterial({color:0x2277aa}));
    ballMesh.add(seam);

    const aimGroup = new THREE.Group();
    const arrowShaft = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.85, 8),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    arrowShaft.rotation.x = -Math.PI / 2;
    arrowShaft.position.set(0, 0.16, -0.85);
    aimGroup.add(arrowShaft);
    const guide=scenery(aimGroup);
    for(let i=0;i<9;i++) guide.put('ball',0xfcffe2,0,.015,-1.5-.48*i,.116,.116,.116);
    guide.finish(false);
    scene.add(aimGroup);

    let holeIdx = 0;
    let turnIdx = 0;
    let phase: 'AIM' | 'ROLLING' | 'HOLE_DONE' = 'AIM';
    let pauseTimer = 0;
    let botTimer = 1.0;
    let sinkCounter = 0;
    let finished = false;
    let lastUiSync = 0;

    const buildHoleGeometry = (hIdx: number) => {
      courseGroup.traverse(part=>{
        if(part instanceof THREE.Mesh) {
          part.geometry.dispose();
          if(part.material!==borderMat && part.material!==turfMat)part.material.dispose();
        }
      });
      while (courseGroup.children.length > 0) {
        courseGroup.remove(courseGroup.children[0]);
      }
      const hole = HOLES[hIdx];
      const hw = hole.width / 2;
      const hl = hole.length / 2;

      // Green turf fairway
      const turf = new THREE.Mesh(
        new THREE.BoxGeometry(hole.width, 0.6, hole.length),
        turfMat
      );
      turf.position.y = -0.3;
      turf.receiveShadow = true;
      courseGroup.add(turf);

      // Weathered stone border rails
      const leftR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, hole.length + 0.8), borderMat);
      leftR.position.set(-hw - 0.2, 0.3, 0);
      const rightR = leftR.clone();
      rightR.position.x = hw + 0.2;
      const backR = new THREE.Mesh(new THREE.BoxGeometry(hole.width + 0.8, 0.65, 0.45), borderMat);
      backR.position.set(0, 0.3, hl + 0.2);
      const frontR = backR.clone();
      frontR.position.z = -hl - 0.2;
      courseGroup.add(leftR, rightR, backR, frontR);

      // Obstacle walls
      for (const w of hole.walls) {
        const wm = new THREE.Mesh(new THREE.BoxGeometry(w.w, 0.7, w.d), borderMat);
        wm.position.set(w.x, 0.35, w.z);
        wm.castShadow = true;
        courseGroup.add(wm);
      }

      // Cup & Metallic Flagstick
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.05, 18),
        new THREE.MeshBasicMaterial({ color: 0x05180c })
      );
      cup.position.set(hole.cup.x, 0.02, hole.cup.z);
      const cupRim = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.48, 24),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2, side: THREE.DoubleSide })
      );
      cupRim.rotation.x = -Math.PI / 2;
      cupRim.position.set(hole.cup.x, 0.04, hole.cup.z);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 3.2, 10),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22 })
      );
      pole.position.set(hole.cup.x, 1.6, hole.cup.z);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.65, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 })
      );
      flag.position.set(hole.cup.x + 0.55, 2.8, hole.cup.z);
      courseGroup.add(cup, cupRim, pole, flag);
    };

    const syncTurnHud = () => {
      const hole = HOLES[holeIdx];
      const active = roster[turnIdx];
      for (const p of roster) {
        if (p.isBot) continue;
        const isMe = p.id === active.id && phase === 'AIM';
        onSendHud(
          {
            phase: 'PLAYING',
            activeGame: 'pocket-golf',
            myTurn: isMe,
            lockedOut: !isMe,
            promptTitle: isMe ? `${hole.title} · YOUR SHOT!` : `${active.name}'s Turn`,
            promptDetail: isMe
              ? 'Use Arrows to aim, Pull ball back & release!'
              : `Hole ${holeIdx + 1}/${HOLES.length} · Par ${hole.par}`,
          },
          p.id
        );
      }
    };

    const loadHole = (idx: number) => {
      holeIdx = idx;
      const hole = HOLES[idx];
      buildHoleGeometry(idx);
      sinkCounter = 0;
      roster.forEach((p) => {
        p.x = hole.tee.x;
        p.z = hole.tee.z;
        p.vx = 0;
        p.vz = 0;
        p.aimAngle = Math.atan2(-(hole.cup.x - hole.tee.x), -(hole.cup.z - hole.tee.z));
        p.strokes = 0;
        p.sunk = false;
        p.sinkOrder = 0;
      });
      turnIdx = 0;
      phase = 'AIM';
      botTimer = 1.0;
      syncTurnHud();
    };

    loadHole(0);

    const kb = { left: false, right: false, shoot: false, charge: 0, power: 0 };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = true;
      if (!e.repeat && e.code === 'Space' && phase==='AIM' && !roster[turnIdx].isBot) {
        kb.charge = performance.now();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if(e.code==='Space' && kb.charge) {
        kb.power = Math.min(1,(performance.now()-kb.charge)/1100);
        kb.charge=0;
        kb.shoot=true;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const advanceTurn = () => {
      if (roster.every((p) => p.sunk)) {
        phase = 'HOLE_DONE';
        pauseTimer = 1.8;
        return;
      }
      for (let step = 1; step <= roster.length; step++) {
        const cand = (turnIdx + step) % roster.length;
        if (!roster[cand].sunk) {
          turnIdx = cand;
          break;
        }
      }
      phase = 'AIM';
      botTimer = 0.85;
      syncTurnHud();
    };

    camera.position.set(roster[0].x,5.2,roster[0].z+7.8);
    let nextSpark=0;
    const stopLoop = startLoop((dt, elapsed) => {
      if (finished) return;
      const hole = HOLES[holeIdx];
      lavaMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.2) * 0.25;
      lavaPBR.map.offset.x = (elapsed * 0.014) % 1;
      lavaPBR.map.offset.y = (elapsed * 0.009) % 1;
      lavaPBR.emissiveMap.offset.copy(lavaPBR.map.offset);
      lavaPBR.bumpMap.offset.copy(lavaPBR.map.offset);

      const active = roster[turnIdx];
      if(elapsed>nextSpark){
        nextSpark=elapsed+.09;
        embers.emit(Math.random()<.5?-6:6,.24,active.z-Math.random()*25,0xff9d28,3,.072,5);
      }
      embers.update(dt);
      if (phase === 'HOLE_DONE') {
        pauseTimer -= dt;
        if (pauseTimer <= 0) {
          if (holeIdx + 1 < HOLES.length) {
            loadHole(holeIdx + 1);
          } else {
            finished = true;
            sound.victory();
            const sorted = [...roster].sort((a, b) => a.totalStrokes - b.totalStrokes);
            onGameOver(
              sorted.map((p, idx) => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isBot: p.isBot,
                points: Math.max(200, 1200 - p.totalStrokes * 70 + (roster.length - idx) * 50),
                detail: `${p.totalStrokes} Total Strokes`,
              }))
            );
            return;
          }
        }
      } else if (phase === 'AIM') {
        if (active.isBot) {
          botTimer -= dt;
          if (botTimer <= 0) {
            const dx = hole.cup.x - active.x;
            const dz = hole.cup.z - active.z;
            const dist = Math.hypot(dx, dz);
            const ang = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.22;
            const spd = Math.min(22, Math.max(1, dist * 1.9));
            active.vx = -Math.sin(ang) * spd;
            active.vz = -Math.cos(ang) * spd;
            active.strokes += 1;
            active.totalStrokes += 1;
            phase = 'ROLLING';
            sound.tick();
          }
        } else {
          const inp = inputsRef.current[active.id];
          if (inp) {
            if (inp.leftPending) {
              active.aimAngle += 0.14;
              inp.leftPending = false;
            }
            if (inp.rightPending) {
              active.aimAngle -= 0.14;
              inp.rightPending = false;
            }
            if (inp.kind === 'putt' && inp.puttPower) {
              const pwr = Math.max(0.18, Math.min(1, inp.puttPower));
              const dragTilt = inp.puttAngle ? Math.cos(inp.puttAngle) * 0.45 : 0;
              const finalAng = active.aimAngle - dragTilt;
              const spd = pwr * 26;
              active.vx = -Math.sin(finalAng) * spd;
              active.vz = -Math.cos(finalAng) * spd;
              active.strokes += 1;
              active.totalStrokes += 1;
              inputsRef.current[active.id] = { kind: 'analog', dx: 0, dy: 0 };
              phase = 'ROLLING';
              sound.dash();
              onVibrate(active.id, 24);
              syncTurnHud();
            }
          }
          if (kb.left) active.aimAngle += 1.6 * dt;
          if (kb.right) active.aimAngle -= 1.6 * dt;
          if (kb.shoot) {
            kb.shoot = false;
            const speed = 1.5 + kb.power*24.5;
            active.vx = -Math.sin(active.aimAngle) * speed;
            active.vz = -Math.cos(active.aimAngle) * speed;
            active.strokes += 1;
            active.totalStrokes += 1;
            phase = 'ROLLING';
            sound.dash();
          }
        }
      } else if (phase === 'ROLLING') {
        // Resolve fast putts in short segments to prevent tunneling through rails.
        const steps=Math.max(1,Math.ceil(Math.hypot(active.vx,active.vz)*dt/.24));
        const substep=dt/steps;
        for(let iteration=0;iteration<steps;iteration++) {
          active.x += active.vx * substep;
          active.z += active.vz * substep;
          const damp = Math.exp(-1.9 * substep);
          active.vx *= damp;
          active.vz *= damp;

          const hw = hole.width / 2 - 0.35;
          const hl = hole.length / 2 - 0.35;
          if (active.x < -hw) {
            active.x = -hw;
            active.vx = Math.abs(active.vx) * 0.82;
            sound.tick();
          } else if (active.x > hw) {
            active.x = hw;
            active.vx = -Math.abs(active.vx) * 0.82;
            sound.tick();
          }
          if (active.z < -hl) {
            active.z = -hl;
            active.vz = Math.abs(active.vz) * 0.82;
            sound.tick();
          } else if (active.z > hl) {
            active.z = hl;
            active.vz = -Math.abs(active.vz) * 0.82;
            sound.tick();
          }

          // Wall AABB collisions
          for (const w of hole.walls) {
            const rx = w.w / 2 + 0.3;
            const rz = w.d / 2 + 0.3;
            if (Math.abs(active.x - w.x) < rx && Math.abs(active.z - w.z) < rz) {
              const ox = rx - Math.abs(active.x - w.x);
              const oz = rz - Math.abs(active.z - w.z);
              if (ox < oz) {
                active.x += active.x < w.x ? -ox : ox;
                active.vx *= -0.82;
              } else {
                active.z += active.z < w.z ? -oz : oz;
                active.vz *= -0.82;
              }
              sound.tick();
            }
          }

          // Check cup sink
          const distCup = Math.hypot(active.x - hole.cup.x, active.z - hole.cup.z);
          if (distCup < 0.62 && Math.hypot(active.vx, active.vz) < 12) {
            embers.emit(active.x,.5,active.z,0xffed4a,32,.09,4);
            active.sunk = true;
            sinkCounter += 1;
            active.sinkOrder = sinkCounter;
            sound.success();
            if (!active.isBot) onVibrate(active.id, [30, 30, 50]);
            advanceTurn();
            break;
          } else if (Math.hypot(active.vx, active.vz) < 0.35) {
            active.vx = 0;
            active.vz = 0;
            if (active.strokes >= 6) {
              active.sunk = true;
            }
            advanceTurn();
            break;
          }
        }
      }

      // Position ball & aim arrow + smooth chase camera
      shadow.visible=ballMesh.visible = !active.sunk;
      shadow.position.set(active.x,.025,active.z);
      ballMesh.rotation.x+=active.vz*dt/.28;
      ballMesh.rotation.z-=active.vx*dt/.28;
      ballMesh.position.set(active.x, 0.28, active.z);
      aimGroup.visible = phase === 'AIM' && !active.sunk;
      aimGroup.position.set(active.x, 0.1, active.z);
      aimGroup.rotation.y = active.aimAngle;

      const camBackX = active.x + Math.sin(active.aimAngle) * 7.8;
      const camBackZ = active.z + Math.cos(active.aimAngle) * 7.8;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camBackX, 5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.8, 5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camBackZ, 5, dt);
      camera.lookAt(active.x-Math.sin(active.aimAngle)*3.6, 0.5, active.z - Math.cos(active.aimAngle) * 3.6);

      if (elapsed - lastUiSync > 0.1) {
        lastUiSync = elapsed;
        setHud((prev) => ({
          ...prev,
          holeIdx,
          holeTitle: hole.title,
          par: hole.par,
          activeName: active.name,
          activeColor: active.color,
          strokes: active.strokes + 1,
          statusText: phase === 'ROLLING' ? 'Rolling...' : kb.charge ? 'Power '+Math.min(100, Math.round((performance.now()-kb.charge)/11))+'%' : 'Shoot',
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
            {/* Top-left Active Shooter Card matching Image 4 */}
            <div className="flex items-start justify-between">
              <div
                className="bg-black/65 border-2 rounded-xl px-3.5 py-2 flex items-center gap-2.5"
                style={{ borderColor: hud.activeColor }}
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center font-mono text-xs font-black text-white"
                  style={{ backgroundColor: hud.activeColor }}
                >
                  {hud.strokes}
                </span>
                <div>
                  <p className="font-display text-xs font-bold text-white leading-tight">
                    {hud.activeName}
                  </p>
                  <p className="text-[11px] font-semibold text-amber-300">{hud.statusText}</p>
                </div>
              </div>
            </div>

            {/* Bottom-left Course & Hole Stamp matching Image 4 */}
            <div className="bg-black/55 border border-white/10 rounded-xl px-3.5 py-2 self-start">
              <p className="font-display text-sm font-black text-amber-400 tracking-wide">
                {hud.holeTitle}
              </p>
              <p className="font-mono text-xs font-bold text-orange-300">
                HOLE {hud.holeIdx + 1}/{HOLES.length} · PAR {hud.par}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Left/Right Arrows Aim · Pull Back Ball & Release</span>
        <span>Keyboard: A/D Aim · Hold Space for power · Release to putt</span>
      </div>
    </div>
  );
}
