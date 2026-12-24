import type { Stage } from './stage';
import { character } from './characters';
import { gems, ring } from './arcade';
type Point = { x: number; y: number };
const dark = 0x111728,
  white = 0xf8f5ea;
export function grid(s: Stage, step: number) {
  const surface = document.createElement('canvas');
  surface.width = s.width;
  surface.height = s.height;
  const c = surface.getContext('2d')!;
  c.fillStyle = '#0c182c';
  c.fillRect(0, 0, s.width, s.height);
  for (const side of [-1, 1]) {
    const x = side < 0 ? 0 : s.width;
    const light = c.createRadialGradient(x, s.height * 0.5, 5, x, s.height * 0.5, s.width * 0.6);
    light.addColorStop(0, side === 1 ? '#287de4a2' : '#d0246d82');
    light.addColorStop(1, '#05133400');
    c.fillStyle = light;
    c.fillRect(0, 0, s.width, s.height);
  }
  s.floor(surface, 0.09, 0.42, 0.28);
  const wire = s.mat(0x165074, 0.5, 0.3, 0.35);
  for (let x = 0; x <= s.width; x += step) s.part(s.decor, 'box', wire, x, 0.5, 0, 1, 1, s.height / s.sin);
  for (let y = 0; y <= s.height; y += step)
    s.part(s.decor, 'box', wire, s.width / 2, 0.5, s.z(y), s.width, 1, 1);
}
export function hockey(
  s: Stage,
  players: (Point & { team: string; color: string; name: string; dashTimer: number })[],
  puck: Point & { r: number; vx: number; vy: number },
  bumpers: (Point & { r: number })[],
) {
  for (const side of [-1, 1]) {
    const hot = s.neon(side < 0 ? 0xff5714 : 0x128aff);
    s.prop('gate' + side, 'box', hot, 600 + side * 524, 1, 0, 12, 4, 200 / s.sin);
    for (const sign of [-1, 1]) {
      s.prop(
        'board' + side + sign,
        'soft',
        hot,
        600 + side * 528,
        8,
        (sign * 175) / s.sin,
        16,
        18,
        150 / s.sin,
      );
    }
    s.prop('rail' + side, 'box', s.neon(0x37caff), 600, 5, (side * 254) / s.sin, 1050, 9, 8);
  }
  ring(s, 'center', { x: 600, y: 330 }, 94, 0x326b96);
  s.prop('line', 'box', 0x5087ac, 600, 1, 0, 4, 2, 500 / s.sin);
  bumpers.forEach((p, i) => {
    s.prop('stop' + i, 'drum', dark, p.x, 10, s.z(p.y), 56, 20, 56);
    ring(s, 'stopR' + i, p, p.r, 0x9734ff, 20);
  });
  players.forEach((p, i) => {
    const col = p.team === 'LEFT' ? 0xff5428 : 0x1580fc;
    s.prop('disk' + i, 'drum', col, p.x, 8, s.z(p.y), 48, 16, 48);
    s.prop('grip' + i, 'soft', s.mat(p.color, 0.44, 0.2), p.x, 21, s.z(p.y), 23, 20, 23);
    ring(s, 'rim' + i, p, p.dashTimer > 0 ? 36 : 23, col, 16);
    s.tag(p.name, p.x, p.y - 42);
  });
  for (let i = 1; i < 15; i++) {
    const x = puck.x - i * puck.vx * 0.01,
      y = puck.y - i * puck.vy * 0.01;
    if (x > 80 && x < 1120 && y > 80 && y < 580) s.dot(x, 6, s.z(y), 13 - i * 0.85, 0xff9909);
  }
  s.prop('puck', 'drum', s.neon(0xffb700), puck.x, 7, s.z(puck.y), puck.r * 2, 14, puck.r * 2);
  ring(s, 'puckTop', puck, 10, white, 15);
}
export function kitchen(s: Stage) {
  for (let i = 0; i < 20; i++)
    for (let j = 0; j < 11; j++)
      s.part(
        s.decor,
        'soft',
        (i + j) % 2 ? 0xc9a680 : 0xfce4bf,
        30 + i * 60,
        -9,
        s.z(30 + j * 60),
        59,
        18,
        59 / s.sin,
      );
  for (const [x, y, len] of [
    [185, 185, 128],
    [185, 475, 128],
    [600, 205, 129],
    [600, 455, 129],
    [1015, 330, 280],
  ]) {
    const z = s.z(y);
    s.part(s.decor, 'soft', 0x994025, x, 17, z, 154, 45, len);
    s.part(s.decor, 'soft', 0xfee0ae, x, 40, z, 164, 12, len + 8);
    s.part(s.decor, 'soft', x === 600 ? dark : 0xae6a41, x, 47, z, 143, 7, len - 12);
    if (x === 600) {
      for (let k = -4; k <= 4; k++) s.part(s.decor, 'box', 0x78808d, x + k * 14, 52, z, 6, 3, 96);
    } else if (x === 185) {
      for (let j = 0; j < 9; j++)
        s.part(
          s.decor,
          y === 185 ? 'drum' : 'rock',
          y === 185 ? 0xe44142 : j % 2 ? 0x49ac38 : 0x74d645,
          x + ((j % 3) - 1) * 40,
          59,
          z + (Math.floor(j / 3) - 1) * 32,
          33,
          y === 185 ? 14 : 34,
          33,
        );
    } else {
      for (const sign of [-1, 1]) s.part(s.decor, 'drum', white, x, 54, z + sign * 63, 79, 8, 79);
      for (let j = -4; j <= 4; j++)
        s.part(s.decor, 'soft', j % 2 ? white : 0xed3737, x + j * 18, 115, z - 110, 19, 16, 63);
    }
  }
}
function meal(s: Stage, id: string, item: string, x: number, y: number, z: number) {
  const salad = item === 'SALAD_BOWL';
  s.prop(id, 'drum', salad ? white : item === 'RAW_PATTY' ? 0xe43831 : 0x743323, x, y, z, 36, 12, 36);
  if (salad || item === 'COOKED_BURGER') {
    s.prop('lettuce' + id, 'rock', 0x48c132, x, y + 7, z, 39, 14, 39);
    if (!salad) s.prop('bun' + id, 'orb', 0xfeaf3b, x, y + 14, z, 36, 15, 36);
  }
}
export function cook(
  s: Stage,
  chefs: (Point & {
    vx: number;
    vy: number;
    name: string;
    color: string;
    facing: number;
    holding: string;
  })[],
  grills: (Point & { state: string; progress: number })[],
) {
  s.tag('RAW PATTY', 185, 226);
  s.tag('SALAD', 185, 516);
  s.tag('SERVE', 1015, 325);
  grills.forEach((p, i) => {
    if (p.state !== 'EMPTY') {
      meal(s, 'grill' + i, p.state === 'READY' ? 'COOKED_BURGER' : 'RAW_PATTY', p.x, 60, s.z(p.y));
      for (let j = 0; j < 9; j++)
        s.dot(p.x + Math.sin(j * 38 + s.time) * 14, 71 + ((j * 13 + s.time * 27) % 42), s.z(p.y), 4, white);
    }
    s.tag(
      p.state === 'COOKING' ? Math.round(p.progress * 100) + '%' : p.state === 'READY' ? 'READY' : 'GRILL',
      p.x,
      p.y + 42,
      p.state === 'READY' ? '#6effa9' : '#ffffff',
    );
  });
  chefs.forEach((p, i) => {
    const near =
      grills.some((g) => Math.abs(g.x - p.x) < 89 && Math.abs(g.y - p.y) < 68) || p.x < 271 || p.x > 930;
    character(s, { ...p, angle: p.facing }, i, 'chef', 0, near ? 51 : 0);
    if (p.holding !== 'NONE')
      meal(
        s,
        'tray' + i,
        p.holding,
        p.x + Math.cos(p.facing) * 31,
        near ? 89 : 38,
        s.z(p.y + Math.sin(p.facing) * 31),
      );
  });
}
export function trailGrid(
  s: Stage,
  snakes: { alive: boolean; body: Point[]; color: string }[],
  orbs: Point[],
  step: number,
) {
  gems(
    s,
    orbs.map((p) => ({ x: p.x * 20 + 10, y: p.y * 20 + 10 })),
    0xffbe2b,
  );
  snakes.forEach((p, i) => {
    if (!p.alive) return;
    p.body.forEach((cell, j) => {
      const tail = p.body[j + 1] ?? cell;
      const x = (tail.x + (cell.x - tail.x) * step) * 20 + 10,
        y = (tail.y + (cell.y - tail.y) * step) * 20 + 10;
      const size = j === 0 ? 20 : 17;
      s.prop(
        'seg' + i + '/' + j,
        'soft',
        s.mat(p.color, 0.37, 0.22, j ? 0.48 : 1),
        x,
        7,
        s.z(y),
        size,
        14,
        size / s.sin,
      );
      if (!j) s.prop('head' + i, 'soft', s.neon(white), x, 15, s.z(y), 13, 7, 13);
    });
  });
}
export function highway(
  s: Stage,
  lanes: { label: string; color: string }[],
  notes: { lane: number; targetTimeMs: number }[],
  flash: number[],
  ms: number,
  travel: number,
  start: number,
  hit: number,
) {
  for (let i = 0; i < 24; i++) {
    const h = 35 + Math.abs(Math.sin(s.time * 5 + i)) * 125;
    s.prop(
      'bar' + i,
      'soft',
      s.mat(i % 2 ? 0x3f2c9a : 0x175185, 0.3, 0.4, 0.4),
      30 + i * 49,
      h / 2,
      s.z(590),
      32,
      h,
      45,
    );
  }
  lanes.forEach((lane, i) => {
    const x = 397.5 + i * 135;
    s.prop('lane' + i, 'box', dark, x, 0, 0, 130, 12, 676);
    s.prop('strip' + i, 'box', s.neon(lane.color), x - 66, 7, 0, 3, 3, 676);
    s.prop(
      'key' + i,
      'drum',
      flash[i] > 0.1 ? s.neon(lane.color) : dark,
      x,
      13,
      s.z(hit + 12),
      80,
      13,
      80 / s.sin,
    );
    ring(s, 'ring' + i, { x, y: hit + 12 }, 40 + flash[i] * 6, lane.color, 19);
    s.tag(lane.label + ' · ' + (i + 1), x, hit, lane.color, 17);
    if (flash[i] > 0.1)
      for (let j = 0; j < 15; j++)
        s.dot(x + Math.sin(j * 17) * 55, 22 + (1 - flash[i]) * j * 8, s.z(hit), 7, lane.color);
  });
  let slot = 0;
  for (const n of notes) {
    const dt = n.targetTimeMs - ms;
    if (dt < -220 || dt > travel) continue;
    const y = hit - ((hit - start) * dt) / travel,
      x = 397.5 + 135 * n.lane;
    s.prop('beat' + slot++, 'soft', s.neon(lanes[n.lane].color), x, 25, s.z(y + 16), 94, 18, 34);
    s.tag(lanes[n.lane].label, x, y, '#ffffff', 15);
  }
}
