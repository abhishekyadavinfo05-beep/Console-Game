import { spawn } from 'node:child_process';
import express from 'express';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { games, palette, neutral, type Seat, type Room, type Prompt } from './src/shared/catalog.ts';
import { pairingAddresses } from './src/shared/lan.ts';
const serverRoot = typeof __dirname === 'string' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
type Member = { socket?: WebSocket; token: string; seat: Seat; expires: number };
type Table = {
  room: Room;
  host?: WebSocket;
  key: string;
  members: Member[];
  expires: number;
  prompt?: Prompt;
};
const rooms = new Map<string, Table>();
const send = (ws: WebSocket | undefined, payload: object) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
};
function promptFor(t: Table, m: Member) {
  const data = t.prompt;
  if (!data) return;
  // Keep secret guesses and individual feedback on their own controller.
  const index = t.room.roster.findIndex((s) => s.id === m.seat.id);
  const personal = data.personal?.[index] ?? '';
  send(m.socket, {
    type: 'hud',
    data: { ...data, personal: index < 0 ? [] : t.room.roster.map((_, i) => (index === i ? personal : '')) },
  });
}
function sync(t: Table) {
  const { room: r } = t;
  r.guests = t.members.map((m) => m.seat);
  r.online = !!t.host;
  r.leader =
    (r.guests.find((g) => g.online && g.id === r.leader) ?? r.guests.find((g) => g.online))?.id ?? '';
  const data = { type: 'room', room: r };
  send(t.host, data);
  for (const m of t.members) send(m.socket, data);
}
function allocate(token: string) {
  let code: string;
  do {
    code = String(randomInt(1000, 10000));
  } while (rooms.has(code));
  const room: Room = {
    code,
    phase: 'lobby',
    leader: '',
    round: 0,
    guests: [],
    roster: [],
    game: 'coast',
    online: true,
    keyboard: false,
    bots: true,
  };
  const table: Table = { room, members: [], key: token, expires: Infinity };
  rooms.set(code, table);
  return table;
}
function start(t: Table) {
  const r = t.room;
  const people = t.members.filter((m) => m.socket).map((m) => ({ ...m.seat }));
  if (people.length === 0 || (r.keyboard && people.length < 8)) {
    const colors = new Set(people.map((p) => p.color));
    people.push({
      id: 'desk',
      name: people.length ? 'Keyboard' : 'Player 1',
      online: true,
      color: palette.find((c) => !colors.has(c))!,
    });
  }
  r.roster = people;
  r.phase = 'loading';
  r.result = undefined;
  r.round++;
  t.prompt = undefined;
}
function clean(v: unknown) {
  return typeof v === 'string' ? v.trim().slice(0, 16) : '';
}
function boot(ws: WebSocket) {
  let table: Table | undefined, member: Member | undefined;
  const fail = (message: string) => send(ws, { type: 'error', message });
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'ping') {
      send(ws, { type: 'pong' });
      return;
    }
    if (!table) {
      if (typeof msg.token !== 'string' || msg.token.length < 16 || msg.token.length > 100)
        return fail('Reload to reconnect.');
      const saved = rooms.get(msg.code);
      if (msg.type === 'host') {
        table = saved && saved.key === msg.token ? saved : allocate(msg.token);
        table.host?.close();
        table.host = ws;
        table.expires = Infinity;
        // The host owns the simulation. A hard reload cannot restore its world.
        if (msg.fresh && table.room.phase !== 'results') {
          table.room.phase = 'lobby';
          table.room.roster = [];
          table.prompt = undefined;
        }
        send(ws, { type: 'hello', id: 'screen', code: table.room.code });
      } else if (msg.type === 'join') {
        if (!saved || !saved.host) return fail('Room unavailable. Check the code on your screen.');
        const previous = saved.members.find((m) => m.token === msg.token);
        if (!previous) {
          if (saved.members.length >= 8) {
            const i = saved.members.findIndex(
              (m) => !m.socket && !saved.room.roster.some((p) => p.id === m.seat.id),
            );
            if (i === -1) return fail('All eight seats are taken.');
            saved.members.splice(i, 1);
          }
          const color = palette.find((c) => !saved.members.some((m) => m.seat.color === c))!;
          const seat = {
            id: randomUUID(),
            name: clean(msg.name) || 'Player ' + (palette.indexOf(color) + 1),
            color,
            online: true,
          };
          member = { token: msg.token, seat, expires: Infinity };
          saved.members.push(member);
        } else {
          member = previous;
          member.socket?.close();
          member.seat.online = true;
          member.expires = Infinity;
        }
        table = saved;
        member.socket = ws;
        send(ws, { type: 'hello', id: member.seat.id, code: table.room.code });
        promptFor(table, member);
      } else return;
      sync(table);
      return;
    }
    const t = table,
      r = t.room,
      host = t.host === ws;
    if (!host && member?.socket !== ws) return;
    const leader = host || member?.seat.id === r.leader;
    if (msg.type === 'pad' && member) {
      if (r.phase !== 'running' || !r.roster.some((s) => s.id === member!.seat.id)) return;
      const norm = (n: unknown) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, Number(n))) : 0);
      send(t.host, {
        type: 'input',
        id: member.seat.id,
        x: norm(msg.x),
        y: norm(msg.y),
        keys: [0, 1, 2, 3].map((i) => !!msg.keys?.[i]),
      });
      return;
    }
    if (host && msg.type === 'hud' && r.phase === 'running') {
      t.prompt = msg.data;
      for (const m of t.members) promptFor(t, m);
      return;
    }
    if (host && msg.type === 'buzz') {
      send(t.members.find((m) => m.seat.id === msg.id)?.socket, { type: 'buzz' });
      return;
    }
    if (member && msg.type === 'profile') {
      member.seat.name = clean(msg.name) || member.seat.name;
      sync(t);
      return;
    }
    if (member && msg.type === 'leave') {
      send(t.host, { type: 'input', id: member.seat.id, ...neutral() });
      t.members = t.members.filter((m) => m !== member);
      member.socket = undefined;
      if (r.phase === 'running' && r.roster.some((p) => p.id === member!.seat.id)) r.phase = 'paused';
      sync(t);
      ws.close(1000);
      return;
    }
    if (!leader || !t.host) return;
    const valid = games.some((g) => g.id === msg.id);
    switch (msg.type) {
      case 'select':
        if (r.phase !== 'lobby' || !valid) return;
        r.game = msg.id;
        break;
      case 'keyboard':
        if (!host || r.phase !== 'lobby') return;
        r.keyboard = !!msg.on;
        break;
      case 'bots':
        if (r.phase !== 'lobby') return;
        r.bots = !!msg.on;
        break;
      case 'start':
        if (!['lobby', 'results', 'paused'].includes(r.phase)) return;
        if (valid) r.game = msg.id;
        start(t);
        break;
      case 'ready':
        if (!host || r.phase !== 'loading' || msg.round !== r.round) return;
        r.phase = r.roster.some(
          (s) => s.id !== 'desk' && !t.members.some((m) => m.seat.id === s.id && m.socket),
        )
          ? 'paused'
          : 'running';
        break;
      case 'pause':
        if (r.phase !== 'running') return;
        r.phase = 'paused';
        break;
      case 'resume':
        if (r.phase !== 'paused') return;
        r.phase = 'running';
        break;
      case 'finish':
        if (!host || !['running', 'paused'].includes(r.phase) || msg.round !== r.round) return;
        r.result = msg.data;
        r.phase = 'results';
        break;
      case 'lobby':
        r.phase = 'lobby';
        r.roster = [];
        r.result = undefined;
        t.prompt = undefined;
        break;
      default:
        return;
    }
    sync(t);
  });
  ws.on('close', () => {
    if (!table) return;
    const t = table,
      r = t.room;
    if (t.host === ws) {
      t.host = undefined;
      t.expires = Date.now() + 120000;
      if (r.phase === 'running') r.phase = 'paused';
    } else if (member?.socket === ws) {
      member.socket = undefined;
      member.expires = Date.now() + 60000;
      member.seat.online = false;
      send(t.host, { type: 'input', id: member.seat.id, ...neutral() });
      if (r.phase === 'running' && r.roster.some((s) => s.id === member!.seat.id)) r.phase = 'paused';
    } else return;
    sync(t);
  });
}
async function run() {
  const app = express(),
    server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32768 });
  wss.on('connection', boot);
  app.get('/api/health', (_, res) => res.json({ ok: true, version: 2 }));
  app.get('/api/pairing', (req, res) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
    const direct =
      ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname) && !req.headers['x-forwarded-for'];
    res.set('Cache-Control', 'no-store').json({ origins: local && direct ? pairingAddresses(port) : [] });
  });
  const live = new WeakSet<WebSocket>();
  wss.on('connection', (ws) => {
    live.add(ws);
    ws.on('pong', () => live.add(ws));
  });
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!live.delete(ws)) ws.terminate();
      else ws.ping();
    }
    for (const [code, t] of rooms) {
      if (t.expires < Date.now()) {
        rooms.delete(code);
        for (const m of t.members) m.socket?.close();
        continue;
      }
      if (t.room.phase === 'lobby' && t.members.some((m) => m.expires < Date.now())) {
        t.members = t.members.filter((m) => m.expires > Date.now());
        sync(t);
      }
    }
  }, 9000).unref();
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(serverRoot, 'dist')));
  } else {
    const vite = await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, hmr: { server, path: '/vite' } }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  server.listen(port, '0.0.0.0', () => {
    const url = 'http://localhost:' + port + '/?mode=screen';
    console.log('PlayCast console', url);
    for (const origin of pairingAddresses(port))
      console.log('Phone controller', origin + '/?mode=controller');
    if (process.platform === 'win32' && process.env.PLAYCAST_LAUNCH === '1')
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' })
        .on('error', () => console.log(url))
        .unref();
  });
}
run().catch((err) => {
  console.error(err);
  process.exit(1);
});
