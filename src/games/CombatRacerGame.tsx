import { scenery, sparks } from '../shared/course';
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

interface CombatRacerGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface CombatCar {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  z: number;
  vx: number;
  speed: number;
  hp: number;
  ammo: number;
  kills: number;
  lap: number;
  fire1Cd: number;
  fire2Cd: number;
  respawnTimer: number;
  finished: boolean;
  finishTime: number;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  gunBarrel: THREE.Object3D;
}

interface Projectile3D {
  ownerId: string;
  kind: 'BULLET' | 'ROCKET';
  x: number;
  z: number;
  vz: number;
  vx: number;
  life: number;
  mesh: THREE.Mesh;
}

interface Explosion3D {
  mesh: THREE.Mesh;
  age: number;
}

interface TrafficVan {
  x: number;
  z: number;
  speed: number;
  hp: number;
  mesh: THREE.Group;
}

const LAP_LEN = 1100;
const TOTAL_LAPS = 3;
const TOTAL_DIST = LAP_LEN * TOTAL_LAPS;
const ROAD_HALF_W = 10.5;
const BOT_NAMES = ['ROB', 'MATTHEW', 'RODNEY', 'VIPER', 'JACK', 'DIABLO'];
const BOT_COLORS = ['#E2E8F0', '#EF4444', '#38BDF8', '#10B981', '#F59E0B', '#A855F7'];

function buildCombatCarModel(colorHex: string): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  gunBarrel: THREE.Object3D;
} {
  const { group, wheels, minigunBarrels } = buildSupercarMesh(colorHex, {
    armed: true,
    wing: true,
    scale: 1.04,
  });
  return {
    group,
    wheels,
    gunBarrel: minigunBarrels ?? group,
  };
}

function buildTrafficVan(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe2ea,
    metalness: 0.25,
    roughness: 0.38,
    clearcoat: 0.65,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.48, 4.75), bodyMat);
  body.position.set(0, 1.08, 0.15);
  body.castShadow = true;

  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.96, 1.35), bodyMat);
  cab.position.set(0, 0.84, -2.05);
  cab.rotation.x = 0.14;
  cab.castShadow = true;

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(1.94, 0.64, 0.16),
    new THREE.MeshPhysicalMaterial({ color: 0x0b1220, metalness: 0.2, roughness: 0.08, clearcoat: 1 })
  );
  windshield.position.set(0, 1.24, -2.18);
  windshield.rotation.x = -0.22;

  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.26, 4.77),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.2 })
  );
  stripe.position.set(0, 0.95, 0.15);

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
  });
  for (const sx of [-0.85, 0.85]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.08), tailMat);
    tl.position.set(sx, 0.78, 2.54);
    g.add(tl);
  }

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
  for (const [wx, wz] of [
    [-1.12, -1.55],
    [1.12, -1.55],
    [-1.12, 1.55],
    [1.12, 1.55],
  ] as [number, number][]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 16), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.42, wz);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 12), rimMat);
    w.add(rim);
    g.add(w);
  }
  g.add(body, cab, windshield, stripe);
  return g;
}

