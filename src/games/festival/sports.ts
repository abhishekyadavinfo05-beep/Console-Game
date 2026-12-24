import * as T from 'three';
import { type Arena, type Rules, clamp, use, towards, nearest } from './rules';
import { solid, luminous } from './world';
import { sound } from '../../utils/sound';

export function archery({ scene, roster, effects, vibrate }: Arena): Rules {
  const targets = Array.from({ length: 5 }, (_, i) => {
    const board = new T.Group();
    scene.add(board);
    solid(board, new T.CylinderGeometry(1.07, 1.07, 0.29, 40), 0x633735, 0, 0, -0.16).rotation.x =
      Math.PI / 2;
    [0xfbf0ca, 0x11244f, 0x00b7ff, 0xff2845, 0xffcb21].forEach((c, j) => {
      luminous(board, new T.CircleGeometry(1 - j * 0.2, 48), c, 0, 0, 0.006 * j);
    });
    solid(board, new T.BoxGeometry(0.142, 7, 0.142), 0x815333, 0, -3.4, -0.24);
    return { board, x: 3.45 * (i - 2), z: -3.24 };
  });
  const sights = roster.map((p, i) => {
    const sight = new T.Group();
    scene.add(sight);
    const color = p.tint;
    for (let n = 0; n < 4; n++) {
      const a = Math.PI * 0.5 * n;
      luminous(
        sight,
        new T.BoxGeometry(0.09, 0.24, 0.05),
        color,
        Math.sin(a) * 0.417,
        Math.cos(a) * 0.417,
        0,
      ).rotation.z = -a;
    }
    for (const r of [0.285, 0.355]) luminous(sight, new T.TorusGeometry(r, 0.025, 6, 32), 0x131324);
    luminous(sight, new T.TorusGeometry(0.32, 0.046, 6, 32), color);
    luminous(sight, new T.CircleGeometry(0.048, 12), 0xffffff);
    const arrow = new T.Group();
    scene.add(arrow);
    solid(arrow, new T.CylinderGeometry(0.034, 0.035, 1, 6), 0xe6b678).rotation.x = Math.PI / 2;
    solid(arrow, new T.ConeGeometry(0.11, 0.25, 8), 0x273142, 0, 0, -0.59, true).rotation.x = -Math.PI / 2;
    luminous(arrow, new T.BoxGeometry(0.21, 0.052, 0.29), color, 0, 0, 0.398);
    const bow = new T.Mesh(
      new T.TorusGeometry(0.76, 0.038, 7, 28, Math.PI * 0.84),
      new T.MeshStandardMaterial({ color }),
    );
    bow.rotation.set(0, Math.PI / 2, -1.32);
    bow.position.set(-0.4, 1.04, 0.48);
    p.model.group.add(bow);
    arrow.visible = false;
    p.x = (i - (roster.length - 1) / 2) * Math.min(3, 12 / roster.length);
    p.z = 4.37;
    p.aimX = p.x;
    p.aimY = 3.24;
    sight.position.set(p.x, 3.24, -2.77);
    return { sight, arrow, flight: 0, tx: 0, ty: 0 };
  });
  return {
    status: (p) => 'Track a target • 10 for gold',
    bot(p, t, i) {
      const q = targets[(i + Math.floor(t / 3)) % 5];
      const c = towards({ x: p.aimX, z: -p.aimY }, { x: q.x, z: q.z + 0.5 * Math.cos(t * 5 + i) });
      return { ...c, press: Math.random() < 0.015 && Math.abs(q.x - p.aimX) < 1 };
    },
    act(p, cmd, dt, i) {
      p.aimX = clamp(p.aimX + cmd.x * dt * 7, -8.83, 8.83);
      p.aimY = clamp(p.aimY - cmd.z * dt * 6, 1, 5.66);
      const a = sights[i];
      a.sight.position.set(p.aimX, p.aimY, -2.77);
      p.fx = (p.aimX - p.x) / 8;
      p.fz = -1;
      if (cmd.press && p.cooldown <= 0) {
        use(p, 0.54);
        a.flight = 0.25;
        a.tx = p.aimX;
        a.ty = p.aimY;
        a.arrow.visible = true;
        vibrate(p, 18);
        sound.dash();
      }
    },
    step(dt, t) {
      targets.forEach((q, j) => {
        q.x = 3.45 * (j - 2) + 0.61 * Math.sin(t * 1.82 + j);
        q.z = -3.34 - 1.09 * Math.sin(t * (0.93 + 0.115 * j) + j * 2);
        q.board.position.set(q.x, -q.z, -3);
      });
      sights.forEach((a, i) => {
        if (a.flight <= 0) return;
        a.flight -= dt;
        const p = roster[i],
          u = 1 - Math.max(0, a.flight) / 0.25;
        const pos = a.arrow.position;
        pos.set(
          T.MathUtils.lerp(p.x, a.tx, u),
          T.MathUtils.lerp(1.33, a.ty, u) + 2.1 * u * (1 - u),
          T.MathUtils.lerp(p.z, -2.5, u),
        );
        a.arrow.lookAt(p.x, 1.33, p.z + 1);
        if (a.flight <= 0) {
          const q = nearest({ x: a.tx, z: -a.ty }, targets)!;
          const d = Math.hypot(a.tx - q.x, a.ty + q.z);
          a.arrow.visible = false;
          if (d < 1.04) {
            const pts = d < 0.235 ? 10 : d < 0.445 ? 7 : d < 0.662 ? 5 : 3;
            p.points += pts;
            sound.success();
            vibrate(p, pts === 10 ? 96 : 45);
            effects.emit(a.tx, a.ty, -2.86, pts === 10 ? 0xffcc14 : p.tint, pts === 10 ? 28 : 13, 0.089, 3.6);
          }
        }
      });
    },
  };
}

