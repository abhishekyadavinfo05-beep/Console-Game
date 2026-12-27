import * as T from 'three';
import {
  type Stage,
  solid,
  box,
  ball,
  group,
  surface,
  clamp,
  tau,
  mix,
  shade,
  light,
  metal,
} from './stage';
import { sound } from '../connection';

export function coast(s: Stage) {
  const world = s.scene;
  s.seconds = 100;
  s.bots(4);
  s.frame(51, 1.01, 0, 0.2, 0.8);
  world.background = new T.Color(0x076a8a);
  // Each local party shares the circuit. A lone driver can see the next bend over the spoiler.
  const chase = s.room.roster.length === 1 && s.motion;
  const look = new T.Vector3();
  if (chase) {
    s.view = new T.PerspectiveCamera(56, 16 / 9, 0.1, 164);
    world.fog = new T.Fog(0xa7deef, 14, 52);
    world.background = new T.Color(0x83c8e9);
    for (let j = 0; j < 18; j++) {
      const a = (j * tau) / 18,
        x = Math.cos(a) * 36,
        z = Math.sin(a) * 31;
      s.model('mountain_A_grass_trees', x, -1.5, z, 5.9 + Math.sin(j * 4) * 2.8, a);
      if (j % 2) s.model('cloud_big', x * 0.84, 7.1 + Math.sin(j) * 2.6, z * 0.88, 2.42, a);
    }
  }
  const water = surface(0x139bc5, 'water', 12);
  box(world, water, 0, -1.03, 0, 140, 0.25, 140);
  const course = new T.CatmullRomCurve3(
    [
      [-6, 10],
      [7, 10],
      [15, 9],
      [19, 4],
      [17, -3],
      [12, -8],
      [6, -9],
      [-1, -5],
      [-8, -7],
      [-14, -8],
      [-19, -4],
      [-19, 4],
      [-15, 9],
    ].map(([x, z]) => new T.Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.48,
  );
  course.arcLengthDivisions = 960;
  const len = course.getLength(),
    u = (d: number) => (((d / len) % 1) + 1) % 1;
  const xy = (d: number, lateral = 0) => {
    const a = course.getTangentAt(u(d)),
      p = course.getPointAt(u(d));
    return { x: p.x - a.z * lateral, z: p.z + a.x * lateral, yaw: Math.atan2(a.x, a.z) };
  };
  const island = new T.Shape();
  const count = 240;
  for (let i = 0; i < count; i++) {
    const p = xy((i / count) * len, 4.33 + 0.57 * Math.sin(i * 0.22));
    if (!i) island.moveTo(p.x, -p.z);
    else island.lineTo(p.x, -p.z);
  }
  island.closePath();
  for (const [depth, colour, resize, y] of [
    [1.12, 0xc49567, 1.027, -0.35],
    [0.42, 0x75a549, 1, -0.085],
  ]) {
    const geo = new T.ExtrudeGeometry(island, {
      depth,
      bevelThickness: 0.09,
      bevelSize: 0.13,
      bevelSegments: 2,
    });
    const mesh = solid(world, geo, colour, 0, y, 0);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(resize, resize, -1);
  }
  function ribbon(a: number, b: number, y: number, col: T.Material, dist = 0, length = len, n = count) {
    const pos: number[] = [],
      idx: number[] = [],
      uv: number[] = [];
    for (let j = 0; j <= n; j++) {
      for (const side of [a, b]) {
        const q = xy(dist + (length * j) / n, side);
        pos.push(q.x, y, q.z);
        uv.push((length * j) / n / 6, side / 5);
      }
      const v = j * 2;
      if (j) idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const o = solid(world, geo, col);
    o.castShadow = false;
    return o;
  }
  ribbon(-2.96, 2.96, 0.053, surface(0x494858, 'road', 1));
  const ivory = new T.MeshStandardMaterial({ color: 0xfff6df });
  for (const sign of [-1, 1]) {
    ribbon(sign * 2.49 - 0.055, sign * 2.49 + 0.055, 0.079, ivory);
    ribbon(sign * 2.77 - 0.18, sign * 2.77 + 0.18, 0.072, ivory);
  }
  // Batch the alternating kerbs and dashed centreline as vertex colours.
  const markings: number[] = [],
    rgb: number[] = [];
  function paint(start: number, end: number, l: number, r: number, c: number) {
    const color = new T.Color(c);
    for (const [d, offset] of [
      [start, l],
      [start, r],
      [end, l],
      [end, l],
      [start, r],
      [end, r],
    ]) {
      const p = xy(d, offset);
      markings.push(p.x, 0.091, p.z);
      rgb.push(color.r, color.g, color.b);
    }
  }
  for (let j = 0; j < 68; j++) {
    const d = (len * j) / 68;
    paint(d, d + 0.87, -2.96, -2.57, 0xf43a2b);
    paint(d, d + 0.87, 2.57, 2.96, 0xf43a2b);
    if (j % 2 === 0) paint(d, d + 0.94, -0.046, 0.046, 0xc9c5b6);
  }
  for (let k = 0; k < 12; k++)
    for (let j = 0; j < 2; j++)
      paint(j * 0.42, j * 0.42 + 0.42, -2.52 + k * 0.42, -2.1 + k * 0.42, (k + j) % 2 ? 0xe9f5fa : 0x171926);
  const markingsGeo = new T.BufferGeometry();
  markingsGeo.setAttribute('position', new T.Float32BufferAttribute(markings, 3));
  markingsGeo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  markingsGeo.computeVertexNormals();
  solid(world, markingsGeo, new T.MeshStandardMaterial({ vertexColors: true })).castShadow = false;
  const strips = [
    { d: len * 0.16, l: -1.37 },
    { d: len * 0.39, l: 1.27 },
    { d: len * 0.68, l: -1.22 },
    { d: len * 0.88, l: 1.12 },
  ];
  for (const pad of strips) {
    const q = xy(pad.d, pad.l),
      m = group(world, q.x, 0.098, q.z);
    m.rotation.y = q.yaw;
    box(m, light(0x058fea), 0, 0, 0, 1.68, 0.02, 2.52);
    for (const side of [-1, 1])
      for (let j = -1; j <= 1; j++)
        box(m, light(0x7effff), 0.32 * side, 0.02, j * 0.72, 0.81, 0.03, 0.23).rotation.y = side * 0.55;
  }
  for (let i = 0; i < 25; i++) {
    const q = xy(((i + 0.2) * len) / 25, -3.85);
    const near = i < 4 || i > 21;
    s.model(i % 2 ? 'tree_single_A' : 'tree_single_B', q.x, 0, q.z, near ? 1.1 : 2.2 + (i % 4) * 0.32, i);
  }
  for (const i of [-1, 1]) {
    s.model('mountain_A_grass_trees', i * 16, -1.38, -18, 6.4, 0.4);
    s.model('hills_A_trees', i * 23, -1.15, -12, 4.8, 2.2);
    s.model('trees_A_medium', i * 24, -1.22, 6, 2.6);
    for (let j = 0; j < 8; j++)
      s.model('rock_single_A', i * (21 + Math.sin(j * 0.7) * 3), -0.9, 8 + j * 1.11, 4 + Math.cos(j) * 2, j);
  }
  for (let n = 0; n < 10; n++) {
    const x = -11 + (n % 5) * 3.7,
      z = n < 5 ? -0.3 : 3.64;
    if (n === 2 || n === 7) continue;
    s.model(n % 2 ? 'building_home_A_red' : 'building_home_A_blue', x, 0, z, 2.6 + (n % 3) * 0.3, n * 0.31);
  }
  s.model('building_windmill_blue', -3, 0, 1, 3.75, 0.24);
  s.model('trees_A_medium', 11.5, 0, 0.33, 2.8);
  for (let j = 0; j < 18; j++) {
    const a = (j * tau) / 18;
    box(
      world,
      light(0x7ed1dc),
      Math.cos(a) * 24.2,
      -0.887,
      Math.sin(a) * 15.8,
      0.12,
      0.02,
      0.93 + (j % 3) * 0.4,
    ).rotation.y = -a;
  }
  for (let i = 0; i < 12; i++) {
    const d = (len * i) / 12;
    const q = xy(d, 3.38),
      stand = group(world, q.x, 0, q.z);
    stand.rotation.y = q.yaw;
    box(stand, 0x4e5870, 0, 0.53, 0, 0.105, 1.05, 0.105);
    box(stand, 0x1c2c45, 0, 1.19, 0, 1.26, 0.73, 0.087, 0.042);
    for (const k of [-1, 1])
      for (const side of [-1, 1])
        box(stand, light(0xffc21f), k * 0.24, 1.19 + 0.123 * side, -0.05, 0.39, 0.112, 0.027).rotation.z =
          -side * 0.76;
  }
  const racers = s.people.map((p, i) => {
    const root = group(world),
      car = s.model('race', 0, 0, 0, 0.83, 0, root);
    const wheels: T.Object3D[] = [];
    car.traverse((n) => {
      if (n.name.includes('wheel')) wheels.push(n);
      if (n instanceof T.Mesh && n.name === 'body') {
        const mat = n.material.clone() as T.MeshStandardMaterial;
        mat.metalness = 0.26;
        mat.roughness = 0.29;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.paint = { value: new T.Color(p.color) };
          shader.fragmentShader =
            'uniform vec3 paint;\n' +
            shader.fragmentShader.replace(
              '#include <map_fragment>',
              '#include <map_fragment>\n if(max(max(diffuseColor.r,diffuseColor.b), diffuseColor.g) - min(min(diffuseColor.r,diffuseColor.b),diffuseColor.g) > 0.12) diffuseColor.rgb = paint;',
            );
        };
        n.material = mat;
      }
    });
    box(root, metal(p.color), 0, 0.56, -0.8, 1.11, 0.07, 0.23, 0.03);
    box(root, light(p.color), 0, 0.5, 0.44, 0.44, 0.09, 0.58, 0.04);
    shade(root, 0, 0.025, 0.03, 0.67, 1.16);
    const nitro = group(root, 0, 0.25, -0.94);
    for (const k of [-1, 1]) ball(nitro, light(0x50deff), k * 0.34, 0, -0.26, 0.09).scale.z = 4;
    return {
      p,
      root,
      car,
      wheels,
      nitro,
      l: i % 2 ? 1.21 : -1.21,
      d: -(i >> 1) * 2.6 - 1.32,
      v: 0,
      strafe: 0,
      tank: 0.74,
      boost: 0,
      impact: 0,
      place: 0,
      finished: 0,
    };
  });
  let end = Infinity,
    win = '',
    finishers = 0;
  return (dt: number, t: number) => {
    water.map!.offset.y = t * 0.014;
    for (const r of racers) {
      const { p } = r,
        input = p.input;
      if (r.d >= len * 3) continue;
      const next = strips
        .map((a) => ({ ...a, ahead: (a.d - r.d + len * 5) % len }))
        .sort((a, b) => a.ahead - b.ahead)[0];
      const bend = course.getTangentAt(u(r.d)).angleTo(course.getTangentAt(u(r.d + 3)));
      const steer = p.cpu
        ? clamp(((next.ahead < 8 ? next.l : -1.05 + 0.42 * Math.sin(t * 2)) - r.l) * 1.2, -1, 1)
        : input.x;
      const brake = p.cpu ? bend > 0.74 : input.keys[1];
      if (
        (p.cpu ? r.tank > 0.86 && bend < 0.43 : input.tap[0] || input.keys[0]) &&
        r.tank >= 0.48 &&
        r.boost <= 0
      ) {
        r.boost = 1.14;
        r.tank -= 0.48;
        if (!p.cpu) {
          sound('rush');
          s.buzz(p);
        }
      }
      r.boost -= dt;
      r.impact -= dt;
      const pad = next.ahead < 1.27 && Math.abs(r.l - next.l) < 1.01;
      r.tank = clamp(r.tank + dt * (pad ? 2.4 : 0.062), 0, 1);
      r.v = mix(r.v, brake ? 3.22 : r.boost > 0 ? 12.6 : p.cpu ? 6.82 : 7.64, dt * 2.8);
      r.strafe = mix(r.strafe, steer * 5.1 + Math.max(0, bend - 0.24) * r.v * 0.56, dt * 7);
      r.l += r.strafe * dt;
      if (Math.abs(r.l) > 2.14) {
        r.l = clamp(r.l, -2.14, 2.14);
        if (r.impact <= 0) {
          r.v *= 0.57;
          r.strafe *= -0.5;
          r.impact = 0.56;
          s.burst(r.root.position.x, 0.34, r.root.position.z, 0xffc563, 7);
          if (!p.cpu) sound('crash');
        }
      }
      r.d += (r.v * dt) / (1 + r.l * bend * 0.22);
      if (r.d >= len * 3) {
        r.place = ++finishers;
        r.finished = t;
        r.v = 0;
        r.strafe = 0;
        r.boost = 0;
        if (!win) {
          win = p.name;
          end = t + 6;
        }
      }
    }
    for (const a of racers)
      for (const b of racers) {
        if (a === b || b.d >= 3 * len || a.d >= 3 * len) continue;
        const diff = b.d - a.d;
        if (diff > 0 && diff < 1.8 && Math.abs(a.l - b.l) < 0.94) {
          a.d -= 0.03;
          a.v = Math.min(a.v, b.v * 0.94);
          a.l += Math.sign(a.l - b.l || 1) * 0.044;
          b.l -= Math.sign(a.l - b.l || 1) * 0.044;
        }
      }
    const order = [...racers].sort((a, b) => (a.place || 99) - (b.place || 99) || b.d - a.d);
    racers.forEach((r, i) => {
      const q = xy(r.d, r.l),
        p = r.p;
      r.root.position.set(q.x, 0.115, q.z);
      r.root.rotation.y = q.yaw - r.strafe * 0.046;
      r.car.rotation.z = r.strafe * 0.017;
      r.nitro.visible = r.boost > 0;
      r.wheels.forEach((w) => (w.rotation.x += r.v * dt * 5));
      p.score = r.place ? 20000 - Math.round(r.finished * 100) - r.place : Math.max(0, Math.round(r.d * 10));
      const place = order.indexOf(r) + 1;
      p.info = r.place
        ? '#' + r.place + ' · ' + r.finished.toFixed(2) + 's'
        : '#' + place + ' · ' + Math.round(r.tank * 100) + '%';
      p.hint =
        'Lap ' +
        clamp(Math.floor(r.d / len) + 1, 1, 3) +
        ' / 3  •  ' +
        Math.round(r.v * 21) +
        ' km/h  •  Turbo ' +
        Math.round(r.tank * 100) +
        '%';
      if (!chase || i !== 0) {
        const dist = (r.d - racers[0].d + len * 5) % len;
        r.root.visible = !chase || dist <= len - 1.28 || Math.abs(r.l - racers[0].l) > 1.22;
        s.mark(p.id, !chase || (dist > 1 && dist < 12) ? p.name : '', q.x, 1.32, q.z, p.color, true);
      }
    });
    s.headline = win ? win + ' finished!' : 'Lap ' + clamp(Math.floor(order[0].d / len) + 1, 1, 3) + ' / 3';
    s.hint = 'Steer to the blue strips  ·  Turbo costs 48%  ·  Brake before bends';
    if (s.view) {
      const driver = racers[0],
        camera = s.view;
      const behind = xy(driver.d - 4.46, driver.l * 0.76),
        front = xy(driver.d + 3.18, driver.l * 0.29);
      const follow = dt ? 1 - Math.exp(-dt * 16) : 1;
      camera.position.lerp(new T.Vector3(behind.x, 3.11, behind.z), follow);
      look.lerp(new T.Vector3(front.x, 0.37, front.z), follow);
      camera.lookAt(look);
      camera.fov = mix(camera.fov, driver.boost > 0 ? 64 : 56, dt * 4.1);
      camera.updateProjectionMatrix();
      s.headline = win ? win + ' finished!' : driver.p.hint;
    } else if (s.motion)
      s.frame(50.6, 1.01 + Math.sin(t * 0.32) * 0.024, order[0].root.position.x * 0.036, 0.2, 0.8);
    if (t >= end || t >= s.seconds || order.every((r) => r.d >= 3 * len)) {
      order.forEach((r, i) => {
        if (!r.place)
          r.p.info = '#' + (i + 1) + ' · ' + Math.floor((Math.max(0, r.d) / (len * 3)) * 100) + '% course';
      });
      s.finish();
    }
  };
}
