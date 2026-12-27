import * as T from 'three';
import {
  type Stage,
  group,
  solid,
  light,
  metal,
  box,
  ball,
  cylinder,
  surface,
  ring,
  shade,
  tau,
  clamp,
  mix,
} from './stage';
import { sound } from '../connection';

export function iron(s: Stage) {
  const scene = s.scene;
  s.bots(4);
  s.seconds = 90;
  s.frame(22, 0.62, 0, 1.14, 0);
  scene.background = new T.Color(0x20233d);
  s.key.color.set(0xffe0be);
  s.key.position.set(-9, 14, 5);
  s.fill.color.set(0xadcbff);
  const rim = new T.DirectionalLight(0x819dff, 1.92);
  rim.position.set(4, 6, -10);
  scene.add(rim);
  const stone = surface(0x898194, 'stone', 1.6);
  cylinder(scene, stone, 0, -0.36, 0, 8.3, 0.7, 8.65, 64);
  cylinder(scene, 0x393749, 0, -1.6, 0, 8.55, 1.83, 8.65, 64);
  for (const r of [2, 2.21, 6.86, 7.14, 7.86])
    ring(scene, r === 6.86 ? 0xcf714c : 0xd9b176, 0, 0.001, 0, r, 0.05);
  for (let i = 0; i < 16; i++) {
    const a = (tau * i) / 16;
    box(scene, metal(0xe3af54), Math.sin(a) * 7.42, 0.01, Math.cos(a) * 7.42, 0.32, 0.024, 0.32).rotation.y =
      a + 0.785;
  }
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.325,
      x = Math.sin(a) * 11,
      z = -Math.cos(a) * 11;
    const segment = group(scene, x, -1.28, z);
    segment.rotation.y = -a;
    s.model(i % 3 ? 'wall_archedwindow_open' : 'wall_cracked', 0, 0, 0, 1.13, 0, segment);
    s.model('pillar_decorated', 1.87, 0, 0.26, 1.49, 0, segment);
    if (i % 2 === 0) s.model(i < 0 ? 'banner_red' : 'banner_blue', 0, 0.37, 0.36, 1.27, 0, segment);
    else s.model('torch_mounted', 0, 1.17, 0.51, 1.32, 0, segment);
  }
  for (const side of [-1, 1]) {
    s.model('barrel_small_stack', side * 7.4, 0.02, -1.46, 0.78, side);
    const lamp = new T.PointLight(0xff6126, 41, 10);
    lamp.position.set(side * 5, 2.5, -5);
    scene.add(lamp);
  }
  const braziers = [-1, 1].map((sign) => {
    s.model('torch_lit', sign * 7.33, -0.3, 2.34, 1.08);
    const lamp = new T.PointLight(0xff7d3f, 9, 5);
    lamp.position.set(sign * 7.33, 2.03, 2.34);
    scene.add(lamp);
    return lamp;
  });
  const fighters = s.people.map((p, i) => {
    const a = (tau * i) / s.people.length - 0.48,
      model = s.hero(i, 0.91, true);
    const base = group(scene);
    ring(base, p.color, 0, 0.048, 0, 0.87, 0.106);
    shade(base, 0, 0.026, 0, 0.77, 0.43);
    return {
      p,
      model,
      base,
      x: Math.sin(a) * 4.23,
      z: Math.cos(a) * 4.23,
      hp: 100,
      guard: 0,
      energy: 1,
      cool: 0,
      stun: 0,
      attack: 0,
      ready: false,
      vx: 0,
      vz: 0,
      out: 0,
      iframes: 0,
    };
  });
  let best = '';
  return (dt: number, t: number) => {
    braziers.forEach((lamp, i) => {
      lamp.intensity = 12 + 2.5 * Math.sin(t * 11 + i) + 1.84 * Math.sin(t * 15 + i);
      if (dt && Math.random() < dt * 5) s.burst(lamp.position.x, 1.65, lamp.position.z, 0xffa63e, 2, 2.47);
    });
    fighters.forEach((f, i) => {
      const { p, model, base } = f,
        input = p.input;
      const dist = (q: typeof f) => Math.hypot(q.x - f.x, q.z - f.z);
      const target = fighters.filter((q) => q !== f && !q.out).sort((a, b) => dist(a) - dist(b))[0];
      f.cool -= dt;
      f.iframes -= dt;
      f.stun = Math.max(0, f.stun - dt);
      if (f.out > 0) {
        f.out = Math.max(0, f.out - dt);
        model.play('Death_A', 1, true);
        if (!f.out) {
          f.hp = 100;
          f.iframes = 1.35;
          f.x = Math.sin(i * 2.13 + t) * 5.4;
          f.z = Math.cos(i * 2.13 + t) * 5.4;
        } else {
          s.mark(p.id, '', 0, 0, 0);
          return;
        }
      }
      const d = target ? dist(target) : 99;
      const ax = target ? (target.x - f.x) / (d || 1) : 0,
        az = target ? (target.z - f.z) / (d || 1) : 1;
      const ix = p.cpu ? (d > 1.68 ? ax : 0.24 * az * Math.cos(t * 3)) : input.x;
      const iz = p.cpu ? (d > 1.68 ? az : -0.24 * ax * Math.cos(t * 3)) : input.y;
      const guarding =
        (p.cpu ? target && target.attack > 0.32 && Math.sin(t * 2 + i) > 0.43 : input.keys[1]) &&
        f.energy > 0.02 &&
        !f.stun &&
        !f.attack;
      f.guard = guarding ? f.guard + dt : 0;
      f.energy = clamp(f.energy + dt * (f.guard ? -0.41 : 0.29), 0, 1);
      const pace = f.stun ? 0 : f.guard ? 1.35 : f.attack ? 1.66 : p.cpu ? 2.59 : 4.47;
      const desired = Math.max(1, Math.hypot(ix, iz));
      f.vx = mix(f.vx, (pace * ix) / desired, dt * (f.stun ? 5 : 13));
      f.vz = mix(f.vz, (pace * iz) / desired, dt * (f.stun ? 5 : 13));
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      for (const q of fighters)
        if (q !== f && !q.out && dist(q) < 1.25) {
          const m = dist(q) || 1;
          f.x += ((f.x - q.x) / m) * (1.25 - m) * 0.48;
          f.z += ((f.z - q.z) / m) * (1.25 - m) * 0.48;
        }
      const k = Math.max(1, Math.hypot(f.x, f.z) / 6.55);
      f.x /= k;
      f.z /= k;
      if (!f.stun && !f.guard && f.cool <= 0 && (p.cpu ? d < 2.3 : input.tap[0] || input.keys[0])) {
        f.attack = 0.51;
        f.cool = p.cpu ? 1.03 + i * 0.063 : 0.61;
        f.ready = true;
        model.play('1H_Melee_Attack_Slice_Horizontal', 1.5, true);
      }
      if (f.attack) {
        f.attack = Math.max(0, f.attack - dt);
        if (f.attack < 0.31 && f.ready && !f.stun) {
          f.ready = false;
          if (target && d < 2.62 && target.iframes <= 0) {
            const parry = target.guard > 0 && target.guard < 0.235;
            if (parry) {
              f.stun = 0.73;
              f.vx = -ax * 6;
              f.vz = -az * 6;
              s.burst(f.x, 1, f.z, 0x63ccff);
              s.buzz(p);
            } else {
              target.hp = Math.max(0, target.hp - (target.guard ? 6 : p.cpu ? 19 : 27));
              target.stun = target.guard ? 0 : 0.22;
              target.vx = ax * 6;
              target.vz = az * 6;
              target.iframes = 0.24;
              s.burst(target.x, 1.3, target.z, 0xffb333);
              s.buzz(target.p);
              if (!target.hp) {
                target.out = 1.74;
                target.attack = 0;
                p.score++;
                if (p.score >= 5) best = p.name;
              }
            }
            sound(parry || target.guard ? 'clink' : 'hit');
          }
        }
      }
      if (f.stun) model.play('Hit_A', 1.3, true);
      else if (f.guard) model.play('Blocking');
      else if (!f.attack) model.play(Math.hypot(f.vx, f.vz) > 0.53 ? 'Running_A' : 'Idle');
      model.obj.position.set(f.x, 0.025, f.z);
      base.position.set(f.x, 0, f.z);
      const face = Math.atan2(ax, az) - model.obj.rotation.y;
      model.obj.rotation.y += Math.atan2(Math.sin(face), Math.cos(face)) * dt * 14;
      s.mark(
        p.id,
        (s.people.length > 4 ? p.name.slice(0, 8) : p.name) + '  ' + f.hp + '♥' + (f.guard ? ' ◆' : ''),
        f.x,
        2.32,
        f.z,
        p.color,
      );
      p.info = p.score + ' KO';
      p.hint = f.stun
        ? 'Stunned'
        : (d < 2.6 ? 'In reach' : 'Get closer') + ' · Guard ' + Math.round(f.energy * 100) + '%';
    });
    if (s.motion) s.frame(22, 0.66, 0, 1.1, 0, 0.053 * Math.sin(t * 0.38));
    s.headline = 'First to 5 knockouts';
    s.hint = 'Move into reach  ·  Strike the nearest rival  ·  Guard just before impact to parry';
    if (best || t >= s.seconds) s.finish();
  };
}

