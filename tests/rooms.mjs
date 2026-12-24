// Exercise the eight-controller limit and transfer the remote through a
// disconnect, an empty lobby and a returning controller.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
const server = new URL('/ws', process.env.ARCADE_URL || 'http://localhost:3000');
server.protocol = server.protocol === 'https:' ? 'wss:' : 'ws:';
const clients = [];
async function connect() {
  const socket = new WebSocket(server);
  clients.push(socket);
  await once(socket, 'open');
  return socket;
}
function next(socket, match) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', read);
      reject(new Error('No matching room update'));
    }, 8000);
    function read(data) {
      const m = JSON.parse(data.toString());
      if (!match(m)) return;
      clearTimeout(timer);
      socket.off('message', read);
      resolve(m);
    }
    socket.on('message', read);
  });
}
function send(socket, message) {
  socket.send(JSON.stringify(message));
}
try {
  const host = await connect();
  const creating = next(host, (m) => m.type === 'host:created');
  send(host, { type: 'host:create' });
  const { roomCode } = (await creating).room;
  const join = async (name, playerId) => {
    const pad = await connect();
    const waiting = next(pad, (m) => ['controller:joined', 'controller:error'].includes(m.type));
    send(pad, { type: 'controller:join', name, playerId, roomCode });
    return { pad, ...(await waiting) };
  };
  const state = (n) =>
    next(host, (m) => m.type === 'room:state' && m.room.players.filter((p) => p.connected).length === n).then(
      (m) => m.room,
    );
  const first = await join('A');
  assert.ok(first.player.isLeader);
  const empty = state(0);
  first.pad.close();
  await empty;
  const second = await join('B');
  const returning = await join('A', first.player.id);
  assert.equal(returning.player.isLeader, false);
  const roster = [second, returning];
  for (let i = 3; i <= 8; i++) roster.push(await join('Player ' + i));
  assert.equal(new Set(roster.map((p) => p.player.color)).size, 8);
  const extra = await join('Extra');
  assert.equal(extra.type, 'controller:error');
  for (const { pad, player } of roster) {
    const wait = next(host, (m) => m.type === 'host:player_input' && m.playerId === player.id);
    send(pad, { type: 'controller:input', input: { kind: 'button', button: 'BOOST', pressed: true } });
    assert.equal((await wait).input.button, 'BOOST');
  }
  const seven = state(7);
  send(second.pad, { type: 'controller:leave' });
  const active = (await seven).players.filter((p) => p.isLeader);
  assert.deepEqual(
    active.map((p) => p.id),
    [first.player.id],
  );
  console.log('PASS eight seats, independent inputs, room limit, reconnect and leader handover');
} finally {
  for (const c of clients) c.close();
}
