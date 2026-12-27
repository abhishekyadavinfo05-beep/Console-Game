import * as T from 'three';
import {
  type Player,
  type Stage,
  box,
  solid,
  cylinder,
  group,
  ring,
  metal,
  light,
  ball,
  surface,
  clamp,
  mix,
} from './stage';
import { sound } from '../connection';
function gridInput(p: Player, w: number, h: number, x: number, y: number) {
  let hold = 0,
    dir = -1;
  const cursor = {
    x,
    y,
    step(dt: number) {
      const { x: a, y: b } = p.input;
      const d = Math.hypot(a, b) < 0.36 ? -1 : Math.abs(a) > Math.abs(b) ? (a > 0 ? 1 : 3) : b > 0 ? 2 : 0;
      hold -= dt;
      if (d !== -1 && (dir !== d || hold <= 0)) {
        cursor.x = clamp(cursor.x + [0, 1, 0, -1][d], 0, w - 1);
        cursor.y = clamp(cursor.y + [-1, 0, 1, 0][d], 0, h - 1);
        hold = dir === d ? 0.164 : 0.281;
      }
      dir = d;
      return cursor.x + cursor.y * w;
    },
  };
  return cursor;
}
const bit = (n: number) => 1 << ((n + 4) % 4);
const rotate = (bits: number, turns: number) => {
  const k = ((turns % 4) + 4) % 4;
  return ((bits << k) | (bits >> (4 - k))) & 15;
};
export function relay(s: Stage) {
  const scene = s.scene;
  s.seconds = 135;
  s.frame(22, 1.088, 0, 0.31, 0.17);
  scene.background = new T.Color(0x152447);
  s.key.color.set(0xcde7ff);
  s.fill.color.set(0x9bc5ff);
  box(scene, surface(0x1e324d, 'stone'), 0, -0.74, 0, 28, 0.54, 17);
  for (const side of [-1, 1]) {
    for (let j = -2; j <= 2; j++)
      s.model(j % 2 ? 'cargo_A' : 'structure_low', side * 9.88, -0.32, j * 2.74, 1.3, j);
    s.model('lights', side * 7.71, -0.3, -4.57, 1.35);
    s.model('roofmodule_solarpanels', side * 7.85, -0.43, 4.09, 1.91);
  }
  const col = 6,
    row = 4,
    idx = (x: number, y: number) => y * col + x;
  const X = (x: number) => (x - 2.5) * 2.16,
    Z = (y: number) => (y - 1.5) * 2.18;
  const core = metal(0x172d52, 0.42),
    bright = light(0x26ebfb),
    dark = metal(0x657797, 0.38);
  // The 96 static fasteners share one instanced draw.
  const bolts = new T.InstancedMesh(new T.CylinderGeometry(0.075, 0.075, 0.04, 6), metal(0x536883), 96);
  scene.add(bolts);
  let bolt = 0;
  const plates = Array.from({ length: 24 }, (_, i) => {
    const x = i % col,
      y = Math.floor(i / col);
    const node = group(scene, X(x), 0, Z(y));
    box(node, core, 0, 0, 0, 2.07, 0.57, 2.08, 0.16);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        bolts.setMatrixAt(bolt++, new T.Matrix4().makeTranslation(X(x) + a * 0.76, 0.3, Z(y) + b * 0.76));
    const axis = group(node);
    const arms = Array.from({ length: 4 }, (_, d) => {
      const arm = group(axis);
      arm.rotation.y = (-d * Math.PI) / 2;
      const tube = cylinder(arm, dark, 0, 0.446, -0.54, 0.141, 1.07);
      tube.rotation.x = 1.57;
      const collar = cylinder(arm, metal(0xe29457), 0, 0.446, -0.83, 0.191, 0.17);
      collar.rotation.x = 1.57;
      return { arm, tube };
    });
    const joint = ball(axis, dark, 0, 0.448, 0, 0.244);
    return { arms, axis, joint, x, y, bits: 0, r: 0, on: false };
  });
  const maps = [
    [
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
      [4, 1],
      [5, 1],
    ],
    [
      [0, 2],
      [1, 2],
      [1, 1],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
      [3, 2],
      [4, 2],
      [4, 3],
      [5, 3],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 3],
      [2, 2],
      [3, 2],
      [4, 2],
      [4, 1],
      [4, 0],
      [5, 0],
      [5, 1],
    ],
    [
      [0, 3],
      [0, 2],
      [1, 2],
      [1, 1],
      [2, 1],
      [2, 0],
      [3, 0],
      [4, 0],
      [4, 1],
      [3, 1],
      [3, 2],
      [3, 3],
      [4, 3],
      [5, 3],
      [5, 2],
      [5, 1],
    ],
  ];
  const source = cylinder(scene, bright, -7.26, 0.25, 0, 0.62, 0.9);
  const goal = solid(scene, new T.IcosahedronGeometry(0.68, 1), light(0xffad2f), 7.38, 0.52, 0);
  let level = 0,
    pause = 0;
  const hands = s.people.map((p, i) => ({
    p,
    cursor: gridInput(p, col, row, i % 6, i % 4),
    edge: ring(scene, p.color, 0, 0.691, 0, 1.015, 0.081),
  }));
  function arrange() {
    const path = maps[level];
    for (const m of plates) {
      const { x, y } = m,
        j = path.findIndex(([a, b]) => a === x && b === y);
      m.bits = (x + y) % 2 ? 3 : 5;
      if (j >= 0) {
        const sides = [path[j - 1] || [-1, y], path[j + 1] || [6, y]];
        const direction = ([a, b]: number[]) => (a > x ? 1 : a < x ? 3 : b > y ? 2 : 0);
        m.bits = bit(direction(sides[0])) | bit(direction(sides[1]));
      }
      m.r = Math.floor(Math.random() * 4);
      if (j === 0) m.r = 0;
      if (j === 1) m.r = 1;
      m.axis.rotation.y = (-m.r * Math.PI) / 2;
      m.arms.forEach(({ arm }, i) => (arm.visible = !!(m.bits & bit(i))));
    }
    source.position.z = Z(path[0][1]);
    goal.position.z = Z(path.at(-1)![1]);
    s.mark('in', 'IN', -7.49, 1.41, source.position.z, '#55ffff');
    s.mark('out', 'OUT', 7.44, 1.59, goal.position.z, '#ffbd53');
  }
  arrange();
  function power() {
    plates.forEach((m) => (m.on = false));
    let x = 0,
      y = maps[level][0][1],
      enter = 3;
    while (x >= 0 && x < col && y >= 0 && y < row) {
      const tile = plates[idx(x, y)],
        bits = rotate(tile.bits, tile.r);
      if (tile.on || !(bits & bit(enter))) return false;
      tile.on = true;
      const d = Math.log2(bits ^ bit(enter));
      x += [0, 1, 0, -1][d];
      y += [-1, 0, 1, 0][d];
      enter = (d + 2) % 4;
    }
    return x === col && y === maps[level].at(-1)![1];
  }
  return (dt: number, t: number) => {
    goal.rotation.y += dt;
    if (pause > 0) {
      pause = Math.max(0, pause - dt);
      if (pause <= 0) {
        if (++level === maps.length) return s.finish('All reactors online!');
        arrange();
      }
    }
    for (const [i, { p, cursor, edge }] of hands.entries()) {
      const m = plates[cursor.step(dt)];
      edge.position.set(X(m.x), 0.696 + i * 0.004, Z(m.y));
      s.mark(p.id, p.name, X(m.x), 1.09, Z(m.y), p.color, true);
      if (!pause && (p.input.tap[0] || p.input.tap[1])) {
        m.r += p.input.tap[0] ? 1 : -1;
        s.buzz(p);
        sound('turn');
      }
    }
    if (!pause && power()) {
      pause = 1.4;
      s.burst(7.41, 1, goal.position.z, 0x26ffff, 38, 7);
      for (const { p } of hands) {
        p.score++;
        p.info = p.score + ' online';
      }
      sound('crowd');
    }
    for (const m of plates) {
      m.axis.rotation.y = mix(m.axis.rotation.y, (-m.r * Math.PI) / 2, dt * 18);
      const color = m.on ? bright : dark;
      m.joint.material = color;
      m.arms.forEach((a) => (a.tube.material = color));
    }
    s.headline = 'Circuit ' + (level + 1) + ' / 4';
    s.hint = pause
      ? 'Power restored!'
      : 'Move to a tile  ·  Space rotates right, Shift rotates left  ·  Link IN to OUT';
    if (t >= s.seconds && !pause) s.finish(level + ' circuits restored', false);
  };
}

