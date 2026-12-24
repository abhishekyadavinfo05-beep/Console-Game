import { scenery, sparks, balloons } from '../shared/course';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import {
  createBrushedSteelPBR,
  createStudioScene,
  createTurfPBR,
} from '../shared/threeEngine';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface BabelTowerGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface TowerPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  score: number;
  perfects: number;
  alive: boolean;
}

const MAX_FLOORS = 14;
const BLOCK_H = 1.2;
const BLOCK_W = 3.2;
const BOT_NAMES = ['CraneBot', 'Archon', 'Mason', 'Skyline'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

export function BabelTowerGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: BabelTowerGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState({
    floor: 1,
    activePlayerName: 'Player 1',
    activeColor: '#EAB308',
    callout: null as string | null,
    scores: [] as TowerPlayer[],
    webglError: false,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let studio: ReturnType<typeof createStudioScene>;
    try {
      studio = createStudioScene(mount, {
        skyColor: 0x1e4e8c,
        fogColor: 0xdbeafe,
        fogNear: 40,
        fogFar: 150,
        fov: 52,
        keyColor: 0xfff5d6,
        keyIntensity: 2.45,
        hemiSky: 0xbae6fd,
        hemiGround: 0x334155,
        hemiIntensity: 0.9,
        bloomStrength: 0.28,
        bloomThreshold: 0.88,
        skyDome: {
          zenithColor: 0x1d4ed8,
          horizonColor: 0xe0f2fe,
          sunColor: 0xfff5d6,
          sunDir: [0.4, 0.35, -0.84],
        },
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, renderer, startLoop, dispose } = studio;

    // Sky Backdrop + Soft Atmospheric Clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.96 });
    for (let c = 0; c < 10; c++) {
      const cloud = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 12), cloudMat);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(1.8, 14, 12), cloudMat);
      s2.position.set(2.1, -0.4, 0.3);
      cloud.add(s1, s2);
      cloud.position.set((c % 2 === 0 ? -1 : 1) * (10 + (c % 4) * 5), 6 + c * 2.2, -16 - (c % 3) * 8);
      scene.add(cloud);
    }

    const city = scenery(scene);
    const dust = sparks(scene);
    for(let i=0;i<42;i++) {
      const x=-36+i%21*3.6,z=-16-Math.floor(i/21)*10,h=5+i*13%16;
      city.put('block',i%3?0x475777:0x273658,x,h*.5-8,z,3.4,h,4);
      for(let j=2;j<h;j++)for(let k=-1;k<=1;k++)
        city.put('block',(i+j+k)%4?0x8fc3e9:0xffdb8d,x+k,j-8,z+2.02,.74,.5,.05);
    }
    for(const side of [-1,1]){
      balloons(city,side*12,side===1?9:15,-8,side===1?0xfc3c5e:0xffab10,.86);
      for(let i=0;i<6;i++) {
        city.put('pole',0x653c2b,side*5,.71,i*1.45-5,.27,1.42,.27);
        city.put('ball',0x327e62,side*5,1.52,i*1.45-5,1.4,2+i%2,1.4);
      }
    }
    city.finish();
    // Island Foundation Pedestal
    const turfPBR = createTurfPBR(renderer);
    turfPBR.map.repeat.set(3, 3);
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 11, 2.4, 28),
      new THREE.MeshStandardMaterial({
        map: turfPBR.map,
        bumpMap: turfPBR.bumpMap,
        bumpScale: 0.04,
        roughness: 0.88,
      })
    );
    island.position.y = -1.2;
    island.receiveShadow = true;
    scene.add(island);

    const steelPBR = createBrushedSteelPBR(renderer);
    const steelMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      bumpScale: 0.03,
      roughnessMap: steelPBR.roughnessMap,
      metalness: 0.78,
      roughness: 0.32,
    });

    const baseBlock = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK_W + 0.5, BLOCK_H, BLOCK_W + 0.5),
      steelMat
    );
    baseBlock.position.set(0, BLOCK_H / 2, 0);
    baseBlock.castShadow = true;
    baseBlock.receiveShadow = true;
    scene.add(baseBlock);

    // Roster Setup
    const connected = players.filter((p) => p.connected);
    const roster: TowerPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      score: 0,
      perfects: 0,
      alive: true,
    }));

    if (fillBots) {
      let b = 0;
      while (roster.length < 4 && b < BOT_NAMES.length) {
        roster.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          score: 0,
          perfects: 0,
          alive: true,
        });
        b++;
      }
    } else if (roster.length === 0) {
      roster.push({
        id: 'local-kb',
        name: 'Host Builder',
        color: '#EAB308',
        isBot: false,
        score: 0,
        perfects: 0,
        alive: true,
      });
    }

    // Swinging Industrial Crane + Architectural Skyscraper Floor Module
    const craneGroup = new THREE.Group();
    const craneBoom = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.38, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.38, metalness: 0.55 })
    );
    craneBoom.position.y = 4.2;
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8 })
    );
    cable.position.y = 2.6;
    craneGroup.add(craneBoom, cable);
    scene.add(craneGroup);

    const createBlockMesh = (colorHex: string) => {
      const grp = new THREE.Group();
      const glassFacade = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.12,
        metalness: 0.45,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      });
      const core = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_W, BLOCK_H, BLOCK_W), glassFacade);
      core.castShadow = true;
      core.receiveShadow = true;

      // Structural steel floor slab + sunlit window band
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_W + 0.08, 0.16, BLOCK_W + 0.08),
        steelMat
      );
      slab.position.y = -BLOCK_H * 0.42;
      const topSlab = slab.clone();
      topSlab.position.y = BLOCK_H * 0.42;

      const litWindows = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_W + 0.03, 0.24, BLOCK_W + 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.55,
          roughness: 0.2,
        })
      );
      grp.add(core, slab, topSlab, litWindows);
      const frame=scenery(grp);
      for(let i=-2;i<=2;i++) for(const side of [-1,1]) {
        frame.put('block',0x263652,i*.78,0,side*1.63,.082,BLOCK_H,.085);
        frame.put('block',0x263652,side*1.63,0,i*.78,.085,BLOCK_H,.082);
      }
      frame.finish(false);
      return grp;
    };

    let activeTurnIdx = 0;
    let floorCount = 1;
    let lastStackX = 0;
    let stackTopY = BLOCK_H;
    let craneSwingX = 0;
    let dropPhase: 'SWING' | 'FALLING' = 'SWING';
    let fallingBlock: THREE.Group | null = null;
    let fallingY = 0;
    let fallingVy = 0;
    let activeColor = roster[0].color;
    let botTargetTime = 1.1;
    let botElapsed = 0;
    let callout: string | null = null;
    let calloutTimer = 0;
    let finished = false;
    let lastUiSync = 0;

    const spawnSwingingBlock = () => {
      const p = roster[activeTurnIdx];
      activeColor = p.color;
      fallingBlock = createBlockMesh(p.color);
      scene.add(fallingBlock);
      dropPhase = 'SWING';
      botElapsed = 0;
      botTargetTime = 0.8 + Math.random() * 0.9;

      for (let i = 0; i < roster.length; i++) {
        const rp = roster[i];
        if (rp.isBot) continue;
        const isTurn = i === activeTurnIdx;
        onSendHud(
          {
            phase: 'PLAYING',
            activeGame: 'babel-tower',
            myTurn: isTurn,
            lockedOut: !isTurn,
            promptTitle: isTurn ? 'YOUR TURN · TAP DROP!' : `${p.name} is dropping...`,
            promptDetail: `Floor ${floorCount} of ${MAX_FLOORS}`,
            roundScore: rp.score,
          },
          rp.id
        );
      }
    };

    spawnSwingingBlock();

    let kbDropQueued = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
        kbDropQueued = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const advanceTurnOrEnd = () => {
      if (floorCount >= MAX_FLOORS) {
        finished = true;
        sound.victory();
        const sorted = [...roster].sort((a, b) => b.score - a.score);
        onGameOver(
          sorted.map((p) => ({
            id: p.id,
            name: p.name,
            color: p.color,
            isBot: p.isBot,
            points: p.score,
            detail: `${p.perfects} Perfect Drops`,
          }))
        );
        return;
      }
      activeTurnIdx = (activeTurnIdx + 1) % roster.length;
      spawnSwingingBlock();
    };

    let swingPhase=0;
    camera.position.y=6.5;
    const stopLoop = startLoop((dt, elapsed) => {
      if (finished) return;
      if (calloutTimer > 0) {
        calloutTimer -= dt;
        if (calloutTimer <= 0) callout = null;
      }

      const activePlayer = roster[activeTurnIdx];
      const swingSpeed = 2.2 + floorCount * 0.14;
      const swingAmp = 4.2;

      if (dropPhase === 'SWING' && fallingBlock) {
        swingPhase += dt*swingSpeed;
        craneSwingX = Math.sin(swingPhase)*swingAmp;
        const craneY = stackTopY + 3.4;
        craneGroup.position.set(craneSwingX, craneY, 0);
        fallingBlock.position.set(craneSwingX, craneY + 0.2, 0);

        let wantDrop = false;
        if (activePlayer.isBot) {
          botElapsed += dt;
          if (botElapsed >= botTargetTime && Math.abs(craneSwingX - lastStackX) < 1.1) {
            wantDrop = true;
          } else if (botElapsed > 2.4) {
            wantDrop = true;
          }
        } else {
          const inp = inputsRef.current[activePlayer.id];
          if (inp?.dropPending || inp?.jumpPending || (inp?.kind === 'button' && inp.pressed)) {
            wantDrop = true;
            if (inp) {
              inp.dropPending = false;
              inp.jumpPending = false;
            }
          }
          if (activeTurnIdx === 0 && kbDropQueued) {
            wantDrop = true;
            kbDropQueued = false;
          }
        }

        if (wantDrop) {
          dropPhase = 'FALLING';
          fallingY = fallingBlock.position.y;
          fallingVy = 0;
          sound.dash();
          if (!activePlayer.isBot) onVibrate(activePlayer.id, 24);
        }
      } else if (dropPhase === 'FALLING' && fallingBlock) {
        fallingVy += 32 * dt;
        fallingY -= fallingVy * dt;
        fallingBlock.position.y = fallingY;

        const targetLandY = stackTopY + BLOCK_H / 2;
        if (fallingY <= targetLandY) {
          const offset = Math.abs(fallingBlock.position.x - lastStackX);
          if (offset > BLOCK_W * 0.78) {
            // Missed stack! Topple block off edge
            sound.error();
            dust.emit(fallingBlock.position.x,stackTopY,1.6,0xe56134,15,.16,4);
            fallingBlock.traverse(part=>{
              if(part instanceof THREE.Mesh) {
                part.geometry.dispose();
                if(part.material!==steelMat)part.material.dispose();
                if(part instanceof THREE.InstancedMesh)part.dispose();
              }
            });
            scene.remove(fallingBlock);
            fallingBlock = null;
            callout = `${activePlayer.name} MISSED!`;
            calloutTimer = 1.3;
            if (!activePlayer.isBot) onVibrate(activePlayer.id, [80, 40, 80]);
            advanceTurnOrEnd();
          } else {
            fallingBlock.position.y = targetLandY;
            // Slight wobble visual tilt proportional to overhang
            fallingBlock.rotation.z = (lastStackX - fallingBlock.position.x) * 0.04;
            lastStackX = fallingBlock.position.x;
            stackTopY += BLOCK_H;
            floorCount += 1;

            const isPerfect = offset < 0.35;
            dust.emit(lastStackX,targetLandY,1.7,isPerfect?0xffda24:0xe2ddcc,25,.095,5);
            const pts = isPerfect ? 300 : Math.max(80, Math.round(220 - offset * 65));
            activePlayer.score += pts;
            if (isPerfect) {
              activePlayer.perfects += 1;
              callout = `PERFECT DROP! +${pts}`;
              sound.lap();
            } else {
              callout = `${activePlayer.name} +${pts}`;
              sound.bump(0.7);
            }
            calloutTimer = 1.25;
            fallingBlock = null;
            advanceTurnOrEnd();
          }
        }
      }

      // Smooth Camera Elevation as Tower Grows
      dust.update(dt);
      const desiredCamY = stackTopY + 5.2;
      camera.position.x = Math.sin(elapsed * 0.25) * 1.1 + 2.8;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamY, 4.5, dt);
      camera.position.z = 14.2;
      camera.lookAt(0, stackTopY + 1.8, 0);

      if (performance.now() - lastUiSync > 90) {
        lastUiSync = performance.now();
        setHud({
          floor: floorCount,
          activePlayerName: activePlayer.name,
          activeColor,
          callout,
          scores: roster.map((r) => ({ ...r })),
          webglError: false,
        });
      }
    });

    return () => {
      stopLoop();
      window.removeEventListener('keydown', onKeyDown);
      dispose();
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  if (hud.webglError) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#161B22] p-12 text-center space-y-2">
        <p className="font-display text-xl font-bold text-white">3D Tower Unavailable</p>
        <p className="text-sm text-slate-400">WebGL context could not be initialized.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#38BDF8] shadow-2xl aspect-[16/9]">
        <div ref={mountRef} className="w-full h-full" />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="bg-[#0B1120]/85 border border-white/15 rounded-xl px-4 py-2.5">
              <p className="text-xs font-semibold text-amber-300">BABEL TOWER 3D</p>
              <p className="font-display text-xl font-bold text-white">
                Floor {hud.floor} / {MAX_FLOORS}
              </p>
            </div>

            <div className="bg-[#0B1120]/85 border border-white/15 rounded-xl px-4 py-2.5 text-right">
              <p className="text-xs text-slate-300">Current Crane</p>
              <p className="font-display text-lg font-bold" style={{ color: hud.activeColor }}>
                {hud.activePlayerName}
              </p>
            </div>
          </div>

          {hud.callout && (
            <div className="self-center bg-[#0B1120]/85 border border-white/20 px-6 py-2.5 rounded-xl">
              <p className="font-display text-2xl font-extrabold text-amber-300">{hud.callout}</p>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-2.5">
            {hud.scores.map((p) => (
              <div
                key={p.id}
                className="bg-[#0B1120]/85 border border-white/15 rounded-xl px-3.5 py-2 flex items-center gap-2.5"
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="text-xs font-semibold text-white">{p.name}</span>
                <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                  {p.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">
        Phone: Tap DROP BLOCK on your turn | Keyboard fallback: Space or Enter
      </p>
    </div>
  );
}
