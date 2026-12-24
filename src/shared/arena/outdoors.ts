import * as T from 'three';
import type { Stage } from './stage';

export function stadium(s: Stage, pitch: HTMLCanvasElement) {
  const c = pitch.getContext('2d')!;
  c.save();
  c.globalCompositeOperation = 'screen';
  c.fillStyle = '#185026';
  c.fillRect(65, 48, 1070, 584);
  c.globalCompositeOperation = 'source-over';
  for (let j = 0; j < 48000; j++) {
    c.fillStyle = j % 2 ? '#b2ee8840' : '#0538293a';
    c.fillRect(91 + Math.random() * 1017, 71 + Math.random() * 537, 0.9, 2);
  }
  c.strokeStyle = '#f7ffec';
  c.lineWidth = 2;
  for (const d of [-1, 1]) {
    const x = 600 + d * 510;
    c.strokeRect(x, 272, -d * 54, 136);
    c.beginPath();
    c.arc(x - d * 85, 340, 3, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(x - d * 85, 340, 62, d === 1 ? 2.18 : -0.96, d === 1 ? 4.1 : 0.96);
    c.stroke();
    for (const sign of [-1, 1]) {
      c.beginPath();
      c.arc(x, 340 + sign * 270, 13, 0, Math.PI * 2);
      c.stroke();
    }
  }
  // Bake intersecting light pools into the turf albedo. Cast shadows still
  // come from the scene light and move with the athletes.
  c.globalCompositeOperation = 'screen';
  for (const x of [96, 1104])
    for (const y of [72, 608]) {
      const pool = c.createRadialGradient(x, y, 20, x, y, 440);
      pool.addColorStop(0, '#a9ffda45');
      pool.addColorStop(1, '#8efed300');
      c.fillStyle = pool;
      c.fillRect(66, 49, 1068, 582);
      const z = s.z(y),
        sign = x < 600 ? -1 : 1;
      s.part(s.decor, 'drum', 0xffffff, x, 18, z, 2.6, 36, 2.6);
      s.part(s.decor, 'box', 0xff8e19, x + sign * 7, 31, z, 15, 10, 2);
      const poleX = x + sign * 66;
      const metal = s.mat(0x36485a, 0.55, 0.26);
      s.part(s.decor, 'drum', metal, poleX, 35, z, 7, 70, 7);
      s.part(s.decor, 'soft', metal, poleX, 70, z, 45, 12, 36);
      for (let i = -2; i <= 2; i++)
        for (let k = -1; k <= 1; k++)
          s.part(s.decor, 'orb', s.neon(0xfff5cb), poleX + 8 * i, 77, z + 10 * k, 7);
      // A line of photographers along the touchline.
      for (let j = 0; j < 6; j++) {
        const at = z + (y < 340 ? 1 : -1) * 29 * j;
        s.part(s.decor, 'soft', j % 2 ? 0x245b94 : 0xffc613, poleX, 9, at, 13, 16, 13);
        s.part(s.decor, 'orb', 0xe2a47c, poleX, 21, at, 10);
        s.part(s.decor, 'drum', metal, poleX - sign * 10, 16, at, 6, 18, 6).rotation.z = Math.PI / 2;
      }
    }
  c.restore();
  // Turf scatters the stadium light. Keep the glossy room reflections on
  // the metalwork without bleaching the grass or losing the white lines.
  const grass = s.floor(pitch, 0.12, 0.97, 0).material;
  if (grass instanceof T.MeshStandardMaterial) {
    grass.envMapIntensity = 0.12;
    grass.roughnessMap = null;
  }
  for (const side of [-1, 1]) {
    const x = 600 + side * 510,
      net = s.mat(0xd9f3ff, 0.15, 0.7, 0.35);
    for (const z of [-95, 95]) {
      s.part(s.decor, 'drum', 0xffffff, x, 22, s.z(340 + z), 5, 44, 5);
      s.part(s.decor, 'box', net, x + side * 20, 42, s.z(340 + z), 42, 3, 3);
    }
    s.part(s.decor, 'box', 0xffffff, x, 44, 0, 5, 5, 190 / s.sin);
    for (let j = -95; j <= 95; j += 10) {
      s.part(s.decor, 'box', net, x + side * 42, 22, j / s.sin, 1.1, 44, 1);
      s.part(s.decor, 'box', net, x + side * 21, 43, j / s.sin, 42, 1, 1);
    }
    for (let j = 0; j <= 44; j += 9) s.part(s.decor, 'box', net, x + side * 42, j, 0, 1, 1, 190 / s.sin);
    for (let j = 0; j < 18; j++) {
      const z = s.z(340 + side * 301);
      s.part(s.decor, 'box', s.neon(j % 2 ? 0x0746ad : 0x13b4b1), 32 + j * 67, 6, z, 65, 15, 9);
    }
    for (let row = 0; row < 5; row++)
      for (let j = 0; j < 124; j++) {
        const color = [0xe75434, 0x2c5abd, 0xe3e9ff, 0x254059, 0xffb630][Math.floor(Math.random() * 5)];
        s.part(
          s.decor,
          'rock',
          color,
          6 + j * 9.7,
          6 + row * 4,
          s.z(340 + side * (312 + row * 8)),
          8,
          11,
          8,
        );
      }
  }
}

export function celebration(s: Stage, remaining: number, color: number) {
  const t = 1.6 - remaining;
  for (let i = 0; i < 180; i++) {
    const y = Math.sin((t * Math.PI) / 1.6) * (48 + ((i * 47) % 110));
    const x = ((i * 271) % 1200) + Math.sin(i * 6.4 + t * 2.1) * t * 44;
    const z = (i % 2 ? -1 : 1) * (370 - t * ((i * 91) % 240));
    s.dot(x, y, z, 4 + (i % 4), i % 3 ? color : 0xffdd69);
  }
}

// Layer the painted sky, distant crags and lit geometry at different depths.
export function landscape(s: Stage, beach = false) {
  const bg = document.createElement('canvas');
  bg.width = 1440;
  bg.height = 810;
  const c = bg.getContext('2d')!;
  const sky = c.createLinearGradient(0, 0, 0, 810);
  const colors = beach
    ? ['#1885db', '#6ad6fa', '#fff1b0', '#17b8c1', '#007298']
    : ['#151932', '#675178', '#f58554', '#ffcf87', '#2a293e'];
  [0, 0.34, 0.58, 0.73, 1].forEach((v, i) => sky.addColorStop(v, colors[i]));
  c.fillStyle = sky;
  c.fillRect(0, 0, 1440, 810);
  const x = beach ? 1000 : 813,
    y = beach ? 285 : 376;
  const glow = c.createRadialGradient(x, y, 38, x, y, 325);
  glow.addColorStop(0, '#fff8c2');
  glow.addColorStop(0.16, '#ffe8a995');
  glow.addColorStop(1, '#ffc78500');
  c.fillStyle = glow;
  c.fillRect(0, 0, 1440, 810);
  c.fillStyle = '#fffbd9';
  c.beginPath();
  c.arc(x, y, 49, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 110; i++) {
    c.fillStyle = beach ? '#ffffff2a' : '#ffb8861c';
    c.beginPath();
    c.ellipse(
      Math.random() * 1440,
      80 + Math.random() * 370,
      40 + Math.random() * 160,
      1 + Math.random() * 8,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  for (let i = 0; i < 3; i++) {
    c.fillStyle = (beach ? ['#4e9fae', '#3d97ae', '#227c90'] : ['#994e59', '#633956', '#43304a'])[i];
    c.beginPath();
    c.moveTo(0, 810);
    for (let k = 0; k < 1500; k += 15)
      c.lineTo(k, (beach ? 580 : 480) + i * 65 - 80 * Math.cos(k * 0.008 + i * 0.87) - Math.random() * 33);
    c.lineTo(1440, 810);
    c.fill();
  }
  if (beach) {
    c.fillStyle = '#1bb6c8';
    c.fillRect(0, 552, 1440, 258);
    for (let j = 0; j < 390; j++) {
      c.fillStyle = '#e4ffff75';
      c.fillRect(Math.random() * 1440, 552 + Math.random() * 230, Math.random() * 87, 2);
    }
  }
  s.scene.background = s.texture(bg);
  s.scene.fog = new T.Fog(beach ? 0x8be1ff : 0xc07774, 3080, 4020);
  if (beach) {
    const sand = s.surface(0xfbc976, 1);
    s.part(s.decor, 'box', sand, 600, s.y(595) - 43, 0, 1550, 86, 820);
    for (const x of [60, 1140]) {
      s.part(s.decor, 'drum', 0x945731, x, s.y(595) + 104, -245, 25, 270, 25).rotation.z =
        x === 60 ? -0.16 : 0.16;
      for (let i = 0; i < 9; i++) {
        const a = (i * Math.PI * 2) / 9;
        const leaf = s.part(
          s.decor,
          'orb',
          i % 2 ? 0x0b724e : 0x48b847,
          x + 53 * Math.cos(a),
          s.y(595) + 226,
          -245 + 53 * Math.sin(a),
          160,
          15,
          34,
        );
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = -a;
        leaf.rotation.z = -0.24;
      }
    }
    s.part(s.decor, 'drum', 0x192943, 600, s.y(595) + 88, 0, 11, 178, 11);
    for (let j = 0; j <= 10; j++)
      s.part(s.decor, 'box', 0xf9fbff, 600, s.y(420) - j * 14, 0, 5, j ? 2 : 9, 310);
    for (let j = -155; j <= 155; j += 31) s.part(s.decor, 'box', 0xf7ebdf, 600, s.y(490), j, 2, 143, 2);
    return;
  }
  const wall = s.surface(0x585069, 0.95);
  for (let j = 0; j < 14; j++) {
    const x = j * 97 - 25,
      z = -455 - (j % 3) * 100,
      top = -265 + 58 * Math.sin(j * 1.37) + 200 * Math.pow(Math.abs(x - 600) / 600, 2);
    if (j === 6 || j === 8) continue;
    s.part(s.decor, 'drum', wall, x, top - 305, z, 92, 610, 92);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      s.part(s.decor, 'box', wall, x + 51 * Math.cos(a), top + 13, z + 51 * Math.sin(a), 15, 25, 16);
    }
    for (let k = 0; k < 3; k++) s.part(s.decor, 'drum', wall, x, top - k * 62, z, 106, 8, 106);
    s.part(s.decor, 'drum', 0x262437, x, top, z, 111, 18, 111);
    s.part(s.decor, 'tip', 0x343049, x, top + 67, z, 95, 135, 95);
    s.part(s.decor, 'box', 0x211e33, x, top + 143, z, 3, 67, 3);
    s.part(s.decor, 'box', j % 2 ? 0x9f2341 : 0x224584, x + 23, top + 164, z, 46, 20, 4);
    for (let k = 0; k < 4; k++)
      for (const side of [-1, 1]) {
        s.part(s.decor, 'box', s.neon(0xff8326), x + side * 18, top - 31 - k * 61, z + 43, 7, 23, 4);
      }
  }
}

export function rampart(s: Stage, x: number, y: number, w: number, h: number) {
  const depth = 88;
  const stone = s.surface(0x504859, 1.1, 0.98);
  const n = Math.ceil(w / 48);
  for (let j = 0; j < n; j++)
    s.part(s.decor, 'soft', stone, x + ((j + 0.5) * w) / n, s.y(y) - h / 2, 0, w / n - 1, h, depth);
  s.part(s.decor, 'box', 0xad8058, x + w / 2, s.y(y), 0, w + 3, 4, depth + 2);
  s.part(s.decor, 'box', 0x282534, x + w / 2, s.y(y) - h, 0, w - 10, 7, depth);
  if (w > 600)
    for (let k = 0; k < 6; k++) {
      const at = x + 20 + ((w - 40) * k) / 5;
      s.part(s.decor, 'drum', 0x2c2631, at, s.y(y) + 22, -38, 7, 46, 7);
      s.part(s.decor, 'drum', 0x533643, at, s.y(y) + 43, -38, 18, 10, 18);
      s.part(s.decor, 'orb', s.neon(0xff5e15), at, s.y(y) + 54, -38, 13, 22, 13);
      s.part(s.decor, 'tip', s.neon(0xffda7b), at, s.y(y) + 63, -37, 10, 24, 10).rotation.z = -0.25;
    }
  for (const at of [x + 18, x + w - 18]) {
    s.part(s.decor, 'soft', 0x242335, at, s.y(y) - h - 14, 0, 28, 25, 50);
    s.part(s.decor, 'jewel', s.neon(0xff8d22), at, s.y(y) - h - 13, 27, 13, 19, 7);
    s.part(s.decor, 'box', 0x8e2043, at, s.y(y) - h - 45, 0, 19, 49, 3);
  }
}
export function embers(s: Stage) {
  for (let k = 0; k < 100; k++)
    s.dot(
      (k * 257 + s.time * 13) % 1250,
      ((s.time * (18 + (k % 20)) + k * 129) % 635) - 330,
      70,
      1 + (k % 3),
      0xff9340,
    );
}

interface Block {
  body: { position: { x: number; y: number }; angle: number };
  w: number;
  h: number;
  material: string;
  team?: string;
  alive?: boolean;
}
export function siege(
  s: Stage,
  blocks: Block[],
  trail: { x: number; y: number }[],
  bursts: { x: number; y: number; age: number }[],
) {
  blocks.forEach((b, i) => {
    if (b.alive === false) return;
    const { x, y } = b.body.position;
    const group = s.get('brick' + i, () => {
      const g = new T.Group();
      const team = b.team === 'GREEN' ? 0x2bf381 : 0xbd4aff;
      if (b.material === 'hero') {
        s.part(g, 'soft', s.mat(0x8998ac, 0.65, 0.25), 0, 0, 0, 23, 23, 23);
        s.part(g, 'soft', 0x151528, 0, 0, 11, 23, 8, 3);
        s.part(g, 'soft', s.neon(team), 0, 0, 13, 15, 3, 2);
        s.part(g, 'orb', team, 0, 14, 0, 9, 10, 18);
        s.part(g, 'box', 0xe7ba69, 0, 0, 15, 3, 20, 3);
      } else if (b.material === 'boulder') {
        s.part(g, 'rock', 0x302728, 0, 0, 0, 35);
        s.part(g, 'hoop', s.neon(0xff5423), 0, 0, 0, 36, 43, 36).rotation.x = 1.5;
      } else {
        const tnt = b.material === 'tnt',
          stone = b.material === 'stone';
        s.part(g, 'soft', stone ? 0x938994 : tnt ? 0xa31722 : 0x955638, 0, 0, 0, b.w, b.h, 34);
        for (const d of [-1, 1]) {
          s.part(
            g,
            'box',
            0x36313b,
            b.w > b.h ? d * b.w * 0.36 : 0,
            b.w > b.h ? 0 : d * b.h * 0.32,
            0,
            b.w > b.h ? 7 : b.w + 1,
            b.w > b.h ? b.h + 1 : 6,
            36,
          );
          s.part(g, 'orb', 0xebae4a, b.w > b.h ? d * b.w * 0.36 : 0, b.w > b.h ? 0 : d * b.h * 0.32, 19, 4);
        }
        if (tnt) s.part(g, 'jewel', s.neon(0xff5722), 0, 0, 19, 18);
      }
      return g;
    });
    group.position.set(x, s.y(y), 0);
    group.rotation.z = -b.body.angle;
    if (b.material === 'tnt') s.tag('TNT', x, y, '#ffda72', 10);
  });
  trail.forEach((p, i) => s.dot(p.x, s.y(p.y), 18, 2 + (6 * i) / trail.length, 0xff9838));
  bursts.forEach((p, i) => {
    const r = p.age * 305;
    s.prop('burst' + i, 'hoop', s.neon(0xff6822), p.x, s.y(p.y), 10, r * 2, 40, r * 2).rotation.x = 1.57;
    for (let j = 0; j < 54; j++)
      s.dot(
        p.x + (r * Math.cos(j * 9) * ((j % 4) + 1)) / 4,
        s.y(p.y) + r * Math.sin(j * 9),
        30,
        22 * (1 - p.age / 0.55),
        j % 2 ? 0xffc434 : 0xff4513,
      );
  });
  embers(s);
}
