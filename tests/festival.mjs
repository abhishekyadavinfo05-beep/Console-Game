// Verify scoring through the same real-time rules as the PC renderer, including
// touch commands, cover, projectile travel time and score transfers.
import assert from 'node:assert/strict';
import * as T from 'three';
import { sparks } from '../src/shared/course.ts';
import { advanceTimers } from '../src/games/festival/rules.ts';
import { scramble } from '../src/games/festival/scramble.ts';
import { archery, bowling } from '../src/games/festival/sports.ts';
import { challenges } from '../src/shared/festival.ts';

const step = 1 / 60;
function fixture(id, count = 2) {
  const scene = new T.Scene();
  const roster = Array.from({ length: count }, (_, i) => ({
    id: 'p' + i,
    tint: 0xff5522 + i,
    points: 0,
    x: i * 4,
    z: 0,
    y: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    fx: 1,
    fz: 0,
    invulnerable: 0,
    stun: 0,
    action: 0,
    burst: 0,
    cooldown: 0,
    carry: 0,
    model: { group: new T.Group() },
    home: { x: 7, z: -4 },
  }));
  const arena = { scene, roster, effects: sparks(scene), vibrate() {} };
  const rules =
    id === 'pin-strike' ? bowling(arena) : id === 'arrow-woods' ? archery(arena) : scramble(arena, id);
  let t = 0;
  return {
    roster,
    rules,
    scene,
    act(i = 0, x = 0, z = 0, press = true) {
      rules.act(roster[i], { x, z, press }, step, i);
    },
    advance(n) {
      for (let i = 0; i < n; i++) {
        t += step;
        for (const p of roster) advanceTimers(p, step);
        rules.step(step, t);
      }
    },
  };
}
{
  const game = fixture('crown-cove');
  game.advance(92);
  assert.equal(game.roster[0].points, 3);
  game.roster[1].x = 1.12;
  game.act(1, -1);
  game.advance(40);
  assert.ok(game.roster[1].points > 0);
}
{
  const game = fixture('snow-skirmish');
  game.roster[0].x = -4;
  game.act(0, 1);
  game.advance(40);
  assert.equal(game.roster[0].points, 3);
  const cover = fixture('snow-skirmish');
  cover.roster[0].x = -7;
  for (const p of cover.roster) p.z = -1.5;
  cover.act(0, 1);
  cover.advance(58);
  assert.equal(cover.roster[0].points, 0);
}
{
  const game = fixture('paint-stampede');
  game.act(0);
  const total = game.roster[0].points;
  assert.ok(total > 9);
  game.roster[1].x = 0;
  game.act(1);
  assert.equal(game.roster[0].points, 0);
  assert.equal(game.roster[1].points, total);
}
{
  const game = fixture('lava-loop');
  const p = game.roster[0];
  p.x = 6;
  game.act(0);
  assert.ok(p.vy > 0 && p.cooldown > 0);
}
{
  const game = fixture('pin-strike', 8);
  game.act(4);
  game.advance(30);
  assert.equal(game.roster[4].points, 0);
  game.advance(74);
  assert.ok(game.roster[4].points > 0);
  assert.equal(game.roster.filter((p) => p.points > 0).length, 1);
}
{
  const game = fixture('arrow-woods', 1),
    p = game.roster[0];
  const t = 16 * step;
  p.aimX = 0.61 * Math.sin(t * 1.82 + 2);
  p.aimY = 3.34 + 1.09 * Math.sin(t * (0.93 + 0.115 * 2) + 4);
  game.act();
  game.advance(12);
  assert.equal(p.points, 0);
  game.advance(4);
  assert.equal(p.points, 10);
}
{
  const game = fixture('star-courier');
  const p = game.roster[0];
  p.carry = 3;
  Object.assign(p, p.home);
  game.advance(1);
  assert.equal(p.points, 12);
}
{
  const random = Math.random;
  try {
    Math.random = () => 0.5;
    const game = fixture('fruit-fall');
    game.roster[0].x = 4;
    game.roster[1].x = -5;
    game.advance(79);
    game.roster[0].x = 0;
    game.advance(8);
    assert.equal(game.roster[0].points, 2);
  } finally {
    Math.random = random;
  }
}
console.log('PASS', Object.keys(challenges).length, 'festival games, scoring and input checks');