export function tide(s: Stage) {
  const scene = s.scene;
  s.frame(30, 1.04, 0, 1, 0.54);
  s.bots(3);
  s.seconds = 90;
  const ocean = surface(0x11849e, 'water', 6);
  box(scene, ocean, 0, -0.59, 0, 40, 1, 30);
  scene.background = new T.Color(0x095c84);
  const slots = [0, 14, 4, 10, 2, 12, 5, 9];
  const land = Array.from({ length: 15 }, (_, i) => {
    const x = (i % 5) * 5.69 - 11.38,
      z = (Math.floor(i / 5) - 1) * 4.86 + ((i % 5) % 2 ? -0.54 : 0.08);
    const root = group(scene, x, 0, z),
      owner = s.people.findIndex((_, n) => slots[n] === i);
    s.model(i % 2 ? 'hex_grass' : 'hex_coast_A', 0, -0.04, 0, 1.93, (i % 3) * 2.094, root);
    s.model('trees_A_medium', 0.85, 0.032, 0.29, 0.85, i, root);
    s.model(
      owner >= 0
        ? owner % 2
          ? 'building_castle_blue'
          : 'building_castle_red'
        : i % 3
          ? 'building_tower_A_blue'
          : 'building_watermill_blue',
      -0.27,
      0.02,
      -0.04,
      owner >= 0 ? 0.62 : 0.77,
      0.59,
      root,
    );
    const edge = ring(root, 0xf4f6d4, 0, 0.122, 0, 2.097, 0.116);
    return { x, z, owner, edge, ships: owner < 0 ? 5 + (i % 6) : 23 };
  });
  const captains = s.people.map((p, i) => ({
    p,
    home: slots[i],
    cursor: gridInput(p, 5, 3, slots[i] % 5, Math.floor(slots[i] / 5)),
    turn: 2.24 + i * 0.51,
    cool: 0,
    selection: slots[i],
  }));
  const flotilla = Array.from({ length: 48 }, () => {
    const obj = group(scene);
    obj.visible = false;
    cylinder(obj, 0x653626, 0, 0.09, 0, 0.33, 0.29, 0.19, 8).scale.z = 1.9;
    cylinder(obj, 0xfce8b6, 0, 0.56, 0, 0.033, 1.12);
    const sail = cylinder(obj, light(0xffffff), 0, 0.69, 0, 0.013, 0.82, 0.398, 3);
    return { obj, sail, owner: 0, start: 0, end: 0, duration: 0, t: 0, n: 0 };
  });
  function sail(i: number, dest: number) {
    const c = captains[i],
      a = land[c.home],
      b = land[dest],
      m = flotilla.find((m) => !m.obj.visible);
    if (!m || a === b || a.owner !== i || a.ships < 4 || c.cool > 0) return;
    const n = Math.floor(a.ships / 2);
    a.ships -= n;
    Object.assign(m, {
      start: c.home,
      end: dest,
      n,
      owner: i,
      t: 0,
      duration: 0.74 + Math.hypot(a.x - b.x, a.z - b.z) / 7.83,
    });
    c.cool = 0.47;
    m.obj.visible = true;
    (m.sail.material as T.MeshBasicMaterial).color.set(c.p.color);
    m.obj.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    if (!c.p.cpu) {
      s.buzz(c.p);
      sound('rush');
    }
  }
  return (dt: number, t: number) => {
    ocean.map!.offset.y = t * 0.018;
    land.forEach((a, i) => {
      if (a.owner !== -1) a.ships = Math.min(99, a.ships + dt * 1.36);
      const color = s.people[a.owner]?.color || '#e6efeb';
      (a.edge.material as T.MeshBasicMaterial).color.set(color);
      s.mark('port' + i, String(Math.floor(a.ships)), a.x, 0.13, a.z + 1.24, color);
    });
    for (const [i, m] of flotilla.entries()) {
      if (!m.obj.visible) continue;
      m.t = Math.min(1, m.t + dt / m.duration);
      const a = land[m.start],
        b = land[m.end];
      const x = mix(a.x, b.x, m.t),
        z = mix(a.z, b.z, m.t);
      m.obj.position.set(x, 0.11 + 0.099 * Math.sin(t * 7), z);
      s.mark('ship' + i, String(m.n), x, 1.32, z, s.people[m.owner].color, true);
      if (m.t >= 1) {
        m.obj.visible = false;
        s.mark('ship' + i, '', 0, 0, 0);
        if (b.owner === m.owner) b.ships += m.n;
        else if (b.ships < m.n) {
          b.ships = m.n - b.ships;
          b.owner = m.owner;
          s.burst(x, 1, z, s.people[m.owner].color, 18);
          sound('kick');
        } else b.ships -= m.n;
      }
    }
    let alive = 0;
    captains.forEach((c, i) => {
      const { p } = c,
        owned = land.filter((q) => q.owner === i);
      const total = Math.floor(
        owned.reduce((a, b) => a + b.ships, 0) +
          flotilla.filter((f) => f.obj.visible && f.owner === i).reduce((n, m) => n + m.n, 0),
      );
      p.score = owned.length * 10000 + total;
      p.info = owned.length + ' ports · ' + total;
      if (owned.length || total) alive++;
      if (!owned.length) {
        p.hint = 'No port available';
        s.mark(p.id, '', 0, 0, 0);
        s.mark('base' + i, '', 0, 0, 0);
        return;
      }
      c.cool -= dt;
      if (land[c.home].owner !== i) c.home = land.indexOf(owned[0]);
      if (p.cpu) {
        c.turn -= dt;
        if (c.turn <= 0) {
          c.turn = 3.67 + Math.random() * 1.3;
          c.home = land.indexOf(owned.sort((a, b) => b.ships - a.ships)[0]);
          const origin = land[c.home];
          const cost = (q: typeof origin) => q.ships + Math.hypot(q.x - origin.x, q.z - origin.z) * 0.3;
          const target = land.filter((q) => q.owner !== i).sort((a, b) => cost(a) - cost(b))[0];
          if (target && target.ships < origin.ships * 0.64) sail(i, land.indexOf(target));
        }
      } else {
        c.selection = c.cursor.step(dt);
        const q = land[c.selection];
        if (p.input.tap[1] && q.owner === i) c.home = c.selection;
        if (p.input.tap[0]) sail(i, c.selection);
        p.hint =
          c.home === c.selection
            ? 'Move to a target port'
            : 'Sail with ' + Math.floor(land[c.home].ships / 2) + ' ships';
        s.mark(p.id, p.name + ' ▼', q.x, 2.56 + i * 0.06, q.z, p.color, true);
        const base = land[c.home];
        s.mark('base' + i, '⚑', base.x - 1.29, 1.24, base.z, p.color);
      }
    });
    s.headline = 'Island control';
    s.hint = 'Move the cursor  ·  Space sends half your fleet  ·  Shift sets your base on a friendly island';
    if (t >= s.seconds || alive < 2) s.finish();
  };
}