export function CombatRacerGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: CombatRacerGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    pos: 1,
    total: 8,
    lap: 1,
    mph: 0,
    hp: 100,
    ammo: 20,
    playerName: 'PLAYER 1',
    armedBanner: true,
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x3b6998,
        fogColor: 0xd9b38c,
        fogNear: 80,
        fogFar: 310,
        fov: 62,
        keyColor: 0xffe4b5,
        keyIntensity: 2.55,
        hemiSky: 0xfde68a,
        hemiGround: 0x78350f,
        hemiIntensity: 0.88,
        bloomStrength: 0.32,
        bloomThreshold: 0.85,
        skyDome: {
          zenithColor: 0x2a4d6e,
          horizonColor: 0xe5b887,
          sunColor: 0xffe09e,
          sunDir: [0.35, 0.24, -0.9],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Desert Canyon Terrain extending beyond road shoulders
    const desert = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 4200),
      new THREE.MeshStandardMaterial({ color: 0x9f764e, roughness: 0.95 })
    );
    desert.rotation.x = -Math.PI / 2;
    desert.position.set(0, -0.08, -1800);
    desert.receiveShadow = true;
    scene.add(desert);

    const roadPBR = createAsphaltPBR(renderer, { centerDoubleYellow: true });
    roadPBR.map.repeat.set(1, 240);
    roadPBR.bumpMap.repeat.set(1, 240);
    roadPBR.roughnessMap.repeat.set(1, 240);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF_W * 2, 4200),
      new THREE.MeshStandardMaterial({
        map: roadPBR.map,
        bumpMap: roadPBR.bumpMap,
        bumpScale: 0.04,
        roughnessMap: roadPBR.roughnessMap,
        roughness: 0.82,
        metalness: 0.08,
      })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -1800);
    road.receiveShadow = true;
    scene.add(road);

    // Steel Guardrails on left & right shoulders
    const railMat = new THREE.MeshStandardMaterial({ color: 0x78716c, metalness: 0.72, roughness: 0.38 });
    for (const rx of [-(ROAD_HALF_W + 0.6), ROAD_HALF_W + 0.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 4200), railMat);
      rail.position.set(rx, 0.45, -1800);
      scene.add(rail);
    }

    // Faceted Red-Rock Canyon Cliffs & Highway Streetlamps (Instanced)
    const cliffGeo = new THREE.DodecahedronGeometry(1, 0);
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xa1623b, roughness: 0.92, flatShading: true });
    const cliffCount = 130;
    const cliffs = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffCount);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < cliffCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cz = -i * 28 + 30;
      const cx = side * (31 + (i % 5) * 4.5);
      const sy = 10 + (i % 4) * 7.5;
      dummy.position.set(cx, sy * 0.45, cz);
      dummy.scale.set(11 + (i % 3) * 4, sy, 15 + (i % 4) * 3);
      dummy.rotation.set((i % 3) * 0.2, i * 0.7, 0);
      dummy.updateMatrix();
      cliffs.setMatrixAt(i, dummy.matrix);
      tint.setHex(i % 3 === 0 ? 0xa8643a : i % 3 === 1 ? 0x925330 : 0xb87344);
      cliffs.setColorAt(i, tint);
    }
    cliffs.instanceMatrix.needsUpdate = true;
    if (cliffs.instanceColor) cliffs.instanceColor.needsUpdate = true;
    cliffs.frustumCulled = false;
    scene.add(cliffs);

    const debris = sparks(scene,12);
    const canyon = scenery(scene);
    for (const side of [-1,1]) for(let i=0;i<160;i++) {
      const x=side*(ROAD_HALF_W+2.2), z=12-i*21;
      canyon.put('pole',0x583c38,x,2.2,z,.18,4.4,.18);
      canyon.put('block',0xf89d11,x,3.6,z,1.2,1.4,.2);
      for(let j=-1;j<=1;j++) canyon.put('block',0x27202e,x+j*.32,3.6,z+.12,.14,1.15,.1,0,.3);
      const h=3+i%4*1.5;
      canyon.put('rock',0xc76331,x*1.35,0,z-9,5,h,6,i);
      canyon.put('rock',0x85493e,x*1.46,h*.42,z-10,5,h*.54,4,i);
      if(i%3===0) {
        canyon.put('pole',0x386049,x*1.23,1.8,z-3,.61,3.9,.61);
        canyon.put('pole',0x386049,x*1.23+.55,1.76,z-3,.36,1.3,.36,0,Math.PI/2);
        canyon.put('pole',0x386049,x*1.23+1,2.3,z-3,.36,1.4,.36);
      }
    }
    canyon.finish(false);
    // Overhead Highway Gantry Arches
    for (let g = 0; g < 16; g++) {
      const gz = -g * 220 - 140;
      const arch = new THREE.Group();
      arch.position.set(0, 0, gz);
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_HALF_W * 2 + 2.4, 0.85, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 })
      );
      bar.position.y = 7.4;
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(7.5, 1.7, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45 })
      );
      sign.position.set(0, 7.6, 0);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.6, 8), railMat);
      p1.position.set(-(ROAD_HALF_W + 1), 3.8, 0);
      const p2 = p1.clone();
      p2.position.x = ROAD_HALF_W + 1;
      arch.add(bar, sign, p1, p2);
      scene.add(arch);
    }

    // Build Combat Racers
    const connected = players.filter((p) => p.connected);
    const cars: CombatCar[] = [];
    const addCar = (id: string, name: string, color: string, isBot: boolean, idx: number) => {
      const model = buildCombatCarModel(color);
      scene.add(model.group);
      const laneX = -6.5 + (idx % 4) * 4.3;
      const startZ = -Math.floor(idx / 4) * 8.5;
      cars.push({
        id,
        name,
        color,
        isBot,
        x: laneX,
        z: startZ,
        vx: 0,
        speed: 44,
        hp: 100,
        ammo: 20,
        kills: 0,
        lap: 1,
        fire1Cd: 0,
        fire2Cd: 0,
        respawnTimer: 0,
        finished: false,
        finishTime: 0,
        mesh: model.group,
        wheels: model.wheels,
        gunBarrel: model.gunBarrel,
      });
    };

    connected.forEach((p, idx) => addCar(p.id, p.name, p.color, false, idx));
    if (fillBots) {
      let b = 0;
      while (cars.length < 8 && b < BOT_NAMES.length) {
        addCar(`bot-${b}`, BOT_NAMES[b], BOT_COLORS[b % BOT_COLORS.length], true, cars.length);
        b++;
      }
    } else if (cars.length === 0) {
      addCar('local-kb', 'CELINE', '#F8FAFC', false, 0);
    }

    // Traffic Vans ahead on highway
    const vans: TrafficVan[] = [];
    for (let v = 0; v < 12; v++) {
      const vanMesh = buildTrafficVan();
      const vx = -6.2 + (v % 3) * 6.2;
      const vz = -120 - v * 195;
      vanMesh.position.set(vx, 0, vz);
      scene.add(vanMesh);
      vans.push({ x: vx, z: vz, speed: 24 + (v % 3) * 5, hp: 50, mesh: vanMesh });
    }

    const projectiles: Projectile3D[] = [];
    const explosions: Explosion3D[] = [];
    const bulletGeo = new THREE.BoxGeometry(0.14, 0.14, 2.2);
    const bulletMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfacc15,
      emissiveIntensity: 3.4,
    });
    const rocketGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.15, 10);
    rocketGeo.rotateX(Math.PI / 2);
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xf97316,
      emissiveIntensity: 2.8,
    });
    const expGeo = new THREE.SphereGeometry(1, 14, 12);

    const spawnExplosion = (x: number, y: number, z: number) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.95 });
      const m = new THREE.Mesh(expGeo, mat);
      m.position.set(x, y, z);
      const core = new THREE.Mesh(
        expGeo,
        new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.95 })
      );
      core.scale.setScalar(0.52);
      m.add(core);
      scene.add(m);
      debris.emit(x,y,z,0xffac28,32,.19,11);
      explosions.push({ mesh: m, age: 0 });
      sound.impact();
    };

    const fireWeapon = (car: CombatCar, kind: 'BULLET' | 'ROCKET') => {
      if (kind === 'BULLET') {
        if (car.fire1Cd > 0) return;
        car.fire1Cd = 0.11;
        const m = new THREE.Mesh(bulletGeo, bulletMat);
        m.position.set(car.x, 1.54, car.z - 2.4);
        scene.add(m);
        projectiles.push({
          ownerId: car.id,
          kind: 'BULLET',
          x: car.x,
          z: car.z - 2.4,
          vx: (Math.random() - 0.5) * 1.4,
          vz: -(car.speed + 95),
          life: 1.2,
          mesh: m,
        });
        sound.tick();
      } else {
        if (car.fire2Cd > 0 || car.ammo <= 0) return;
        car.fire2Cd = 0.55;
        car.ammo -= 1;
        const m = new THREE.Mesh(rocketGeo, rocketMat);
        m.position.set(car.x - 1.1, 1.1, car.z - 2.5);
        scene.add(m);
        projectiles.push({
          ownerId: car.id,
          kind: 'ROCKET',
          x: car.x - 1.1,
          z: car.z - 2.5,
          vx: 0,
          vz: -(car.speed + 78),
          life: 2.0,
          mesh: m,
        });
        sound.dash();
      }
    };

    const kb = { left: false, right: false, brake: false, drift: false, fire1: false, fire2: false };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') kb.brake = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') kb.drift = true;
      if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'KeyZ') kb.fire1 = true;
      if (e.code === 'KeyK' || e.code === 'KeyX') kb.fire2 = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') kb.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') kb.right = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') kb.brake = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') kb.drift = false;
      if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'KeyZ') kb.fire1 = false;
      if (e.code === 'KeyK' || e.code === 'KeyX') kb.fire2 = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let clock = 0;
    let finishedAll = false;
    let lastHudSync = 0;
    let lastUiSync = 0;

    const stopLoop = startLoop((dt) => {
      if (finishedAll) return;
      clock += dt;

      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        car.fire1Cd = Math.max(0, car.fire1Cd - dt);
        car.fire2Cd = Math.max(0, car.fire2Cd - dt);

        if (car.respawnTimer > 0) {
          car.respawnTimer -= dt;
          car.mesh.visible = Math.floor(car.respawnTimer * 12) % 2 === 0;
          if (car.respawnTimer <= 0) {
            car.mesh.visible = true;
            car.hp = 100;
          }
        }

        if (car.finished) {
          car.speed *= 0.96;
          car.z -= car.speed * dt;
          car.mesh.position.set(car.x, 0, car.z);
          continue;
        }

        let steer = 0;
        let braking = false;
        let drifting = false;
        let wantF1 = false;
        let wantF2 = false;

        if (car.isBot) {
          const targetX = Math.sin(clock * 0.65 + i * 1.4) * 5.8;
          steer = Math.max(-1, Math.min(1, (targetX - car.x) * 0.45));
          // Shoot occasionally at targets ahead
          if (clock > 2.0 && Math.random() < 0.045) wantF1 = true;
          if (clock > 3.0 && car.ammo > 4 && Math.random() < 0.008) wantF2 = true;
        } else {
          const inp = inputsRef.current[car.id];
          if (inp) {
            steer = inp.steerAngle ?? 0;
            braking = Boolean(inp.brake);
            drifting = Boolean(inp.drift);
            if (inp.firePending) {
              wantF1 = true;
              inp.firePending = false;
            }
            if (inp.fire2Pending) {
              wantF2 = true;
              inp.fire2Pending = false;
            }
          }
          if (i === 0) {
            if (kb.left) steer = -1;
            if (kb.right) steer = 1;
            if (kb.brake) braking = true;
            if (kb.drift) drifting = true;
            if (kb.fire1) wantF1 = true;
            if (kb.fire2) wantF2 = true;
          }
        }

        const topSpeed = drifting ? 68 : car.isBot ? 56 + (i % 3) * 2.5 : 64;
        if (braking) {
          car.speed = Math.max(18, car.speed - 45 * dt);
        } else {
          car.speed += (topSpeed - car.speed) * Math.min(1, dt * 2.4);
        }

        const latGrip = drifting ? 19 : 13.5;
        car.vx += (steer * latGrip - car.vx) * Math.min(1, dt * 9);
        car.x = Math.max(-(ROAD_HALF_W - 1.5), Math.min(ROAD_HALF_W - 1.5, car.x + car.vx * dt));
        car.z -= car.speed * dt;
        car.lap = Math.min(TOTAL_LAPS, 1 + Math.floor(Math.max(0, -car.z) / LAP_LEN));

        if (wantF1) {
          fireWeapon(car, 'BULLET');
          car.gunBarrel.rotation.z += 0.8;
        }
        if (wantF2) fireWeapon(car, 'ROCKET');

        car.mesh.position.set(car.x, 0, car.z);
        car.mesh.rotation.y = -car.vx * (drifting ? 0.032 : 0.018);
        car.mesh.rotation.z = -car.vx * 0.01;
        car.wheels.forEach((w) => {
          w.rotation.x -= car.speed * dt * 0.8;
        });

        if (-car.z >= TOTAL_DIST) {
          car.finished = true;
          car.finishTime = clock;
          if (!car.isBot) sound.lap();
        }
      }

      // Traffic vans movement
      for (const van of vans) {
        van.z -= van.speed * dt;
        van.mesh.position.set(van.x, 0, van.z);
        if (van.z > cars[0].z + 30) {
          van.z = cars[0].z - 320 - Math.random() * 140;
          van.hp = 50;
        }
      }

      // Projectiles update & collisions
      for (let pi = projectiles.length - 1; pi >= 0; pi--) {
        const p = projectiles[pi];
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.life -= dt;
        p.mesh.position.set(p.x, p.mesh.position.y, p.z);

        let hit = false;
        for (const target of cars) {
          if (target.id === p.ownerId || target.respawnTimer > 0) continue;
          if (Math.abs(target.x - p.x) < 1.6 && Math.abs(target.z - p.z) < 2.8) {
            hit = true;
            const dmg = p.kind === 'ROCKET' ? 45 : 14;
            target.hp -= dmg;
            target.speed = Math.max(20, target.speed - (p.kind === 'ROCKET' ? 22 : 5));
            const shooter = cars.find((c) => c.id === p.ownerId);
            if (p.kind === 'ROCKET') spawnExplosion(target.x, 1.2, target.z);
            if (target.hp <= 0) {
              target.hp = 0;
              target.respawnTimer = 2.0;
              spawnExplosion(target.x, 1.5, target.z);
              if (shooter) shooter.kills += 1;
              if (!target.isBot) onVibrate(target.id, [80, 40, 80]);
            }
            break;
          }
        }
        if (!hit) {
          for (const van of vans) {
            if (Math.abs(van.x - p.x) < 1.8 && Math.abs(van.z - p.z) < 3.0) {
              hit = true;
              van.hp -= p.kind === 'ROCKET' ? 50 : 18;
              if (p.kind === 'ROCKET' || van.hp <= 0) {
                spawnExplosion(van.x, 1.5, van.z);
                van.z -= 480;
                van.hp = 50;
                const shooter = cars.find((c) => c.id === p.ownerId);
                if (shooter) shooter.kills += 1;
              }
              break;
            }
          }
        }

        if (hit || p.life <= 0) {
          scene.remove(p.mesh);
          projectiles.splice(pi, 1);
        }
      }

      // Explosions fade
      for (let ei = explosions.length - 1; ei >= 0; ei--) {
        const ex = explosions[ei];
        ex.age += dt;
        const sc = 1 + ex.age * 9.5;
        ex.mesh.scale.setScalar(sc);
        (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - ex.age * 2.1);
        if (ex.age > 0.48) {
          ex.mesh.traverse(part => {
            if (part instanceof THREE.Mesh) part.material.dispose();
          });
          scene.remove(ex.mesh);
          explosions.splice(ei, 1);
        }
      }

      // Camera tracks lead human player
      const lead = cars.find((c) => !c.isBot) ?? cars[0];
      debris.update(dt);
      studio.keyLight.target.position.z = lead.z-10;
      studio.keyLight.position.z = lead.z+16;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, lead.x * 0.88, 8, dt);
      camera.position.y = 3.55;
      camera.position.z = lead.z + 8.3;
      camera.lookAt(lead.x * 0.85, 1.45, lead.z - 17);
      camera.rotateZ(-lead.vx*.0028);

      const ranked = [...cars].sort((a, b) => a.z - b.z);
      const posIdx = ranked.findIndex((c) => c.id === lead.id) + 1;

      if (clock - lastUiSync > 0.08) {
        lastUiSync = clock;
        setHud((prev) => ({
          ...prev,
          pos: posIdx,
          total: cars.length,
          lap: lead.lap,
          mph: Math.round(lead.speed * 1.9),
          hp: Math.max(0, Math.round(lead.hp)),
          ammo: lead.ammo,
          playerName: lead.name.toUpperCase(),
          armedBanner: clock < 3.4,
        }));
      }

      if (clock - lastHudSync > 0.4) {
        lastHudSync = clock;
        for (const c of cars) {
          if (c.isBot) continue;
          const r = ranked.findIndex((x) => x.id === c.id) + 1;
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'combat-racer',
              promptTitle: `POS ${r}/${cars.length} · LAP ${c.lap}/${TOTAL_LAPS}`,
              promptDetail: `HP ${Math.round(c.hp)}% · Rockets x${c.ammo}`,
              ammo: c.ammo,
              rank: r,
            },
            c.id
          );
        }
      }

      if (lead.finished || clock > 75) {
        finishedAll = true;
        sound.victory();
        const finalOrder = [...cars].sort((a, b) => a.z - b.z);
        onGameOver(
          finalOrder.map((c, idx) => ({
            id: c.id,
            name: c.name,
            color: c.color,
            isBot: c.isBot,
            points: Math.max(100, 1000 - idx * 100 + c.kills * 75),
            detail: `${c.kills} Takedowns`,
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
            WebGL 3D context unavailable on this browser.
          </div>
        ) : (
          <div className="pointer-events-none absolute inset-0 p-4 sm:p-5 flex flex-col justify-between">
            {/* Top Bar: POS | Name+Health | LAP */}
            <div className="flex items-start justify-between gap-4">
              <div className="font-display text-2xl sm:text-3xl font-black italic text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] tabular-nums">
                POS {hud.pos} | {hud.total}
              </div>

              <div className="flex flex-col items-center gap-1 bg-black/55 border border-white/15 px-4 py-1.5 rounded-lg">
                <span className="font-display text-sm font-extrabold tracking-wide text-white">
                  {hud.playerName}
                </span>
                <div className="w-36 h-3 bg-black/70 rounded-sm overflow-hidden border border-white/20">
                  <div
                    className="h-full bg-[#84CC16] transition-all"
                    style={{ width: `${hud.hp}%` }}
                  />
                </div>
              </div>

              <div className="font-display text-2xl sm:text-3xl font-black italic text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] tabular-nums">
                LAP {hud.lap} | {TOTAL_LAPS}
              </div>
            </div>

            {hud.armedBanner && (
              <div className="self-center -rotate-3 bg-black/75 border-2 border-amber-400 px-6 py-2 shadow-xl">
                <p className="text-center font-display text-xs font-extrabold tracking-widest text-white">
                  WEAPONS
                </p>
                <p className="text-center font-display text-3xl sm:text-4xl font-black text-amber-400 leading-none">
                  ARMED!
                </p>
              </div>
            )}

            {/* Bottom Row: FIRE 2 Ammo + FIRE 1 Bar | MPH */}
            <div className="flex items-end justify-between">
              <div className="space-y-1.5">
                <div className="bg-black/65 border border-sky-400/50 px-3 py-1.5 rounded-lg">
                  <p className="text-[10px] font-bold tracking-wider text-sky-300">FIRE 2 · ROCKETS</p>
                  <p className="font-mono text-lg font-black text-white tabular-nums">x{hud.ammo}</p>
                </div>
                <div className="bg-black/65 border border-lime-400/50 px-3 py-1.5 rounded-lg w-40">
                  <p className="text-[10px] font-bold tracking-wider text-lime-300">FIRE 1 · MINIGUN</p>
                  <div className="w-full h-2 bg-slate-800 rounded-sm overflow-hidden mt-0.5">
                    <div className="h-full w-4/5 bg-lime-400" />
                  </div>
                </div>
              </div>

              <div className="bg-black/65 border border-white/15 px-4 py-2 rounded-xl text-right">
                <p className="text-[10px] font-bold tracking-widest text-slate-300">MPH</p>
                <p className="font-mono text-3xl font-black italic text-white tabular-nums leading-none">
                  {hud.mph}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 bg-[#12161C] border-t border-white/10 flex flex-wrap items-center justify-between text-xs text-slate-400">
        <span>Phone: Left / Right / Brake / Drift + Fire 1 & Fire 2</span>
        <span>Keyboard: A/D Steer · S Brake · Space Fire 1 · K Rocket</span>
      </div>
    </div>
  );
}
