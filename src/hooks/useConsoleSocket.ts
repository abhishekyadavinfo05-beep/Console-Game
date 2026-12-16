import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
import {
  AVATAR_IDS,
  ClientWsMessage,
  GameId,
  PLAYER_PALETTE,
  Player,
  RoomPublicState,
  ScreenPhase,
  ServerWsMessage,
} from '../shared/types';

export type WsStatus = 'connecting' | 'connected' | 'disconnected';
export type TransportMode = 'ws' | 'http' | 'p2p';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

const PEER_PREFIX = 'playcast-room-';
const BC_PREFIX = 'playcast-bc-';

type BcEnvelope =
  | { from: 'controller'; clientId: string; payload: ClientWsMessage | { type: 'controller:disconnect' } }
  | { from: 'host'; to?: string; payload: ServerWsMessage };

interface P2PHostRoom {
  roomCode: string;
  phase: ScreenPhase;
  activeGame: GameId;
  fillBots: boolean;
  players: Map<string, Player>;
  peer: Peer | null;
  bc: BroadcastChannel | null;
  rtcByPlayer: Map<string, DataConnection>;
  playerByPeerId: Map<string, string>;
  bcByPlayer: Map<string, string>;
  playerByBcClient: Map<string, string>;
}

interface P2PControllerSession {
  clientId: string;
  roomCode: string;
  peer: Peer | null;
  conn: DataConnection | null;
  bc: BroadcastChannel | null;
  activeLink: 'bc' | 'rtc' | null;
  joined: boolean;
  kicked: boolean;
  connectTimer: ReturnType<typeof setTimeout> | null;
  rtcFallbackTimer: ReturnType<typeof setTimeout> | null;
}

function randomRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function safeParseMessage<T>(raw: unknown): T | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return null;
}

