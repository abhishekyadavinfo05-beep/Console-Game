import * as T from 'three';
import type { Stage } from './stage';
type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
const metal = 0x344258,
  dark = 0x11192e,
  white = 0xf4f8ff;
export function ring(s: Stage, id: string, p: Point, r: number, color: string | number, height = 1) {
  s.prop(id, 'hoop', s.neon(color), p.x, height, s.z(p.y), 2 * r, 35, (2 * r) / s.sin).castShadow = false;
}
export function gems(s: Stage, items: Point[], color: number) {
  items.forEach((p, i) => {
    const y = 14 + Math.sin(s.time * 4 + i) * 4;
    s.prop('gem' + i, 'jewel', s.mat(color, 0.48, 0.15, 0.6), p.x, y, s.z(p.y), 21, 29, 21).rotation.y =
      s.time * 3;
    ring(s, 'halo' + i, p, 14, color);
    s.dot(p.x + 6, y + 8, s.z(p.y), 4, white);
  });
}
export function traces(s: Stage, items: (Point & { r: number; color: string })[]) {
  items.forEach((p, i) => ring(s, 'wave' + i, p, p.r, p.color, 6));
}
export function rails(s: Stage, pad: number) {
  const deck = s.decor,
    w = s.width - 2 * pad,
    h = (s.height - 2 * pad) / s.sin;
  for (const sign of [-1, 1]) {
    // Power cells, warning lights and joints sit beyond the collision rails.
    const molten = s.theme === 'warm';
    for (let i = 0; i < 23; i++) {
      const x = pad + ((i + 0.5) * w) / 23,
        z = sign * (h / 2 + 31);
      s.part(deck, 'soft', metal, x, 6, z, w / 23 - 3, 18, 26);
      for (let j = -2; j <= 2; j++) {
        s.part(deck, 'box', molten ? s.neon(0xdc4118) : dark, x + 6 * j, 16, z, 3.4, 2, 17).rotation.y =
          0.3;
      }
    }
    for (let i = 0; i < 11; i++) {
      const x = s.width / 2 + sign * (w / 2 + 32),
        z = ((i - 5) * h) / 11;
      s.part(deck, 'soft', dark, x, 11, z, 28, 27, h / 11 - 4);
      s.part(deck, 'drum', metal, x, 26, z, 24, 8, 24);
      s.part(deck, 'drum', s.neon(molten ? 0xff731b : 0x147bf3), x, 31, z, 14, 3, 14);
    }
    for (const [x, z, a, b] of [
      [s.width / 2, sign * (h / 2 + 7), w + 28, 14],
      [s.width / 2 + sign * (w / 2 + 7), 0, 14, h],
    ]) {
      s.part(deck, 'box', metal, x, 7, z, a, 16, b);
      s.part(deck, 'box', s.neon(sign > 0 ? 0xff4356 : 0x17cdff), x, 16, z, a, 2, b);
    }
  }
}
export function vault(
  s: Stage,
  beams: { x1: number; y1: number; x2: number; y2: number; warnTimer: number }[],
) {
  beams.forEach((b, i) => {
    const dx = b.x2 - b.x1,
      dz = (b.y2 - b.y1) / s.sin;
    const warn = b.warnTimer > 0;
    const m = s.neon(warn ? 0xffad14 : 0xff112f);
    const length = Math.hypot(dx, dz),
      angle = -Math.atan2(dz, dx);
    const x = (b.x1 + b.x2) / 2,
      z = s.z((b.y1 + b.y2) / 2);
    s.prop('laser' + i, 'box', m, x, 12, z, length, warn ? 2 : 6, warn ? 2 : 6).rotation.y = angle;
    if (!warn) s.prop('core' + i, 'box', s.neon(0xffeae9), x, 15, z, length, 2, 2).rotation.y = angle;
    for (const end of [1, 2]) {
      const ex = end === 1 ? b.x1 : b.x2,
        ez = s.z(end === 1 ? b.y1 : b.y2);
      s.prop('emitter' + i + end, 'drum', metal, ex, 9, ez, 28, 18, 28);
      s.prop('cap' + i + end, 'drum', m, ex, 20, ez, 18, 4, 18);
    }
  });
}
export function barrage(
  s: Stage,
  meteors: { tx: number; ty: number; radius: number; maxDelay: number; delay: number }[],
  craters: (Point & { r: number })[],
) {
  for (let i = 0; i < 80; i++) {
    const phase = (s.time * 0.46 + i * 0.193) % 1;
    s.dot(
      (i * 43) % 1200,
      phase * 177,
      (i % 2 ? 1 : -1) * (358 + Math.sin(i * 18) * 19),
      5 * (1 - phase),
      0xff8124,
    );
  }
  craters
    .slice(-20)
    .forEach((p, i) =>
      s.prop('pit' + i, 'drum', 0x1e1017, p.x, 0.5, s.z(p.y), p.r * 2, 1, (p.r * 2) / s.sin),
    );
  meteors.forEach((p, i) => {
    const fraction = Math.max(0.001, p.delay / p.maxDelay);
    const point = { x: p.tx, y: p.ty };
    ring(s, 'warning' + i, point, p.radius, 0xff2320, 2);
    ring(s, 'timer' + i, point, p.radius * (1 - fraction), 0xffaa13, 2);
    const z = s.z(p.ty),
      y = 18 + fraction * 620,
      x = p.tx + fraction * 165;
    s.prop('meteor' + i, 'rock', s.mat(0x431c16, 0.45, 0.6, 0.6), x, y, z, 46).rotation.set(
      s.time * 3,
      i,
      s.time * 4,
    );
    for (let j = 0; j < 19; j++)
      s.dot(
        x + j * 1.6 + Math.sin(j * 4 + s.time * 15) * 12,
        y + j * 6,
        z + 8,
        27 - j,
        j % 3 ? 0xff5311 : 0xffc123,
      );
  });
}
export function satellite(
  s: Stage,
  radius: number,
  pods: (Point & {
    radius: number;
    angle: number;
    fallScale: number;
    fallSpin: number;
    name: string;
    color: string;
    dashTimer: number;
    dashCooldown: number;
  })[],
) {
  s.prop('base', 'drum', s.mat(metal, 0.65, 0.28), 600, -25, 0, radius * 2, 50, (radius * 2) / s.sin);
  s.prop('top', 'drum', dark, 600, -1, 0, radius * 2 - 8, 3, (radius * 2) / s.sin);
  for (let j = 1; j <= 4; j++)
    ring(s, 'track' + j, { x: 600, y: 340 }, (radius * j) / 4, j === 4 ? 0x00c7fa : 0x1a3656, 3);
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 12;
    s.prop(
      'pad' + j,
      'box',
      s.neon(j % 3 ? 0x596ee9 : 0xff298a),
      600 + radius * Math.sin(a),
      -19,
      (radius * Math.cos(a)) / s.sin,
      24,
      10,
      6,
    ).rotation.y = a;
  }
  pods.forEach((p, i) => {
    if (p.fallScale <= 0) return;
    const g = s.get('pod' + i, () => {
      const ship = new T.Group();
      s.part(ship, 'drum', metal, 0, 6, 0, 48, 15, 48);
      s.part(ship, 'hoop', s.neon(p.color), 0, 12, 0, 52, 95, 52);
      s.part(ship, 'orb', s.mat(p.color, 0.5, 0.23), 0, 15, 0, 43, 23, 43);
      s.part(ship, 'orb', s.mat(0x173151, 0.65, 0.1), 0, 23, 0, 24, 18, 24);
      s.part(ship, 'tip', s.neon(white), 20, 18, 0, 12, 18, 12).rotation.z = -Math.PI / 2;
      for (const d of [-1, 1]) s.part(ship, 'soft', s.neon(p.color), -21, 12, d * 10, 13, 9, 9);
      return ship;
    });
    g.position.set(p.x, 5 + Math.sin(s.time * 5 + i) * 1.8, s.z(p.y));
    g.rotation.y = -p.angle + p.fallSpin;
    g.scale.setScalar((p.fallScale * p.radius) / 25);
    if (p.fallScale === 1) {
      s.tag(p.name, p.x, p.y - 45, p.dashCooldown > 0 ? '#a2aac5' : '#ffffff');
      if (p.dashTimer > 0)
        for (let k = 0; k < 16; k++)
          s.dot(p.x - Math.cos(p.angle) * k * 4, 10, s.z(p.y - Math.sin(p.angle) * k * 4), 18 - k, p.color);
    }
  });
}
export function bunkers(s: Stage, walls: Rect[]) {
  // Fortified concrete apron with corner stripes and drainage grates.
  for (const sign of [-1, 1]) {
    const z = (sign * (s.height / 2 - 14)) / s.sin;
    for (let i = 0; i < 40; i++) {
      s.part(s.decor, 'box', i % 2 ? 0xfab538 : dark, i * 30 + 15, 2, z, 25, 4, 16).rotation.y = 0.26;
    }
    for (let j = 0; j < 14; j++) {
      const x = s.width / 2 + sign * (s.width / 2 - 15);
      s.part(s.decor, 'soft', metal, x, 4, s.z(39 + j * 46), 20, 11, 39);
      for (let l = -2; l <= 2; l++) s.part(s.decor, 'box', dark, x, 10, s.z(39 + j * 46) + l * 6, 14, 1, 3);
    }
  }
  for (const p of walls) {
    const x = p.x + p.w / 2,
      z = s.z(p.y + p.h / 2);
    s.part(s.decor, 'soft', 0x645e56, x, 12, z, p.w, 24, p.h / s.sin);
    s.part(s.decor, 'soft', 0xad9781, x, 24, z, p.w - 5, 8, p.h / s.sin - 4);
    for (const sign of [-1, 1])
      for (let i = -2; i <= 2; i++)
        s.part(s.decor, 'box', 0x453f38, x + i * 7, 29, z + sign * p.h * 0.34, 4, 3, 21);
  }
}
export function combat(
  s: Stage,
  tanks: (Point & {
    color: string;
    angle: number;
    recoil: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    name: string;
    invulnTimer: number;
    tripleTimer: number;
  })[],
  shells: (Point & { color: string })[],
  crates: (Rect & { alive: boolean })[],
  items: (Point & { kind: string })[],
) {
  crates.forEach((c, i) => {
    if (!c.alive) return;
    const x = c.x + c.w / 2,
      z = s.z(c.y + c.h / 2);
    s.prop('crate' + i, 'soft', 0xb76a2f, x, 11, z, c.w, 22, c.h / s.sin);
    for (const d of [-1, 1])
      s.prop('brace' + d + i, 'box', 0x68422b, x, 22, z, c.w * 1.24, 4, 6).rotation.y = d * 0.8;
  });
  items.forEach((p, i) => {
    const col = p.kind === 'TRIPLE' ? 0xfba924 : p.kind === 'SHIELD' ? 0x21adfc : 0x37ce73;
    s.prop('supply' + i, 'soft', s.neon(col), p.x, 12, s.z(p.y), 27).rotation.y = s.time * 2;
    s.tag(p.kind, p.x, p.y - 30, whiteText, 11);
  });
  tanks.forEach((p, i) => {
    if (!p.alive) return;
    const tank = s.get('tank' + i, () => {
      const g = new T.Group();
      for (const d of [-1, 1]) {
        s.part(g, 'soft', dark, 0, 7, d * 17, 50, 15, 11);
        for (let j = -3; j <= 3; j++) s.part(g, 'box', metal, j * 7, 15, d * 17, 3, 2, 11);
      }
      s.part(g, 'soft', p.color, 0, 13, 0, 47, 16, 32);
      s.part(g, 'soft', s.mat(p.color, 0.42, 0.27), -3, 24, 0, 32, 15, 26);
      s.part(g, 'drum', metal, -7, 32, 0, 14, 3, 14);
      s.part(g, 'box', s.neon(0xfaeeb5), 5, 31, 0, 4, 4, 14);
      const gun = s.part(g, 'drum', dark, 24, 24, 0, 7, 32, 7);
      gun.rotation.z = Math.PI / 2;
      return Object.assign(g, { gun });
    });
    tank.gun.position.x = 24 - Math.min(8, p.recoil * 44);
    tank.position.set(p.x, 0, s.z(p.y));
    tank.rotation.y = -p.angle;
    if (p.invulnTimer > 0 || p.tripleTimer > 0)
      ring(s, 'def' + i, p, 31, p.invulnTimer > 0 ? 0x40aaff : 0xffce30);
    s.tag(p.name, p.x, p.y - 49);
    const c = s.hud;
    c.fillStyle = '#151323';
    c.fillRect(p.x - 23, p.y - 37, 46, 5);
    c.fillStyle = p.color;
    c.fillRect(p.x - 23, p.y - 37, (46 * p.hp) / p.maxHp, 5);
  });
  shells.forEach((p, i) => s.prop('shell' + i, 'orb', s.neon(p.color), p.x, 12, s.z(p.y), 13));
}
const whiteText = '#ffffff';
export function speedway(s: Stage, trees: (Point & { r: number })[], pads: (Point & { angle: number })[]) {
  for (const side of [-1, 1]) {
    for (let k = 0; k < 14; k++) {
      const x = 170 + k * 66;
      const z = (side * (s.height / 2 - 21)) / s.sin;
      s.part(s.decor, 'soft', 0x202b3c, x, 8, z, 61, 18, 28);
      for (let row = -1; row <= 1; row++)
        for (let i = -3; i <= 3; i++)
          s.part(
            s.decor,
            'rock',
            [0xf5672d, 0x36acfb, 0xffe995, 0x7f9aac][(k + i + row + 8) % 4],
            x + i * 8,
            19 + row * 2,
            z + row * 8,
            6,
            12,
            6,
          );
    }
  }
  trees.forEach((p) => {
    const z = s.z(p.y);
    s.part(s.decor, 'drum', 0x65361f, p.x, 15, z, 8, 30, 8);
    for (let j = 0; j < 3; j++)
      s.part(
        s.decor,
        'tip',
        [0x125b41, 0x218651, 0x39a94a][j],
        p.x,
        26 + j * 12,
        z,
        p.r * (2 - j * 0.4),
        45,
        p.r * (2 - j * 0.4),
      );
  });
  for (const pad of pads)
    for (let i = -1; i <= 1; i++)
      for (const sign of [-1, 1]) {
        s.part(
          s.decor,
          'box',
          s.neon(0x16fafe),
          pad.x + i * 19,
          2,
          s.z(pad.y) + sign * 10,
          5,
          3,
          28,
        ).rotation.y = sign * Math.cos(pad.angle) * -0.66;
      }
}
export function race(
  s: Stage,
  cars: (Point & {
    color: string;
    name: string;
    angle: number;
    nitroActive: number;
    steerVisual: number;
  })[],
  smoke: (Point & { r: number })[],
) {
  cars.forEach((p, i) => {
    const g = s.get('car' + i, () => {
      const car = new T.Group();
      s.part(car, 'soft', p.color, 0, 7, 0, 45, 11, 22);
      s.part(car, 'soft', s.mat(0x142233, 0.52, 0.15), -1, 14, 0, 23, 8, 19);
      s.part(car, 'soft', p.color, -3, 18, 0, 12, 2, 18);
      s.part(car, 'box', dark, -21, 14, 0, 5, 3, 28);
      for (const sign of [-1, 1]) {
        s.part(car, 'box', s.neon(white), 20, 10, sign * 7, 5, 3, 6);
        s.part(car, 'box', s.neon(0xff2233), -22, 8, sign * 7, 2, 3, 7);
        for (const d of [-1, 1])
          s.part(car, 'drum', dark, d * 13, 5, sign * 11, 11, 5, 11).rotation.x = 1.57;
      }
      return car;
    });
    g.position.set(p.x, 0, s.z(p.y));
    g.rotation.y = -p.angle;
    g.rotation.x = p.steerVisual * 0.07;
    s.tag(p.name, p.x, p.y - 34);
    if (p.nitroActive > 0)
      for (let j = 0; j < 12; j++)
        s.dot(
          p.x - Math.cos(p.angle) * (20 + j * 3),
          8,
          s.z(p.y - Math.sin(p.angle) * (20 + j * 3)),
          14 - j,
          0x1ddaef,
        );
  });
  smoke.slice(-60).forEach((p) => s.dot(p.x, 5, s.z(p.y), p.r, 0x999aa2));
}
