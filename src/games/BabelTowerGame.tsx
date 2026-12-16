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
        skyColor: 0x38bdf8,
        fogColor: 0xbae6fd,
        fogNear: 35,
        fogFar: 135,
        fov: 52,
        keyColor: 0xfff5d6,
        keyIntensity: 2.4,
        hemiSky: 0xbae6fd,
        hemiGround: 0x334155,
        hemiIntensity: 0.95,
      });
    } catch {
      setHud((prev) => ({ ...prev, webglError: true }));
      return;
    }

    const { scene, camera, startLoop, dispose } = studio;

    // Sky Backdrop + Floating Clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    for (let c = 0; c < 10; c++) {
      const cloud = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10), cloudMat);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 10), cloudMat);
      s2.position.set(2.1, -0.4, 0.3);
      cloud.add(s1, s2);
      cloud.position.set((c % 2 === 0 ? -1 : 1) * (10 + (c % 4) * 5), 6 + c * 2.2, -16 - (c % 3) * 8);
      scene.add(cloud);
    }

    // Island Foundation Pedestal
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 11, 2.4, 24),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 })
    );
    island.position.y = -1.2;
    island.receiveShadow = true;
    scene.add(island);

    const baseBlock = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK_W + 0.5, BLOCK_H, BLOCK_W + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.3 })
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

    // Swinging Yellow Crane + Active Block
    const craneGroup = new THREE.Group();
    const craneBoom = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.35, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.4 })
    );
    craneBoom.position.y = 4.2;
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a })
    );
    cable.position.y = 2.6;
    craneGroup.add(craneBoom, cable);
    scene.add(craneGroup);

    const createBlockMesh = (colorHex: string) => {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_W, BLOCK_H, BLOCK_W),
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(colorHex),
          roughness: 0.25,
          metalness: 0.15,
          clearcoat: 0.7,
        })
      );
      core.castShadow = true;
      core.receiveShadow = true;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_W + 0.06, 0.22, BLOCK_W + 0.06),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.25 })
      );
      grp.add(core, trim);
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
        craneSwingX = Math.sin(elapsed * swingSpeed) * swingAmp;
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
      const desiredCamY = stackTopY + 5.2;
      camera.position.x = Math.sin(elapsed * 0.25) * 3.2;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamY, 4.5, dt);
      camera.position.z = 16.5;
      camera.lookAt(0, stackTopY + 0.8, 0);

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
