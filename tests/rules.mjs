// Exercise the same fixed-step factories that the console uses, without a GPU.
// Omit meshes from the asset loader and observe the game's own markers and HUD.
import assert from 'node:assert/strict';
import * as T from 'three';
import { Stage, group } from '../src/play/stage.ts';
import { neutral, palette } from '../src/shared/catalog.ts';
import { coast } from '../src/play/coast.ts';
import { iron, vault } from '../src/play/adventure.ts';
import { rally } from '../src/play/rally.ts';
import { tide, relay } from '../src/play/tactics.ts';
import { owl, grill } from '../src/play/party.ts';
globalThis.document = {
  createElement() {
    return {
      getContext() {
        return {
          createImageData: () => ({ data: new Uint8ClampedArray(1024 * 1024 * 4) }),
          putImageData() {},
          strokeRect() {},
        };
      },
    };
  },
};
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'off' } });
function setup(build, size = 1) {
  const people = Array.from({ length: size }, (_, i) => ({
    id: 'p' + i,
    name: 'Test ' + i,
    online: true,
    cpu: false,
    color: palette[i],
    score: 0,
    info: '',
    hint: '',
    input: neutral(),
  }));
  const labels = {},
    scene = new T.Scene();
  const s = Object.assign(Object.create(Stage.prototype), {
    time: 0,
    scene,
    key: new T.DirectionalLight(),
    fill: new T.HemisphereLight(),
    people,
    room: { bots: false, roster: [...people] },
    frame() {},
    mark(id, text, x, y, z) {
      labels[id] = { text, x, y, z };
    },
    hero() {
      return { obj: group(scene), play() {} };
    },
    model(name, x, y, z, scale, angle, parent = scene) {
      return group(parent, x, y, z);
    },
    burst() {},
    buzz() {},
  });
  const tick = build(s);
  function frames(n = 1) {
    for (let j = 0; j < n && !s.done; j++) {
      s.time += 1 / 60;
      tick(1 / 60, s.time);
      for (const p of people) p.input.tap.fill(false);
    }
  }
  function tap(index) {
    people[0].input.tap[index] = true;
    frames();
  }
  function move(x, y) {
    const input = people[0].input;
    input.x = x;
    input.y = y;
    frames();
    input.x = input.y = 0;
    frames();
  }
  frames();
  return { s, labels, p: people[0], frames, tap, move };
}
{
  const { p, frames, s, tap } = setup(coast);
  tap(0);
  frames(20);
  assert.match(p.hint, /Turbo [23]\d%/);
  frames(6000);
  assert.ok(s.done);
  assert.ok(s.result.scores.some((v) => v.stat.includes('s')));
  assert.ok(s.result.scores[0].stat.startsWith('#1'));
  console.log(
    'PASS Slipstream boost and lap finish',
    s.result.scores.map((v) => v.stat),
  );
}
{
  const { p, frames, s, labels } = setup(iron, 2);
  for (let n = 0; n < 5400 && !s.done; n++) {
    const a = labels.p0,
      b = labels.p1;
    if (b.text) {
      p.input.x = Math.sign(b.x - a.x);
      p.input.y = Math.sign(b.z - a.z);
      p.input.keys[0] = true;
    }
    frames();
  }
  assert.equal(p.score, 5);
  assert.equal(s.result.title, 'Test 0 wins!');
  console.log('PASS Ironwake pursuit, hits, respawn and fifth knockout');
}
{
  const { p, frames, s, labels } = setup(vault);
  const paths = [
    [
      [-7, 1.2],
      [-2.4, 2.35],
      [1.8, 1.25],
      [7.2, 2.67],
      [12, 4.15],
    ],
    [
      [-6.66, 1.8],
      [-2.32, 3.3],
      [2.56, null],
      [8.2, 4.27],
      [12.5, 6],
    ],
    [
      [-6.4, 2.32],
      [-1.46, 4.3],
      [2.7, null],
      [8.46, 4.4],
      [12.56, 6.39],
    ],
  ];
  for (const [level, path] of paths.entries()) {
    for (const [x, y] of path) {
      for (let k = 0; k < 94 && !s.done; k++) {
        p.input.tap[0] = k === 0 || k === 23;
        p.input.x = Math.max(-1, Math.min(1, (x - labels.p0.x) * 1.48));
        frames();
        if (s.done || (x > 10 && labels.p0.x < -10)) break;
      }
      if (x < 10)
        assert.ok(
          Math.abs(labels.p0.x - x) < 0.3 && (y == null || Math.abs(labels.p0.y - 1.89 - y) < 0.05),
          JSON.stringify([level, x, labels.p0, s.headline]),
        );
    }
  }
  assert.equal(p.score, 7);
  assert.equal(s.result.success, true);
  console.log('PASS Templebound all seven keys and three exits using movement and double jumps');
}
{
  const { p, tap, s, frames } = setup(grill);
  tap(0);
  assert.equal(p.hint, 'Try again');
  const names = ['Patty', 'Cheese', 'Lettuce', 'Tomato'];
  for (let i = 0; i < 3000 && !s.done; i++) {
    const next = names.indexOf(p.hint.split(' → ')[0]);
    if (next !== -1) tap(next);
    else frames();
  }
  assert.equal(p.score, 6);
  assert.equal(s.result.success, true);
  console.log('PASS Stack House hot grill, ticket order and full quota');
}
{
  const { p, frames, s } = setup(rally);
  frames(115);
  p.input.keys[0] = true;
  frames(70);
  assert.match(s.hint, /Rally/);
  p.input.keys[0] = false;
  frames(7600);
  assert.equal(s.result.scores[0].points, 7);
  assert.match(s.result.scores[0].stat, /7/);
  console.log('PASS Rally Bots timed return and winning point');
}
{
  // With zero random turns only each second path tile is scrambled by one.
  const saved = Math.random;
  Math.random = () => 0;
  const { p, s, move, tap, frames } = setup(relay);
  for (const [x, y] of [
    [1, 1],
    [0, 1],
    [-1, -1],
    [0, 1],
  ]) {
    move(x, 0);
    move(0, y);
    tap(1);
    frames(92);
  }
  Math.random = saved;
  assert.equal(p.score, 4);
  assert.equal(s.result.success, true);
  console.log('PASS Flux Grid cursor and all four rotations across level transitions');
}
{
  const { p, move, frames, tap } = setup(tide, 2);
  move(1, 0);
  tap(0);
  frames(150);
  assert.match(p.info, /^2 ports/);
  tap(1);
  assert.match(p.hint, /Move to a target/);
  frames(5400);
  assert.equal(safe(p.score), true);
  console.log('PASS Tideguard fleet arrival, port capture and base change');
  function safe(n) {
    return Number.isFinite(n) && n > 20000;
  }
}
{
  const saved = Math.random;
  Math.random = () => 0;
  const { p, frames, tap, s } = setup(owl);
  tap(3);
  let slot = 0;
  for (let round = 1; round <= 7; round++) {
    for (let j = 0; j < 750 && !s.headline.includes('Choose now'); j++) frames();
    assert.match(s.headline, /Choose now/);
    slot ^= (2 + Math.ceil(round * 0.65)) % 2;
    tap(slot);
    assert.equal(p.score, round);
  }
  frames(160);
  Math.random = saved;
  assert.equal(s.result.scores[0].points, 7);
  console.log('PASS Hocus Focus full shuffle, early tap ignored, seven reveals');
}
