import { useCallback, useEffect, useRef, useState } from 'react';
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
import { MqttWsRelay, getOriginNamespace } from './mqttRelay';

export type WsStatus = 'connecting' | 'connected' | 'disconnected';
export type TransportMode = 'ws' | 'http' | 'p2p';

const BC_PREFIX = 'playcast-bc-';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

type RtcSignalMsg =
  | { __rtc: 'offer'; sdp: RTCSessionDescriptionInit }
  | { __rtc: 'answer'; sdp: RTCSessionDescriptionInit }
  | { __rtc: 'ice'; candidate: RTCIceCandidateInit };

type BcEnvelope =
  | { from: 'controller'; clientId: string; payload: ClientWsMessage | { type: 'controller:disconnect' } }
  | { from: 'host'; to?: string; payload: ServerWsMessage };

interface RelayEnvelope {
  clientId: string;
  payload: ClientWsMessage | { type: 'controller:disconnect' } | RtcSignalMsg;
}

interface HostRtcPeer {
  pc: RTCPeerConnection;
  reliable: RTCDataChannel | null;
  fast: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  remoteSet: boolean;
}

interface CtrlRtcPeer {
  pc: RTCPeerConnection;
  reliable: RTCDataChannel | null;
  fast: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  remoteSet: boolean;
}

interface P2PHostRoom {
  roomCode: string;
  phase: ScreenPhase;
  activeGame: GameId;
  fillBots: boolean;
  players: Map<string, Player>;
  bc: BroadcastChannel | null;
  relay: MqttWsRelay | null;
  bcByPlayer: Map<string, string>;
  playerByBcClient: Map<string, string>;
  relayByPlayer: Map<string, string>;
  playerByRelayClient: Map<string, string>;
  rtcByClient: Map<string, HostRtcPeer>;
}

interface P2PControllerSession {
  clientId: string;
  roomCode: string;
  bc: BroadcastChannel | null;
  relay: MqttWsRelay | null;
  rtc: CtrlRtcPeer | null;
  activeLink: 'bc' | 'relay' | null;
  joined: boolean;
  kicked: boolean;
  connectTimer: ReturnType<typeof setTimeout> | null;
  relayFallbackTimer: ReturnType<typeof setTimeout> | null;
  retryJoinTimer1: ReturnType<typeof setTimeout> | null;
  retryJoinTimer2: ReturnType<typeof setTimeout> | null;
}

function randomRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function safeParseJson<T>(raw: unknown): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function isRtcSignal(val: unknown): val is RtcSignalMsg {
  return Boolean(val && typeof val === 'object' && '__rtc' in (val as Record<string, unknown>));
}