export function vault(s: Stage) {
  const scene = s.scene;
  s.seconds = 105;
  scene.background = new T.Color(0x3d96ac);
  scene.fog = new T.Fog(0x6aa7b4, 54.74, 76.5);
  s.fill.color.set(0xcbf9ff);
  s.key.position.set(-10, 17, 7);
  s.frame(30, 0.195, 0, 3.35, 0);
  for (let i = 0; i < 12; i++) {
    s.model('mountain_A_grass_trees', (i - 6) * 5, -3, -16 - (i % 2) * 4, 5 + (i % 3) * 2.14, i);
    if (i % 2 === 0) s.model('cloud_big', (i - 6) * 5, 10 - (i % 4), -19, 2.7);
  }
  for (let j = -4; j <= 4; j++) {
    s.model('hills_A_trees', j * 4.6, -2.1, -7, 3.51, j);
    s.model(j % 2 ? 'tree_single_B' : 'tree_single_A', j * 4.5, -1, -5, 5 + Math.cos(j) * 2, j * 0.32);
    s.model('rock_single_A', j * 3.7, -1, -3, 8.1, j);
    if (j % 3) s.model('column', j * 3.6, -1, -3.6, 4 + (j % 3) * 0.77);
  }
  s.model('wall_broken', 9, 0.3, -3.72, 1.38);
  const water = surface(0x208f93, 'water', 3);
  box(scene, water, 0, -1.34, 4, 45, 0.38, 44);
  const ripples = Array.from({ length: 44 }, (_, i) =>
    box(
      scene,
      light(i % 3 ? 0x4cbdc5 : 0x9de3db),
      Math.random() * 34 - 17,
      -1.13,
      Math.random() * 16 + 1,
      0.23 + Math.random() * 0.87,
      0.013,
      0.07,
    ),
  );
  const layouts = [
    [
      [-12, 0, 5],
      [-7, 1.2, 3.3],
      [-2.4, 2.35, 3.8],
      [2.7, 1.25, 3.5],
      [7.2, 2.67, 2.9],
      [12, 4.15, 4.35],
    ],
    [
      [-12, 0, 5],
      [-6.66, 1.8, 3],
      [-1.55, 3.3, 2.6],
      [3.4, 2.35, 3.3],
      [8.2, 4.27, 2.7],
      [12.5, 6, 3.6],
    ],
    [
      [-12, 0.5, 4.2],
      [-6.4, 2.32, 2.8],
      [-1.46, 4.3, 2.8],
      [3.5, 2.52, 2.6],
      [8.46, 4.4, 2.55],
      [12.56, 6.39, 3.48],
    ],
  ];
  const stone = surface(0x655e58, 'stone', 1.3);
  const sections = layouts.map((layout, n) => {
    const root = group(scene);
    const pads = layout.map(([x, y, w], i) => {
      const chunk = group(root, x, y, 0);
      box(chunk, stone, 0, -4, 0, w, 7.66, 2.28, 0.09);
      box(chunk, 0x79ad43, 0, -0.115, 0, w + 0.04, 0.22, 2.5, 0.07);
      for (const side of [-1, 1]) {
        s.model(
          i % 2 ? 'floor_tile_small_weeds_A' : 'floor_tile_small_broken_A',
          side * w * 0.25,
          -0.04,
          0,
          1,
          0,
          chunk,
        ).scale.set(w / 4, 1, 1.23);
        for (let k = 0; k < 4; k++)
          ball(
            chunk,
            k % 2 ? 0x22845c : 0x539b38,
            w * 0.4 * side + k * 0.08,
            -0.21 - k * 0.29,
            1.18,
            0.29 - k * 0.038,
          );
      }
      const key = group(chunk, 0, 1.47, 0);
      const gold = metal(0xffbb0b);
      gold.emissive.setHex(0xb25804);
      solid(key, new T.TorusGeometry(0.28, 0.097, 9, 26), gold, 0, 0.3);
      box(key, gold, 0, -0.24, 0, 0.155, 0.72, 0.15, 0.034);
      box(key, gold, 0.158, -0.52, 0, 0.32, 0.16, 0.15);
      const active = i === 1 || i === 4 || (n === 2 && i === 2);
      key.visible = active;
      const hazard = i === 3 || (i === 2 && n === 1);
      if (hazard)
        for (let j = -1; j <= 1; j++) cylinder(chunk, 0xef532f, j * 0.23, 0.32, 0, 0.02, 0.67, 0.15, 6);
      if (i === 5) {
        s.model('chest_gold', 0.33, 0, -0.34, 0.84, 0, chunk);
        for (const sign of [-1, 1]) s.model('wall_pillar', sign * 1.27, 0, -0.93, 0.59, 0, chunk);
      }
      return { x, y, w, chunk, key, active, hazard };
    });
    root.visible = n === 0;
    return { pads, root };
  });
  let level = 0,
    found = 0;
  const spawnX = (i: number) =>
    -12 + (i - (s.people.length - 1) / 2) * Math.min(0.96, 3.24 / Math.max(1, s.people.length - 1));
  const runners = s.people.map((p, i) => ({
    p,
    indicator: ring(scene, p.color, 0, 0, 0, 0.44, 0.084),
    x: spawnX(i),
    y: 0,
    vx: 0,
    vy: 0,
    last: 0,
    floor: 0,
    jumps: 0,
    lock: 0,
    model: s.hero((i + 2) % 4, 0.76),
  }));
  return (dt: number, t: number) => {
    const { pads, root } = sections[level],
      required = pads.filter((m) => m.active).length;
    water.map!.offset.x = t * 0.05;
    ripples.forEach((m, i) => {
      m.position.x += dt * (0.46 + (i % 5) * 0.23);
      if (m.position.x > 17) m.position.x = -17;
      m.scale.x = 0.66 + 0.31 * Math.sin(t * 3 + i);
    });
    pads.forEach((pad, i) => {
      if (i === 3 && level) {
        pad.y = layouts[level][i][1] + 0.74 * Math.sin(t * 1.25);
        pad.chunk.position.y = pad.y;
      }
      pad.key.rotation.y = t * 2.6;
      pad.key.position.y = 1.44 + 0.13 * Math.cos(t * 3.1);
    });
    let passed = false;
    runners.forEach((r, i) => {
      const { p, model } = r;
      r.lock -= dt;
      if (r.floor >= 0) r.y = pads[r.floor].y;
      if (p.input.tap[0] && r.jumps < 2 && r.lock <= 0) {
        r.jumps++;
        r.vy = 9;
        r.floor = -1;
        model.play('Jump_Start', 1.8, true);
        sound('rush');
      }
      r.vx = mix(r.vx, p.input.x * 6.56, dt * (r.floor < 0 ? 10 : 19));
      r.x = clamp(r.x + r.vx * dt, -14, 14);
      const prev = r.y;
      r.vy -= 22.5 * dt;
      r.y += r.vy * dt;
      r.floor = -1;
      let hit = false;
      pads.forEach((b, k) => {
        const d = Math.abs(r.x - b.x);
        if (d < b.w / 2 + 0.08 && prev >= b.y - 0.022 && r.y <= b.y && r.vy <= 0) {
          r.floor = k;
          r.y = b.y;
          r.vy = 0;
          r.jumps = 0;
          if (!b.hazard) r.last = k;
          if (k === 5 && found === required) passed = true;
        }
        if (d < 0.86 && b.key.visible && Math.abs(r.y + 0.94 - b.y - 1.46) < 1.17) {
          b.key.visible = false;
          p.score++;
          found++;
          s.burst(r.x, r.y + 1.5, 0, 0xffbd2d, 24);
          s.buzz(p);
          sound('kick');
        }
        if (b.hazard && d < 0.46 && r.y < b.y + 0.6 && r.y > b.y - 0.24) hit = true;
      });
      if (r.y < -1.6 || hit) {
        s.burst(r.x, Math.max(0, r.y), 0, 0xff764a);
        Object.assign(r, {
          x: pads[r.last].x,
          y: pads[r.last].y,
          vx: 0,
          vy: 0,
          jumps: 0,
          floor: r.last,
          lock: 0.11,
        });
        s.buzz(p);
        sound('hit');
      }
      const z = s.people.length < 4 ? i * 0.34 - 0.15 : i % 2 ? -0.47 : 0.49;
      r.indicator.position.set(r.x, r.y + 0.08, z);
      model.obj.position.set(r.x, r.y, z);
      model.obj.rotation.y = mix(model.obj.rotation.y, r.vx < -0.1 ? -1.35 : r.vx > 0.1 ? 1.35 : 0, dt * 15);
      if (r.floor !== -1 || r.vy < 6)
        model.play(r.floor === -1 ? 'Jump_Idle' : Math.abs(r.vx) > 0.37 ? 'Running_A' : 'Idle');
      s.mark(
        p.id,
        s.people.length > 4 ? i + 1 + ' · ' + p.name.slice(0, 5) : p.name,
        r.x,
        r.y + 1.89,
        z,
        p.color,
        true,
      );
      p.info = p.score + ' keys';
      p.hint = r.jumps ? 'Tap again for a double jump' : 'Jump over the red spikes';
    });
    const gate = pads[5];
    s.mark(
      'gate',
      found === required ? 'EXIT' : 'LOCKED',
      gate.x,
      gate.y + 1.6,
      -0.3,
      found === required ? '#7bff97' : '#ffdd68',
    );
    s.headline = 'Ruin ' + (level + 1) + ' / 3  ·  ' + found + ' / ' + required + ' keys';
    s.hint =
      'Work together  ·  Collect gold keys, avoid spikes and reach the chest  ·  Tap twice to double jump';
    if (passed) {
      if (level === 2) return s.finish('Three ruins unlocked!');
      root.visible = false;
      level++;
      sections[level].root.visible = true;
      found = 0;
      sound('crowd');
      scene.fog!.color.setHex(level === 1 ? 0xc58d81 : 0x665995);
      s.key.color.setHex(level === 1 ? 0xffc088 : 0xd1c1ff);
      s.fill.color.setHex(level === 1 ? 0xf2d5ad : 0x9dcbff);
      runners.forEach((r, i) =>
        Object.assign(r, {
          x: spawnX(i),
          y: sections[level].pads[0].y,
          vx: 0,
          vy: 0,
          last: 0,
          floor: 0,
          jumps: 0,
        }),
      );
    }
    if (t >= s.seconds) s.finish('Time up · ' + level + ' of 3 ruins', false);
  };
}
