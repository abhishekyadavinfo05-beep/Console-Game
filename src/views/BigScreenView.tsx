import {isChallenge} from '../shared/festival';
import {FestivalGame} from '../games/festival/FestivalGame';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  Crown,
  ExternalLink,
  Play,
  RotateCcw,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  GAME_CATALOG,
  GameGenre,
  Player,
  GameId,
  RoomPublicState,
  ServerWsMessage,
} from '../shared/types';
import { useConsoleSocket } from '../hooks/useConsoleSocket';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { GameCoverArt } from '../components/GameCoverArt';
import { sound } from '../utils/sound';
import { AstroBumperGame, GameStanding } from '../games/AstroBumperGame';
import { NeonReflexGame } from '../games/NeonReflexGame';
import { TurboRacerGame } from '../games/TurboRacerGame';
import { SkyStrikeGame } from '../games/SkyStrikeGame';
import { MeteorDodgeGame } from '../games/MeteorDodgeGame';
import { GtHorizonGame } from '../games/GtHorizonGame';
import { GoalRushGame } from '../games/GoalRushGame';
import { LaserMazeGame } from '../games/LaserMazeGame';
import { SmashVolleyGame } from '../games/SmashVolleyGame';
import { FrostShredGame } from '../games/FrostShredGame';
import { CouchQuizGame } from '../games/CouchQuizGame';
import { TowerBrawlGame } from '../games/TowerBrawlGame';
import { PocketGolfGame } from '../games/PocketGolfGame';
import { SnakeClashGame } from '../games/SnakeClashGame';
import { BeatDropGame } from '../games/BeatDropGame';
import { KartBlitzGame } from '../games/KartBlitzGame';
import { BabelTowerGame } from '../games/BabelTowerGame';
import { KitchenRushGame } from '../games/KitchenRushGame';
import { MapPinGame } from '../games/MapPinGame';
import { PuckClashGame } from '../games/PuckClashGame';
import { BluffCardsGame } from '../games/BluffCardsGame';
import { CombatRacerGame } from '../games/CombatRacerGame';
import { SkyBridgeGame } from '../games/SkyBridgeGame';
import { MonsterFactoryGame } from '../games/MonsterFactoryGame';
import { CastleSiegeGame } from '../games/CastleSiegeGame';
import { ControllerView } from './ControllerView';

interface BigScreenViewProps {
  onSwitchToController: (roomCode?: string) => void;
}

