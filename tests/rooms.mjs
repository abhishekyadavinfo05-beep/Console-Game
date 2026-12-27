import WebSocket from 'ws';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
const endpoint = (process.env.ARCADE_URL || 'http://localhost:3000').replace(/^http/, 'ws') + '/ws';
const sockets = [];
async function connect(msg) {
  const ws = new WebSocket(endpoint),
    events = [];
  sockets.push(ws);
  ws.on('message', (data) => events.push(JSON.parse(data.toString())));
  const send = (payload) => ws.send(JSON.stringify(payload));
  const take = async (type, ok = () => true) => {
    for (let attempt = 0; attempt < 160; attempt++) {
      const idx = events.findIndex((m) => m.type === type && ok(m));
      if (idx !== -1) return events.splice(idx, 1)[0];
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error('Missing ' + type + ' ' + JSON.stringify(events.at(-1)));
  };
  await once(ws, 'open');
  send(msg);
  return { ws, send, take, events, room: async (check) => (await take('room', (m) => check(m.room))).room };
}
try {
  const token = randomUUID();
  const host = await connect({ type: 'host', token, fresh: true });
  const { code } = await host.take('hello');
  const clients = [],
    names = [];
  for (let index = 0; index < 8; index++) {
    const m = { type: 'join', token: randomUUID(), code, name: 'Pad ' + index };
    const pad = await connect(m);
    names.push(m);
    clients.push({ ...pad, id: (await pad.take('hello')).id });
  }
  const r = await host.room((q) => q.guests.length === 8);
  assert.equal(new Set(r.guests.map((g) => g.color)).size, 8);
  const extra = await connect({ type: 'join', code, token: randomUUID() });
  assert.match((await extra.take('error')).message, /eight/);
  const [a, b] = clients;
  b.send({ type: 'select', id: 'iron' });
  b.send({ type: 'ping' });
  await b.take('pong');
  a.send({ type: 'start' });
  const load = await host.room((q) => q.phase === 'loading');
  assert.equal(load.game, 'coast');
  assert.equal(load.roster.length, 8);
  host.send({ type: 'ready', round: load.round });
  await a.room((q) => q.phase === 'running');
  b.send({ type: 'pad', x: -1, y: 0.52, keys: [false, true] });
  const input = await host.take('input');
  assert.equal(input.id, b.id);
  assert.deepEqual(input.keys, [false, true, false, false]);
  host.send({ type: 'hud', data: { personal: ['A', 'D'], headline: 'Guess', stats: [], hint: '' } });
  const hints = (await a.take('hud')).data.personal;
  assert.equal(hints[0], 'A');
  assert.ok(!hints.includes('D'));
  const hints2 = (await b.take('hud')).data.personal;
  assert.equal(hints2[1], 'D');
  assert.ok(!hints2.includes('A'));
  a.ws.close();
  const paused = await host.room((q) => q.phase === 'paused');
  assert.equal(paused.leader, b.id);
  const back = await connect(names[0]);
  assert.equal((await back.take('hello')).id, a.id);
  await back.room((q) => q.phase === 'paused' && q.guests.every((p) => p.online));
  b.send({ type: 'resume' });
  await back.room((q) => q.phase === 'running');
  host.ws.close();
  await back.room((q) => !q.online && q.phase === 'paused');
  const recovered = await connect({ type: 'host', code, token, fresh: false });
  assert.equal((await recovered.take('hello')).code, code);
  await recovered.room((q) => q.online && q.phase === 'paused');
  b.send({ type: 'lobby' });
  await recovered.room((q) => q.phase === 'lobby' && !q.roster.length);
  console.log('PASS 8 seats, full room, leader, roster, input, private prompts, phone and console reconnect');
} finally {
  for (const ws of sockets) ws.close();
}
