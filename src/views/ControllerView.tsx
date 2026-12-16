import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Crown,
  Flame,
  LogOut,
  MapPin,
  Monitor,
  Play,
  Rocket,
  RotateCcw,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import {
  AVATAR_IDS,
  AvatarId,
  ControllerButtonId,
  ControllerHudUpdate,
  GAME_CATALOG,
  GameId,
  PLAYER_PALETTE,
  Player,
  RoomPublicState,
  ServerWsMessage,
} from '../shared/types';
import { useConsoleSocket } from '../hooks/useConsoleSocket';
import { PlayerAvatar } from '../components/PlayerAvatar';

interface ControllerViewProps {
  initialRoomCode?: string;
  embedded?: boolean;
  onSwitchToBigScreen: () => void;
}

function triggerHaptic(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported environments
    }
  }
}

export function ControllerView({
  initialRoomCode = '',
  embedded = false,
  onSwitchToBigScreen,
}: ControllerViewProps) {
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode);
  const [nameInput, setNameInput] = useState(() => localStorage.getItem('playcast_name') || (embedded ? 'Player 1' : ''));
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarId>('bolt');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [player, setPlayer] = useState<Player | null>(null);
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [hud, setHud] = useState<ControllerHudUpdate | null>(null);
  const [kicked, setKicked] = useState(false);
  const [hostLost, setHostLost] = useState(false);

  // Analog stick visual state
  const [stickKnob, setStickKnob] = useState({ x: 0, y: 0 });
  const stickPointerIdRef = useRef<number | null>(null);
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const lastAnalogEmitRef = useRef(0);

  // Racing state
  const steerStateRef = useRef({ left: false, right: false, gas: false, nitro: false, brake: false, drift: false });
  const [autoGas, setAutoGas] = useState(true);
  const [racingUi, setRacingUi] = useState({ left: false, right: false, gas: false, nitro: false, brake: false, drift: false });

  // Active button visual press
  const [activeBtn, setActiveBtn] = useState<ControllerButtonId | null>(null);

  // Slingshot Putt state (Pocket Golf)
  const puttPadRef = useRef<HTMLDivElement | null>(null);
  const puttPointerIdRef = useRef<number | null>(null);
  const [puttDrag, setPuttDrag] = useState<{ dx: number; dy: number } | null>(null);

  // PinWorld Map Quiz local pin visual feedback
  const [localPin, setLocalPin] = useState<{ x: number; y: number } | null>(null);

  const playerRef = useRef<Player | null>(null);
  playerRef.current = player;

  const storagePrefix = embedded ? 'playcast_sim_' : 'playcast_';

  const handleWsMessage = useCallback(
    (msg: ServerWsMessage) => {
      switch (msg.type) {
        case 'controller:joined': {
          setErrorMsg(null);
          setKicked(false);
          setHostLost(false);
          setPlayer(msg.player);
          setRoom(msg.room);
          sessionStorage.setItem(`${storagePrefix}player_id`, msg.player.id);
          sessionStorage.setItem(`${storagePrefix}joined_room`, msg.room.roomCode);
          triggerHaptic(35);
          break;
        }
        case 'room:state': {
          setRoom(msg.room);
          setHostLost(false);
          const currentId = playerRef.current?.id;
          if (currentId) {
            const updated = msg.room.players.find((p) => p.id === currentId);
            if (updated) setPlayer(updated);
          }
          if (msg.room.phase === 'LOBBY') {
            setHud(null);
          }
          break;
        }
        case 'controller:hud': {
          setHud(msg.hud);
          if (!msg.hud.lockedOut) {
            setLocalPin(null);
          }
          break;
        }
        case 'controller:vibrate': {
          triggerHaptic(msg.pattern);
          break;
        }
        case 'controller:error': {
          setErrorMsg(msg.message);
          triggerHaptic([60, 40, 60]);
          break;
        }
        case 'controller:kicked': {
          setKicked(true);
          setPlayer(null);
          setRoom(null);
          sessionStorage.removeItem(`${storagePrefix}player_id`);
          sessionStorage.removeItem(`${storagePrefix}joined_room`);
          break;
        }
        case 'host:disconnected': {
          setHostLost(true);
          break;
        }
      }
    },
    [storagePrefix]
  );

  const { status, send } = useConsoleSocket(handleWsMessage);

  useEffect(() => {
    if (status === 'connected' && !playerRef.current) {
      const savedRoom = initialRoomCode || sessionStorage.getItem(`${storagePrefix}joined_room`);
      const savedPlayerId = sessionStorage.getItem(`${storagePrefix}player_id`);
      const savedName = localStorage.getItem('playcast_name');
      if (savedRoom && savedPlayerId && savedName) {
        send({
          type: 'controller:join',
          roomCode: savedRoom,
          name: savedName,
          playerId: savedPlayerId,
        });
      }
    }
  }, [status, initialRoomCode, send, storagePrefix]);

  const emitSteerState = useCallback(() => {
    const s = steerStateRef.current;
    const steerAngle = (s.right ? 1 : 0) - (s.left ? 1 : 0);
    send({
      type: 'controller:input',
      input: {
        kind: 'steer',
        steerAngle,
        gas: autoGas || s.gas,
        nitro: s.nitro,
        brake: s.brake,
        drift: s.drift,
      },
    });
  }, [autoGas, send]);

  useEffect(() => {
    if (
      room?.phase === 'PLAYING' &&
      (room.activeGame === 'turbo-racer' ||
        room.activeGame === 'gt-horizon' ||
        room.activeGame === 'kart-blitz' ||
        room.activeGame === 'combat-racer' ||
        room.activeGame === 'frost-shred')
    ) {
      emitSteerState();
    }
  }, [autoGas, room?.phase, room?.activeGame, emitSteerState]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = roomCodeInput.trim();
    const cleanName = nameInput.trim() || 'Player';
    if (cleanCode.length < 4) {
      setErrorMsg('Enter the 4-digit room code from the Big Screen.');
      return;
    }
    localStorage.setItem('playcast_name', cleanName);
    setErrorMsg(null);
    send({
      type: 'controller:join',
      roomCode: cleanCode,
      name: cleanName,
      avatar: selectedAvatar,
    });
  };

  const handleLeaveRoom = () => {
    sessionStorage.removeItem(`${storagePrefix}player_id`);
    sessionStorage.removeItem(`${storagePrefix}joined_room`);
    setPlayer(null);
    setRoom(null);
    setHud(null);
  };

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width / 2 - 20;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setStickKnob({ x: dx, y: dy });

    const normX = Number((dx / maxR).toFixed(3));
    const normY = Number((dy / maxR).toFixed(3));
    const now = performance.now();
    if (now - lastAnalogEmitRef.current > 28) {
      lastAnalogEmitRef.current = now;
      send({
        type: 'controller:input',
        input: { kind: 'analog', dx: normX, dy: normY },
      });
    }
  };

  const resetStick = () => {
    stickPointerIdRef.current = null;
    setStickKnob({ x: 0, y: 0 });
    send({
      type: 'controller:input',
      input: { kind: 'analog', dx: 0, dy: 0 },
    });
  };

  const handleArcadeButton = (btn: ControllerButtonId) => {
    triggerHaptic(22);
    setActiveBtn(btn);
    send({
      type: 'controller:input',
      input: { kind: 'button', button: btn, pressed: true },
    });
    setTimeout(() => setActiveBtn((prev) => (prev === btn ? null : prev)), 130);
  };

  const containerHeightClass = embedded ? 'h-full' : 'min-h-screen';
  const liveHeightClass = embedded ? 'h-full' : 'h-[100dvh]';

  // JOIN SCREEN
  if (!player || !room) {
    return (
      <div className={`${containerHeightClass} bg-[#0E1117] text-[#F0F4F8] flex flex-col`}>
        {!embedded && (
          <header className="border-b border-white/10 px-5 h-14 flex items-center justify-between">
            <span className="font-display text-lg font-bold text-white">PlayCast Pad</span>
            <button
              type="button"
              onClick={onSwitchToBigScreen}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-[#161B22] border border-white/10 cursor-pointer"
            >
              <Monitor size={14} />
              <span>Big Screen Mode</span>
            </button>
          </header>
        )}

        <main className="flex-1 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-[#161B22] border border-white/10 rounded-2xl p-5 space-y-5">
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-white">Join Big Screen</h1>
              <p className="text-xs text-slate-400">
                Enter the 4-digit room code shown on your TV or laptop.
              </p>
            </div>

            {kicked && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
                Disconnected from previous room. Rejoin with a room code.
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/35 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleJoinSubmit} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor={`room-code-${embedded ? 'sim' : 'full'}`} className="block text-xs font-medium text-slate-300">
                  Room Code
                </label>
                <input
                  id={`room-code-${embedded ? 'sim' : 'full'}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="4829"
                  className="w-full h-12 px-4 rounded-xl bg-[#0E1117] border border-white/15 focus:border-[#FF5A36] focus:outline-none font-mono text-2xl font-bold tracking-[0.22em] text-center text-white tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor={`player-name-${embedded ? 'sim' : 'full'}`} className="block text-xs font-medium text-slate-300">
                  Your Nickname
                </label>
                <input
                  id={`player-name-${embedded ? 'sim' : 'full'}`}
                  type="text"
                  maxLength={14}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Alex"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0E1117] border border-white/15 focus:border-[#FF5A36] focus:outline-none text-sm font-medium text-white"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">Badge Icon</span>
                <div className="grid grid-cols-4 gap-2">
                  {AVATAR_IDS.map((av) => {
                    const active = selectedAvatar === av;
                    return (
                      <button
                        key={av}
                        type="button"
                        onClick={() => setSelectedAvatar(av)}
                        className={`h-10 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FF5A36]/20 border-[#FF5A36]'
                            : 'bg-[#0E1117] border-white/10 hover:border-white/25'
                        }`}
                        aria-label={`Select ${av} icon`}
                      >
                        <PlayerAvatar
                          avatar={av}
                          color={active ? '#FF5A36' : '#94A3B8'}
                          size={18}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={status !== 'connected'}
                className="w-full h-12 rounded-xl bg-[#FF5A36] hover:bg-[#FF6E4E] disabled:opacity-50 text-white font-semibold text-sm transition-transform active:scale-[0.98] cursor-pointer"
              >
                {status === 'connected' ? 'Connect Controller' : 'Connecting...'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const activeGameMeta =
    GAME_CATALOG.find((g) => g.id === room.activeGame) ?? GAME_CATALOG[0];

  const isRacingPad =
    room.activeGame === 'turbo-racer' || room.activeGame === 'gt-horizon';

  const isFourButtonArcade =
    room.activeGame === 'neon-reflex' || room.activeGame === 'beat-drop';

  const isAnalogPlusAction =
    room.activeGame === 'astro-bumper' ||
    room.activeGame === 'sky-strike' ||
    room.activeGame === 'meteor-dodge' ||
    room.activeGame === 'goal-rush' ||
    room.activeGame === 'laser-maze' ||
    room.activeGame === 'smash-volley' ||
    room.activeGame === 'kitchen-rush' ||
    room.activeGame === 'puck-clash' ||
    room.activeGame === 'monster-factory';

  const actionMeta =
    room.activeGame === 'sky-strike'
      ? { buttonId: 'FIRE' as const, label: 'FIRE', charging: 'FIRE', Icon: Crosshair }
      : room.activeGame === 'goal-rush'
      ? { buttonId: 'KICK' as const, label: 'KICK', charging: 'WAIT', Icon: Zap }
      : room.activeGame === 'kitchen-rush'
      ? { buttonId: 'BOOST' as const, label: 'ACTION', charging: 'WAIT', Icon: Flame }
      : room.activeGame === 'monster-factory'
      ? { buttonId: 'BOOST' as const, label: 'THROW', charging: 'WAIT', Icon: Sparkles }
      : room.activeGame === 'puck-clash'
      ? { buttonId: 'BOOST' as const, label: 'SHOT', charging: 'WAIT', Icon: Zap }
      : room.activeGame === 'meteor-dodge' || room.activeGame === 'smash-volley'
      ? { buttonId: 'JUMP' as const, label: 'JUMP', charging: 'WAIT', Icon: Rocket }
      : { buttonId: 'BOOST' as const, label: 'DASH', charging: 'WAIT', Icon: Zap };

  return (
    <div className={`${liveHeightClass} bg-[#0E1117] text-[#F0F4F8] flex flex-col overflow-hidden`}>
      <header className="h-12 shrink-0 px-4 border-b border-white/10 bg-[#161B22] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${player.color}25`, border: `1px solid ${player.color}66` }}
          >
            <PlayerAvatar avatar={player.avatar} color={player.color} size={14} />
          </div>
          <span className="font-semibold text-xs sm:text-sm text-white truncate">{player.name}</span>
          {player.isLeader && (
            <Crown size={13} className="text-amber-400 shrink-0" aria-label="Party Leader" />
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Room {room.roomCode}
          </span>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#0E1117] border border-white/10 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut size={12} />
            <span>Leave</span>
          </button>
        </div>
      </header>

      {hostLost && (
        <div className="bg-amber-500/20 border-b border-amber-400/30 px-4 py-1.5 text-center text-xs text-amber-200">
          Big Screen disconnected — waiting for host...
        </div>
      )}

      {/* LOBBY CONTROLLER */}
      {room.phase === 'LOBBY' && (
        <main className="flex-1 overflow-y-auto p-4 flex flex-col justify-between gap-4 max-w-lg w-full mx-auto">
          <div className="space-y-4">
            <div className="bg-[#161B22] border border-white/10 rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-medium text-slate-400">Selected on Big Screen</p>
              <h1 className="font-display text-xl font-bold text-white">
                {activeGameMeta.title}
              </h1>
              <p className="text-xs text-slate-400">
                {activeGameMeta.controllerStyle} · {activeGameMeta.duration}
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-400">Your Color</span>
              <div className="grid grid-cols-8 gap-1.5">
                {PLAYER_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      triggerHaptic(15);
                      send({ type: 'controller:update_profile', color: col });
                    }}
                    className={`h-8 rounded-lg border-2 transition-transform active:scale-95 cursor-pointer ${
                      player.color === col ? 'border-white scale-105' : 'border-transparent opacity-80'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={`Select color ${col}`}
                  />
                ))}
              </div>
            </div>

            {player.isLeader && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-400">
                  Party Leader · Switch Game
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {GAME_CATALOG.map((g: { id: GameId; title: string; controllerStyle: string }) => {
                    const active = g.id === room.activeGame;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(20);
                          send({ type: 'controller:leader_action', action: 'select_game', gameId: g.id });
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1F2630] border-[#FF5A36] text-white'
                            : 'bg-[#161B22] border-white/10 text-slate-300'
                        }`}
                      >
                        <span className="font-display font-semibold text-xs sm:text-sm">{g.title}</span>
                        <span className="text-[11px] text-slate-400">{g.controllerStyle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(25);
                send({ type: 'controller:ready', ready: !player.ready });
              }}
              className={`w-full h-11 rounded-xl font-semibold text-sm border transition-all active:scale-[0.98] cursor-pointer ${
                player.ready
                  ? 'bg-[#10B981]/20 border-[#10B981] text-[#34D399]'
                  : 'bg-[#161B22] border-white/15 text-white'
              }`}
            >
              {player.ready ? 'Ready for Match!' : 'Tap When Ready'}
            </button>

            {player.isLeader && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(40);
                  send({ type: 'controller:leader_action', action: 'start_game' });
                }}
                className="w-full h-12 rounded-xl bg-[#FF5A36] hover:bg-[#FF6E4E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
              >
                <Play size={16} fill="currentColor" />
                <span>Start {activeGameMeta.title}</span>
              </button>
            )}
          </div>
        </main>
      )}

      {/* ANALOG STICK + ACTION BUTTON GAMES (Astro Bumper, Sky Strike, Meteor Dodge) */}
      {room.phase === 'PLAYING' && isAnalogPlusAction && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3">
          <div className="text-center py-0.5">
            <p className="font-display text-sm sm:text-base font-bold text-white">
              {hud?.promptTitle || activeGameMeta.title}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || activeGameMeta.controllerStyle}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="font-display text-xl font-bold text-amber-400">
                {room.activeGame === 'sky-strike' ? 'Tank Destroyed!' : 'Knocked Out!'}
              </p>
              <p className="text-xs text-slate-400">
                {room.activeGame === 'sky-strike'
                  ? 'Respawning on the battlefield...'
                  : 'Watch the Big Screen!'}
              </p>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-2 gap-3 items-center">
              <div className="flex items-center justify-center h-full">
                <div
                  ref={stickBaseRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stickPointerIdRef.current = e.pointerId;
                    updateStickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      updateStickFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      resetStick();
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      resetStick();
                    }
                  }}
                  className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-[#161B22] border-2 border-white/15 flex items-center justify-center touch-gamepad"
                >
                  <div className="w-16 h-16 rounded-full border border-white/10 pointer-events-none" />
                  <div
                    className="absolute w-14 h-14 rounded-full shadow-xl border-2 border-white/40 pointer-events-none"
                    style={{
                      backgroundColor: player.color,
                      transform: `translate3d(${stickKnob.x}px, ${stickKnob.y}px, 0)`,
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-center h-full">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton(actionMeta.buttonId);
                  }}
                  className={`w-32 h-32 sm:w-40 sm:h-40 rounded-full border-4 flex flex-col items-center justify-center gap-1 transition-transform touch-gamepad cursor-pointer ${
                    activeBtn === actionMeta.buttonId ? 'scale-95' : 'scale-100'
                  }`}
                  style={{
                    backgroundColor:
                      (hud?.cooldownPct ?? 0) > 0.05 ? '#1F2630' : `${player.color}30`,
                    borderColor:
                      (hud?.cooldownPct ?? 0) > 0.05 ? '#475569' : player.color,
                  }}
                >
                  <actionMeta.Icon
                    size={32}
                    style={{
                      color: (hud?.cooldownPct ?? 0) > 0.05 ? '#94A3B8' : player.color,
                    }}
                  />
                  <span className="font-display text-base font-bold text-white">
                    {(hud?.cooldownPct ?? 0) > 0.05 ? actionMeta.charging : actionMeta.label}
                  </span>
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* FROST SHRED 3D CONTROLLER (< > Steer + Purple TRICK + Pink JUMP) */}
      {room.phase === 'PLAYING' && room.activeGame === 'frost-shred' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2 flex items-center justify-between">
            <div>
              <p className="font-display text-sm font-bold text-white">
                {hud?.promptTitle || 'Frost Shred 3D'}
              </p>
              <p className="text-[11px] text-slate-400">
                {hud?.promptDetail || 'Steer left/right · Tap Jump & Trick in mid-air'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-sm font-bold text-sky-300 tabular-nums">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-2 gap-3">
            <div className="grid grid-cols-2 gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  steerStateRef.current.left = true;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerUp={() => {
                  steerStateRef.current.left = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerCancel={() => {
                  steerStateRef.current.left = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-colors cursor-pointer ${
                  racingUi.left
                    ? 'bg-amber-400/35 border-amber-400 text-white'
                    : 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                }`}
              >
                <ChevronLeft size={36} />
                <span className="font-display text-xs font-bold">LEFT</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  steerStateRef.current.right = true;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerUp={() => {
                  steerStateRef.current.right = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerCancel={() => {
                  steerStateRef.current.right = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-colors cursor-pointer ${
                  racingUi.right
                    ? 'bg-sky-500/35 border-sky-400 text-white'
                    : 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                }`}
              >
                <ChevronRight size={36} />
                <span className="font-display text-xs font-bold">RIGHT</span>
              </button>
            </div>

            <div className="flex flex-col gap-2.5 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleArcadeButton('TRICK');
                }}
                className={`flex-1 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-transform cursor-pointer ${
                  activeBtn === 'TRICK' ? 'scale-95 bg-purple-500/40' : 'bg-purple-600/25'
                } border-purple-400 text-purple-100`}
              >
                <Sparkles size={26} />
                <span className="font-display text-sm font-bold">TRICK</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleArcadeButton('JUMP');
                }}
                className={`flex-1 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-transform cursor-pointer ${
                  activeBtn === 'JUMP' ? 'scale-95 bg-pink-500/45' : 'bg-pink-600/25'
                } border-pink-400 text-pink-100`}
              >
                <Rocket size={26} />
                <span className="font-display text-sm font-bold">JUMP</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* COUCH QUIZ CONTROLLER (4 Private Answer Pads A/B/C/D) */}
      {room.phase === 'PLAYING' && room.activeGame === 'couch-quiz' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white truncate">
                {hud?.promptTitle || 'Couch Quiz'}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {hud?.promptDetail || 'Pick A, B, C, or D privately!'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-base font-bold text-purple-300 tabular-nums shrink-0">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-1 gap-2.5">
            {(
              [
                { id: 'A' as const, color: '#10B981', bg: 'rgba(16,185,129,0.2)' },
                { id: 'B' as const, color: '#FF5A36', bg: 'rgba(255,90,54,0.2)' },
                { id: 'C' as const, color: '#F59E0B', bg: 'rgba(245,158,11,0.2)' },
                { id: 'D' as const, color: '#3B82F6', bg: 'rgba(59,130,246,0.2)' },
              ] as const
            ).map((btn, idx) => (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(hud?.lockedOut)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hud?.lockedOut) handleArcadeButton(btn.id);
                }}
                className={`rounded-2xl border-2 px-4 flex items-center gap-4 text-left transition-transform touch-gamepad cursor-pointer ${
                  activeBtn === btn.id ? 'scale-[0.98]' : ''
                } ${hud?.lockedOut ? 'opacity-45' : ''}`}
                style={{
                  backgroundColor: btn.bg,
                  borderColor: btn.color,
                }}
              >
                <span
                  className="w-11 h-11 rounded-xl flex items-center justify-center font-display text-2xl font-extrabold text-white shrink-0"
                  style={{ backgroundColor: btn.color }}
                >
                  {btn.id}
                </span>
                <span className="font-display text-sm sm:text-base font-semibold text-white line-clamp-2">
                  {hud?.quizOptions?.[idx] || `Option ${btn.id}`}
                </span>
              </button>
            ))}
          </div>
        </main>
      )}

      {/* TOWER BRAWL CONTROLLER (Analog Stick + JUMP & SMASH) */}
      {room.phase === 'PLAYING' && room.activeGame === 'tower-brawl' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3">
          <div className="text-center py-0.5">
            <p className="font-display text-sm sm:text-base font-bold text-white">
              {hud?.promptTitle || 'Tower Brawl'}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || 'Move with Stick · Double-Jump & Smash!'}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="font-display text-xl font-bold text-amber-400">Out of Stocks!</p>
              <p className="text-xs text-slate-400">Watch the Big Screen for the winner!</p>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-2 gap-3 items-center">
              <div className="flex items-center justify-center h-full">
                <div
                  ref={stickBaseRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stickPointerIdRef.current = e.pointerId;
                    updateStickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      updateStickFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      resetStick();
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (stickPointerIdRef.current === e.pointerId) {
                      resetStick();
                    }
                  }}
                  className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-[#161B22] border-2 border-white/15 flex items-center justify-center touch-gamepad"
                >
                  <div className="w-16 h-16 rounded-full border border-white/10 pointer-events-none" />
                  <div
                    className="absolute w-14 h-14 rounded-full shadow-xl border-2 border-white/40 pointer-events-none"
                    style={{
                      backgroundColor: player.color,
                      transform: `translate3d(${stickKnob.x}px, ${stickKnob.y}px, 0)`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 h-full justify-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('JUMP');
                  }}
                  className={`flex-1 max-h-32 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-transform cursor-pointer ${
                    activeBtn === 'JUMP' ? 'scale-95 bg-sky-500/35' : 'bg-sky-500/20'
                  } border-sky-400 text-white`}
                >
                  <Rocket size={26} />
                  <span className="font-display text-sm font-bold">JUMP</span>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('ATTACK');
                  }}
                  className={`flex-1 max-h-32 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-transform cursor-pointer ${
                    activeBtn === 'ATTACK' ? 'scale-95 bg-red-500/40' : 'bg-red-500/25'
                  } border-red-400 text-white`}
                >
                  <Swords size={26} />
                  <span className="font-display text-sm font-bold">SMASH</span>
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* VOLCANO GOLF 3D CONTROLLER (Curved Power Meter + Drag Ball + Aim Arrows matching Image 4) */}
      {room.phase === 'PLAYING' && room.activeGame === 'pocket-golf' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2 text-center">
            <p className="font-display text-sm font-bold text-white">
              {hud?.promptTitle || 'Volcano Golf 3D'}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || 'Aim with arrows · Pull ball back & release!'}
            </p>
          </div>

          <div
            ref={puttPadRef}
            onPointerDown={(e) => {
              if (hud?.lockedOut) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              puttPointerIdRef.current = e.pointerId;
              setPuttDrag({ dx: 0, dy: 0 });
            }}
            onPointerMove={(e) => {
              if (puttPointerIdRef.current !== e.pointerId || !puttPadRef.current) return;
              const rect = puttPadRef.current.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const maxPull = Math.min(rect.width, rect.height) * 0.42;
              let dx = e.clientX - cx;
              let dy = e.clientY - cy;
              const d = Math.hypot(dx, dy);
              if (d > maxPull) {
                dx = (dx / d) * maxPull;
                dy = (dy / d) * maxPull;
              }
              setPuttDrag({ dx, dy });
            }}
            onPointerUp={(e) => {
              if (puttPointerIdRef.current !== e.pointerId || !puttPadRef.current) return;
              puttPointerIdRef.current = null;
              if (puttDrag) {
                const rect = puttPadRef.current.getBoundingClientRect();
                const maxPull = Math.min(rect.width, rect.height) * 0.42;
                const pullDist = Math.hypot(puttDrag.dx, puttDrag.dy);
                if (pullDist > 14) {
                  const shootAngle = Math.atan2(-puttDrag.dy, -puttDrag.dx);
                  const power = Math.min(1, pullDist / maxPull);
                  triggerHaptic(30);
                  send({
                    type: 'controller:input',
                    input: { kind: 'putt', puttAngle: shootAngle, puttPower: power },
                  });
                }
              }
              setPuttDrag(null);
            }}
            onPointerCancel={() => {
              puttPointerIdRef.current = null;
              setPuttDrag(null);
            }}
            className={`relative flex-1 rounded-2xl border-4 border-emerald-500/60 bg-[#15803D] flex flex-col items-center justify-between p-4 touch-gamepad overflow-hidden ${
              hud?.lockedOut ? 'opacity-50' : ''
            }`}
          >
            {/* Top Curved Red-Green-Red Power Gauge */}
            <svg viewBox="0 0 220 70" className="w-52 h-16 pointer-events-none">
              <path d="M 20 60 A 90 90 0 0 1 200 60" fill="none" stroke="#EF4444" strokeWidth="18" />
              <path d="M 55 32 A 90 90 0 0 1 165 32" fill="none" stroke="#FACC15" strokeWidth="18" />
              <path d="M 85 20 A 90 90 0 0 1 135 20" fill="none" stroke="#22C55E" strokeWidth="18" />
              <polygon points="110,12 104,26 116,26" fill="#3B82F6" />
            </svg>

            <div className="relative flex-1 w-full flex items-center justify-center pointer-events-none">
              <div className="w-28 h-28 rounded-full border-2 border-dashed border-white/40" />
              <div className="absolute w-11 h-11 rounded-full bg-white border-4 border-slate-200 shadow-xl" />
              {puttDrag && Math.hypot(puttDrag.dx, puttDrag.dy) > 10 && (
                <div
                  className="absolute w-11 h-11 rounded-full border-4 border-amber-300 bg-white/80"
                  style={{ transform: `translate3d(${puttDrag.dx}px, ${puttDrag.dy}px, 0)` }}
                />
              )}
            </div>

            {/* Bottom Corner Aim Arrows */}
            <div className="w-full flex items-center justify-between z-10">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!hud?.lockedOut) handleArcadeButton('LEFT');
                }}
                className="w-12 h-12 rounded-xl bg-sky-500 border-2 border-white text-white flex items-center justify-center shadow-lg cursor-pointer"
                aria-label="Aim Left"
              >
                <ChevronLeft size={26} />
              </button>
              <span className="font-mono text-xs font-bold text-white bg-black/45 px-3 py-1 rounded-lg pointer-events-none">
                {puttDrag
                  ? `POWER ${Math.min(100, Math.round((Math.hypot(puttDrag.dx, puttDrag.dy) / 110) * 100))}%`
                  : hud?.lockedOut
                  ? 'WAIT...'
                  : 'PULL BALL TO SHOOT'}
              </span>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!hud?.lockedOut) handleArcadeButton('RIGHT');
                }}
                className="w-12 h-12 rounded-xl bg-sky-500 border-2 border-white text-white flex items-center justify-center shadow-lg cursor-pointer"
                aria-label="Aim Right"
              >
                <ChevronRight size={26} />
              </button>
            </div>
          </div>
        </main>
      )}

      {/* SNAKE CLASH CONTROLLER (4-Way Tactile D-Pad) */}
      {room.phase === 'PLAYING' && room.activeGame === 'snake-clash' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-md w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2 text-center">
            <p className="font-display text-sm font-bold text-white">
              {hud?.promptTitle || 'Snake Clash'}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || 'Steer your cyber trail with the D-Pad'}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="font-display text-xl font-bold text-cyan-400">Trail Crashed!</p>
              <p className="text-xs text-slate-400">Next round starting shortly...</p>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="grid grid-cols-3 grid-rows-3 gap-2.5 w-64 h-64 sm:w-72 sm:h-72">
                <div />
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('UP');
                  }}
                  className={`rounded-2xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'UP'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Up"
                >
                  <ChevronUp size={36} />
                </button>
                <div />

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('LEFT');
                  }}
                  className={`rounded-2xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'LEFT'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Left"
                >
                  <ChevronLeft size={36} />
                </button>
                <div className="rounded-2xl bg-[#0B0F17] border border-white/10 flex items-center justify-center">
                  <div
                    className="w-5 h-5 rounded-full"
                    style={{ backgroundColor: player.color }}
                  />
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('RIGHT');
                  }}
                  className={`rounded-2xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'RIGHT'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Right"
                >
                  <ChevronRight size={36} />
                </button>

                <div />
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('DOWN');
                  }}
                  className={`rounded-2xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'DOWN'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Down"
                >
                  <ChevronDown size={36} />
                </button>
                <div />
              </div>
            </div>
          )}
        </main>
      )}

      {/* NEON REFLEX & BEAT DROP 4-BUTTON ARCADE CONTROLLER */}
      {room.phase === 'PLAYING' && isFourButtonArcade && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <div>
              <p className="font-display text-sm font-bold text-white">
                {hud?.promptTitle || 'Eyes on the Big Screen'}
              </p>
              <p className="text-xs text-slate-400">
                {hud?.promptDetail || 'Tap matching button when prompted'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-base font-bold text-white tabular-nums">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-3">
            {(
              [
                { id: 'A' as const, label: 'A', name: 'Emerald', color: '#10B981', bg: 'rgba(16,185,129,0.22)' },
                { id: 'B' as const, label: 'B', name: 'Coral', color: '#FF5A36', bg: 'rgba(255,90,54,0.22)' },
                { id: 'X' as const, label: 'X', name: 'Amber', color: '#F59E0B', bg: 'rgba(245,158,11,0.22)' },
                { id: 'Y' as const, label: 'Y', name: 'Cobalt', color: '#3B82F6', bg: 'rgba(59,130,246,0.22)' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(hud?.lockedOut)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hud?.lockedOut) handleArcadeButton(btn.id);
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition-transform touch-gamepad cursor-pointer ${
                  activeBtn === btn.id ? 'scale-95' : 'scale-100'
                } ${hud?.lockedOut ? 'opacity-40' : ''}`}
                style={{
                  backgroundColor: btn.bg,
                  borderColor: btn.color,
                }}
              >
                <span
                  className="font-display text-4xl font-extrabold"
                  style={{ color: btn.color }}
                >
                  {btn.label}
                </span>
                <span className="text-xs font-semibold text-slate-200">{btn.name}</span>
              </button>
            ))}
          </div>
        </main>
      )}

      {/* BABEL TOWER 3D CONTROLLER (One-Tap Crane Drop) */}
      {room.phase === 'PLAYING' && room.activeGame === 'babel-tower' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-4 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                {hud?.promptTitle || 'Babel Tower 3D'}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {hud?.promptDetail || 'Tap Drop when the crane aligns with the tower'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-base font-bold text-amber-300 tabular-nums shrink-0">
                {hud.roundScore}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={Boolean(hud?.lockedOut)}
            onPointerDown={(e) => {
              e.preventDefault();
              if (!hud?.lockedOut) handleArcadeButton('DROP');
            }}
            className={`flex-1 rounded-3xl border-4 flex flex-col items-center justify-center gap-3 transition-transform touch-gamepad cursor-pointer ${
              activeBtn === 'DROP' ? 'scale-[0.97]' : ''
            } ${
              hud?.lockedOut
                ? 'bg-[#161B22] border-white/10 text-slate-500 opacity-65'
                : 'bg-amber-500/20 border-amber-400 text-white shadow-lg'
            }`}
          >
            <ArrowDown size={48} className={hud?.lockedOut ? 'text-slate-500' : 'text-amber-300'} />
            <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              {hud?.lockedOut ? 'WAITING TURN...' : 'DROP BLOCK'}
            </span>
            <span className="text-xs font-medium text-slate-300">
              {hud?.lockedOut ? 'Watch the Big Screen crane!' : 'Tap right on center for +180 Perfect'}
            </span>
          </button>
        </main>
      )}

      {/* PINWORLD MAP QUIZ CONTROLLER (Interactive World Map Pin Drop) */}
      {room.phase === 'PLAYING' && room.activeGame === 'map-pin' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-xl w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                {hud?.promptTitle || 'PinWorld Map Quiz'}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {hud?.lockedOut
                  ? 'Pin locked! Check the Big Screen reveal'
                  : hud?.promptDetail || 'Tap anywhere on the map to place your pin'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-base font-bold text-sky-300 tabular-nums shrink-0">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div
            onPointerDown={(e) => {
              if (hud?.lockedOut) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
              const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
              setLocalPin({ x: nx, y: ny });
              triggerHaptic(30);
              send({
                type: 'controller:input',
                input: { kind: 'pin', pinX: nx, pinY: ny },
              });
            }}
            className={`relative flex-1 rounded-2xl border-2 border-sky-400/40 bg-[#071529] overflow-hidden touch-gamepad flex items-center justify-center ${
              hud?.lockedOut ? 'opacity-70' : 'cursor-crosshair'
            }`}
          >
            <svg viewBox="0 0 1000 500" className="w-full h-full" preserveAspectRatio="none">
              <g stroke="rgba(56,189,248,0.14)" strokeWidth="1.5">
                {[100, 200, 300, 400].map((y) => (
                  <line key={y} x1="0" y1={y} x2="1000" y2={y} />
                ))}
                {[125, 250, 375, 500, 625, 750, 875].map((x) => (
                  <line key={x} x1={x} y1="0" x2={x} y2="500" />
                ))}
              </g>
              <g fill="#1D4E5F" stroke="#38BDF8" strokeWidth="2" opacity="0.95">
                <polygon points="105,85 275,75 330,150 285,220 225,245 160,185" />
                <polygon points="270,255 365,270 405,345 350,445 305,410 280,320" />
                <polygon points="460,95 570,85 590,155 515,175 465,155" />
                <polygon points="465,190 580,195 620,275 565,395 505,365 465,260" />
                <polygon points="585,80 875,95 900,205 795,265 685,255 600,195" />
                <polygon points="845,165 872,155 866,195 842,195" />
                <polygon points="790,325 915,320 925,405 835,415 785,375" />
              </g>
            </svg>

            {localPin && (
              <div
                className="absolute -translate-x-1/2 -translate-y-full pointer-events-none"
                style={{ left: `${localPin.x * 100}%`, top: `${localPin.y * 100}%` }}
              >
                <MapPin size={28} color={player.color} fill={player.color} />
              </div>
            )}

            <span className="absolute bottom-2.5 px-3 py-1 rounded-lg bg-[#0B1221]/85 border border-white/10 text-[11px] font-medium text-sky-200 pointer-events-none">
              {hud?.lockedOut ? 'Locked In!' : 'Tap Map to Drop Pin'}
            </span>
          </div>
        </main>
      )}

      {/* BLUFF & LAUGH CONTROLLER (Private Card Hand & Voting) */}
      {room.phase === 'PLAYING' && room.activeGame === 'bluff-cards' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2.5 space-y-1">
            <p className="font-display text-sm font-bold text-pink-300 truncate">
              {hud?.promptTitle || 'Bluff & Laugh'}
            </p>
            <p className="text-xs text-slate-300 line-clamp-2">
              {hud?.promptDetail || 'Pick a card from your hand!'}
            </p>
          </div>

          {hud?.lockedOut ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-2">
              <Sparkles size={28} className="text-pink-400" />
              <p className="font-display text-lg font-bold text-white">Choice Locked!</p>
              <p className="text-xs text-slate-400">
                Waiting for the rest of the couch on the Big Screen...
              </p>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 gap-2.5 overflow-y-auto">
              {(hud?.cardOptions ?? ['Card 1', 'Card 2', 'Card 3', 'Card 4']).map((cardText, idx) => (
                <button
                  key={`${idx}-${cardText}`}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic(28);
                    send({
                      type: 'controller:input',
                      input: { kind: 'card', cardIndex: idx },
                    });
                  }}
                  className="rounded-2xl border-2 border-pink-500/45 bg-pink-500/15 hover:bg-pink-500/25 active:scale-[0.98] px-4 py-3 text-left flex items-center gap-3 transition-transform touch-gamepad cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-lg bg-pink-500 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="font-display text-sm font-semibold text-white">
                    {cardText}
                  </span>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {/* BURNIN' COMBAT 3D CONTROLLER (FIRE 1 / DRIFT / FIRE 2 + LEFT / BRAKE / RIGHT matching Image 1 & 7) */}
      {room.phase === 'PLAYING' && room.activeGame === 'combat-racer' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3.5 gap-3 bg-[#101318]">
          <div className="bg-[#1B2028] border border-white/15 rounded-xl px-4 py-2 flex items-center justify-between">
            <span className="font-display text-sm font-extrabold text-white truncate">
              {hud?.promptTitle || 'Burnin’ Combat 3D'}
            </span>
            <span className="font-mono text-xs font-bold text-sky-300">
              Rockets x{hud?.ammo ?? 20}
            </span>
          </div>

          <div className="flex-1 grid grid-cols-3 grid-rows-2 gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('FIRE1');
              }}
              className={`rounded-2xl border-2 border-lime-400 bg-lime-500/20 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                activeBtn === 'FIRE1' ? 'scale-95 bg-lime-500/40' : ''
              }`}
            >
              <span className="font-display text-base font-black text-lime-300">FIRE 1</span>
              <span className="text-[10px] text-slate-300">Minigun</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.drift = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.drift = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.drift = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-2xl border-2 border-amber-400 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.drift ? 'bg-amber-500/40 text-white' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <span className="font-display text-base font-black">DRIFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('FIRE2');
              }}
              className={`rounded-2xl border-2 border-sky-400 bg-sky-500/20 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                activeBtn === 'FIRE2' ? 'scale-95 bg-sky-500/40' : ''
              }`}
            >
              <span className="font-display text-base font-black text-sky-300">FIRE 2</span>
              <span className="text-[10px] text-slate-300">Rocket</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.left = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.left = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.left = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-2xl border-2 border-white/25 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.left ? 'bg-white/25 text-white' : 'bg-[#1D222B] text-slate-200'
              }`}
            >
              <ChevronLeft size={34} />
              <span className="font-display text-xs font-bold">LEFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.brake = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.brake = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.brake = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-2xl border-2 border-red-500 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.brake ? 'bg-red-500/45 text-white' : 'bg-red-500/20 text-red-300'
              }`}
            >
              <span className="font-display text-base font-black">BRAKE</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.right = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.right = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.right = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-2xl border-2 border-white/25 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.right ? 'bg-white/25 text-white' : 'bg-[#1D222B] text-slate-200'
              }`}
            >
              <ChevronRight size={34} />
              <span className="font-display text-xs font-bold">RIGHT</span>
            </button>
          </div>
        </main>
      )}

      {/* KART BLITZ 3D CONTROLLER (LEFT / USE / RIGHT matching Image 6) */}
      {room.phase === 'PLAYING' && room.activeGame === 'kart-blitz' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 bg-[#0C4A6E]">
          <div className="rounded-xl px-4 py-2 text-center font-display text-base font-black text-white shadow-md" style={{ backgroundColor: player.color }}>
            {player.name} · {hud?.promptTitle || 'Kart Blitz 3D'}
          </div>

          <div className="flex-1 grid grid-cols-3 gap-3 items-stretch">
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.left = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.left = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.left = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-3xl border-4 border-white/80 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.left ? 'bg-sky-400 text-white scale-95' : 'bg-sky-500 text-white'
              }`}
            >
              <ChevronLeft size={40} />
              <span className="font-display text-base font-black">LEFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('USE');
              }}
              className={`rounded-3xl border-4 border-white/80 bg-amber-400 text-slate-900 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                activeBtn === 'USE' ? 'scale-95 bg-amber-300' : ''
              }`}
            >
              <Zap size={32} />
              <span className="font-display text-lg font-black">USE</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                steerStateRef.current.right = true;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerUp={() => {
                steerStateRef.current.right = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              onPointerCancel={() => {
                steerStateRef.current.right = false;
                setRacingUi({ ...steerStateRef.current });
                emitSteerState();
              }}
              className={`rounded-3xl border-4 border-white/80 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.right ? 'bg-sky-400 text-white scale-95' : 'bg-sky-500 text-white'
              }`}
            >
              <ChevronRight size={40} />
              <span className="font-display text-base font-black">RIGHT</span>
            </button>
          </div>
        </main>
      )}

      {/* SKY BRIDGE 3D CONTROLLER (Swipe Horizontal & Vertical + Tap Buttons matching Image 2) */}
      {room.phase === 'PLAYING' && room.activeGame === 'sky-bridge' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2 text-center">
            <p className="font-display text-sm font-bold text-white">
              {hud?.promptTitle || 'Sky Bridge 3D'}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || 'Swipe or Tap Left / Jump / Right'}
            </p>
          </div>

          <div
            ref={stickBaseRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              stickPointerIdRef.current = e.pointerId;
              updateStickFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (stickPointerIdRef.current === e.pointerId) {
                updateStickFromPointer(e.clientX, e.clientY);
              }
            }}
            onPointerUp={(e) => {
              if (stickPointerIdRef.current === e.pointerId) resetStick();
            }}
            onPointerCancel={() => resetStick()}
            className="flex-1 rounded-3xl border-2 border-white/40 flex flex-col items-center justify-center gap-4 touch-gamepad relative overflow-hidden"
            style={{ backgroundColor: `${player.color}CC` }}
          >
            <span className="font-display text-lg font-extrabold text-white">
              Swipe Horizontal to Dodge
            </span>
            <span className="font-display text-sm font-semibold text-white/90">
              Swipe Up to Jump
            </span>
            <div className="flex items-center gap-3 z-10 pt-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  send({ type: 'controller:input', input: { kind: 'analog', dx: -1, dy: 0 } });
                }}
                onPointerUp={() => send({ type: 'controller:input', input: { kind: 'analog', dx: 0, dy: 0 } })}
                className="px-5 py-3 rounded-xl bg-black/35 border border-white/40 font-display text-xs font-bold text-white cursor-pointer"
              >
                ◀ LEFT
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  handleArcadeButton('JUMP');
                }}
                className="px-5 py-3 rounded-xl bg-amber-400 text-slate-900 font-display text-xs font-black cursor-pointer"
              >
                ▲ JUMP
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  send({ type: 'controller:input', input: { kind: 'analog', dx: 1, dy: 0 } });
                }}
                onPointerUp={() => send({ type: 'controller:input', input: { kind: 'analog', dx: 0, dy: 0 } })}
                className="px-5 py-3 rounded-xl bg-black/35 border border-white/40 font-display text-xs font-bold text-white cursor-pointer"
              >
                RIGHT ▶
              </button>
            </div>
          </div>
        </main>
      )}

      {/* CASTLE SIEGE PHYSICS CONTROLLER (Turn-Based Slingshot Aim matching Image 5) */}
      {room.phase === 'PLAYING' && room.activeGame === 'castle-siege' && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-4 py-2.5 text-center">
            <p className="font-display text-sm sm:text-base font-extrabold text-white">
              {hud?.promptTitle || 'Castle Siege Physics'}
            </p>
            <p className="text-xs text-slate-400">
              {hud?.promptDetail || 'Drag slingshot back & release to fire!'}
            </p>
          </div>

          <div
            ref={puttPadRef}
            onPointerDown={(e) => {
              if (hud?.lockedOut) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              puttPointerIdRef.current = e.pointerId;
              setPuttDrag({ dx: 0, dy: 0 });
            }}
            onPointerMove={(e) => {
              if (puttPointerIdRef.current !== e.pointerId || !puttPadRef.current) return;
              const rect = puttPadRef.current.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const maxPull = Math.min(rect.width, rect.height) * 0.42;
              let dx = e.clientX - cx;
              let dy = e.clientY - cy;
              const d = Math.hypot(dx, dy);
              if (d > maxPull) {
                dx = (dx / d) * maxPull;
                dy = (dy / d) * maxPull;
              }
              setPuttDrag({ dx, dy });
            }}
            onPointerUp={(e) => {
              if (puttPointerIdRef.current !== e.pointerId || !puttPadRef.current) return;
              puttPointerIdRef.current = null;
              if (puttDrag) {
                const rect = puttPadRef.current.getBoundingClientRect();
                const maxPull = Math.min(rect.width, rect.height) * 0.42;
                const pullDist = Math.hypot(puttDrag.dx, puttDrag.dy);
                if (pullDist > 14) {
                  const shootAngle = Math.atan2(-puttDrag.dy, -puttDrag.dx);
                  const power = Math.min(1, pullDist / maxPull);
                  triggerHaptic(32);
                  send({
                    type: 'controller:input',
                    input: { kind: 'sling', puttAngle: shootAngle, puttPower: power },
                  });
                }
              }
              setPuttDrag(null);
            }}
            onPointerCancel={() => {
              puttPointerIdRef.current = null;
              setPuttDrag(null);
            }}
            className={`relative flex-1 rounded-3xl border-4 border-white/40 flex items-center justify-center touch-gamepad overflow-hidden ${
              hud?.lockedOut ? 'opacity-55' : ''
            }`}
            style={{ backgroundColor: `${player.color}CC` }}
          >
            <div className="w-36 h-36 rounded-full border-2 border-dashed border-amber-300 pointer-events-none" />
            <div className="absolute w-12 h-12 rounded-full bg-amber-300 border-4 border-white shadow-xl pointer-events-none" />
            {puttDrag && Math.hypot(puttDrag.dx, puttDrag.dy) > 10 && (
              <div
                className="absolute w-12 h-12 rounded-full border-4 border-white bg-slate-900/80 pointer-events-none"
                style={{ transform: `translate3d(${puttDrag.dx}px, ${puttDrag.dy}px, 0)` }}
              />
            )}
            <span className="absolute bottom-4 font-display text-xs font-bold text-white bg-black/45 px-3 py-1 rounded-lg pointer-events-none">
              {hud?.lockedOut ? 'Waiting for opponent...' : 'Pull Back Slingshot & Release'}
            </span>
          </div>
        </main>
      )}

      {/* RACING CONTROLLER (GT Horizon 3D & Turbo Racer) */}
      {room.phase === 'PLAYING' && isRacingPad && (
        <main className="flex-1 touch-gamepad flex flex-col p-4 gap-3">
          <div className="flex items-center justify-between bg-[#161B22] border border-white/10 rounded-xl px-4 py-2">
            <div>
              <p className="font-display text-sm font-bold text-white">
                {hud?.promptTitle || activeGameMeta.title}
              </p>
              <p className="text-[11px] text-slate-400">Steer left/right and fire Nitro</p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGas}
                onChange={(e) => setAutoGas(e.target.checked)}
                className="w-4 h-4 rounded accent-[#FF5A36]"
              />
              <span>Auto-Gas</span>
            </label>
          </div>

          <div className="flex-1 grid grid-cols-2 gap-3">
            <div className="grid grid-cols-2 gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  steerStateRef.current.left = true;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerUp={() => {
                  steerStateRef.current.left = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerCancel={() => {
                  steerStateRef.current.left = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-colors cursor-pointer ${
                  racingUi.left
                    ? 'bg-[#3B82F6]/30 border-[#3B82F6] text-white'
                    : 'bg-[#161B22] border-white/15 text-slate-200'
                }`}
              >
                <ChevronLeft size={32} />
                <span className="font-display text-xs font-bold">LEFT</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  steerStateRef.current.right = true;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerUp={() => {
                  steerStateRef.current.right = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerCancel={() => {
                  steerStateRef.current.right = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad transition-colors cursor-pointer ${
                  racingUi.right
                    ? 'bg-[#3B82F6]/30 border-[#3B82F6] text-white'
                    : 'bg-[#161B22] border-white/15 text-slate-200'
                }`}
              >
                <ChevronRight size={32} />
                <span className="font-display text-xs font-bold">RIGHT</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  triggerHaptic(30);
                  steerStateRef.current.nitro = true;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerUp={() => {
                  steerStateRef.current.nitro = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                onPointerCancel={() => {
                  steerStateRef.current.nitro = false;
                  setRacingUi({ ...steerStateRef.current });
                  emitSteerState();
                }}
                className={`flex-1 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 touch-gamepad cursor-pointer ${
                  racingUi.nitro
                    ? 'bg-[#F59E0B]/35 border-[#F59E0B] text-white'
                    : 'bg-[#1F2630] border-amber-500/40 text-amber-300'
                }`}
              >
                <Flame size={26} />
                <span className="font-display text-sm font-bold">NITRO</span>
                <div className="w-20 h-1.5 rounded-full bg-black/40 overflow-hidden mt-1">
                  <div
                    className="h-full bg-[#F59E0B] transition-all"
                    style={{ width: `${Math.round((hud?.cooldownPct ?? 1) * 100)}%` }}
                  />
                </div>
              </button>

              {!autoGas && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    steerStateRef.current.gas = true;
                    setRacingUi({ ...steerStateRef.current });
                    emitSteerState();
                  }}
                  onPointerUp={() => {
                    steerStateRef.current.gas = false;
                    setRacingUi({ ...steerStateRef.current });
                    emitSteerState();
                  }}
                  onPointerCancel={() => {
                    steerStateRef.current.gas = false;
                    setRacingUi({ ...steerStateRef.current });
                    emitSteerState();
                  }}
                  className={`flex-1 rounded-2xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    racingUi.gas
                      ? 'bg-[#10B981]/35 border-[#10B981] text-white'
                      : 'bg-[#161B22] border-white/15 text-slate-200'
                  }`}
                >
                  <span className="font-display text-base font-bold">GAS PEDAL</span>
                </button>
              )}
            </div>
          </div>
        </main>
      )}

      {/* RESULTS CONTROLLER */}
      {room.phase === 'RESULTS' && (
        <main className="flex-1 p-5 flex flex-col items-center justify-center gap-5 max-w-md w-full mx-auto text-center">
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-400">Match Finished</p>
            <h1 className="font-display text-2xl font-bold text-white">
              {hud?.promptTitle || 'Check the Big Screen!'}
            </h1>
            <p className="text-sm text-slate-400">
              Your match score: <span className="font-mono text-white font-semibold tabular-nums">{player.score} pts</span>
            </p>
          </div>

          {player.isLeader ? (
            <div className="w-full space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(30);
                  send({ type: 'controller:leader_action', action: 'play_again' });
                }}
                className="w-full h-12 rounded-xl bg-[#FF5A36] hover:bg-[#FF6E4E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw size={16} />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(20);
                  send({ type: 'controller:leader_action', action: 'back_lobby' });
                }}
                className="w-full h-11 rounded-xl bg-[#161B22] border border-white/15 text-white font-semibold text-sm cursor-pointer"
              >
                Back to Lobby
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Waiting for Party Leader to start the next match...
            </p>
          )}
        </main>
      )}
    </div>
  );
}