function getRelayTopics(roomCode: string) {
  const ns = getOriginNamespace();
  const base = `playcast/v2/${ns}/${roomCode}`;
  return {
    toHost: `${base}/tohost`,
    state: `${base}/state`,
    ctrl: (clientId: string) => `${base}/ctrl/${clientId}`,
  };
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
      const topics = getRelayTopics(host.roomCode);
      host.rtcByClient.forEach((peer) => {
        try {
          peer.reliable?.close();
          peer.fast?.close();
          peer.pc.close();
        } catch {
          // Ignore
        }
      });
      host.rtcByClient.clear();
      try {
        host.relay?.publish(topics.state, bye);
        host.relay?.destroy();
      } catch {
        // Ignore
      }
      try {
        host.bc?.postMessage({ from: 'host', payload: bye } satisfies BcEnvelope);
        host.bc?.close();
      } catch {
        // Ignore
      }
      p2pHostRef.current = null;
    }

    const ctrl = p2pControllerRef.current;
    if (ctrl) {
      if (ctrl.connectTimer) clearTimeout(ctrl.connectTimer);
      if (ctrl.relayFallbackTimer) clearTimeout(ctrl.relayFallbackTimer);
      if (ctrl.retryJoinTimer1) clearTimeout(ctrl.retryJoinTimer1);
      if (ctrl.retryJoinTimer2) clearTimeout(ctrl.retryJoinTimer2);
      const topics = getRelayTopics(ctrl.roomCode);
      try {
        ctrl.rtc?.reliable?.close();
        ctrl.rtc?.fast?.close();
        ctrl.rtc?.pc.close();
      } catch {
        // Ignore
      }
      try {
        if (ctrl.activeLink === 'relay' && ctrl.relay?.isReady()) {
          ctrl.relay.publish(topics.toHost, {
            clientId: ctrl.clientId,
            payload: { type: 'controller:disconnect' },
          } satisfies RelayEnvelope);
        }
        ctrl.relay?.destroy();
      } catch {
        // Ignore
      }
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
      p2pControllerRef.current = null;
    }
  }, []);

  // ===========================================================================
  // Serverless Engine (BroadcastChannel + Direct WebRTC DataChannel + WSS Relay)
  // ===========================================================================

  const toP2PPublicState = (room: P2PHostRoom): RoomPublicState => ({
    roomCode: room.roomCode,
    phase: room.phase,
    activeGame: room.activeGame,
    fillBots: room.fillBots,
    players: Array.from(room.players.values()),
  });

  const pushP2PToPlayer = (room: P2PHostRoom, playerId: string, msg: ServerWsMessage) => {
    const bcClientId = room.bcByPlayer.get(playerId);
    if (bcClientId && room.bc) {
      try {
        room.bc.postMessage({ from: 'host', to: bcClientId, payload: msg } satisfies BcEnvelope);
        return;
      } catch {
        // Ignore
      }
    }
    const relayClientId = room.relayByPlayer.get(playerId);
    if (relayClientId) {
      const rtcPeer = room.rtcByClient.get(relayClientId);
      if (rtcPeer?.reliable && rtcPeer.reliable.readyState === 'open') {
        try {
          rtcPeer.reliable.send(JSON.stringify(msg));
          return;
        } catch {
          // Fall back to relay
        }
      }
      if (room.relay) {
        const topics = getRelayTopics(room.roomCode);
        room.relay.publish(topics.ctrl(relayClientId), msg);
      }
    }
  };

  const broadcastP2PRoomState = (room: P2PHostRoom) => {
    const payload: ServerWsMessage = { type: 'room:state', room: toP2PPublicState(room) };
    onMessageRef.current(payload);
    if (room.bc && room.bcByPlayer.size > 0) {
      try {
        room.bc.postMessage({ from: 'host', payload } satisfies BcEnvelope);
      } catch {
        // Ignore
      }
    }
    if (room.relayByPlayer.size > 0) {
      const encoded = JSON.stringify(payload);
      let anyMissingRtc = false;
      for (const clientId of room.relayByPlayer.values()) {
        const dc = room.rtcByClient.get(clientId)?.reliable;
        if (dc && dc.readyState === 'open') {
          try {
            dc.send(encoded);
          } catch {
            anyMissingRtc = true;
          }
        } else {
          anyMissingRtc = true;
        }
      }
      if (anyMissingRtc && room.relay) {
        const topics = getRelayTopics(room.roomCode);
        room.relay.publish(topics.state, encoded);
      }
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
            room.bcByPlayer.delete(pid);
            room.relayByPlayer.delete(pid);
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
    room.bcByPlayer.delete(playerId);
    room.relayByPlayer.delete(playerId);
    reassignP2PLeaderIfNeeded(room);
    broadcastP2PRoomState(room);
  };

  const startHostWebRtcForClient = (room: P2PHostRoom, clientId: string) => {
    if (typeof RTCPeerConnection === 'undefined') return;

    const existing = room.rtcByClient.get(clientId);
    if (existing) {
      try {
        existing.reliable?.close();
        existing.fast?.close();
        existing.pc.close();
      } catch {
        // Ignore
      }
      room.rtcByClient.delete(clientId);
    }

    const topics = getRelayTopics(room.roomCode);
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const reliable = pc.createDataChannel('ctrl', { ordered: true });
      const fast = pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });

      const peerRec: HostRtcPeer = {
        pc,
        reliable,
        fast,
        pendingIce: [],
        remoteSet: false,
      };
      room.rtcByClient.set(clientId, peerRec);

      const handleDcMessage = (ev: MessageEvent) => {
        if (unmountedRef.current || p2pHostRef.current !== room) return;
        const msg = safeParseJson<ClientWsMessage>(ev.data);
        if (!msg) return;
        const pid = room.playerByRelayClient.get(clientId);
        if (pid) handleP2PHostControllerMsg(room, pid, msg);
      };

      reliable.onmessage = handleDcMessage;
      fast.onmessage = handleDcMessage;

      pc.onicecandidate = (ev) => {
        if (ev.candidate && room.rtcByClient.get(clientId) === peerRec) {
          room.relay?.publish(topics.ctrl(clientId), {
            __rtc: 'ice',
            candidate: ev.candidate.toJSON(),
          } satisfies RtcSignalMsg);
        }
      };

      void pc
        .createOffer()
        .then((offer) => pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => {
          if (unmountedRef.current || room.rtcByClient.get(clientId) !== peerRec) return;
          room.relay?.publish(topics.ctrl(clientId), {
            __rtc: 'offer',
            sdp: offer,
          } satisfies RtcSignalMsg);
        })
        .catch(() => {
          // WebRTC unavailable; MQTT relay handles seamlessly
        });
    } catch {
      // Ignore WebRTC setup error; MQTT relay stays active
    }
  };

  const createOrRecoverP2PHost = useCallback((preferredRoomCode?: string) => {
    if (p2pHostRef.current) {
      onMessageRef.current({ type: 'host:created', room: toP2PPublicState(p2pHostRef.current) });
      return;
    }

    const cleanPreferred = preferredRoomCode?.trim();
    const initialCode = cleanPreferred && /^\d{4,5}$/.test(cleanPreferred) ? cleanPreferred : randomRoomCode();
    const topics = getRelayTopics(initialCode);

    const room: P2PHostRoom = {
      roomCode: initialCode,
      phase: 'LOBBY',
      activeGame: 'combat-racer',
      fillBots: true,
      players: new Map(),
      bc: null,
      relay: null,
      bcByPlayer: new Map(),
      playerByBcClient: new Map(),
      relayByPlayer: new Map(),
      playerByRelayClient: new Map(),
      rtcByClient: new Map(),
    };
    p2pHostRef.current = room;
    sessionRef.current = { role: 'host', roomCode: room.roomCode, playerId: null };

    // 1. BroadcastChannel for instant 1ms local tabs & Built-In Phone Pad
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
      // Ignore if BC unavailable
    }

    // 2. TLS WebSocket MQTT Relay + Direct WebRTC DataChannel Upgrade
    room.relay = new MqttWsRelay({
      topics: [topics.toHost],
      onMessage: (_topic, payloadText) => {
        if (unmountedRef.current || p2pHostRef.current !== room) return;
        const env = safeParseJson<RelayEnvelope>(payloadText);
        if (!env || !env.clientId || !env.payload) return;

        // WebRTC signaling messages from Controller
        if (isRtcSignal(env.payload)) {
          const peerRec = room.rtcByClient.get(env.clientId);
          if (!peerRec) return;
          if (env.payload.__rtc === 'answer') {
            void peerRec.pc
              .setRemoteDescription(env.payload.sdp)
              .then(() => {
                peerRec.remoteSet = true;
                for (const c of peerRec.pendingIce) {
                  void peerRec.pc.addIceCandidate(c).catch(() => {});
                }
                peerRec.pendingIce = [];
              })
              .catch(() => {});
          } else if (env.payload.__rtc === 'ice') {
            if (peerRec.remoteSet) {
              void peerRec.pc.addIceCandidate(env.payload.candidate).catch(() => {});
            } else {
              peerRec.pendingIce.push(env.payload.candidate);
            }
          }
          return;
        }

        if (env.payload.type === 'controller:disconnect') {
          const pid = room.playerByRelayClient.get(env.clientId);
          if (pid) {
            room.playerByRelayClient.delete(env.clientId);
            handleP2PDisconnectPlayer(room, pid);
          }
          const rtcPeer = room.rtcByClient.get(env.clientId);
          if (rtcPeer) {
            try {
              rtcPeer.reliable?.close();
              rtcPeer.fast?.close();
              rtcPeer.pc.close();
            } catch {
              // Ignore
            }
            room.rtcByClient.delete(env.clientId);
          }
          return;
        }

        if (env.payload.type === 'controller:join') {
          const existingPid = room.playerByRelayClient.get(env.clientId);
          const res = joinP2PController(
            room,
            env.payload.name,
            env.payload.avatar,
            env.payload.playerId || existingPid
          );
          if (res.error || !res.player) {
            room.relay?.publish(topics.ctrl(env.clientId), {
              type: 'controller:error',
              message: res.error || 'Unable to join room.',
            } satisfies ServerWsMessage);
            return;
          }
          room.relayByPlayer.set(res.player.id, env.clientId);
          room.playerByRelayClient.set(env.clientId, res.player.id);
          room.relay?.publish(topics.ctrl(env.clientId), {
            type: 'controller:joined',
            player: res.player,
            room: toP2PPublicState(room),
          } satisfies ServerWsMessage);
          broadcastP2PRoomState(room);
          // Immediately initiate direct LAN/P2P WebRTC DataChannel for <15ms inputs
          startHostWebRtcForClient(room, env.clientId);
          return;
        }

        const pid = room.playerByRelayClient.get(env.clientId);
        if (pid) {
          handleP2PHostControllerMsg(room, pid, env.payload);
        }
      },
    });

    onMessageRef.current({ type: 'host:created', room: toP2PPublicState(room) });
  }, []);

  const connectP2PController = useCallback((joinMsg: Extract<ClientWsMessage, { type: 'controller:join' }>) => {
    const cleanCode = String(joinMsg.roomCode || '').trim();
    if (!cleanCode) {
      onMessageRef.current({ type: 'controller:error', message: 'Enter a valid 4-digit room code.' });
      return;
    }

    const prev = p2pControllerRef.current;
    if (prev) {
      if (prev.connectTimer) clearTimeout(prev.connectTimer);
      if (prev.relayFallbackTimer) clearTimeout(prev.relayFallbackTimer);
      if (prev.retryJoinTimer1) clearTimeout(prev.retryJoinTimer1);
      if (prev.retryJoinTimer2) clearTimeout(prev.retryJoinTimer2);
      try {
        prev.rtc?.reliable?.close();
        prev.rtc?.fast?.close();
        prev.rtc?.pc.close();
        prev.bc?.close();
        prev.relay?.destroy();
      } catch {
        // Ignore
      }
    }

    const topics = getRelayTopics(cleanCode);
    const clientId = `c_${Math.random().toString(36).slice(2, 10)}`;

    const session: P2PControllerSession = {
      clientId,
      roomCode: cleanCode,
      bc: null,
      relay: null,
      rtc: null,
      activeLink: null,
      joined: false,
      kicked: false,
      connectTimer: null,
      relayFallbackTimer: null,
      retryJoinTimer1: null,
      retryJoinTimer2: null,
    };
    p2pControllerRef.current = session;

    const clearAllTimers = () => {
      if (session.connectTimer) {
        clearTimeout(session.connectTimer);
        session.connectTimer = null;
      }
      if (session.relayFallbackTimer) {
        clearTimeout(session.relayFallbackTimer);
        session.relayFallbackTimer = null;
      }
      if (session.retryJoinTimer1) {
        clearTimeout(session.retryJoinTimer1);
        session.retryJoinTimer1 = null;
      }
      if (session.retryJoinTimer2) {
        clearTimeout(session.retryJoinTimer2);
        session.retryJoinTimer2 = null;
      }
    };

    const handleIncomingServerMsg = (msg: ServerWsMessage, source: 'bc' | 'relay') => {
      if (unmountedRef.current || p2pControllerRef.current !== session) return;
      if (msg.type === 'controller:joined') {
        if (session.joined && session.activeLink && session.activeLink !== source) {
          return;
        }
        session.joined = true;
        session.activeLink = source;
        clearAllTimers();
        if (source === 'bc' && session.relay) {
          session.relay.destroy();
          session.relay = null;
        }
        sessionRef.current = {
          role: 'controller',
          roomCode: msg.room.roomCode,
          playerId: msg.player.id,
        };
      } else if (msg.type === 'controller:kicked') {
        session.kicked = true;
        clearAllTimers();
      } else if (msg.type === 'controller:error') {
        clearAllTimers();
      }
      onMessageRef.current(msg);
    };

    const handleControllerRtcSignal = (sig: RtcSignalMsg) => {
      if (typeof RTCPeerConnection === 'undefined') return;
      if (sig.__rtc === 'offer') {
        if (session.rtc) {
          try {
            session.rtc.reliable?.close();
            session.rtc.fast?.close();
            session.rtc.pc.close();
          } catch {
            // Ignore
          }
        }
        try {
          const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
          const ctrlRtc: CtrlRtcPeer = {
            pc,
            reliable: null,
            fast: null,
            pendingIce: [],
            remoteSet: false,
          };
          session.rtc = ctrlRtc;

          pc.ondatachannel = (ev) => {
            const ch = ev.channel;
            if (ch.label === 'ctrl') {
              ctrlRtc.reliable = ch;
              ch.onmessage = (msgEv) => {
                const parsed = safeParseJson<ServerWsMessage>(msgEv.data);
                if (parsed) handleIncomingServerMsg(parsed, 'relay');
              };
            } else if (ch.label === 'fast') {
              ctrlRtc.fast = ch;
            }
          };

          pc.onicecandidate = (ev) => {
            if (ev.candidate && session.rtc === ctrlRtc) {
              session.relay?.publish(topics.toHost, {
                clientId: session.clientId,
                payload: { __rtc: 'ice', candidate: ev.candidate.toJSON() },
              } satisfies RelayEnvelope);
            }
          };

          void pc
            .setRemoteDescription(sig.sdp)
            .then(() => {
              ctrlRtc.remoteSet = true;
              for (const c of ctrlRtc.pendingIce) {
                void pc.addIceCandidate(c).catch(() => {});
              }
              ctrlRtc.pendingIce = [];
              return pc.createAnswer();
            })
            .then((answer) => pc.setLocalDescription(answer).then(() => answer))
            .then((answer) => {
              if (unmountedRef.current || session.rtc !== ctrlRtc) return;
              session.relay?.publish(topics.toHost, {
                clientId: session.clientId,
                payload: { __rtc: 'answer', sdp: answer },
              } satisfies RelayEnvelope);
            })
            .catch(() => {});
        } catch {
          // Ignore; MQTT relay continues working
        }
      } else if (sig.__rtc === 'ice' && session.rtc) {
        if (session.rtc.remoteSet) {
          void session.rtc.pc.addIceCandidate(sig.candidate).catch(() => {});
        } else {
          session.rtc.pendingIce.push(sig.candidate);
        }
      }
    };

    // 1. Try BroadcastChannel first (same-browser Built-In Pad / New Tab Pad)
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

    // 2. If same-browser BC doesn't respond in 140ms, use TLS WSS Relay + Direct WebRTC
    session.relayFallbackTimer = setTimeout(() => {
      if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;

      const sendJoinOverRelay = () => {
        if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
        session.relay?.publish(topics.toHost, {
          clientId: session.clientId,
          payload: joinMsg,
        } satisfies RelayEnvelope);
      };

      session.relay = new MqttWsRelay({
        topics: [topics.ctrl(session.clientId), topics.state],
        onReady: () => {
          if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
          session.activeLink = 'relay';
          sendJoinOverRelay();
          session.retryJoinTimer1 = setTimeout(sendJoinOverRelay, 1500);
          session.retryJoinTimer2 = setTimeout(sendJoinOverRelay, 3500);
        },
        onMessage: (_topic, payloadText) => {
          const parsed = safeParseJson<ServerWsMessage | RtcSignalMsg>(payloadText);
          if (!parsed) return;
          if (isRtcSignal(parsed)) {
            handleControllerRtcSignal(parsed);
            return;
          }
          handleIncomingServerMsg(parsed, 'relay');
        },
      });
    }, 140);

    session.connectTimer = setTimeout(() => {
      if (unmountedRef.current || p2pControllerRef.current !== session || session.joined) return;
      onMessageRef.current({
        type: 'controller:error',
        message: `Room ${cleanCode} not found. Keep the Big Screen open and check the 4-digit code.`,
      });
    }, 11000);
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
            const bcId = hostRoom.bcByPlayer.get(msg.playerId);
            if (bcId) hostRoom.playerByBcClient.delete(bcId);
            const rId = hostRoom.relayByPlayer.get(msg.playerId);
            if (rId) {
              hostRoom.playerByRelayClient.delete(rId);
              const rtcPeer = hostRoom.rtcByClient.get(rId);
              if (rtcPeer) {
                try {
                  rtcPeer.reliable?.close();
                  rtcPeer.fast?.close();
                  rtcPeer.pc.close();
                } catch {
                  // Ignore
                }
                hostRoom.rtcByClient.delete(rId);
              }
            }
            hostRoom.players.delete(msg.playerId);
            hostRoom.bcByPlayer.delete(msg.playerId);
            hostRoom.relayByPlayer.delete(msg.playerId);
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
          return;
        }

        // Ultra-low-latency path: direct WebRTC DataChannel first!
        if (ctrl.rtc) {
          const isHighFreqInput =
            msg.type === 'controller:input' &&
            (msg.input.kind === 'analog' || msg.input.kind === 'steer');
          const fastCh = ctrl.rtc.fast;
          const relCh = ctrl.rtc.reliable;

          if (isHighFreqInput && fastCh && fastCh.readyState === 'open') {
            try {
              fastCh.send(JSON.stringify(msg));
              return;
            } catch {
              // Fall through
            }
          }
          if (relCh && relCh.readyState === 'open') {
            try {
              relCh.send(JSON.stringify(msg));
              return;
            } catch {
              // Fall through
            }
          }
        }

        if (ctrl.activeLink === 'relay' && ctrl.relay) {
          const topics = getRelayTopics(ctrl.roomCode);
          ctrl.relay.publish(topics.toHost, {
            clientId: ctrl.clientId,
            payload: msg,
          } satisfies RelayEnvelope);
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
    if (transportRef.current === 'p2p') return;
    stopHttpPolling();
    if (wsConnectTimeoutRef.current) {
      clearTimeout(wsConnectTimeoutRef.current);
      wsConnectTimeoutRef.current = null;
    }
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    transportRef.current = 'p2p';
    setTransport('p2p');
    setStatus('connected');
    while (queueRef.current.length > 0) {
      const queued = queueRef.current.shift()!;
      sendViaP2P(queued);
    }
  }, [sendViaP2P, stopHttpPolling]);

  const probeBackendAndFallback = useCallback(
    async (allowHttpFallback: boolean) => {
      if (unmountedRef.current || probingBackendRef.current) return;
      if (everConnectedWsRef.current || transportRef.current === 'http' || transportRef.current === 'p2p') return;
      probingBackendRef.current = true;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1400);
        const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
        clearTimeout(timeout);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok?: boolean };
          if (data?.ok) {
            if (allowHttpFallback && !everConnectedWsRef.current) {
              startHttpPolling();
              while (queueRef.current.length > 0) {
                const queued = queueRef.current.shift()!;
                void sendViaHttp(queued);
              }
            }
            return;
          }
        }
      } catch {
        // Static host or unreachable backend -> use Serverless Relay/P2P
      } finally {
        probingBackendRef.current = false;
      }

      if (!unmountedRef.current && !everConnectedWsRef.current) {
        activateP2PMode();
      }
    },
    [activateP2PMode, sendViaHttp, startHttpPolling]
  );

  // ===========================================================================
  // Primary WebSocket Engine (probes /api/health in parallel for <200ms static switch)
  // ===========================================================================

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (transportRef.current === 'p2p' || transportRef.current === 'http') return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setStatus('connecting');
    void probeBackendAndFallback(false);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    if (wsConnectTimeoutRef.current) clearTimeout(wsConnectTimeoutRef.current);
    wsConnectTimeoutRef.current = setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING && !everConnectedWsRef.current) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        void probeBackendAndFallback(true);
      }
    }, 1800);

    ws.onopen = () => {
      if (wsConnectTimeoutRef.current) {
        clearTimeout(wsConnectTimeoutRef.current);
        wsConnectTimeoutRef.current = null;
      }
      if (unmountedRef.current || transportRef.current === 'p2p') {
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
        void probeBackendAndFallback(true);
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
  }, [probeBackendAndFallback, stopHttpPolling]);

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
