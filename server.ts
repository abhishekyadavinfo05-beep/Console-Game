import {spawn} from 'node:child_process';
import { pairingAddresses } from './src/shared/lan.ts';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AVATAR_IDS,
  assignPartyLeader,
  GAME_CATALOG,
  ClientWsMessage,
  GameId,
  PLAYER_PALETTE,
  Player,
  RoomPublicState,
  ServerWsMessage,
} from './src/shared/types.ts';

const serverRoot = typeof __dirname === 'string' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface RoomInternal {
  roomCode: string;
  hostWs: WebSocket | null;
  hostLastPoll: number;
  hostOutbox: ServerWsMessage[];
  phase: 'LOBBY' | 'PLAYING' | 'RESULTS';
  activeGame: GameId;
  fillBots: boolean;
  players: Map<string, Player>;
  playerSockets: Map<string, WebSocket>;
  playerOutboxes: Map<string, ServerWsMessage[]>;
  playerLastPoll: Map<string, number>;
  createdAt: number;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

interface SocketMeta {
  role: 'host' | 'controller' | null;
  roomCode: string | null;
  playerId: string | null;
}

const rooms = new Map<string, RoomInternal>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function generateRoomCode(): string {
  for (let i = 0; i < 50; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(10000 + Math.random() * 89999));
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function toPublicState(room: RoomInternal): RoomPublicState {
  return {
    roomCode: room.roomCode,
    phase: room.phase,
    activeGame: room.activeGame,
    fillBots: room.fillBots,
    players: Array.from(room.players.values()),
  };
}

function sendWs(ws: WebSocket | null | undefined, msg: ServerWsMessage): boolean {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

function pushToHost(room: RoomInternal, msg: ServerWsMessage) {
  if (!sendWs(room.hostWs, msg)) {
    room.hostOutbox.push(msg);
    if (room.hostOutbox.length > 250) room.hostOutbox.shift();
  }
}

function pushToPlayer(room: RoomInternal, playerId: string, msg: ServerWsMessage) {
  const ws = room.playerSockets.get(playerId);
  if (!sendWs(ws, msg)) {
    let q = room.playerOutboxes.get(playerId);
    if (!q) {
      q = [];
      room.playerOutboxes.set(playerId, q);
    }
    q.push(msg);
    if (q.length > 60) q.shift();
  }
}

function broadcastRoomState(room: RoomInternal) {
  const publicState = toPublicState(room);
  const payload: ServerWsMessage = { type: 'room:state', room: publicState };
  pushToHost(room, payload);
  for (const pid of room.players.keys()) {
    pushToPlayer(room, pid, payload);
  }
}

function pickUnusedColor(room: RoomInternal): string {
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  const free = PLAYER_PALETTE.find((c) => !used.has(c));
  return free ?? PLAYER_PALETTE[room.players.size % PLAYER_PALETTE.length];
}

function createOrRecoverHostRoom(preferredRoomCode?: string): RoomInternal {
  const preferred = preferredRoomCode?.trim();
  if (preferred && rooms.has(preferred)) {
    const existing = rooms.get(preferred)!;
    if (existing.cleanupTimer) {
      clearTimeout(existing.cleanupTimer);
      existing.cleanupTimer = undefined;
    }
    return existing;
  }
  const roomCode = generateRoomCode();
  const room: RoomInternal = {
    roomCode,
    hostWs: null,
    hostLastPoll: Date.now(),
    hostOutbox: [],
    phase: 'LOBBY',
    activeGame: 'crown-cove',
    fillBots: true,
    players: new Map(),
    playerSockets: new Map(),
    playerOutboxes: new Map(),
    playerLastPoll: new Map(),
    createdAt: Date.now(),
  };
  rooms.set(roomCode, room);
  return room;
}

function joinControllerToRoom(
  roomCodeRaw: string,
  nameRaw: string,
  avatarRaw?: string,
  playerIdRaw?: string
): { error?: string; player?: Player; room?: RoomInternal } {
  const code = String(roomCodeRaw || '').trim();
  const room = rooms.get(code);
  if (!room) {
    return { error: `Room ${code} not found. Check the code on the big screen.` };
  }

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
          room.playerSockets.delete(pid);
          room.playerOutboxes.delete(pid);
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
      color: pickUnusedColor(room),
      avatar,
      isLeader: false,
      ready: false,
      connected: true,
      score: 0,
    };
    room.players.set(player.id, player);
  }

  assignPartyLeader(room);
  return { player, room };
}

function handleHostMessage(room: RoomInternal, msg: ClientWsMessage) {
  switch (msg.type) {
    case 'host:set_game': {
      room.activeGame = msg.gameId;
      broadcastRoomState(room);
      break;
    }
    case 'host:set_phase': {
      room.phase = msg.phase;
      if (msg.phase === 'LOBBY') {
        for (const p of room.players.values()) p.ready = false;
      }
      broadcastRoomState(room);
      break;
    }
    case 'host:set_bots': {
      room.fillBots = msg.fillBots;
      broadcastRoomState(room);
      break;
    }
    case 'host:update_scores': {
      for (const [pid, scoreVal] of Object.entries(msg.scores)) {
        const player = room.players.get(pid);
        if (player) player.score = scoreVal;
      }
      broadcastRoomState(room);
      break;
    }
    case 'host:controller_hud': {
      if (msg.targetPlayerId) {
        pushToPlayer(room, msg.targetPlayerId, { type: 'controller:hud', hud: msg.hud });
      } else {
        for (const pid of room.players.keys()) {
          pushToPlayer(room, pid, { type: 'controller:hud', hud: msg.hud });
        }
      }
      break;
    }
    case 'host:vibrate': {
      pushToPlayer(room, msg.targetPlayerId, { type: 'controller:vibrate', pattern: msg.pattern });
      break;
    }
    case 'host:kick_player': {
      pushToPlayer(room, msg.playerId, { type: 'controller:kicked' });
      room.players.delete(msg.playerId);
      room.playerSockets.delete(msg.playerId);
      room.playerOutboxes.delete(msg.playerId);
      assignPartyLeader(room);
      broadcastRoomState(room);
      break;
    }
  }
}

function handleControllerMessage(room: RoomInternal, playerId: string, msg: ClientWsMessage) {
  const player = room.players.get(playerId);
  if (!player?.connected) return;

  switch (msg.type) {
    case 'controller:leave': {
      player.connected = false;
      player.ready = false;
      room.playerSockets.delete(playerId);
      room.playerLastPoll.delete(playerId);
      room.playerOutboxes.delete(playerId);
      assignPartyLeader(room);
      broadcastRoomState(room);
      break;
    }
    case 'controller:ready': {
      player.ready = msg.ready;
      broadcastRoomState(room);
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
      broadcastRoomState(room);
      break;
    }
    case 'controller:input': {
      pushToHost(room, {
        type: 'host:player_input',
        playerId,
        input: msg.input,
      });
      break;
    }
    case 'controller:leader_action': {
      if (!player.isLeader) return;
      if (msg.action === 'select_game' && msg.gameId) {
        if (room.phase !== 'LOBBY' || !GAME_CATALOG.some(g => g.id === msg.gameId)) return;
        room.activeGame = msg.gameId;
        broadcastRoomState(room);
      }
      pushToHost(room, {
        type: 'host:leader_action',
        action: msg.action,
        gameId: msg.gameId,
      });
      break;
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.get('/api/pairing', (req, res) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
    const direct = ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname) && !req.headers['x-forwarded-for'];
    res.set('Cache-Control', 'no-store').json({ origins: local && direct ? pairingAddresses(PORT) : [] });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      roomCode: room.roomCode,
      playerCount: room.players.size,
      activeGame: room.activeGame,
      phase: room.phase,
    });
  });

  // HTTP Fallback APIs for environments where WebSocket upgrades are blocked by proxies
  app.post('/api/console/host/create', (req, res) => {
    const room = createOrRecoverHostRoom(req.body?.preferredRoomCode);
    room.hostLastPoll = Date.now();
    res.json({ type: 'host:created', room: toPublicState(room) });
  });

  app.post('/api/console/host/send', (req, res) => {
    const { roomCode, message } = req.body || {};
    const room = rooms.get(String(roomCode || ''));
    if (!room || !message) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    room.hostLastPoll = Date.now();
    handleHostMessage(room, message as ClientWsMessage);
    res.json({ ok: true });
  });

  app.get('/api/console/host/poll', (req, res) => {
    const code = String(req.query.roomCode || '');
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    room.hostLastPoll = Date.now();
    const messages = room.hostOutbox.splice(0, room.hostOutbox.length);
    res.json({ messages, room: toPublicState(room) });
  });

  app.post('/api/console/controller/join', (req, res) => {
    const { roomCode, name, avatar, playerId } = req.body || {};
    const result = joinControllerToRoom(roomCode, name, avatar, playerId);
    if (result.error || !result.room || !result.player) {
      res.status(400).json({ type: 'controller:error', message: result.error || 'Join failed' });
      return;
    }
    result.room.playerLastPoll.set(result.player.id, Date.now());
    broadcastRoomState(result.room);
    res.json({
      type: 'controller:joined',
      player: result.player,
      room: toPublicState(result.room),
    });
  });

  app.post('/api/console/controller/send', (req, res) => {
    const { roomCode, playerId, message } = req.body || {};
    const room = rooms.get(String(roomCode || ''));
    if (!room || !playerId || !message) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    room.playerLastPoll.set(String(playerId), Date.now());
    handleControllerMessage(room, String(playerId), message as ClientWsMessage);
    res.json({ ok: true });
  });

  app.get('/api/console/controller/poll', (req, res) => {
    const code = String(req.query.roomCode || '');
    const playerId = String(req.query.playerId || '');
    const room = rooms.get(code);
    if (!room || !room.players.has(playerId)) {
      res.status(404).json({ kicked: true, messages: [] });
      return;
    }
    room.playerLastPoll.set(playerId, Date.now());
    const q = room.playerOutboxes.get(playerId) || [];
    const messages = q.splice(0, q.length);
    res.json({ messages, room: toPublicState(room) });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(serverRoot, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    socketMeta.set(ws, { role: null, roomCode: null, playerId: null });

    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientWsMessage;
      } catch {
        return;
      }

      const meta = socketMeta.get(ws) || { role: null, roomCode: null, playerId: null };

      if (msg.type === 'ping') {
        sendWs(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'host:create') {
        const room = createOrRecoverHostRoom(msg.preferredRoomCode);
        room.hostWs = ws;
        meta.role = 'host';
        meta.roomCode = room.roomCode;
        meta.playerId = null;
        socketMeta.set(ws, meta);

        sendWs(ws, { type: 'host:created', room: toPublicState(room) });
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'controller:join') {
        const result = joinControllerToRoom(msg.roomCode, msg.name, msg.avatar, msg.playerId);
        if (result.error || !result.room || !result.player) {
          sendWs(ws, {
            type: 'controller:error',
            message: result.error || 'Could not join room.',
          });
          return;
        }

        const { room, player } = result;
        room.playerSockets.set(player.id, ws);
        meta.role = 'controller';
        meta.roomCode = room.roomCode;
        meta.playerId = player.id;
        socketMeta.set(ws, meta);

        sendWs(ws, { type: 'controller:joined', player, room: toPublicState(room) });
        broadcastRoomState(room);
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (meta.role === 'host') {
        handleHostMessage(room, msg);
      } else if (meta.role === 'controller' && meta.playerId && room.playerSockets.get(meta.playerId) === ws) {
        handleControllerMessage(room, meta.playerId, msg);
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta || !meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (meta.role === 'host' && room.hostWs === ws) {
        room.hostWs = null;
        for (const pid of room.players.keys()) {
          pushToPlayer(room, pid, { type: 'host:disconnected' });
        }
        room.cleanupTimer = setTimeout(() => {
          const latest = rooms.get(room.roomCode);
          if (latest && !latest.hostWs && Date.now() - latest.hostLastPoll > 60_000) {
            rooms.delete(room.roomCode);
          }
        }, 65_000);
      } else if (meta.role === 'controller' && meta.playerId) {
        // A refreshed phone may already have replaced this socket.
        if (room.playerSockets.get(meta.playerId) !== ws) return;
        const player = room.players.get(meta.playerId);
        if (player) {
          player.connected = false;
          player.ready = false;
        }
        if (room.playerSockets.get(meta.playerId) === ws) {
          room.playerSockets.delete(meta.playerId);
        }
        assignPartyLeader(room);
        broadcastRoomState(room);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PlayCast is running. Open http://localhost:${PORT} on this PC.`);
    if (process.platform === 'win32' && process.env.PLAYCAST_LAUNCH === '1') {
      const url = 'http://localhost:' + PORT + '/?mode=screen';
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' })
        .on('error', () => console.log('Open the address above in your browser.'))
        .unref();
    }
    for (const origin of pairingAddresses(PORT)) console.log(`Phone on the same Wi-Fi: ${origin}/?mode=controller`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PlayCast server:', err);
  process.exit(1);
});