export function useConsoleSocket(onMessage: (msg: ServerWsMessage) => void) {
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [transport, setTransport] = useState<TransportMode>('ws');

  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsConnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const httpPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unmountedRef = useRef(false);
  const everConnectedWsRef = useRef(false);
  const probingBackendRef = useRef(false);
  const queueRef = useRef<ClientWsMessage[]>([]);

  const sessionRef = useRef<{
    role: 'host' | 'controller' | null;
    roomCode: string | null;
    playerId: string | null;
  }>({ role: null, roomCode: null, playerId: null });

  const transportRef = useRef<TransportMode>('ws');
  transportRef.current = transport;

  const p2pHostRef = useRef<P2PHostRoom | null>(null);
  const p2pControllerRef = useRef<P2PControllerSession | null>(null);

  const stopHttpPolling = useCallback(() => {
    if (httpPollTimerRef.current) {
      clearInterval(httpPollTimerRef.current);
      httpPollTimerRef.current = null;
    }
  }, []);

  const cleanupP2P = useCallback(() => {
    const host = p2pHostRef.current;
    if (host) {
      const bye: ServerWsMessage = { type: 'host:disconnected' };
      const encoded = JSON.stringify(bye);
      host.rtcByPlayer.forEach((conn) => {
        try {
          if (conn.open) conn.send(encoded);
          conn.close();
        } catch {
          // Ignore
        }
      });
      try {
        host.bc?.postMessage({ from: 'host', payload: bye } satisfies BcEnvelope);
        host.bc?.close();
      } catch {
        // Ignore
      }
      try {
        host.peer?.destroy();
      } catch {
        // Ignore
      }
      p2pHostRef.current = null;
    }

    const ctrl = p2pControllerRef.current;
    if (ctrl) {
      if (ctrl.connectTimer) clearTimeout(ctrl.connectTimer);
      if (ctrl.rtcFallbackTimer) clearTimeout(ctrl.rtcFallbackTimer);
      try {
        ctrl.bc?.postMessage({
          from: 'controller',
          clientId: ctrl.clientId,
          payload: { type: 'controller:disconnect' },
        } satisfies BcEnvelope);
        ctrl.bc?.close();
      } catch {
        // Ignore
      }
      try {
        ctrl.conn?.close();
      } catch {
        // Ignore
      }
      try {
        ctrl.peer?.destroy();
      } catch {
        // Ignore
      }
      p2pControllerRef.current = null;
    }
  }, []);

  // ===========================================================================
  // P2P Serverless Engine (WebRTC via PeerJS + BroadcastChannel for local tabs)
  // ===========================================================================

  const toP2PPublicState = (room: P2PHostRoom): RoomPublicState => ({
    roomCode: room.roomCode,
    phase: room.phase,
    activeGame: room.activeGame,
    fillBots: room.fillBots,
    players: Array.from(room.players.values()),
  });

  const pushP2PToPlayer = (room: P2PHostRoom, playerId: string, msg: ServerWsMessage) => {
    const rtc = room.rtcByPlayer.get(playerId);
    if (rtc && rtc.open) {
      try {
        rtc.send(JSON.stringify(msg));
        return;
      } catch {
        // Fallback to BC if available
      }
    }
    const bcClientId = room.bcByPlayer.get(playerId);
    if (bcClientId && room.bc) {
      try {
        room.bc.postMessage({ from: 'host', to: bcClientId, payload: msg } satisfies BcEnvelope);
      } catch {
        // Ignore
      }
    }
  };

  const broadcastP2PRoomState = (room: P2PHostRoom) => {
    const payload: ServerWsMessage = { type: 'room:state', room: toP2PPublicState(room) };
    onMessageRef.current(payload);
    for (const pid of room.players.keys()) {
      pushP2PToPlayer(room, pid, payload);
    }
  };

  const reassignP2PLeaderIfNeeded = (room: P2PHostRoom) => {
    const list = Array.from(room.players.values());
    const connected = list.filter((p) => p.connected);
    if (connected.length === 0) return;
    const hasLeader = connected.some((p) => p.isLeader);
    if (!hasLeader) {
      for (const p of list) p.isLeader = false;
      connected[0].isLeader = true;
    }
  };

  const pickUnusedP2PColor = (room: P2PHostRoom): string => {
    const used = new Set(Array.from(room.players.values()).map((p) => p.color));
    const free = PLAYER_PALETTE.find((c) => !used.has(c));
    return free ?? PLAYER_PALETTE[room.players.size % PLAYER_PALETTE.length];
  };

  const joinP2PController = (
    room: P2PHostRoom,
    nameRaw: string,
    avatarRaw?: string,
    playerIdRaw?: string
  ): { error?: string; player?: Player } => {
    const cleanName = String(nameRaw || '').trim().slice(0, 14) || `Player ${room.players.size + 1}`;
    let player: Player | undefined;

    if (playerIdRaw && room.players.has(playerIdRaw)) {
      player = room.players.get(playerIdRaw)!;
      player.name = cleanName;
      if (avatarRaw && AVATAR_IDS.includes(avatarRaw as (typeof AVATAR_IDS)[number])) {
        player.avatar = avatarRaw as (typeof AVATAR_IDS)[number];
      }
      player.connected = true;
    } else {
      if (room.players.size >= 8) {
        for (const [pid, p] of room.players.entries()) {
          if (!p.connected) {
            room.players.delete(pid);
            room.rtcByPlayer.delete(pid);
            room.bcByPlayer.delete(pid);
            break;
          }
        }
      }
      if (room.players.size >= 8) {
        return { error: 'Room is full (8/8 players).' };
      }
      const playerId = generatePlayerId();
      const avatar =
        avatarRaw && AVATAR_IDS.includes(avatarRaw as (typeof AVATAR_IDS)[number])
          ? (avatarRaw as (typeof AVATAR_IDS)[number])
          : AVATAR_IDS[room.players.size % AVATAR_IDS.length];

      player = {
        id: playerId,
        name: cleanName,
        color: pickUnusedP2PColor(room),
        avatar,
        isLeader: Array.from(room.players.values()).filter((p) => p.connected).length === 0,
        ready: false,
        connected: true,
        score: 0,
      };
      room.players.set(player.id, player);
    }

    reassignP2PLeaderIfNeeded(room);
    return { player };
  };

  const handleP2PHostControllerMsg = (room: P2PHostRoom, playerId: string, msg: ClientWsMessage) => {
    const player = room.players.get(playerId);
    if (!player) return;

    switch (msg.type) {
      case 'controller:ready': {
        player.ready = msg.ready;
        broadcastP2PRoomState(room);
        break;
      }
      case 'controller:update_profile': {
        if (msg.name !== undefined) {
          player.name = String(msg.name).trim().slice(0, 14) || player.name;
        }
        if (msg.avatar && AVATAR_IDS.includes(msg.avatar)) {
          player.avatar = msg.avatar;
        }
        if (msg.color && PLAYER_PALETTE.includes(msg.color as (typeof PLAYER_PALETTE)[number])) {
          player.color = msg.color;
        }
        broadcastP2PRoomState(room);
        break;
      }
      case 'controller:input': {
        onMessageRef.current({
          type: 'host:player_input',
          playerId,
          input: msg.input,
        });
        break;
      }
      case 'controller:leader_action': {
        if (!player.isLeader) return;
        if (msg.action === 'select_game' && msg.gameId) {
          room.activeGame = msg.gameId;
          broadcastP2PRoomState(room);
        }
        onMessageRef.current({
          type: 'host:leader_action',
          action: msg.action,
          gameId: msg.gameId,
        });
        break;
      }
    }
  };

  const handleP2PDisconnectPlayer = (room: P2PHostRoom, playerId: string) => {
    const player = room.players.get(playerId);
    if (!player) return;
    player.connected = false;
    room.rtcByPlayer.delete(playerId);
    room.bcByPlayer.delete(playerId);
    reassignP2PLeaderIfNeeded(room);
    broadcastP2PRoomState(room);
  };

  const attachP2PHostListeners = useCallback((room: P2PHostRoom, attemptsLeft: number) => {
    // 1. BroadcastChannel for instant zero-latency local tabs / Built-In Phone Pad
    try {
      const bc = new BroadcastChannel(`${BC_PREFIX}${room.roomCode}`);
      room.bc = bc;
      bc.onmessage = (event: MessageEvent<BcEnvelope>) => {
        if (unmountedRef.current || p2pHostRef.current !== room) return;
        const env = event.data;
        if (!env || env.from !== 'controller') return;

        if (env.payload.type === 'controller:disconnect') {
          const pid = room.playerByBcClient.get(env.clientId);
          if (pid) {
            room.playerByBcClient.delete(env.clientId);
            handleP2PDisconnectPlayer(room, pid);
          }
          return;
        }

        if (env.payload.type === 'controller:join') {
          const res = joinP2PController(room, env.payload.name, env.payload.avatar, env.payload.playerId);
          if (res.error || !res.player) {
            bc.postMessage({
              from: 'host',
              to: env.clientId,
              payload: { type: 'controller:error', message: res.error || 'Unable to join room.' },
            } satisfies BcEnvelope);
            return;
          }
          room.bcByPlayer.set(res.player.id, env.clientId);
          room.playerByBcClient.set(env.clientId, res.player.id);
          bc.postMessage({
            from: 'host',
            to: env.clientId,
            payload: { type: 'controller:joined', player: res.player, room: toP2PPublicState(room) },
          } satisfies BcEnvelope);
          broadcastP2PRoomState(room);
          return;
        }

        const pid = room.playerByBcClient.get(env.clientId);
        if (pid) {
          handleP2PHostControllerMsg(room, pid, env.payload);
        }
      };
    } catch {
      // BroadcastChannel unavailable in restricted browser context
    }

    // 2. PeerJS WebRTC Host for external QR-scanned smartphones
    try {
      const peer = new Peer(`${PEER_PREFIX}${room.roomCode}`, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      room.peer = peer;

      peer.on('open', () => {
        if (unmountedRef.current || p2pHostRef.current !== room) return;
        sessionRef.current = { role: 'host', roomCode: room.roomCode, playerId: null };
        onMessageRef.current({ type: 'host:created', room: toP2PPublicState(room) });
      });

      peer.on('connection', (conn) => {
        if (unmountedRef.current || p2pHostRef.current !== room) {
          conn.close();
          return;
        }

        conn.on('data', (raw) => {
          if (unmountedRef.current || p2pHostRef.current !== room) return;
          const msg = safeParseMessage<ClientWsMessage>(raw);
          if (!msg) return;

          if (msg.type === 'controller:join') {
            const res = joinP2PController(room, msg.name, msg.avatar, msg.playerId);
            if (res.error || !res.player) {
              conn.send(JSON.stringify({ type: 'controller:error', message: res.error || 'Unable to join room.' }));
              return;
            }
            room.rtcByPlayer.set(res.player.id, conn);
            room.playerByPeerId.set(conn.peer, res.player.id);
            conn.send(
              JSON.stringify({
                type: 'controller:joined',
                player: res.player,
                room: toP2PPublicState(room),
              } satisfies ServerWsMessage)
            );
            broadcastP2PRoomState(room);
            return;
          }

          const pid = room.playerByPeerId.get(conn.peer);
          if (pid) {
            handleP2PHostControllerMsg(room, pid, msg);
          }
        });

        conn.on('close', () => {
          const pid = room.playerByPeerId.get(conn.peer);
          if (pid) {
            room.playerByPeerId.delete(conn.peer);
            handleP2PDisconnectPlayer(room, pid);
          }
        });
      });

      peer.on('error', (err: { type?: string }) => {
        if (unmountedRef.current || p2pHostRef.current !== room) return;
        if (err?.type === 'unavailable-id' && attemptsLeft > 0) {
          try {
            room.bc?.close();
            peer.destroy();
          } catch {
            // Ignore
          }
          room.roomCode = randomRoomCode();
          room.rtcByPlayer.clear();
          room.playerByPeerId.clear();
          room.bcByPlayer.clear();
          room.playerByBcClient.clear();
          attachP2PHostListeners(room, attemptsLeft - 1);
        }
      });
    } catch {
      // PeerJS init failed; local BroadcastChannel still works
    }
  }, []);

  const createOrRecoverP2PHost = useCallback(
    (preferredRoomCode?: string) => {
      if (p2pHostRef.current) {
        onMessageRef.current({ type: 'host:created', room: toP2PPublicState(p2pHostRef.current) });
        return;
      }

      const cleanPreferred = preferredRoomCode?.trim();
      const initialCode = cleanPreferred && /^\d{4,5}$/.test(cleanPreferred) ? cleanPreferred : randomRoomCode();

      const room: P2PHostRoom = {
        roomCode: initialCode,
        phase: 'LOBBY',
        activeGame: 'combat-racer',
        fillBots: true,
        players: new Map(),
        peer: null,
        bc: null,
        rtcByPlayer: new Map(),
        playerByPeerId: new Map(),
        bcByPlayer: new Map(),
        playerByBcClient: new Map(),
      };
      p2pHostRef.current = room;
      sessionRef.current = { role: 'host', roomCode: room.roomCode, playerId: null };

      // Emit immediately so local UI & BroadcastChannel are ready without waiting
      onMessageRef.current({ type: 'host:created', room: toP2PPublicState(room) });
      attachP2PHostListeners(room, 4);
    },
    [attachP2PHostListeners]
  );

  const connectP2PController = useCallback((joinMsg: Extract<ClientWsMessage, { type: 'controller:join' }>) => {
    const cleanCode = String(joinMsg.roomCode || '').trim();
    if (!cleanCode) {
      onMessageRef.current({ type: 'controller:error', message: 'Enter a valid 4-digit room code.' });
      return;
    }

    // Tear down any previous controller session
    const prev = p2pControllerRef.current;
    if (prev) {
      if (prev.connectTimer) clearTimeout(prev.connectTimer);
      if (prev.rtcFallbackTimer) clearTimeout(prev.rtcFallbackTimer);
      try {
        prev.bc?.close();
        prev.conn?.close();
        prev.peer?.destroy();
      } catch {
        // Ignore
      }
    }

    const session: P2PControllerSession = {
      clientId: `ctrl_${Math.random().toString(36).slice(2, 10)}`,
      roomCode: cleanCode,
      peer: null,
      conn: null,
      bc: null,
      activeLink: null,
      joined: false,
      kicked: false,
      connectTimer: null,
      rtcFallbackTimer: null,
    };
    p2pControllerRef.current = session;

    const handleIncomingServerMsg = (msg: ServerWsMessage, source: 'bc' | 'rtc') => {
      if (unmountedRef.current || p2pControllerRef.current !== session) return;
      if (msg.type === 'controller:joined') {
        if (session.joined && session.activeLink && session.activeLink !== source) {
          return;
        }
        session.joined = true;
        session.activeLink = source;
        if (session.connectTimer) {
          clearTimeout(session.connectTimer);
          session.connectTimer = null;
        }
        if (session.rtcFallbackTimer) {
          clearTimeout(session.rtcFallbackTimer);
          session.rtcFallbackTimer = null;
        }
        if (source === 'bc') {
          try {
            session.conn?.close();
            session.peer?.destroy();
          } catch {
            // Ignore
          }
          session.conn = null;
          session.peer = null;
        }
        sessionRef.current = {
          role: 'controller',
          roomCode: msg.room.roomCode,
          playerId: msg.player.id,
        };
      } else if (msg.type === 'controller:kicked') {
        session.kicked = true;
      } else if (msg.type === 'controller:error') {
        if (session.connectTimer) {
          clearTimeout(session.connectTimer);
          session.connectTimer = null;
        }
      }
      onMessageRef.current(msg);
    };

    // 1. Try BroadcastChannel first (Built-In Phone Pad / New Tab Pad)
    try {
      const bc = new BroadcastChannel(`${BC_PREFIX}${cleanCode}`);
      session.bc = bc;
      bc.onmessage = (event: MessageEvent<BcEnvelope>) => {
        const env = event.data;
        if (!env || env.from !== 'host') return;
        if (env.to && env.to !== session.clientId) return;
        handleIncomingServerMsg(env.payload, 'bc');
      };
      bc.postMessage({
        from: 'controller',
        clientId: session.clientId,
        payload: joinMsg,
      } satisfies BcEnvelope);
    } catch {
      // Ignore if BC unavailable
    }

    // 2. If same-browser BC doesn't respond within 160ms, connect over WebRTC PeerJS
    session.rtcFallbackTimer = setTimeout(() => {
      if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
      try {
        const peer = new Peer({
          debug: 0,
          config: { iceServers: ICE_SERVERS },
        });
        session.peer = peer;

        peer.on('open', () => {
          if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
          const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });
          session.conn = conn;

          conn.on('open', () => {
            if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
            session.activeLink = 'rtc';
            conn.send(JSON.stringify(joinMsg));
          });

          conn.on('data', (raw) => {
            const parsed = safeParseMessage<ServerWsMessage>(raw);
            if (parsed) handleIncomingServerMsg(parsed, 'rtc');
          });

          conn.on('close', () => {
            if (
              unmountedRef.current ||
              p2pControllerRef.current !== session ||
              session.activeLink !== 'rtc' ||
              session.kicked
            ) {
              return;
            }
            onMessageRef.current({ type: 'host:disconnected' });
          });
        });

        peer.on('error', (err: { type?: string }) => {
          if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
          if (err?.type === 'peer-unavailable') {
            if (session.connectTimer) {
              clearTimeout(session.connectTimer);
              session.connectTimer = null;
            }
            onMessageRef.current({
              type: 'controller:error',
              message: `Room ${cleanCode} not found. Check the code on the big screen.`,
            });
          }
        });
      } catch {
        onMessageRef.current({
          type: 'controller:error',
          message: 'Unable to initialize phone connection.',
        });
      }
    }, 160);

    // Timeout guard if room is unreachable
    session.connectTimer = setTimeout(() => {
      if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
      onMessageRef.current({
        type: 'controller:error',
        message: `Could not reach Room ${cleanCode}. Keep the Big Screen open and check the code.`,
      });
    }, 10000);
  }, []);

  const sendViaP2P = useCallback(
    (msg: ClientWsMessage) => {
      if (msg.type === 'ping') return;

      if (msg.type === 'host:create') {
        sessionRef.current.role = 'host';
        createOrRecoverP2PHost(msg.preferredRoomCode);
        return;
      }

      if (msg.type === 'controller:join') {
        sessionRef.current.role = 'controller';
        sessionRef.current.roomCode = msg.roomCode;
        connectP2PController(msg);
        return;
      }

      const hostRoom = p2pHostRef.current;
      if (hostRoom && sessionRef.current.role === 'host') {
        switch (msg.type) {
          case 'host:set_game': {
            hostRoom.activeGame = msg.gameId;
            broadcastP2PRoomState(hostRoom);
            break;
          }
          case 'host:set_phase': {
            hostRoom.phase = msg.phase;
            if (msg.phase === 'LOBBY') {
              for (const p of hostRoom.players.values()) p.ready = false;
            }
            broadcastP2PRoomState(hostRoom);
            break;
          }
          case 'host:set_bots': {
            hostRoom.fillBots = msg.fillBots;
            broadcastP2PRoomState(hostRoom);
            break;
          }
          case 'host:update_scores': {
            for (const [pid, scoreVal] of Object.entries(msg.scores)) {
              const p = hostRoom.players.get(pid);
              if (p) p.score = scoreVal;
            }
            broadcastP2PRoomState(hostRoom);
            break;
          }
          case 'host:controller_hud': {
            if (msg.targetPlayerId) {
              pushP2PToPlayer(hostRoom, msg.targetPlayerId, { type: 'controller:hud', hud: msg.hud });
            } else {
              for (const pid of hostRoom.players.keys()) {
                pushP2PToPlayer(hostRoom, pid, { type: 'controller:hud', hud: msg.hud });
              }
            }
            break;
          }
          case 'host:vibrate': {
            pushP2PToPlayer(hostRoom, msg.targetPlayerId, { type: 'controller:vibrate', pattern: msg.pattern });
            break;
          }
          case 'host:kick_player': {
            pushP2PToPlayer(hostRoom, msg.playerId, { type: 'controller:kicked' });
            const rtc = hostRoom.rtcByPlayer.get(msg.playerId);
            if (rtc) {
              hostRoom.playerByPeerId.delete(rtc.peer);
              try {
                rtc.close();
              } catch {
                // Ignore
              }
            }
            const bcId = hostRoom.bcByPlayer.get(msg.playerId);
            if (bcId) hostRoom.playerByBcClient.delete(bcId);
            hostRoom.players.delete(msg.playerId);
            hostRoom.rtcByPlayer.delete(msg.playerId);
            hostRoom.bcByPlayer.delete(msg.playerId);
            reassignP2PLeaderIfNeeded(hostRoom);
            broadcastP2PRoomState(hostRoom);
            break;
          }
        }
        return;
      }

      const ctrl = p2pControllerRef.current;
      if (ctrl && sessionRef.current.role === 'controller') {
        if (ctrl.activeLink === 'bc' && ctrl.bc) {
          ctrl.bc.postMessage({
            from: 'controller',
            clientId: ctrl.clientId,
            payload: msg,
          } satisfies BcEnvelope);
        } else if (ctrl.activeLink === 'rtc' && ctrl.conn && ctrl.conn.open) {
          ctrl.conn.send(JSON.stringify(msg));
        }
      }
    },
    [connectP2PController, createOrRecoverP2PHost]
  );

  // ===========================================================================
  // HTTP Fallback Engine (for Node servers behind WS-blocking proxies)
  // ===========================================================================

  const startHttpPolling = useCallback(() => {
    stopHttpPolling();
    transportRef.current = 'http';
    setTransport('http');
    setStatus('connected');

    httpPollTimerRef.current = setInterval(async () => {
      if (unmountedRef.current) return;
      const sess = sessionRef.current;
      if (!sess.roomCode || !sess.role) return;

      try {
        if (sess.role === 'host') {
          const res = await fetch(`/api/console/host/poll?roomCode=${encodeURIComponent(sess.roomCode)}`);
          if (!res.ok) return;
          const data = (await res.json()) as { messages?: ServerWsMessage[] };
          data.messages?.forEach((m) => onMessageRef.current(m));
        } else if (sess.role === 'controller' && sess.playerId) {
          const res = await fetch(
            `/api/console/controller/poll?roomCode=${encodeURIComponent(sess.roomCode)}&playerId=${encodeURIComponent(sess.playerId)}`
          );
          if (!res.ok) return;
          const data = (await res.json()) as { kicked?: boolean; messages?: ServerWsMessage[] };
          if (data.kicked) {
            onMessageRef.current({ type: 'controller:kicked' });
            return;
          }
          data.messages?.forEach((m) => onMessageRef.current(m));
        }
      } catch {
        // Retry next tick
      }
    }, 120);
  }, [stopHttpPolling]);

  const sendViaHttp = useCallback(
    async (msg: ClientWsMessage) => {
      try {
        if (msg.type === 'host:create') {
          sessionRef.current.role = 'host';
          const res = await fetch('/api/console/host/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preferredRoomCode: msg.preferredRoomCode }),
          });
          if (res.ok) {
            const payload = (await res.json()) as ServerWsMessage;
            if (payload.type === 'host:created') {
              sessionRef.current.roomCode = payload.room.roomCode;
            }
            onMessageRef.current(payload);
            startHttpPolling();
          }
          return;
        }

        if (msg.type === 'controller:join') {
          sessionRef.current.role = 'controller';
          sessionRef.current.roomCode = msg.roomCode;
          const res = await fetch('/api/console/controller/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(msg),
          });
          const payload = (await res.json()) as ServerWsMessage;
          if (payload.type === 'controller:joined') {
            sessionRef.current.playerId = payload.player.id;
            sessionRef.current.roomCode = payload.room.roomCode;
            startHttpPolling();
          }
          onMessageRef.current(payload);
          return;
        }

        const sess = sessionRef.current;
        if (sess.role === 'host' && sess.roomCode) {
          await fetch('/api/console/host/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomCode: sess.roomCode, message: msg }),
          });
        } else if (sess.role === 'controller' && sess.roomCode && sess.playerId) {
          await fetch('/api/console/controller/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomCode: sess.roomCode, playerId: sess.playerId, message: msg }),
          });
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [startHttpPolling]
  );

  const activateP2PMode = useCallback(() => {
    stopHttpPolling();
    transportRef.current = 'p2p';
    setTransport('p2p');
    setStatus('connected');
    while (queueRef.current.length > 0) {
      const queued = queueRef.current.shift()!;
      sendViaP2P(queued);
    }
  }, [sendViaP2P, stopHttpPolling]);

  const fallbackAfterWsFailure = useCallback(async () => {
    if (unmountedRef.current || probingBackendRef.current) return;
    if (transportRef.current === 'http' || transportRef.current === 'p2p') return;
    probingBackendRef.current = true;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1800);
      const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
      clearTimeout(timeout);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { ok?: boolean };
        if (data?.ok) {
          startHttpPolling();
          while (queueRef.current.length > 0) {
            const queued = queueRef.current.shift()!;
            void sendViaHttp(queued);
          }
          return;
        }
      }
    } catch {
      // Static host or unreachable backend -> use Serverless P2P
    } finally {
      probingBackendRef.current = false;
    }

    if (!unmountedRef.current) {
      activateP2PMode();
    }
  }, [activateP2PMode, sendViaHttp, startHttpPolling]);

  // ===========================================================================
  // Primary WebSocket Engine (auto-detects static hosting -> P2P fallback)
  // ===========================================================================

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (transportRef.current === 'p2p' || transportRef.current === 'http') return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setStatus('connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    if (wsConnectTimeoutRef.current) clearTimeout(wsConnectTimeoutRef.current);
    wsConnectTimeoutRef.current = setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        void fallbackAfterWsFailure();
      }
    }, 2200);

    ws.onopen = () => {
      if (wsConnectTimeoutRef.current) {
        clearTimeout(wsConnectTimeoutRef.current);
        wsConnectTimeoutRef.current = null;
      }
      if (unmountedRef.current) {
        ws.close();
        return;
      }
      everConnectedWsRef.current = true;
      stopHttpPolling();
      transportRef.current = 'ws';
      setTransport('ws');
      setStatus('connected');

      while (queueRef.current.length > 0) {
        const queued = queueRef.current.shift()!;
        ws.send(JSON.stringify(queued));
      }
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      pingTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 15000);
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ServerWsMessage;
        if (parsed.type === 'host:created') {
          sessionRef.current = { role: 'host', roomCode: parsed.room.roomCode, playerId: null };
        } else if (parsed.type === 'controller:joined') {
          sessionRef.current = {
            role: 'controller',
            roomCode: parsed.room.roomCode,
            playerId: parsed.player.id,
          };
        }
        onMessageRef.current(parsed);
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      if (wsConnectTimeoutRef.current) {
        clearTimeout(wsConnectTimeoutRef.current);
        wsConnectTimeoutRef.current = null;
      }
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (unmountedRef.current) return;

      if (!everConnectedWsRef.current) {
        void fallbackAfterWsFailure();
        return;
      }

      setStatus('disconnected');
      reconnectTimerRef.current = setTimeout(() => {
        if (transportRef.current === 'ws') {
          connect();
        }
      }, 2500);
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // Ignore
      }
    };
  }, [fallbackAfterWsFailure, stopHttpPolling]);

  useEffect(() => {
    unmountedRef.current = false;
    connect();

    const handleBeforeUnload = () => {
      cleanupP2P();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsConnectTimeoutRef.current) clearTimeout(wsConnectTimeoutRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      stopHttpPolling();
      cleanupP2P();
      wsRef.current?.close();
    };
  }, [cleanupP2P, connect, stopHttpPolling]);

  const send = useCallback(
    (msg: ClientWsMessage) => {
      if (msg.type === 'host:create') {
        sessionRef.current.role = 'host';
      } else if (msg.type === 'controller:join') {
        sessionRef.current.role = 'controller';
        sessionRef.current.roomCode = msg.roomCode;
      }

      const ws = wsRef.current;
      if (transportRef.current === 'p2p') {
        sendViaP2P(msg);
      } else if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      } else if (transportRef.current === 'http') {
        void sendViaHttp(msg);
      } else {
        queueRef.current.push(msg);
      }
    },
    [sendViaHttp, sendViaP2P]
  );

  return { status, transport, send };
}