export function BigScreenView({ onSwitchToController }: BigScreenViewProps) {
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [standings, setStandings] = useState<GameStanding[]>([]);
  const [matchKey, setMatchKey] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [showSimPad, setShowSimPad] = useState(false);
  const [selectedGenre, setSelectedGenre] = useState<'All' | GameGenre>('All');

  const isAiStudioDevHost =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');
  const [sharedPublished, setSharedPublished] = useState<boolean | null>(null);
  const [qrMode, setQrMode] = useState<'shared' | 'current'>('current');

  const inputsRef = useRef<Record<string, ControllerInputPayload>>({});
  const keyboardPad = useRef<string | undefined>(undefined);
  const playerHud = useRef(new Map<string, ControllerHudUpdate>());
  const lastSoloHud = useRef<ControllerHudUpdate | undefined>(undefined);
  const prevPlayerCountRef = useRef(0);
  const roomRef = useRef<RoomPublicState | null>(null);
  roomRef.current = room;

  const sendRef = useRef<(msg: Parameters<ReturnType<typeof useConsoleSocket>['send']>[0]) => void>(() => {});

  const sharedOrigin = useMemo(() => {
    if (typeof window === 'undefined') return '';
    if (window.location.hostname.startsWith('ais-dev-')) {
      return window.location.origin.replace('://ais-dev-', '://ais-pre-');
    }
    return window.location.origin;
  }, []);

  // Auto-detect whether Shared URL (ais-pre-...) is published and live (vs 404)
  useEffect(() => {
    if (!isAiStudioDevHost) return;
    let active = true;
    fetch(`${sharedOrigin}/api/health`, { mode: 'no-cors' })
      .then(() => {
        // Note: no-cors opaque responses can't read 404 status, so test CORS directly first
      })
      .catch(() => {});

    fetch(`${sharedOrigin}/api/health`)
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setSharedPublished(true);
          setQrMode('shared');
        } else {
          setSharedPublished(false);
          setQrMode('current');
        }
      })
      .catch(() => {
        if (!active) return;
        setSharedPublished(false);
        setQrMode('current');
      });

    return () => {
      active = false;
    };
  }, [isAiStudioDevHost, sharedOrigin]);

  const handleWsMessage = useCallback((msg: ServerWsMessage) => {
    switch (msg.type) {
      case 'host:created':
      case 'room:state': {
        const connectedCount = msg.room.players.filter((p) => p.connected).length;
        if (connectedCount > prevPlayerCountRef.current) {
          sound.playerJoin();
        }
        // Drop held steering and action state when a pad goes offline.
        for (const p of msg.room.players) {
          if (!p.connected) {
            delete inputsRef.current[p.id];
            if (keyboardPad.current === p.id) delete inputsRef.current['local-kb'];
          }
        }
        if (msg.room.phase !== 'PLAYING') {
          lastSoloHud.current = undefined;
          playerHud.current.clear();
        } else {
          for (const p of msg.room.players) {
            if (!p.connected || roomRef.current?.players.some(old=>old.id===p.id && old.connected)) continue;
            const hud = playerHud.current.get(p.id);
            if (hud && hud.activeGame === msg.room.activeGame && !keyboardPad.current)
              sendRef.current({ type: 'host:controller_hud', hud, targetPlayerId:p.id });
          }
        }
        prevPlayerCountRef.current = connectedCount;
        setRoom(msg.room);
        break;
      }
      case 'host:player_input': {
        const playerId = msg.playerId === keyboardPad.current ? 'local-kb' : msg.playerId;
        const existing = inputsRef.current[playerId];
        if (msg.input.kind === 'button' && msg.input.pressed) {
          const btn = msg.input.button;
          if (
            btn === 'BOOST' ||
            btn === 'FIRE' ||
            btn === 'FIRE1' ||
            btn === 'FIRE2' ||
            btn === 'USE' ||
            btn === 'JUMP' ||
            btn === 'TRICK' ||
            btn === 'KICK' ||
            btn === 'ATTACK' ||
            btn === 'DROP' ||
            btn === 'LEFT' ||
            btn === 'RIGHT'
          ) {
            const updated: ControllerInputPayload = {
              ...(existing ?? { kind: 'analog', dx: 0, dy: 0 }),
              ...(btn === 'LEFT' || btn === 'RIGHT'
                ? { kind: 'button', button: btn, pressed: true }
                : {}),
            };
            if (btn === 'BOOST') updated.boostPending = true;
            else if (btn === 'FIRE' || btn === 'FIRE1') updated.firePending = true;
            else if (btn === 'FIRE2') updated.fire2Pending = true;
            else if (btn === 'USE') updated.usePending = true;
            else if (btn === 'JUMP') updated.jumpPending = true;
            else if (btn === 'TRICK') updated.trickPending = true;
            else if (btn === 'KICK') updated.kickPending = true;
            else if (btn === 'ATTACK') updated.attackPending = true;
            else if (btn === 'DROP') updated.dropPending = true;
            else if (btn === 'LEFT') updated.leftPending = true;
            else if (btn === 'RIGHT') updated.rightPending = true;
            inputsRef.current[playerId] = updated;
          } else {
            inputsRef.current[playerId] = msg.input;
          }
        } else if (msg.input.kind === 'analog' || msg.input.kind === 'steer') {
          inputsRef.current[playerId] = {
            ...msg.input,
            boostPending: existing?.boostPending,
            firePending: existing?.firePending,
            fire2Pending: existing?.fire2Pending,
            usePending: existing?.usePending,
            jumpPending: existing?.jumpPending,
            trickPending: existing?.trickPending,
            kickPending: existing?.kickPending,
            attackPending: existing?.attackPending,
            dropPending: existing?.dropPending,
          };
        } else {
          inputsRef.current[playerId] = msg.input;
        }
        break;
      }
      case 'host:leader_action': {
        const current = roomRef.current;
        if (!current) break;
        if (msg.action === 'start_game' || msg.action === 'play_again') {
          sound.unlock();
          inputsRef.current = {};
          setMatchKey((k) => k + 1);
          sendRef.current({ type: 'host:set_phase', phase: 'PLAYING' });
        } else if (msg.action === 'back_lobby') {
          sendRef.current({ type: 'host:set_phase', phase: 'LOBBY' });
        }
        break;
      }
    }
  }, []);

  const { status, transport, send } = useConsoleSocket(handleWsMessage);
  sendRef.current = send;

  useEffect(() => {
    if (status === 'connected') {
      const savedCode = sessionStorage.getItem('playcast_host_room') || undefined;
      send({ type: 'host:create', preferredRoomCode: savedCode });
    }
  }, [status, send]);

  useEffect(() => {
    if (room?.roomCode) {
      sessionStorage.setItem('playcast_host_room', room.roomCode);
    }
  }, [room?.roomCode]);

  const [addresses, setAddresses] = useState<string[]>([]);
  const [network, setNetwork] = useState('');
  const local = ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname);
  useEffect(() => {
    if (!local) return;
    const request = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/pairing', { signal: request.signal, cache: 'no-store' });
        const data = await response.json();
        if (!Array.isArray(data.origins)) return;
        setAddresses(data.origins);
        setNetwork(previous => data.origins.includes(previous) ? previous : data.origins[0] ?? '');
      } catch { /* Static deployments use the shared origin. */ }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { request.abort(); window.removeEventListener('focus', refresh); };
  }, [local]);

  const controllerUrl = useMemo(() => {
    if (!room) return '';
    const base = network || (qrMode === 'shared' ? sharedOrigin : window.location.origin);
    return `${base}/?room=${room.roomCode}`;
  }, [room, qrMode, sharedOrigin, network]);

  const localTabControllerUrl = useMemo(() => {
    if (!room) return '';
    return `${window.location.origin}/?room=${room.roomCode}`;
  }, [room]);

  const activeGameMeta = useMemo(
    () => GAME_CATALOG.find((g) => g.id === (room?.activeGame ?? 'gt-horizon')) ?? GAME_CATALOG[0],
    [room?.activeGame]
  );

  const [fullscreen,setFullscreen] = useState(false);
  useEffect(()=>{
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  const toggleMute = () => {
    const next = !muted;
    sound.muted = next;
    setMuted(next);
    if (!next) sound.unlock();
  };

  const handleCopyUrl = async () => {
    if (!controllerUrl) return;
    try { await navigator.clipboard.writeText(controllerUrl); }
    catch { window.prompt('Copy this controller link', controllerUrl); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSelectGame = (gameId: GameId) => {
    sound.unlock();
    send({ type: 'host:set_game', gameId });
  };

  const handleStartGame = () => {
    sound.unlock();
    inputsRef.current = {};
    setMatchKey((k) => k + 1);
    send({ type: 'host:set_phase', phase: 'PLAYING' });
  };

  const handleBackToLobby = () => {
    send({ type: 'host:set_phase', phase: 'LOBBY' });
    send({
      type: 'host:controller_hud',
      hud: {
        phase: 'LOBBY',
        activeGame: room?.activeGame ?? 'gt-horizon',
      },
    });
  };

  const handleSendHud = useCallback(
    (hud: ControllerHudUpdate, targetPlayerId?: string) => {
      if(!targetPlayerId) playerHud.current.clear();
      else if(targetPlayerId !== 'local-kb') playerHud.current.set(targetPlayerId,hud);
      if (!targetPlayerId || targetPlayerId === 'local-kb') lastSoloHud.current = hud;
      if (targetPlayerId === 'local-kb') {
        targetPlayerId = keyboardPad.current;
        if (!targetPlayerId) return;
      }
      send({ type: 'host:controller_hud', hud, targetPlayerId });
    },
    [send]
  );

  const handleVibrate = useCallback(
    (playerId: string, pattern: number | number[]) => {
      const targetPlayerId = playerId === 'local-kb' ? keyboardPad.current : playerId;
      if (targetPlayerId) send({ type: 'host:vibrate', targetPlayerId, pattern });
    },
    [send]
  );

  const handleGameOver = useCallback(
    (finalStandings: GameStanding[]) => {
      setStandings(finalStandings);
      const scoreMap: Record<string, number> = {};
      for (const s of finalStandings) {
        if (!s.isBot) {
          const id = s.id === 'local-kb' ? keyboardPad.current : s.id;
          if (id) scoreMap[id] = s.points;
        }
      }
      send({ type: 'host:update_scores', scores: scoreMap });
      send({ type: 'host:set_phase', phase: 'RESULTS' });
      send({
        type: 'host:controller_hud',
        hud: {
          phase: 'RESULTS',
          activeGame: roomRef.current?.activeGame ?? 'gt-horizon',
          promptTitle: finalStandings[0] ? `${finalStandings[0].name} Wins!` : 'Match Complete',
        },
      });
    },
    [send]
  );

  // Freeze the active lineup at kickoff. Score/ready broadcasts during play
  // otherwise tear down the game effect and reset its clock.
  const matchPlayers = useMemo<Player[]>(() => {
    if (room?.phase !== 'PLAYING') return [];
    const joined = room.players.filter(player => player.connected);
    return joined.length ? joined : [{
      id: 'local-kb', name: 'Player 1', avatar: 'bolt', color: '#FF5A36',
      ready: true, connected: true, score: 0, isLeader: true,
    }];
  }, [matchKey, room?.phase, room?.activeGame, room?.roomCode]);

  // Opening the built-in pad after a solo kickoff takes over the existing
  // keyboard seat. Replaying the latest prompt also restores turn-based games.
  const soloPad = matchPlayers[0]?.id === 'local-kb' ? room?.players.find(p => p.connected)?.id : undefined;
  useEffect(() => {
    keyboardPad.current = soloPad;
    if (soloPad && lastSoloHud.current) {
      send({ type: 'host:controller_hud', hud: lastSoloHud.current, targetPlayerId: soloPad });
    }
  }, [soloPad, send]);

  useEffect(() => {
    if (room?.phase !== 'PLAYING') return;
    const stopScroll = (e: KeyboardEvent) => {
      if (['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)
        && !(e.target instanceof HTMLInputElement)) e.preventDefault();
    };
    window.addEventListener('keydown', stopScroll);
    return () => window.removeEventListener('keydown', stopScroll);
  }, [room?.phase]);

  useEffect(() => {
    if(room?.phase==='PLAYING') window.scrollTo({ top:0,behavior:'instant' });
  }, [room?.phase]);
  const connectedPlayers = room?.players.filter((p) => p.connected) ?? [];
  const featuredNavGames = GAME_CATALOG.filter(g => ['gt-horizon', 'sky-bridge', 'goal-rush'].includes(g.id));
  const filteredGames = useMemo(
    () =>
      selectedGenre === 'All'
        ? GAME_CATALOG
        : GAME_CATALOG.filter((g) => g.genre === selectedGenre),
    [selectedGenre]
  );

  return (
    <div className="min-h-screen bg-[#0E1117] text-[#F0F4F8] flex flex-col" data-screen-phase={room?.phase}>
      {/* Three-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#0E1117]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={handleBackToLobby}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            PlayCast
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={handleBackToLobby}
              className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
                room?.phase === 'LOBBY'
                  ? 'text-white border-[#FF5A36]'
                  : 'text-slate-400 border-transparent hover:text-white'
              }`}
            >
              Lobby
            </button>
            {featuredNavGames.map((game) => {
              const isSelected = room?.activeGame === game.id;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => {
                    if (room?.phase !== 'LOBBY') handleBackToLobby();
                    handleSelectGame(game.id);
                  }}
                  className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
                    isSelected && room?.phase !== 'LOBBY'
                      ? 'text-white border-[#FF5A36]'
                      : isSelected
                      ? 'text-white border-white/40'
                      : 'text-slate-400 border-transparent hover:text-white'
                  }`}
                >
                  {game.title}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            {document.fullscreenEnabled && <button type="button" onClick={()=>{
              sound.unlock();
              if(document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen().catch(()=>{});
            }} className="hidden sm:block rounded-lg border border-white/20 px-3 py-2 text-xs cursor-pointer">{fullscreen?'Exit fullscreen':'Fullscreen'}</button>}
            {room?.phase === 'PLAYING' ? (
              <button
                type="button"
                onClick={handleBackToLobby}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1F2630] hover:bg-[#2A3340] text-white border border-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                End Match
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchToController(room?.roomCode)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF5A36] hover:bg-[#FF6E4E] text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer"
              >
                <Smartphone size={15} />
                <span>Switch to Phone Pad</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-6 flex flex-col gap-6">
        {!room ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-2">
              <p className="font-display text-2xl font-semibold text-white">
                {status === 'disconnected' ? 'Reconnecting to Console...' : 'Initializing Console Room...'}
              </p>
              <p className="text-sm text-slate-400">Connecting real-time game session</p>
            </div>
          </div>
        ) : (
          <div className={`flex-1 flex flex-col ${showSimPad ? 'xl:flex-row' : ''} gap-6`}>
            <div className="flex-1 min-w-0 flex flex-col">
              {room.phase === 'LOBBY' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch flex-1">
                  {/* Left Column: Phone Pairing & Live Roster */}
                  <section className="lg:col-span-5 bg-[#161B22] border border-white/10 rounded-2xl p-5 flex flex-col gap-5">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h1 className="font-display text-2xl font-bold text-white">
                            Scan to play
                          </h1>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Your phone is the controller. Watch the game here.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400 shrink-0">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              status === 'connected' ? 'bg-[#10B981]' : 'bg-amber-400'
                            }`}
                          />
                          <span>
                            {status === 'connected'
                              ? transport === 'ws'
                                ? 'Live'
                                : transport === 'p2p'
                                  ? 'P2P Live'
                                  : 'Synced'
                              : 'Syncing'}
                          </span>
                        </div>
                      </div>

                      {/* QR + Room Code Pairing Block */}
                      <div className="bg-[#1F2630] border border-white/10 rounded-xl p-4 space-y-3.5">
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          <div className="bg-white p-2.5 rounded-xl shrink-0">
                            <QRCodeSVG
                              value={controllerUrl}
                              size={166}
                              data-join-url={controllerUrl}
                              level="M"
                              bgColor="#FFFFFF"
                              fgColor="#0E1117"
                            />
                          </div>
                          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
                            <p className="text-xs font-medium text-slate-400">Room Code</p>
                            <p className="font-mono text-4xl font-bold tracking-[0.14em] text-white tabular-nums">
                              {room.roomCode}
                            </p>
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={handleCopyUrl}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0E1117] hover:bg-black/60 border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                              >
                                {copied ? <Check size={13} className="text-[#10B981]" /> : <Copy size={13} />}
                                <span>{copied ? 'Copied' : 'Copy Link'}</span>
                              </button>
                              <a
                                href={localTabControllerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0E1117] hover:bg-black/60 border border-white/10 text-xs font-medium text-slate-200 transition-colors"
                              >
                                <ExternalLink size={13} />
                                <span>New Tab Pad</span>
                              </a>
                            </div>
                          </div>
                        </div>

                        <div className="text-xs leading-5 text-slate-300 break-words">
                          {local && !network ? 'Connect this PC to Wi-Fi, then refresh to pair a phone.' :
                           window.location.hostname.endsWith('.preview.chatgpt.site') ? 'Private preview. Sign in on your phone or run PlayCast on your PC for guest access.' :
                           network ? 'Connect each phone to the same Wi-Fi as this PC.' : 'Scan with the camera on each phone.'}
                          <a className="block font-mono text-sky-300 break-all" href={controllerUrl} target="_blank" rel="noopener noreferrer">{controllerUrl}</a>
                          {addresses.length>1 && <label className="block pt-2">PC network
                            <select value={network} className="ml-2 bg-slate-900 p-1 rounded" onChange={e=>setNetwork(e.target.value)}>
                              {addresses.map(a=><option key={a}>{a}</option>)}
                            </select></label>}
                        </div>
                        {isAiStudioDevHost && (
                          <div className="pt-3 border-t border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-amber-300">
                                {sharedPublished
                                  ? 'Published Shared URL Active'
                                  : 'Dev Preview Notice (Publish for External Phones)'}
                              </span>
                              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0E1117] border border-white/10">
                                <button
                                  type="button"
                                  onClick={() => setQrMode('current')}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                                    qrMode === 'current' ? 'bg-[#1F2630] text-white' : 'text-slate-400'
                                  }`}
                                >
                                  Dev URL
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQrMode('shared')}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                                    qrMode === 'shared' ? 'bg-[#1F2630] text-white' : 'text-slate-400'
                                  }`}
                                >
                                  Shared URL
                                </button>
                              </div>
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {sharedPublished
                                ? 'Shared URL is live! External phones can scan this QR directly.'
                                : 'Private preview blocks external phones (402) and Shared URL gives 404 until you Publish in AI Studio. Test right now via Built-In Phone Pad below, or Publish and open the Published URL on your Big Screen.'}
                            </p>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowSimPad((v) => !v)}
                        className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          showSimPad
                            ? 'bg-[#FF5A36]/15 border-[#FF5A36] text-white'
                            : 'bg-[#1F2630] border-white/10 text-slate-200 hover:border-white/25'
                        }`}
                      >
                        <Smartphone size={15} />
                        <span>{showSimPad ? 'Hide Built-In Phone Pad' : 'Open Built-In Phone Pad (Test Side-by-Side)'}</span>
                      </button>

                      {/* Connected Players Roster */}
                      <div>
                        <div className="flex items-baseline justify-between mb-2.5">
                          <h2 className="font-display text-base font-semibold text-white">
                            Connected Controllers
                          </h2>
                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                            {connectedPlayers.length} / 8 Joined
                          </span>
                        </div>

                        {connectedPlayers.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/15 bg-[#0E1117]/50 p-4 text-center space-y-1">
                            <p className="text-sm font-medium text-slate-300">
                              Waiting for phones in room {room.roomCode}
                            </p>
                            <p className="text-xs text-slate-500">
                              Click &ldquo;Open Built-In Phone Pad&rdquo; above or start immediately with Keyboard + AI Bots.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {connectedPlayers.map((player) => (
                              <div
                                key={player.id}
                                className="group flex items-center justify-between px-3 py-2 rounded-xl bg-[#1F2630] border border-white/10"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div
                                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                                    style={{ backgroundColor: `${player.color}22`, border: `1px solid ${player.color}55` }}
                                  >
                                    <PlayerAvatar avatar={player.avatar} color={player.color} size={14} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1">
                                      <span className="text-xs font-semibold text-white truncate">
                                        {player.name}
                                      </span>
                                      {player.isLeader && (
                                        <Crown size={12} className="text-amber-400 shrink-0" aria-label="Party Leader" />
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400">
                                      {player.ready ? 'Ready' : player.isLeader ? 'Party Leader' : 'Connected'}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => send({ type: 'host:kick_player', playerId: player.id })}
                                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-red-400 transition-opacity cursor-pointer"
                                  title={`Remove ${player.name}`}
                                  aria-label={`Remove ${player.name}`}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                      <span>Player 1 controls lobby from phone</span>
                      <button
                        type="button"
                        onClick={toggleMute}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1F2630] hover:bg-[#2A3340] text-slate-200 border border-white/10 transition-colors cursor-pointer"
                      >
                        {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        <span>{muted ? 'Muted' : 'Sound On'}</span>
                      </button>
                    </div>
                  </section>

                  {/* Right Column: Featured Cartridge & 9-Game Shelf */}
                  <section className="lg:col-span-7 bg-[#161B22] border border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-white/10 bg-[#0E1117]">
                        <GameCoverArt
                          game={activeGameMeta}
                          broken={Boolean(brokenImages[activeGameMeta.id])}
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [activeGameMeta.id]: true }))
                          }
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0E1117] via-[#0E1117]/45 to-transparent" />
                        <div className="absolute bottom-0 left-0 right-0 p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                          <div className="space-y-1 max-w-lg">
                            <div className="text-xs font-medium text-slate-300 flex flex-wrap items-center gap-2">
                              {activeGameMeta.is3D && (
                                <>
                                  <span className="text-sky-300 font-semibold">Real 3D</span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span>{activeGameMeta.subtitle}</span>
                              <span aria-hidden="true">·</span>
                              <span>{activeGameMeta.playersRange}</span>
                              <span aria-hidden="true">·</span>
                              <span>{activeGameMeta.duration}</span>
                            </div>
                            <h2 className="font-display text-3xl font-bold text-white leading-tight">
                              {activeGameMeta.title}
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                              {activeGameMeta.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={handleStartGame}
                            className="px-6 py-3.5 rounded-xl bg-[#FF5A36] hover:bg-[#FF6E4E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Play size={16} fill="currentColor" />
                            <span>Start Match</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 px-1">
                        <div className="text-xs text-slate-400">
                          Phone Layout: <span className="text-slate-200 font-medium">{activeGameMeta.controllerStyle}</span>
                        </div>

                        <label className="inline-flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={room.fillBots}
                            onChange={(e) => send({ type: 'host:set_bots', fillBots: e.target.checked })}
                            className="w-4 h-4 rounded accent-[#FF5A36] cursor-pointer"
                          />
                          <span>Fill open slots with AI bots</span>
                        </label>
                      </div>
                    </div>

                    {/* Library with genre tabs */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <h3 className="font-display text-sm font-semibold text-slate-300">
                            Arcade Library
                          </h3>
                          <span className="text-xs text-slate-500">· {GAME_CATALOG.length} Games</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {(['All', 'Racing', 'Action', 'Sports', 'Party', 'Quiz'] as const).map((genre) => (
                            <button
                              key={genre}
                              type="button"
                              onClick={() => setSelectedGenre(genre)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                selectedGenre === genre
                                  ? 'bg-[#FF5A36] text-white'
                                  : 'bg-[#12161C] text-slate-400 hover:text-white border border-white/10'
                              }`}
                            >
                              {genre}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
                        {filteredGames.map((game) => {
                          const selected = game.id === room.activeGame;
                          return (
                            <button
                              key={game.id}
                              type="button"
                              data-game={game.id}
                              onClick={() => handleSelectGame(game.id)}
                              className={`text-left rounded-xl overflow-hidden border transition-all cursor-pointer ${
                                selected
                                  ? 'border-[#FF5A36] bg-[#1F2630]'
                                  : 'border-white/10 bg-[#12161C] hover:border-white/25'
                              }`}
                            >
                              <div className="aspect-[16/9] w-full bg-[#0E1117] overflow-hidden">
                                <GameCoverArt
                                  game={game}
                                  broken={Boolean(brokenImages[game.id])}
                                  onError={() =>
                                    setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                                  }
                                />
                              </div>
                              <div className="p-2.5">
                                <p className="font-display text-xs font-bold text-white truncate">
                                  {game.title}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                  {game.subtitle}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                </div>
              ) : room.phase === 'PLAYING' ? (
                <div className="console-match flex-1 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 text-sm">
                      <h1 className="font-display text-xl font-bold text-white">
                        {activeGameMeta.title}
                      </h1>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        Room {room.roomCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSimPad((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161B22] hover:bg-[#1F2630] text-xs font-medium text-slate-200 border border-white/10 transition-colors cursor-pointer"
                      >
                        <Smartphone size={14} />
                        <span>{showSimPad ? 'Hide Pad' : 'Phone Pad'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleMute}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161B22] hover:bg-[#1F2630] text-xs font-medium text-slate-200 border border-white/10 transition-colors cursor-pointer"
                      >
                        {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        <span>{muted ? 'Muted' : 'Sound On'}</span>
                      </button>
                    </div>
                  </div>

                  {isChallenge(room.activeGame) && (
                    <FestivalGame id={room.activeGame}
                      key={`festival-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'frost-shred' && (
                    <FrostShredGame
                      key={`frost-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'couch-quiz' && (
                    <CouchQuizGame
                      key={`quiz-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'tower-brawl' && (
                    <TowerBrawlGame
                      key={`brawl-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'pocket-golf' && (
                    <PocketGolfGame
                      key={`golf-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'snake-clash' && (
                    <SnakeClashGame
                      key={`snake-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'beat-drop' && (
                    <BeatDropGame
                      key={`beat-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'gt-horizon' && (
                    <GtHorizonGame
                      key={`gt-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'astro-bumper' && (
                    <AstroBumperGame
                      key={`astro-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'sky-strike' && (
                    <SkyStrikeGame
                      key={`sky-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'goal-rush' && (
                    <GoalRushGame
                      key={`goal-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'meteor-dodge' && (
                    <MeteorDodgeGame
                      key={`meteor-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'laser-maze' && (
                    <LaserMazeGame
                      key={`laser-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'smash-volley' && (
                    <SmashVolleyGame
                      key={`volley-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'neon-reflex' && (
                    <NeonReflexGame
                      key={`reflex-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'turbo-racer' && (
                    <TurboRacerGame
                      key={`racer-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'kart-blitz' && (
                    <KartBlitzGame
                      key={`kart-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'babel-tower' && (
                    <BabelTowerGame
                      key={`babel-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'kitchen-rush' && (
                    <KitchenRushGame
                      key={`kitchen-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'map-pin' && (
                    <MapPinGame
                      key={`mappin-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'puck-clash' && (
                    <PuckClashGame
                      key={`puck-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'bluff-cards' && (
                    <BluffCardsGame
                      key={`bluff-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'combat-racer' && (
                    <CombatRacerGame
                      key={`combat-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'sky-bridge' && (
                    <SkyBridgeGame
                      key={`skybridge-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'monster-factory' && (
                    <MonsterFactoryGame
                      key={`monster-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                  {room.activeGame === 'castle-siege' && (
                    <CastleSiegeGame
                      key={`siege-${matchKey}`}
                      players={matchPlayers}
                      fillBots={room.fillBots}
                      inputsRef={inputsRef}
                      onSendHud={handleSendHud}
                      onVibrate={handleVibrate}
                      onGameOver={handleGameOver}
                    />
                  )}
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center">
                  <div className="w-full max-w-2xl bg-[#161B22] border border-white/10 rounded-2xl p-8 space-y-6">
                    <div className="text-center space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mx-auto text-amber-400">
                        <Trophy size={24} />
                      </div>
                      <p className="text-xs font-medium text-slate-400">
                        {activeGameMeta.title} · Final Results
                      </p>
                      <h1 className="font-display text-3xl md:text-4xl font-bold text-white">
                        {standings[0] ? `${standings[0].name} Wins` : 'Match Complete'}
                      </h1>
                    </div>

                    <div className="divide-y divide-white/10 border border-white/10 rounded-xl bg-[#0E1117]/60 overflow-hidden">
                      {standings.map((row, idx) => (
                        <div
                          key={row.id}
                          className="flex items-center justify-between px-5 py-3.5"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="font-mono text-sm font-bold text-slate-400 w-6 tabular-nums">
                              #{idx + 1}
                            </span>
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="font-semibold text-white truncate">{row.name}</span>
                          </div>
                          <div className="text-right shrink-0 ml-4">
                            <span className="font-mono text-base font-bold text-white tabular-nums">
                              {row.points} pts
                            </span>
                            <p className="text-xs text-slate-400">{row.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleStartGame}
                        className="px-6 py-3 rounded-xl bg-[#FF5A36] hover:bg-[#FF6E4E] text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <RotateCcw size={16} />
                        <span>Play Again</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleBackToLobby}
                        className="px-6 py-3 rounded-xl bg-[#1F2630] hover:bg-[#2A3340] text-white font-semibold text-sm border border-white/10 transition-colors cursor-pointer"
                      >
                        Change Game
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {showSimPad && (
              <aside className="w-full xl:w-[390px] shrink-0 rounded-2xl border-2 border-white/15 bg-[#0B0E14] overflow-hidden flex flex-col h-[560px] xl:h-auto">
                <div className="px-4 py-2.5 bg-[#161B22] border-b border-white/10 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Virtual Phone Controller
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSimPad(false)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close virtual phone"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <ControllerView
                    embedded
                    initialRoomCode={room.roomCode}
                    onSwitchToBigScreen={() => setShowSimPad(false)}
                  />
                </div>
              </aside>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
