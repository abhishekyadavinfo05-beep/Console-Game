import { balloons, contact, scenery, sparks } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import {
  buildF1KartMesh,
  createCanyonDirtPBR,
  createCheckerTexture,
  createStudioScene,
  createTurfPBR,
} from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface KartBlitzGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface KartState {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  t: number; // 0..1 curve progress
  lateral: number; // -1..1 offset from centerline
  speed: number;
  lap: number;
  totalProgress: number;
  boostTimer: number;
  spinTimer: number;
  hasItem: boolean;
  finished: boolean;
  finishTime: number;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
}

interface ItemBox3D {
  t: number;
  lateral: number;
  cooldown: number;
  mesh: THREE.Mesh;
}

const TOTAL_LAPS = 3;
const TRACK_HALF_W = 5.4;
const BOT_NAMES = ['FoxKart', 'Raccoon', 'BearGP', 'Panda'];
const BOT_COLORS = ['#FF5A36', '#10B981', '#F59E0B', '#A855F7'];

const buildKartModel = buildF1KartMesh;

export function KartBlitzGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: KartBlitzGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    banner: 'Ready...' as string | null,
    rankText: '1st',
    lap: 1,
    speedKmh: 0,
    hasItem: false,
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x1d6fa5,
        fogColor: 0x9aefff,
        fogNear: 95,
        fogFar: 300,
        fov: 60,
        keyColor: 0xfff1d6,
        keyIntensity: 2.5,
        hemiSky: 0x93c5fd,
        hemiGround: 0x5c4033,
        hemiIntensity: 0.82,
        bloomStrength: 0.26,
        bloomThreshold: 0.88,
        skyDome: {
          zenithColor: 0x036afa,
          horizonColor: 0x45d5ff,
          sunColor: 0xffe4b5,
          sunDir: [0.45, 0.32, -0.84],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Warm Canyon Floor & Textured Turf Embankment
    const canyonFloor = new THREE.Mesh(
      new THREE.CircleGeometry(320, 48),
      new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.94 })
    );
    canyonFloor.rotation.x = -Math.PI / 2;
    canyonFloor.position.y = -0.35;
    scene.add(canyonFloor);

    const turfPBR = createTurfPBR(renderer);
    turfPBR.map.repeat.set(14, 14);
    turfPBR.bumpMap.repeat.set(14, 14);
    turfPBR.roughnessMap.repeat.set(14, 14);
    const island = new THREE.Mesh(
      new THREE.CircleGeometry(108, 48),
      new THREE.MeshStandardMaterial({
        map: turfPBR.map,
        bumpMap: turfPBR.bumpMap,
        bumpScale: 0.04,
        roughnessMap: turfPBR.roughnessMap,
        roughness: 0.88,
      })
    );
    island.rotation.x = -Math.PI / 2;
    island.position.y = -0.05;
    island.receiveShadow = true;
    scene.add(island);

    // Closed Coastal Circuit Curve
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 56),
        new THREE.Vector3(46, 0, 50),
        new THREE.Vector3(68, 0, 12),
        new THREE.Vector3(52, 0, -40),
        new THREE.Vector3(10, 0, -56),
        new THREE.Vector3(-42, 0, -42),
        new THREE.Vector3(-68, 0, 0),
        new THREE.Vector3(-44, 0, 48),
      ],
      true
    );

    const SAMPLES = 220;
    const roadGeo = new THREE.BufferGeometry();
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];

    const curbGeo = new THREE.BufferGeometry();
    const curbPos: number[] = [];
    const curbIdx: number[] = [];

    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= SAMPLES; i++) {
      const u = (i % SAMPLES) / SAMPLES;
      const pt = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();

      const pL = pt.clone().addScaledVector(right, -TRACK_HALF_W);
      const pR = pt.clone().addScaledVector(right, TRACK_HALF_W);
      positions.push(pL.x, 0.04, pL.z, pR.x, 0.04, pR.z);
      uvs.push(0, i / 10, 1, i / 10);

      const cL = pt.clone().addScaledVector(right, -(TRACK_HALF_W + 0.9));
      const cR = pt.clone().addScaledVector(right, TRACK_HALF_W + 0.9);
      curbPos.push(cL.x, 0.01, cL.z, cR.x, 0.01, cR.z);

      if (i < SAMPLES) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        curbIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
    curbGeo.setIndex(curbIdx);
    curbGeo.computeVertexNormals();

    const dirtPBR = createCanyonDirtPBR(renderer);
    const roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({
        map: dirtPBR.map,
        bumpMap: dirtPBR.bumpMap,
        bumpScale: 0.055,
        roughnessMap: dirtPBR.roughnessMap,
        roughness: 0.86,
        side: THREE.DoubleSide,
      })
    );
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    const curbMesh = new THREE.Mesh(
      curbGeo,
      new THREE.MeshStandardMaterial({ color: 0x3f4739, roughness: 0.88, side: THREE.DoubleSide })
    );
    scene.add(curbMesh);

    // Checkered Start/Finish Gantry at t = 0
    const startPt = curve.getPointAt(0);
    const startTan = curve.getTangentAt(0).normalize();
    const startRight = new THREE.Vector3().crossVectors(startTan, up).normalize();
    const gate = new THREE.Group();
    gate.position.copy(startPt);
    gate.lookAt(startPt.clone().add(startTan));
    const checkerTex = createCheckerTexture(renderer);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_HALF_W * 2 + 1.5, 1.5, 0.5),
      new THREE.MeshBasicMaterial({ map: checkerTex })
    );
    banner.position.set(0, 5.2, 0);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    p1.position.set(-TRACK_HALF_W - 0.6, 2.8, 0);
    const p2 = p1.clone();
    p2.position.set(TRACK_HALF_W + 0.6, 2.8, 0);
    gate.add(banner, p1, p2);
    scene.add(gate);
    void startRight;

    // Instanced Canyon Pine Trees & Desert Sandstone Boulders
    const treeCount = 42;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.48, 5.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.9 });
    const leafGeo = new THREE.ConeGeometry(2.2, 5.8, 8);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x10a966, roughness: 0.82, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount);
    const rockGeo = new THREE.DodecahedronGeometry(1.9, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c5136, roughness: 0.92, flatShading: true });
    const boulders = new THREE.InstancedMesh(rockGeo, rockMat, 20);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
      const ang = (i / treeCount) * Math.PI * 2;
      const rad = i % 2 === 0 ? 86 + (i % 5) * 3 : 24 + (i % 3) * 4;
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;
      const sc = 0.85 + (i % 4) * 0.16;
      dummy.position.set(tx, 2.5 * sc, tz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, i * 0.6, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tx, 6.2 * sc, tz);
      dummy.scale.set(sc * 1.1, sc * 1.15, sc * 1.1);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    for (let r = 0; r < 20; r++) {
      const ang = (r / 20) * Math.PI * 2 + 0.12;
      const rad = 96 + (r % 3) * 5;
      dummy.position.set(Math.cos(ang) * rad, 1.2, Math.sin(ang) * rad);
      dummy.scale.set(1.6 + (r % 3) * 0.6, 1.2 + (r % 4) * 0.45, 1.5);
      dummy.rotation.set(r * 0.3, r * 0.8, 0);
      dummy.updateMatrix();
      boulders.setMatrixAt(r, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    boulders.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = false;
    leaves.frustumCulled = false;
    boulders.frustumCulled = false;
    scene.add(trunks, leaves, boulders);

    const festival = scenery(scene);
    const confetti = sparks(scene);
    const colors = [0xff395d,0x17ceef,0xffba12,0x895bfa];
    for(let i=0;i<SAMPLES;i++) {
      const pt=curve.getPointAt(i/SAMPLES);
      const tangent=curve.getTangentAt(i/SAMPLES);
      const normal=new THREE.Vector3().crossVectors(tangent,up);
      const angle=Math.atan2(tangent.x,tangent.z);
      for(const side of [-1,1]) {
        const edge=pt.clone().addScaledVector(normal,(TRACK_HALF_W+.35)*side);
        festival.put('block',i%2?0xff2943:0xfffae1,edge.x,.105,edge.z,.81,.21,1.93,angle);
        if(i%6===0) {
          edge.addScaledVector(normal,side*2);
          festival.put('pole',0xffffff,edge.x,1.9,edge.z,.11,3.8,.11);
          festival.put('pad',colors[i/6%4],edge.x,3,edge.z,.9,1.7,.12,angle);
        }
      }
    }
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10, x=Math.cos(a),z=Math.sin(a);
      festival.put('ball',i%2?0x49c483:0x77cc44,x*90,-1,z*90,34,24+(i*13)%27,31);
      if(i%2) balloons(festival,x*49,12+i%8,z*48,colors[(i+1)/2%4],1+i%3*.3);
    }
    festival.finish();
    const icon=document.createElement('canvas');
    icon.height=icon.width=128;
    const pen=icon.getContext('2d')!;
    pen.fillStyle='#16affb';pen.fillRect(0,0,128,128);
    pen.strokeStyle='#82fff3';pen.lineWidth=9;pen.strokeRect(4,4,120,120);
    pen.fillStyle='white';pen.font='bold 100px sans-serif';pen.textAlign='center';pen.fillText('?',64,102);
    const crateTexture=new THREE.CanvasTexture(icon);
    crateTexture.colorSpace=THREE.SRGBColorSpace;

    // Mystery Item Boxes on track
    const itemBoxes: ItemBox3D[] = [];
    const boxMat = new THREE.MeshPhysicalMaterial({
      map: crateTexture,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.24,
      clearcoat: 1,
      roughness: 0.15,
    });
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8;
      const lat = ((i % 3) - 1) * 0.45;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), boxMat);
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const rt = new THREE.Vector3().crossVectors(tan, up).normalize();
      m.position.copy(pt).addScaledVector(rt, lat * TRACK_HALF_W);
      m.position.y = 1.05;
      scene.add(m);
      itemBoxes.push({ t, lateral: lat, cooldown: 0, mesh: m });
    }

    // Karts Setup
    const connected = players.filter((p) => p.connected);
    const karts: KartState[] = connected.map((p, idx) => {
      const model = buildKartModel(p.color);
      scene.add(model.group);
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: false,
        t: 0.992 - idx * 0.008,
        lateral: (idx % 2 === 0 ? -0.45 : 0.45),
        speed: 0,
        lap: 1,
        totalProgress: -idx * 0.008,
        boostTimer: 0,
        spinTimer: 0,
        hasItem: false,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        wheels: model.wheels,
      };
    });

    if (fillBots) {
      let b = 0;
      while (karts.length < 4 && b < BOT_NAMES.length) {
        const idx = karts.length;
        const model = buildKartModel(BOT_COLORS[b % BOT_COLORS.length]);
        scene.add(model.group);
        karts.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          t: 0.992 - idx * 0.008,
          lateral: idx % 2 === 0 ? -0.45 : 0.45,
          speed: 0,
          lap: 1,
          totalProgress: -idx * 0.008,
          boostTimer: 0,
          spinTimer: 0,
          hasItem: false,
          finished: false,
          finishTime: 0,
          mesh: model.group,
          wheels: model.wheels,
        });
        b++;
      }
    } else if (karts.length === 0) {
      const model = buildKartModel('#FF5A36');
      scene.add(model.group);
      karts.push({
        id: 'local-kb',
        name: 'Host Kart',
        color: '#FF5A36',
        isBot: false,
        t: 0.992,
        lateral: 0,
        speed: 0,
        lap: 1,
        totalProgress: 0,
        boostTimer: 0,
        spinTimer: 0,
        hasItem: false,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        wheels: model.wheels,
      });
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
    let clock = 0;
    let finishedAll = false;
    let lastHudSync = 0;
    let lastUiSync = 0;

    sound.tick();
    onSendHud({
      phase: 'PLAYING',
      activeGame: 'kart-blitz',
      promptTitle: 'Kart Blitz 3D',
      promptDetail: 'Steer around corners & hit NITRO/ITEM!',
    });

    const _pos = new THREE.Vector3();
    const _tan = new THREE.Vector3();
    const _rt = new THREE.Vector3();

    const turns = karts.map(k => { contact(k.mesh,1.12,1.75,.065); return 0; });
    const forward = new THREE.Vector3();
    const stopLoop = startLoop((dt, elapsed) => {
      if (finishedAll) return;

      for (const ib of itemBoxes) {
        if (ib.cooldown > 0) {
          ib.cooldown = Math.max(0, ib.cooldown - dt);
          ib.mesh.visible = ib.cooldown <= 0;
        } else {
          ib.mesh.rotation.y = elapsed * 2.2;
          ib.mesh.rotation.x = elapsed * 1.1;
          ib.mesh.position.y = 1.05 + Math.sin(elapsed * 3.5 + ib.t * 10) * 0.25;
        }
      }

      if (!started) {
        countdown -= dt;
        if (countdown <= 0) {
          started = true;
          sound.go();
        }
      } else {
        clock += dt;

        for (let i = 0; i < karts.length; i++) {
          const k = karts[i];
          if (k.finished) {
            k.speed = Math.max(0, k.speed - 0.08 * dt);
            k.t = (k.t + k.speed * dt) % 1;
          } else {
            if (k.boostTimer > 0) k.boostTimer = Math.max(0, k.boostTimer - dt);
            if (k.spinTimer > 0) k.spinTimer = Math.max(0, k.spinTimer - dt);

            let steer = 0;
            let useItem = false;

            if (k.isBot) {
              const targetLat = Math.sin(elapsed * 0.9 + i * 2) * 0.48;
              steer = THREE.MathUtils.clamp((targetLat - k.lateral) * 2.1, -1, 1);
              if (k.hasItem && Math.random() < 0.04) useItem = true;
            } else {
              const inp = inputsRef.current[k.id];
              if (inp && inp.kind === 'steer') {
                steer = THREE.MathUtils.clamp(inp.steerAngle ?? 0, -1, 1);
                if (inp.nitro) useItem = true;
              }
              if (inp?.boostPending || inp?.usePending) {
                useItem = true;
                inp.boostPending = false;
                inp.usePending = false;
              }
              if (i === 0) {
                if (kb.left) steer = -1;
                if (kb.right) steer = 1;
                if (kb.nitro) useItem = true;
              }
            }

            if (useItem && k.hasItem) {
              k.hasItem = false;
              k.boostTimer = 2.2;
              sound.dash();
              if (!k.isBot) onVibrate(k.id, [35, 20, 45]);
            }

            turns[i]=THREE.MathUtils.damp(turns[i],steer,10,dt);
            steer=turns[i];
            const targetSpd = k.spinTimer > 0 ? 0.04 : k.boostTimer > 0 ? 0.145 : 0.102;
            k.speed += (targetSpd - k.speed) * Math.min(1, dt * 3.5);

            const prevT = k.t;
            k.t = (k.t + k.speed * dt) % 1;
            k.totalProgress += k.speed * dt;
            k.lateral = THREE.MathUtils.clamp(k.lateral + steer * 1.45 * dt, -0.88, 0.88);

            if (prevT > 0.85 && k.t < 0.15 && k.totalProgress > 0.5) {
              k.lap += 1;
              if (!k.isBot) sound.lap();
              if (k.lap > TOTAL_LAPS) {
                k.finished = true;
                k.finishTime = clock;
              }
            }

            // Item cube pickups
            for (const ib of itemBoxes) {
              if (ib.cooldown <= 0 && Math.abs(ib.t - k.t) < 0.018 && Math.abs(ib.lateral - k.lateral) < 0.35) {
                ib.cooldown = 3.5;
                const p=ib.mesh.position;
                confetti.emit(p.x,p.y,p.z,0xffea24,23,.15,7);
                ib.mesh.visible = false;
                k.hasItem = true;
                k.boostTimer = Math.max(k.boostTimer, 0.9);
                if (!k.isBot) {
                  sound.success();
                  onVibrate(k.id, 25);
                }
              }
            }
          }

        }
      }
      // Keep presentation active during the countdown as well as the race.
      karts.forEach((k,i) => {
        curve.getPointAt(k.t, _pos);
        curve.getTangentAt(k.t, _tan).normalize();
        _rt.crossVectors(_tan, up).normalize();
        k.mesh.position.copy(_pos).addScaledVector(_rt, k.lateral * TRACK_HALF_W);
        k.mesh.lookAt(forward.copy(k.mesh.position).add(_tan));
        k.mesh.rotateY(Math.PI - turns[i]*.18);
        if (k.spinTimer > 0) k.mesh.rotateY(elapsed * 12);
        for (const w of k.wheels) w.rotation.x -= k.speed * 1000 * dt;
        if(k.boostTimer>0) {
          const p=k.mesh.position;
          confetti.emit(p.x,.38,p.z,0xff9821,3,.17);
        }
      });
      confetti.update(dt);
      const hero = karts[0];
      const target=hero.mesh.position;
      studio.keyLight.target.position.copy(target);
      studio.keyLight.position.set(target.x+24,46,target.z+26);
      curve.getTangentAt(hero.t, _tan);
      const camTargetPos = _pos.copy(target).addScaledVector(_tan,-7.2);
      camTargetPos.y=3.46;
      camera.position.lerp(camTargetPos, started ? 1-Math.exp(-14*dt) : 1);
      curve.getPointAt((hero.t+.027)%1,forward);
      forward.y=.45;
      camera.lookAt(forward);
      camera.rotateZ(-turns[0]*.035);
      camera.fov=THREE.MathUtils.damp(camera.fov,hero.boostTimer>0?74:62,7,dt);
      camera.updateProjectionMatrix();

      const sorted = [...karts].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.totalProgress - a.totalProgress;
      });
      const rank = sorted.findIndex((k) => k.id === hero.id) + 1;
      const suffix = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';

      if (performance.now() - lastUiSync > 90) {
        lastUiSync = performance.now();
        setHud({
          banner: started ? null : `Kart Grid ${Math.max(1, Math.ceil(countdown))}...`,
          rankText: `${rank}${suffix}`,
          lap: Math.min(TOTAL_LAPS, hero.lap),
          speedKmh: Math.round(hero.speed * 1650),
          hasItem: hero.hasItem,
          webglError: false,
        });
      }

      if (performance.now() - lastHudSync > 420) {
        lastHudSync = performance.now();
        for (const k of karts) {
          if (k.isBot) continue;
          const pos = sorted.findIndex((s) => s.id === k.id) + 1;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'kart-blitz',
              rank: pos,
              lap: Math.min(TOTAL_LAPS, k.lap),
              totalLaps: TOTAL_LAPS,
              cooldownPct: k.hasItem ? 1 : k.boostTimer > 0 ? 0.5 : 0,
              promptTitle: k.hasItem ? 'ITEM READY · TAP NITRO!' : `Pos #${pos} · Lap ${Math.min(TOTAL_LAPS, k.lap)}/${TOTAL_LAPS}`,
              promptDetail: 'Steer corners & collect ? cubes',
            },
            k.id
          );
        }
      }

      const humansDone = karts.filter((k) => !k.isBot).every((k) => k.finished);
      if ((humansDone && karts.some((k) => k.finished)) || clock > 75) {
        finishedAll = true;
        sound.victory();
        onGameOver(
          sorted.map((k, idx) => ({
            id: k.id,
            name: k.name,
            color: k.color,
            isBot: k.isBot,
            points: Math.max(100, 1000 - idx * 160),
            detail: k.finished
              ? `${k.finishTime.toFixed(1)}s Finish`
              : `Lap ${Math.min(TOTAL_LAPS, k.lap)}/${TOTAL_LAPS}`,
          }))
        );
      }
    });

    return () => {
      stopLoop();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      checkerTex.dispose();
      dispose();
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  if (hud.webglError) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#161B22] p-12 text-center space-y-2">
        <p className="font-display text-xl font-bold text-white">3D Kart Circuit Unavailable</p>
        <p className="text-sm text-slate-400">WebGL context could not be initialized.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0284C7] shadow-2xl aspect-[16/9]">
        <div ref={mountRef} className="w-full h-full" />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="bg-[#0B1120]/80 border border-white/15 rounded-xl px-4 py-2">
              <p className="text-xs font-semibold text-amber-300">LAP {hud.lap} / {TOTAL_LAPS}</p>
              <p className="font-display text-lg font-bold text-white">
                {hud.hasItem ? 'ITEM: TURBO READY!' : 'Collect ? Item Cubes'}
              </p>
            </div>

            <div className="bg-[#0B1120]/80 border border-white/15 rounded-xl px-4 py-2 text-right">
              <span className="font-display text-3xl font-extrabold text-amber-400">
                {hud.rankText}
              </span>
              <p className="font-mono text-xs text-slate-200 tabular-nums">{hud.speedKmh} km/h</p>
            </div>
          </div>

          {hud.banner && (
            <div className="self-center bg-[#0B1120]/85 border border-white/20 px-8 py-4 rounded-2xl">
              <p className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                {hud.banner}
              </p>
            </div>
          )}
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: LEFT / RIGHT Steer + NITRO Item | Keyboard fallback: A/D or Arrows, Space Turbo
      </p>
    </div>
  );
}
