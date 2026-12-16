import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Crown,
  Delete,
  Edit3,
  Flame,
  Gamepad2,
  LogOut,
  MapPin,
  Monitor,
  Pause,
  Play,
  RefreshCw,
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
import { GameCoverArt } from '../components/GameCoverArt';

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
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarId>(
    () => AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)]
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoJoining, setAutoJoining] = useState(() => !embedded && initialRoomCode.length >= 4);
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});

  const [player, setPlayer] = useState<Player | null>(null);
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [hud, setHud] = useState<ControllerHudUpdate | null>(null);
  const [kicked, setKicked] = useState(false);
  const [hostLost, setHostLost] = useState(false);
  const autoJoinAttemptedRef = useRef(false);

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
          setAutoJoining(false);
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
          setAutoJoining(false);
          setErrorMsg(msg.message);
          triggerHaptic([60, 40, 60]);
          break;
        }
        case 'controller:kicked': {
          setAutoJoining(false);
          setShowPauseMenu(false);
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
      const savedRoom = sessionStorage.getItem(`${storagePrefix}joined_room`);
      const savedPlayerId = sessionStorage.getItem(`${storagePrefix}player_id`);
      const savedName = localStorage.getItem('playcast_name');

      // Reconnect saved session or auto-join directly on QR scan (?room=XXXX)
      if (!embedded && initialRoomCode.length >= 4 && !autoJoinAttemptedRef.current) {
        autoJoinAttemptedRef.current = true;
        const canReuseId = savedRoom === initialRoomCode ? savedPlayerId || undefined : undefined;
        const joinName = savedName || `Player`;
        setAutoJoining(true);
        send({
          type: 'controller:join',
          roomCode: initialRoomCode,
          name: joinName,
          avatar: selectedAvatar,
          playerId: canReuseId,
        });
      } else if (savedRoom && savedPlayerId && savedName && !autoJoinAttemptedRef.current) {
        autoJoinAttemptedRef.current = true;
        send({
          type: 'controller:join',
          roomCode: savedRoom,
          name: savedName,
          playerId: savedPlayerId,
        });
      }
    }
  }, [status, initialRoomCode, embedded, selectedAvatar, send, storagePrefix]);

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

  const updateStickFromPointer = (clientX: number, clientY: number, forceImmediate = false) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(18, rect.width / 2 - 14);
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
    if (forceImmediate || now - lastAnalogEmitRef.current > 12) {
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
    lastAnalogEmitRef.current = 0;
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

  // JOIN / QR AUTO-JOIN SCREEN (AirConsole Mobile Pad Style)
  if (!player || !room) {
    if (autoJoining && !errorMsg) {
      return (
        <div className={`${containerHeightClass} bg-gradient-to-b from-[#131823] to-[#0B0E14] text-white flex flex-col items-center justify-center p-5 text-center gap-4`}>
          <div className="w-14 h-14 rounded-2xl bg-[#FF5A36]/20 border-2 border-[#FF5A36] flex items-center justify-center animate-pulse shadow-xl shadow-[#FF5A36]/20">
            <Gamepad2 size={26} className="text-[#FF5A36]" />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <h1 className="font-display text-lg font-extrabold tracking-tight">
              Connecting Controller...
            </h1>
            <p className="text-xs text-slate-300">
              Pairing with Big Screen Room{' '}
              <span className="font-mono font-bold text-[#FF5A36] tracking-widest">
                {roomCodeInput || initialRoomCode}
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              Keep the Big Screen open on your TV or laptop
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAutoJoining(false)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Enter Room Code Manually
          </button>
        </div>
      );
    }

    const pinChars = roomCodeInput.padEnd(4, ' ').slice(0, 4).split('');

    return (
      <div className={`${containerHeightClass} bg-[#0B0E14] text-[#F0F4F8] flex flex-col`}>
        {!embedded && (
          <header className="border-b border-white/10 bg-[#131822] px-3 h-11 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#FF5A36] flex items-center justify-center text-white shadow">
                <Gamepad2 size={15} />
              </div>
              <span className="font-display text-sm font-extrabold tracking-tight text-white">
                PlayCast Pad
              </span>
            </div>
            <button
              type="button"
              onClick={onSwitchToBigScreen}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 hover:text-white px-2.5 py-1 rounded-lg bg-[#1D2432] border border-white/10 cursor-pointer"
            >
              <Monitor size={13} />
              <span>Big Screen</span>
            </button>
          </header>
        )}

        <main className="flex-1 flex items-center justify-center p-3 overflow-y-auto">
          <div className="w-full max-w-sm bg-[#141A24] border border-white/10 rounded-2xl p-4 space-y-3 shadow-2xl">
            <div className="text-center space-y-0.5">
              <h1 className="font-display text-lg font-extrabold text-white">
                Enter Big Screen Code
              </h1>
              <p className="text-[11px] text-slate-400">
                Type the 4-digit code shown on your TV or laptop
              </p>
            </div>

            {kicked && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200 text-center">
                Disconnected from previous room. Enter room code to rejoin.
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/35 text-xs text-red-200 text-center">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleJoinSubmit} className="space-y-3">
              {/* AirConsole-style 4-digit PIN display */}
              <div className="grid grid-cols-4 gap-2 max-w-[230px] mx-auto">
                {pinChars.map((ch, idx) => (
                  <div
                    key={idx}
                    className={`h-11 rounded-xl border-2 flex items-center justify-center font-mono text-xl font-black tabular-nums ${
                      ch.trim()
                        ? 'bg-[#FF5A36]/15 border-[#FF5A36] text-white'
                        : 'bg-[#0B0E14] border-white/15 text-slate-600'
                    }`}
                  >
                    {ch.trim() || '•'}
                  </div>
                ))}
              </div>

              {/* Quick numeric keypad when not embedded */}
              {!embedded ? (
                <div className="grid grid-cols-3 gap-1.5 max-w-[230px] mx-auto touch-gamepad">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        triggerHaptic(12);
                        setRoomCodeInput((prev) => (prev.length < 5 ? prev + digit : prev));
                      }}
                      className="h-10 rounded-xl bg-[#1D2432] active:bg-[#FF5A36] border border-white/10 font-mono text-lg font-bold text-white cursor-pointer"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setRoomCodeInput('');
                    }}
                    className="h-10 rounded-xl bg-[#131822] border border-white/10 text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    CLEAR
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      triggerHaptic(12);
                      setRoomCodeInput((prev) => (prev.length < 5 ? prev + '0' : prev));
                    }}
                    className="h-10 rounded-xl bg-[#1D2432] active:bg-[#FF5A36] border border-white/10 font-mono text-lg font-bold text-white cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      triggerHaptic(10);
                      setRoomCodeInput((prev) => prev.slice(0, -1));
                    }}
                    className="h-10 rounded-xl bg-[#131822] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                    aria-label="Backspace"
                  >
                    <Delete size={16} />
                  </button>
                </div>
              ) : (
                <input
                  id={`room-code-${embedded ? 'sim' : 'full'}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="4829"
                  className="w-full h-10 px-3 rounded-xl bg-[#0E1117] border border-white/15 focus:border-[#FF5A36] focus:outline-none font-mono text-xl font-bold tracking-[0.22em] text-center text-white tabular-nums"
                />
              )}

              <div className="grid grid-cols-1 gap-2">
                <input
                  id={`player-name-${embedded ? 'sim' : 'full'}`}
                  type="text"
                  maxLength={14}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Nickname (e.g. Alex)"
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-white/15 focus:border-[#FF5A36] focus:outline-none text-xs font-medium text-white text-center"
                />
              </div>

              <button
                type="submit"
                disabled={status !== 'connected' || roomCodeInput.trim().length < 4}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FF5A36] to-[#FF7A36] hover:brightness-110 disabled:opacity-45 text-white font-display font-extrabold text-sm shadow-lg shadow-[#FF5A36]/25 active:scale-[0.98] cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <Gamepad2 size={17} />
                <span>{status === 'connected' ? 'CONNECT CONTROLLER' : 'CONNECTING...'}</span>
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

  const activeGameIdx = GAME_CATALOG.findIndex((g) => g.id === room.activeGame);
  const stepGame = (delta: number) => {
    const nextIdx = (activeGameIdx + delta + GAME_CATALOG.length) % GAME_CATALOG.length;
    triggerHaptic(20);
    send({ type: 'controller:leader_action', action: 'select_game', gameId: GAME_CATALOG[nextIdx].id });
  };

  return (
    <div
      className={`${liveHeightClass} bg-[#0B0E14] text-[#F0F4F8] flex flex-col overflow-hidden relative`}
      style={{ borderTop: `4px solid ${player.color}` }}
    >
      {/* AirConsole Signature Header Bar with || Menu, Player Color Badge & Room Code */}
      <header className="h-10 shrink-0 px-2.5 border-b border-white/10 bg-[#141923] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(15);
              setShowPauseMenu(true);
            }}
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
            aria-label="Controller Menu"
          >
            <Pause size={12} fill="currentColor" />
          </button>

          <div
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${player.color}30`, border: `1.5px solid ${player.color}` }}
          >
            <PlayerAvatar avatar={player.avatar} color={player.color} size={12} />
          </div>

          <span className="font-display font-bold text-xs text-white truncate">
            {player.name}
          </span>
          {player.isLeader && (
            <Crown size={11} className="text-amber-400 shrink-0" aria-label="Party Leader" />
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold text-white tabular-nums"
            style={{ backgroundColor: `${player.color}33`, border: `1px solid ${player.color}88` }}
          >
            #{room.roomCode}
          </span>
        </div>
      </header>

      {/* AirConsole || Pause / Leader Menu Modal */}
      {showPauseMenu && (
        <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-[#161C26] border border-white/15 rounded-2xl p-4 space-y-2.5 shadow-2xl">
            <div className="text-center space-y-0.5">
              <p className="font-display text-base font-extrabold text-white">Controller Menu</p>
              <p className="text-[11px] text-slate-400">
                Room {room.roomCode} · {activeGameMeta.title}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowPauseMenu(false)}
              className="w-full h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
            >
              Resume Controller
            </button>

            {player.isLeader && room.phase !== 'LOBBY' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowPauseMenu(false);
                    send({ type: 'controller:leader_action', action: 'play_again' });
                  }}
                  className="w-full h-10 rounded-xl bg-[#1F2633] border border-white/15 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={13} />
                  <span>Restart Match</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPauseMenu(false);
                    send({ type: 'controller:leader_action', action: 'back_lobby' });
                  }}
                  className="w-full h-10 rounded-xl bg-[#1F2633] border border-white/15 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Gamepad2 size={13} />
                  <span>Change Game (Lobby)</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setShowPauseMenu(false);
                handleLeaveRoom();
              }}
              className="w-full h-9 rounded-xl bg-red-500/20 border border-red-400/35 text-red-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut size={13} />
              <span>Leave Room</span>
            </button>
          </div>
        </div>
      )}

      {hostLost && (
        <div className="bg-amber-500/20 border-b border-amber-400/30 px-3 py-1 text-center text-[11px] text-amber-200">
          Big Screen disconnected — waiting for host...
        </div>
      )}

      {/* AIRCONSOLE LOBBY REMOTE CONTROLLER */}
      {room.phase === 'LOBBY' && (
        <main className="flex-1 overflow-y-auto p-2.5 flex flex-col justify-between gap-2.5 max-w-lg w-full mx-auto">
          <div className="space-y-2.5">
            {/* Player Profile Card (Compact Banner + Quick Rename + Colors & Avatars) */}
            <div
              className="rounded-xl p-2.5 border border-white/15 space-y-2 shadow-lg"
              style={{
                background: `linear-gradient(135deg, ${player.color}38 0%, #161B24 75%)`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-inner"
                    style={{ backgroundColor: player.color }}
                  >
                    <PlayerAvatar avatar={player.avatar} color="#FFFFFF" size={16} />
                  </div>
                  {editingName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const clean = draftName.trim().slice(0, 14);
                        if (clean) {
                          localStorage.setItem('playcast_name', clean);
                          send({ type: 'controller:update_profile', name: clean });
                        }
                        setEditingName(false);
                      }}
                      className="flex items-center gap-1.5 flex-1 min-w-0"
                    >
                      <input
                        type="text"
                        maxLength={14}
                        autoFocus
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="flex-1 min-w-0 h-7 px-2 rounded-md bg-black/50 border border-white/30 text-xs font-semibold text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="w-7 h-7 rounded-md bg-emerald-500 text-slate-950 flex items-center justify-center cursor-pointer"
                        aria-label="Save name"
                      >
                        <Check size={12} />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(player.name);
                        setEditingName(true);
                      }}
                      className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer group"
                    >
                      <span className="font-display text-sm font-extrabold text-white truncate">
                        {player.name}
                      </span>
                      <Edit3 size={12} className="text-white/60 group-hover:text-white shrink-0" />
                    </button>
                  )}
                </div>

                <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-black/35 text-white/90 shrink-0">
                  {player.isLeader ? 'Party Leader' : 'Player'}
                </span>
              </div>

              <div className="grid grid-cols-8 gap-1">
                {PLAYER_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      triggerHaptic(15);
                      send({ type: 'controller:update_profile', color: col });
                    }}
                    className={`h-5 rounded border-2 active:scale-95 cursor-pointer ${
                      player.color === col ? 'border-white scale-105' : 'border-transparent opacity-75'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={`Select color ${col}`}
                  />
                ))}
              </div>

              <div className="grid grid-cols-8 gap-1">
                {AVATAR_IDS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      send({ type: 'controller:update_profile', avatar: av });
                    }}
                    className={`h-6 rounded-md flex items-center justify-center border cursor-pointer ${
                      player.avatar === av
                        ? 'bg-white/20 border-white'
                        : 'bg-black/25 border-white/10 opacity-70'
                    }`}
                    aria-label={`Select avatar ${av}`}
                  >
                    <PlayerAvatar avatar={av} color="#FFFFFF" size={11} />
                  </button>
                ))}
              </div>
            </div>

            {/* AirConsole Selected Game Remote (Prev / Start / Next + Cover Photos for Leader) */}
            {player.isLeader ? (
              <div className="bg-[#141A24] border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    AirConsole Remote ({activeGameIdx + 1}/{GAME_CATALOG.length})
                  </span>
                  <span className="text-[10px] font-semibold text-[#FF5A36]">
                    {activeGameMeta.genre}
                  </span>
                </div>

                {/* Featured Active Game with Cover Photo + Prev/Next */}
                <div className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepGame(-1)}
                    className="w-9 rounded-xl bg-[#1F2634] active:bg-[#FF5A36] border border-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
                    aria-label="Previous Game"
                  >
                    <ChevronLeft size={18} />
                  </button>

                  <div className="flex-1 min-w-0 bg-[#0B0E14] border border-white/15 rounded-xl overflow-hidden shadow-lg">
                    <div className="relative aspect-[16/8.5] w-full overflow-hidden">
                      <GameCoverArt
                        game={activeGameMeta}
                        broken={Boolean(brokenCovers[activeGameMeta.id])}
                        onError={() =>
                          setBrokenCovers((prev) => ({ ...prev, [activeGameMeta.id]: true }))
                        }
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                      {activeGameMeta.is3D && (
                        <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-black/70 border border-white/20 text-[8px] font-extrabold text-amber-300">
                          3D
                        </span>
                      )}
                      <div className="absolute bottom-1 left-2 right-2">
                        <p className="font-display text-xs font-extrabold text-white truncate drop-shadow">
                          {activeGameMeta.title}
                        </p>
                        <p className="text-[9px] text-slate-300 truncate">
                          {activeGameMeta.controllerStyle} · {activeGameMeta.duration}
                        </p>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => stepGame(1)}
                    className="w-9 rounded-xl bg-[#1F2634] active:bg-[#FF5A36] border border-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
                    aria-label="Next Game"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>

                {/* All 25 Games Photo Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {GAME_CATALOG.map((g) => {
                    const active = g.id === room.activeGame;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          send({ type: 'controller:leader_action', action: 'select_game', gameId: g.id });
                        }}
                        className={`rounded-lg border overflow-hidden text-left cursor-pointer ${
                          active
                            ? 'bg-[#FF5A36]/20 border-[#FF5A36] ring-1 ring-[#FF5A36] text-white'
                            : 'bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25'
                        }`}
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#111827]">
                          <GameCoverArt
                            game={g}
                            broken={Boolean(brokenCovers[g.id])}
                            onError={() => setBrokenCovers((prev) => ({ ...prev, [g.id]: true }))}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                          <span className="absolute bottom-0.5 left-1 px-1 py-0.5 rounded bg-black/65 text-[8px] font-bold text-slate-200">
                            {g.genre}
                          </span>
                          {g.is3D && (
                            <span className="absolute top-0.5 right-0.5 px-1 py-0.5 rounded bg-black/70 text-[7px] font-black text-amber-300">
                              3D
                            </span>
                          )}
                        </div>
                        <div className="px-1.5 py-1">
                          <p className="font-display font-bold text-[11px] truncate text-white">
                            {g.title}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="bg-[#161B24] border border-white/10 rounded-xl overflow-hidden shadow-lg">
                <div className="relative aspect-[16/9] w-full overflow-hidden">
                  <GameCoverArt
                    game={activeGameMeta}
                    broken={Boolean(brokenCovers[activeGameMeta.id])}
                    onError={() =>
                      setBrokenCovers((prev) => ({ ...prev, [activeGameMeta.id]: true }))
                    }
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#161B24] via-black/25 to-transparent" />
                  <span className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold uppercase tracking-wider text-slate-200">
                    Selected on Big Screen
                  </span>
                </div>
                <div className="p-2.5 text-center space-y-0.5">
                  <h1 className="font-display text-sm font-extrabold text-white">
                    {activeGameMeta.title}
                  </h1>
                  <p className="text-[11px] text-slate-400">
                    {activeGameMeta.controllerStyle} · {activeGameMeta.duration}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(25);
                send({ type: 'controller:ready', ready: !player.ready });
              }}
              className={`w-full h-9 rounded-xl font-display font-bold text-xs border-2 active:scale-[0.98] cursor-pointer ${
                player.ready
                  ? 'bg-[#10B981]/25 border-[#10B981] text-[#34D399]'
                  : 'bg-[#161B24] border-white/15 text-white'
              }`}
            >
              {player.ready ? 'READY FOR MATCH!' : 'TAP WHEN READY'}
            </button>

            {player.isLeader && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(40);
                  send({ type: 'controller:leader_action', action: 'start_game' });
                }}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FF5A36] to-[#FF7B36] hover:brightness-110 text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-1.5 shadow-lg shadow-[#FF5A36]/25 active:scale-[0.98] cursor-pointer"
              >
                <Play size={15} fill="currentColor" />
                <span>START {activeGameMeta.title.toUpperCase()}</span>
              </button>
            )}
          </div>
        </main>
      )}

      {/* ANALOG STICK + ACTION BUTTON GAMES (Astro Bumper, Sky Strike, Meteor Dodge) */}
      {room.phase === 'PLAYING' && isAnalogPlusAction && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2">
          <div className="text-center py-0.5">
            <p className="font-display text-xs sm:text-sm font-bold text-white">
              {hud?.promptTitle || activeGameMeta.title}
            </p>
            <p className="text-[11px] text-slate-400">
              {hud?.promptDetail || activeGameMeta.controllerStyle}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-5 text-center gap-1.5">
              <p className="font-display text-lg font-bold text-amber-400">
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
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stickPointerIdRef.current = e.pointerId;
                    updateStickFromPointer(e.clientX, e.clientY, true);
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
                  className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#161B22] border-2 border-white/15 flex items-center justify-center touch-gamepad"
                >
                  <div className="w-12 h-12 rounded-full border border-white/10 pointer-events-none" />
                  <div
                    className="absolute w-10 h-10 rounded-full shadow-xl border-2 border-white/40 pointer-events-none"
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
                  className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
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
                    size={22}
                    style={{
                      color: (hud?.cooldownPct ?? 0) > 0.05 ? '#94A3B8' : player.color,
                    }}
                  />
                  <span className="font-display text-xs font-bold text-white">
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
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-1.5 flex items-center justify-between">
            <div>
              <p className="font-display text-xs font-bold text-white">
                {hud?.promptTitle || 'Frost Shred 3D'}
              </p>
              <p className="text-[10px] text-slate-400">
                {hud?.promptDetail || 'Steer left/right · Tap Jump & Trick in mid-air'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-xs font-bold text-sky-300 tabular-nums">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-2 gap-2.5">
            <div className="grid grid-cols-2 gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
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
                className={`rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  racingUi.left
                    ? 'bg-amber-400/35 border-amber-400 text-white'
                    : 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                }`}
              >
                <ChevronLeft size={22} />
                <span className="font-display text-[11px] font-bold">LEFT</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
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
                className={`rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  racingUi.right
                    ? 'bg-sky-500/35 border-sky-400 text-white'
                    : 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                }`}
              >
                <ChevronRight size={22} />
                <span className="font-display text-[11px] font-bold">RIGHT</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleArcadeButton('TRICK');
                }}
                className={`flex-1 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  activeBtn === 'TRICK' ? 'scale-95 bg-purple-500/40' : 'bg-purple-600/25'
                } border-purple-400 text-purple-100`}
              >
                <Sparkles size={18} />
                <span className="font-display text-xs font-bold">TRICK</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleArcadeButton('JUMP');
                }}
                className={`flex-1 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  activeBtn === 'JUMP' ? 'scale-95 bg-pink-500/45' : 'bg-pink-600/25'
                } border-pink-400 text-pink-100`}
              >
                <Rocket size={18} />
                <span className="font-display text-xs font-bold">JUMP</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* COUCH QUIZ CONTROLLER (4 Private Answer Pads A/B/C/D) */}
      {room.phase === 'PLAYING' && room.activeGame === 'couch-quiz' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2.5 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-xs font-bold text-white truncate">
                {hud?.promptTitle || 'Couch Quiz'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {hud?.promptDetail || 'Pick A, B, C, or D privately!'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-sm font-bold text-purple-300 tabular-nums shrink-0">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-1 gap-2">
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
                className={`rounded-xl border-2 px-3 flex items-center gap-3 text-left touch-gamepad cursor-pointer ${
                  activeBtn === btn.id ? 'scale-[0.98]' : ''
                } ${hud?.lockedOut ? 'opacity-45' : ''}`}
                style={{
                  backgroundColor: btn.bg,
                  borderColor: btn.color,
                }}
              >
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center font-display text-base font-extrabold text-white shrink-0"
                  style={{ backgroundColor: btn.color }}
                >
                  {btn.id}
                </span>
                <span className="font-display text-xs sm:text-sm font-semibold text-white line-clamp-2">
                  {hud?.quizOptions?.[idx] || `Option ${btn.id}`}
                </span>
              </button>
            ))}
          </div>
        </main>
      )}

      {/* TOWER BRAWL CONTROLLER (Analog Stick + JUMP & SMASH) */}
      {room.phase === 'PLAYING' && room.activeGame === 'tower-brawl' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2">
          <div className="text-center py-0.5">
            <p className="font-display text-xs sm:text-sm font-bold text-white">
              {hud?.promptTitle || 'Tower Brawl'}
            </p>
            <p className="text-[11px] text-slate-400">
              {hud?.promptDetail || 'Move with Stick · Double-Jump & Smash!'}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-5 text-center gap-1.5">
              <p className="font-display text-lg font-bold text-amber-400">Out of Stocks!</p>
              <p className="text-xs text-slate-400">Watch the Big Screen for the winner!</p>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-2 gap-3 items-center">
              <div className="flex items-center justify-center h-full">
                <div
                  ref={stickBaseRef}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stickPointerIdRef.current = e.pointerId;
                    updateStickFromPointer(e.clientX, e.clientY, true);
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
                  className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#161B22] border-2 border-white/15 flex items-center justify-center touch-gamepad"
                >
                  <div className="w-12 h-12 rounded-full border border-white/10 pointer-events-none" />
                  <div
                    className="absolute w-10 h-10 rounded-full shadow-xl border-2 border-white/40 pointer-events-none"
                    style={{
                      backgroundColor: player.color,
                      transform: `translate3d(${stickKnob.x}px, ${stickKnob.y}px, 0)`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2.5 h-full justify-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('JUMP');
                  }}
                  className={`flex-1 max-h-24 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                    activeBtn === 'JUMP' ? 'scale-95 bg-sky-500/35' : 'bg-sky-500/20'
                  } border-sky-400 text-white`}
                >
                  <Rocket size={18} />
                  <span className="font-display text-xs font-bold">JUMP</span>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('ATTACK');
                  }}
                  className={`flex-1 max-h-24 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                    activeBtn === 'ATTACK' ? 'scale-95 bg-red-500/40' : 'bg-red-500/25'
                  } border-red-400 text-white`}
                >
                  <Swords size={18} />
                  <span className="font-display text-xs font-bold">SMASH</span>
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* VOLCANO GOLF 3D CONTROLLER */}
      {room.phase === 'PLAYING' && room.activeGame === 'pocket-golf' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-1.5 text-center">
            <p className="font-display text-xs font-bold text-white">
              {hud?.promptTitle || 'Volcano Golf 3D'}
            </p>
            <p className="text-[11px] text-slate-400">
              {hud?.promptDetail || 'Aim with arrows · Pull ball back & release!'}
            </p>
          </div>

          <div
            ref={puttPadRef}
            onPointerDown={(e) => {
              e.preventDefault();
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
            className={`relative flex-1 rounded-2xl border-2 border-emerald-500/60 bg-[#15803D] flex flex-col items-center justify-between p-3 touch-gamepad overflow-hidden ${
              hud?.lockedOut ? 'opacity-50' : ''
            }`}
          >
            {/* Top Curved Red-Green-Red Power Gauge */}
            <svg viewBox="0 0 220 70" className="w-40 h-12 pointer-events-none">
              <path d="M 20 60 A 90 90 0 0 1 200 60" fill="none" stroke="#EF4444" strokeWidth="18" />
              <path d="M 55 32 A 90 90 0 0 1 165 32" fill="none" stroke="#FACC15" strokeWidth="18" />
              <path d="M 85 20 A 90 90 0 0 1 135 20" fill="none" stroke="#22C55E" strokeWidth="18" />
              <polygon points="110,12 104,26 116,26" fill="#3B82F6" />
            </svg>

            <div className="relative flex-1 w-full flex items-center justify-center pointer-events-none">
              <div className="w-20 h-20 rounded-full border-2 border-dashed border-white/40" />
              <div className="absolute w-8 h-8 rounded-full bg-white border-2 border-slate-200 shadow-xl" />
              {puttDrag && Math.hypot(puttDrag.dx, puttDrag.dy) > 10 && (
                <div
                  className="absolute w-8 h-8 rounded-full border-2 border-amber-300 bg-white/80"
                  style={{ transform: `translate3d(${puttDrag.dx}px, ${puttDrag.dy}px, 0)` }}
                />
              )}
            </div>

            {/* Bottom Corner Aim Arrows */}
            <div className="w-full flex items-center justify-between z-10">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!hud?.lockedOut) handleArcadeButton('LEFT');
                }}
                className="w-9 h-9 rounded-lg bg-sky-500 border border-white text-white flex items-center justify-center shadow cursor-pointer"
                aria-label="Aim Left"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="font-mono text-[11px] font-bold text-white bg-black/45 px-2.5 py-1 rounded-lg pointer-events-none">
                {puttDrag
                  ? `POWER ${Math.min(100, Math.round((Math.hypot(puttDrag.dx, puttDrag.dy) / 110) * 100))}%`
                  : hud?.lockedOut
                  ? 'WAIT...'
                  : 'PULL BALL TO SHOOT'}
              </span>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!hud?.lockedOut) handleArcadeButton('RIGHT');
                }}
                className="w-9 h-9 rounded-lg bg-sky-500 border border-white text-white flex items-center justify-center shadow cursor-pointer"
                aria-label="Aim Right"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </main>
      )}

      {/* SNAKE CLASH CONTROLLER (4-Way Tactile D-Pad) */}
      {room.phase === 'PLAYING' && room.activeGame === 'snake-clash' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 max-w-md w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-1.5 text-center">
            <p className="font-display text-xs font-bold text-white">
              {hud?.promptTitle || 'Snake Clash'}
            </p>
            <p className="text-[11px] text-slate-400">
              {hud?.promptDetail || 'Steer your cyber trail with the D-Pad'}
            </p>
          </div>

          {hud?.eliminated ? (
            <div className="flex-1 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center justify-center p-5 text-center gap-1.5">
              <p className="font-display text-lg font-bold text-cyan-400">Trail Crashed!</p>
              <p className="text-xs text-slate-400">Next round starting shortly...</p>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="grid grid-cols-3 grid-rows-3 gap-2 w-48 h-48 sm:w-56 sm:h-56">
                <div />
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('UP');
                  }}
                  className={`rounded-xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'UP'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Up"
                >
                  <ChevronUp size={22} />
                </button>
                <div />

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('LEFT');
                  }}
                  className={`rounded-xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'LEFT'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Left"
                >
                  <ChevronLeft size={22} />
                </button>
                <div className="rounded-xl bg-[#0B0F17] border border-white/10 flex items-center justify-center">
                  <div
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: player.color }}
                  />
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('RIGHT');
                  }}
                  className={`rounded-xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'RIGHT'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Right"
                >
                  <ChevronRight size={22} />
                </button>

                <div />
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleArcadeButton('DOWN');
                  }}
                  className={`rounded-xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    activeBtn === 'DOWN'
                      ? 'bg-cyan-500/40 border-cyan-300 text-white scale-95'
                      : 'bg-[#161B22] border-cyan-500/40 text-cyan-200'
                  }`}
                  aria-label="Turn Down"
                >
                  <ChevronDown size={22} />
                </button>
                <div />
              </div>
            </div>
          )}
        </main>
      )}

      {/* NEON REFLEX & BEAT DROP 4-BUTTON ARCADE CONTROLLER */}
      {room.phase === 'PLAYING' && isFourButtonArcade && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2.5 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between">
            <div>
              <p className="font-display text-xs font-bold text-white">
                {hud?.promptTitle || 'Eyes on the Big Screen'}
              </p>
              <p className="text-[11px] text-slate-400">
                {hud?.promptDetail || 'Tap matching button when prompted'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-sm font-bold text-white tabular-nums">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-2.5">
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
                className={`rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  activeBtn === btn.id ? 'scale-95' : 'scale-100'
                } ${hud?.lockedOut ? 'opacity-40' : ''}`}
                style={{
                  backgroundColor: btn.bg,
                  borderColor: btn.color,
                }}
              >
                <span
                  className="font-display text-2xl font-extrabold"
                  style={{ color: btn.color }}
                >
                  {btn.label}
                </span>
                <span className="text-[11px] font-semibold text-slate-200">{btn.name}</span>
              </button>
            ))}
          </div>
        </main>
      )}

      {/* BABEL TOWER 3D CONTROLLER (One-Tap Crane Drop) */}
      {room.phase === 'PLAYING' && room.activeGame === 'babel-tower' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-3 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-xs sm:text-sm font-bold text-white truncate">
                {hud?.promptTitle || 'Babel Tower 3D'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {hud?.promptDetail || 'Tap Drop when the crane aligns with the tower'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-sm font-bold text-amber-300 tabular-nums shrink-0">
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
            className={`flex-1 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 touch-gamepad cursor-pointer ${
              activeBtn === 'DROP' ? 'scale-[0.97]' : ''
            } ${
              hud?.lockedOut
                ? 'bg-[#161B22] border-white/10 text-slate-500 opacity-65'
                : 'bg-amber-500/20 border-amber-400 text-white shadow-lg'
            }`}
          >
            <ArrowDown size={28} className={hud?.lockedOut ? 'text-slate-500' : 'text-amber-300'} />
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight">
              {hud?.lockedOut ? 'WAITING TURN...' : 'DROP BLOCK'}
            </span>
            <span className="text-[11px] font-medium text-slate-300">
              {hud?.lockedOut ? 'Watch the Big Screen crane!' : 'Tap right on center for +180 Perfect'}
            </span>
          </button>
        </main>
      )}

      {/* PINWORLD MAP QUIZ CONTROLLER (Interactive World Map Pin Drop) */}
      {room.phase === 'PLAYING' && room.activeGame === 'map-pin' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 max-w-xl w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-xs sm:text-sm font-bold text-white truncate">
                {hud?.promptTitle || 'PinWorld Map Quiz'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {hud?.lockedOut
                  ? 'Pin locked! Check the Big Screen reveal'
                  : hud?.promptDetail || 'Tap anywhere on the map to place your pin'}
              </p>
            </div>
            {hud?.roundScore !== undefined && (
              <span className="font-mono text-sm font-bold text-sky-300 tabular-nums shrink-0">
                {hud.roundScore}
              </span>
            )}
          </div>

          <div
            onPointerDown={(e) => {
              e.preventDefault();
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
                <MapPin size={20} color={player.color} fill={player.color} />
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

      {/* BURNIN' COMBAT 3D CONTROLLER (FIRE 1 / DRIFT / FIRE 2 + LEFT / BRAKE / RIGHT) */}
      {room.phase === 'PLAYING' && room.activeGame === 'combat-racer' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 bg-[#101318]">
          <div className="bg-[#1B2028] border border-white/15 rounded-xl px-3 py-1.5 flex items-center justify-between">
            <span className="font-display text-xs font-extrabold text-white truncate">
              {hud?.promptTitle || 'Burnin’ Combat 3D'}
            </span>
            <span className="font-mono text-[11px] font-bold text-sky-300">
              Rockets x{hud?.ammo ?? 20}
            </span>
          </div>

          <div className="flex-1 grid grid-cols-3 grid-rows-2 gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('FIRE1');
              }}
              className={`rounded-xl border-2 border-lime-400 bg-lime-500/20 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                activeBtn === 'FIRE1' ? 'scale-95 bg-lime-500/40' : ''
              }`}
            >
              <span className="font-display text-sm font-black text-lime-300">FIRE 1</span>
              <span className="text-[10px] text-slate-300">Minigun</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-xl border-2 border-amber-400 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.drift ? 'bg-amber-500/40 text-white' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <span className="font-display text-sm font-black">DRIFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('FIRE2');
              }}
              className={`rounded-xl border-2 border-sky-400 bg-sky-500/20 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                activeBtn === 'FIRE2' ? 'scale-95 bg-sky-500/40' : ''
              }`}
            >
              <span className="font-display text-sm font-black text-sky-300">FIRE 2</span>
              <span className="text-[10px] text-slate-300">Rocket</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-xl border-2 border-white/25 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.left ? 'bg-white/25 text-white' : 'bg-[#1D222B] text-slate-200'
              }`}
            >
              <ChevronLeft size={22} />
              <span className="font-display text-[11px] font-bold">LEFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-xl border-2 border-red-500 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.brake ? 'bg-red-500/45 text-white' : 'bg-red-500/20 text-red-300'
              }`}
            >
              <span className="font-display text-sm font-black">BRAKE</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-xl border-2 border-white/25 flex flex-col items-center justify-center touch-gamepad cursor-pointer ${
                racingUi.right ? 'bg-white/25 text-white' : 'bg-[#1D222B] text-slate-200'
              }`}
            >
              <ChevronRight size={22} />
              <span className="font-display text-[11px] font-bold">RIGHT</span>
            </button>
          </div>
        </main>
      )}

      {/* KART BLITZ 3D CONTROLLER (LEFT / USE / RIGHT) */}
      {room.phase === 'PLAYING' && room.activeGame === 'kart-blitz' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2.5 bg-[#0C4A6E]">
          <div className="rounded-xl px-3 py-1.5 text-center font-display text-xs sm:text-sm font-black text-white shadow-md" style={{ backgroundColor: player.color }}>
            {player.name} · {hud?.promptTitle || 'Kart Blitz 3D'}
          </div>

          <div className="flex-1 grid grid-cols-3 gap-2.5 items-stretch">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-2xl border-2 border-white/80 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                racingUi.left ? 'bg-sky-400 text-white scale-95' : 'bg-sky-500 text-white'
              }`}
            >
              <ChevronLeft size={24} />
              <span className="font-display text-xs font-black">LEFT</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleArcadeButton('USE');
              }}
              className={`rounded-2xl border-2 border-white/80 bg-amber-400 text-slate-900 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                activeBtn === 'USE' ? 'scale-95 bg-amber-300' : ''
              }`}
            >
              <Zap size={20} />
              <span className="font-display text-xs font-black">USE</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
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
              className={`rounded-2xl border-2 border-white/80 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                racingUi.right ? 'bg-sky-400 text-white scale-95' : 'bg-sky-500 text-white'
              }`}
            >
              <ChevronRight size={24} />
              <span className="font-display text-xs font-black">RIGHT</span>
            </button>
          </div>
        </main>
      )}

      {/* SKY BRIDGE 3D CONTROLLER */}
      {room.phase === 'PLAYING' && room.activeGame === 'sky-bridge' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 max-w-lg w-full mx-auto">
          <div className="bg-[#161B22] border border-white/10 rounded-xl px-3 py-1.5 text-center">
            <p className="font-display text-xs font-bold text-white">
              {hud?.promptTitle || 'Sky Bridge 3D'}
            </p>
            <p className="text-[11px] text-slate-400">
              {hud?.promptDetail || 'Swipe or Tap Left / Jump / Right'}
            </p>
          </div>

          <div
            ref={stickBaseRef}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              stickPointerIdRef.current = e.pointerId;
              updateStickFromPointer(e.clientX, e.clientY, true);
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
            className="flex-1 rounded-2xl border-2 border-white/40 flex flex-col items-center justify-center gap-3 touch-gamepad relative overflow-hidden p-3"
            style={{ backgroundColor: `${player.color}CC` }}
          >
            <span className="font-display text-sm font-extrabold text-white">
              Swipe Horizontal to Dodge
            </span>
            <span className="font-display text-xs font-semibold text-white/90">
              Swipe Up to Jump
            </span>
            <div className="flex items-center gap-2 z-10 pt-1">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  send({ type: 'controller:input', input: { kind: 'analog', dx: -1, dy: 0 } });
                }}
                onPointerUp={() => send({ type: 'controller:input', input: { kind: 'analog', dx: 0, dy: 0 } })}
                className="px-3.5 py-2 rounded-lg bg-black/35 border border-white/40 font-display text-xs font-bold text-white cursor-pointer"
              >
                ◀ LEFT
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleArcadeButton('JUMP');
                }}
                className="px-3.5 py-2 rounded-lg bg-amber-400 text-slate-900 font-display text-xs font-black cursor-pointer"
              >
                ▲ JUMP
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  send({ type: 'controller:input', input: { kind: 'analog', dx: 1, dy: 0 } });
                }}
                onPointerUp={() => send({ type: 'controller:input', input: { kind: 'analog', dx: 0, dy: 0 } })}
                className="px-3.5 py-2 rounded-lg bg-black/35 border border-white/40 font-display text-xs font-bold text-white cursor-pointer"
              >
                RIGHT ▶
              </button>
            </div>
          </div>
        </main>
      )}

      {/* CASTLE SIEGE PHYSICS CONTROLLER */}
      {room.phase === 'PLAYING' && room.activeGame === 'castle-siege' && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2 max-w-lg w-full mx-auto">
          <div
            ref={puttPadRef}
            onPointerDown={(e) => {
              e.preventDefault();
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
            className={`relative flex-1 rounded-2xl border-2 border-white/40 flex flex-col items-center justify-between p-3 touch-gamepad overflow-hidden ${
              hud?.lockedOut ? 'opacity-65' : ''
            }`}
            style={{ backgroundColor: player.color }}
          >
            <div className="text-center z-10 pointer-events-none">
              <p className="font-display text-base font-black uppercase tracking-wide text-white drop-shadow">
                {hud?.lockedOut ? 'WATCH THE SCREEN' : `YOUR TURN ${player.name.toUpperCase()}`}
              </p>
              <p className="text-[11px] font-semibold text-white/85">
                {hud?.promptDetail || 'Drag boulder back & release!'}
              </p>
            </div>

            <div className="relative flex-1 w-full flex items-center justify-center pointer-events-none">
              {/* AirConsole dotted golden trajectory line + boulder */}
              <svg viewBox="0 0 240 160" className="w-44 h-28 opacity-90">
                <line
                  x1="35"
                  y1="115"
                  x2="205"
                  y2="45"
                  stroke="#FACC15"
                  strokeWidth="4"
                  strokeDasharray="7 7"
                  strokeLinecap="round"
                />
                <circle cx="205" cy="45" r="12" fill="#FACC15" stroke="#FFFFFF" strokeWidth="3" />
              </svg>
              <div className="absolute w-10 h-10 rounded-full bg-amber-400 border-2 border-white shadow-xl" />
              {puttDrag && Math.hypot(puttDrag.dx, puttDrag.dy) > 10 && (
                <div
                  className="absolute w-10 h-10 rounded-full border-2 border-white bg-amber-300 shadow-2xl"
                  style={{ transform: `translate3d(${puttDrag.dx}px, ${puttDrag.dy}px, 0)` }}
                />
              )}
            </div>

            {/* Cartoon AirConsole Slingshot Hero Illustration */}
            <svg viewBox="0 0 120 90" className="w-20 h-14 pointer-events-none">
              <line x1="50" y1="68" x2="48" y2="88" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
              <line x1="70" y1="68" x2="72" y2="88" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
              <line x1="36" y1="48" x2="10" y2="30" stroke="#FDE047" strokeWidth="4" strokeLinecap="round" />
              <line x1="84" y1="48" x2="110" y2="30" stroke="#FDE047" strokeWidth="4" strokeLinecap="round" />
              <ellipse cx="60" cy="54" rx="24" ry="20" fill="#1E293B" />
              <path d="M 38 50 A 22 18 0 0 1 82 50 Z" fill="#E2E8F0" opacity="0.22" />
              <circle cx="60" cy="24" r="15" fill="#D97706" />
              <circle cx="53" cy="22" r="6.5" fill="#FFFFFF" />
              <circle cx="67" cy="22" r="6.5" fill="#FFFFFF" />
              <circle cx="54" cy="22" r="2.5" fill="#0F172A" />
              <circle cx="66" cy="22" r="2.5" fill="#0F172A" />
              <path d="M 55 32 Q 60 36 65 32" stroke="#0F172A" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            </svg>
          </div>
        </main>
      )}

      {/* RACING CONTROLLER (GT Horizon 3D & Turbo Racer) */}
      {room.phase === 'PLAYING' && isRacingPad && (
        <main className="flex-1 touch-gamepad flex flex-col p-3 gap-2">
          <div className="flex items-center justify-between bg-[#161B22] border border-white/10 rounded-xl px-3 py-1.5">
            <div>
              <p className="font-display text-xs font-bold text-white">
                {hud?.promptTitle || activeGameMeta.title}
              </p>
              <p className="text-[10px] text-slate-400">Steer left/right and fire Nitro</p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGas}
                onChange={(e) => setAutoGas(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#FF5A36]"
              />
              <span>Auto-Gas</span>
            </label>
          </div>

          <div className="flex-1 grid grid-cols-2 gap-2.5">
            <div className="grid grid-cols-2 gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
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
                className={`rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  racingUi.left
                    ? 'bg-[#3B82F6]/30 border-[#3B82F6] text-white'
                    : 'bg-[#161B22] border-white/15 text-slate-200'
                }`}
              >
                <ChevronLeft size={22} />
                <span className="font-display text-[11px] font-bold">LEFT</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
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
                className={`rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  racingUi.right
                    ? 'bg-[#3B82F6]/30 border-[#3B82F6] text-white'
                    : 'bg-[#161B22] border-white/15 text-slate-200'
                }`}
              >
                <ChevronRight size={22} />
                <span className="font-display text-[11px] font-bold">RIGHT</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 h-full">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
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
                className={`flex-1 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 touch-gamepad cursor-pointer ${
                  racingUi.nitro
                    ? 'bg-[#F59E0B]/35 border-[#F59E0B] text-white'
                    : 'bg-[#1F2630] border-amber-500/40 text-amber-300'
                }`}
              >
                <Flame size={18} />
                <span className="font-display text-xs font-bold">NITRO</span>
                <div className="w-16 h-1 rounded-full bg-black/40 overflow-hidden mt-0.5">
                  <div
                    className="h-full bg-[#F59E0B]"
                    style={{ width: `${Math.round((hud?.cooldownPct ?? 1) * 100)}%` }}
                  />
                </div>
              </button>

              {!autoGas && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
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
                  className={`flex-1 rounded-xl border-2 flex items-center justify-center touch-gamepad cursor-pointer ${
                    racingUi.gas
                      ? 'bg-[#10B981]/35 border-[#10B981] text-white'
                      : 'bg-[#161B22] border-white/15 text-slate-200'
                  }`}
                >
                  <span className="font-display text-sm font-bold">GAS PEDAL</span>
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