export function bowling({ scene, roster, effects, vibrate }: Arena): Rules {
  const width = Math.min(4.9, 18.8 / roster.length);
  const radius = width * 0.058;
  const pinGeo = new T.LatheGeometry(
    [
      [0, 0],
      [0.62, 0],
      [0.96, 0.4],
      [1, 1],
      [0.76, 1.65],
      [0.44, 2.2],
      [0.47, 2.67],
      [0.6, 2.96],
      [0.55, 3.31],
      [0.32, 3.56],
      [0, 3.59],
    ].map(([x, y]) => new T.Vector2(x * radius * 0.72, y * radius * 0.95)),
    12,
  );
  const lanes = roster.map((p, i) => {
    const center = width * (i - (roster.length - 1) / 2);
    solid(scene, new T.BoxGeometry(width - 0.11, 0.1, 11.45), 0x864762, center, 0.011, 0, true);
    for (const side of [-1, 1])
      luminous(
        scene,
        new T.BoxGeometry(0.06, 0.034, 11.6),
        p.tint,
        center + side * (width / 2 - 0.054),
        0.091,
        0,
      );
    for (let k = -3; k <= 3; k++)
      luminous(
        scene,
        new T.CircleGeometry(0.044, 12),
        0xffe3a1,
        center + k * width * 0.103,
        0.073,
        Math.abs(k) * 0.22,
      ).rotation.x = -Math.PI / 2;
    const guide = luminous(scene, new T.PlaneGeometry(0.042, 6.51), p.tint, 0, 0.083, -0.21);
    guide.rotation.x = -Math.PI / 2;
    const pins = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col <= row; col++) {
        const x = center + (col - row * 0.5) * width * 0.19,
          z = -3.12 - row * width * 0.164;
        const mesh = solid(scene, pinGeo, 0xfffaf5, x, 0.09, z);
        solid(
          mesh,
          new T.CylinderGeometry(0.375 * radius, 0.37 * radius, radius * 0.46, 10),
          0xff1634,
          0,
          radius * 2.21,
          0,
        );
        pins.push({ x, z, mesh, down: false, vx: 0, vz: 0 });
      }
    }
    const ball = solid(scene, new T.SphereGeometry(radius * 1.39, 24, 16), p.tint, 0, 0, 0, true);
    for (let j = 0; j < 3; j++)
      solid(
        ball,
        new T.SphereGeometry(0.16 * radius, 6, 6),
        0x160c2d,
        Math.cos(j * 2) * radius * 0.44,
        1.26 * radius,
        Math.sin(j * 2) * radius * 0.44,
      );
    p.x = center;
    p.z = 4.53;
    p.fz = -1;
    guide.position.x = center;
    ball.position.set(center, 1.39 * radius + 0.083, 3.26);
    return { pins, center, ball, guide, roll: 0, attempt: 0 };
  });
  return {
    status: (p) =>
      p.cooldown > 0 ? 'Rolling…' : p.carry === 0 ? 'Line up your first roll' : 'Pick up the spare',
    bot(p, t, i) {
      return { x: Math.cos(3 * t + i), z: 0, press: Math.random() < 0.029 };
    },
    act(p, cmd, dt, i) {
      const l = lanes[i];
      if (l.roll > 0) return;
      p.x = clamp(p.x + cmd.x * width * 0.8 * dt, l.center - width * 0.364, l.center + width * 0.364);
      l.guide.position.x = p.x;
      l.ball.position.set(p.x, 1.39 * radius + 0.082, 3.26);
      if (cmd.press && p.cooldown <= 0) {
        use(p, 1.65);
        l.roll = 1.65;
        l.attempt++;
        l.guide.visible = false;
        vibrate(p, 22);
        sound.dash();
      }
    },
    step(dt) {
      lanes.forEach((l, i) => {
        if (!l.roll) return;
        const p = roster[i],
          ball = l.ball;
        l.roll = Math.max(0, l.roll - dt);
        ball.position.z -= 10 * dt;
        ball.rotation.x -= (dt * 10) / (1.39 * radius);
        ball.visible = ball.position.z > -5.94;
        for (const pin of l.pins) {
          const pos = pin.mesh.position;
          if (!pin.down) {
            let dx = pos.x - ball.position.x,
              dz = pos.z - ball.position.z;
            let hit = dx * dx + dz * dz < (radius * 2.13) ** 2;
            if (!hit)
              for (const other of l.pins) {
                if (!other.down || !other.mesh.visible || Math.hypot(other.vx, other.vz) < 1.3) continue;
                dx = pos.x - other.mesh.position.x;
                dz = pos.z - other.mesh.position.z;
                if (dx * dx + dz * dz < (radius * 1.83) ** 2) {
                  hit = true;
                  break;
                }
              }
            if (hit) {
              pin.down = true;
              pin.vx = clamp((dx / radius) * 2.35, -4, 4);
              pin.vz = -4.4;
              p.points++;
              vibrate(p, 18);
              sound.bump(0.55);
              effects.emit(pos.x, 0.43, pos.z, p.tint, 6, 0.064, 2.6);
            }
          } else if (pin.mesh.visible) {
            pos.x += pin.vx * dt;
            pos.z += pin.vz * dt;
            pin.vx *= Math.exp(-dt * 2);
            pin.vz *= Math.exp(-dt * 2);
            pin.mesh.rotation.x = Math.max(-Math.PI / 2, pin.mesh.rotation.x - dt * 6.4);
            pos.y = 0.09 + radius * Math.abs(Math.sin(pin.mesh.rotation.x)) * 0.74;
            if (Math.abs(pos.x - l.center) > width * 0.48 || pos.z < -5.94) pin.mesh.visible = false;
          }
        }
        if (l.roll === 0) {
          const clear = l.pins.every((pin) => pin.down);
          if (clear) {
            p.points += l.attempt === 1 ? 6 : 3;
            sound.success();
            effects.emit(p.x, 1, p.z, 0xffb224, 25, 0.1, 4);
          }
          if (clear || l.attempt === 2) l.attempt = 0;
          p.carry = l.attempt;
          for (const pin of l.pins) {
            if (!l.attempt) pin.down = false;
            pin.mesh.rotation.x = 0;
            pin.mesh.position.set(pin.x, 0.09, pin.z);
            pin.mesh.visible = !pin.down;
          }
          ball.visible = true;
          l.guide.visible = true;
        }
      });
    },
  };
}
