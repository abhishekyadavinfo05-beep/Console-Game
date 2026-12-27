import * as T from 'three';
import {
  type Stage,
  ball,
  box,
  cylinder,
  metal,
  light,
  group,
  shade,
  solid,
  ring,
  surface,
  clamp,
  mix,
} from './stage';
import { sound } from '../connection';

function robot(scene: T.Scene, color: string) {
  const body = group(scene),
    shell = metal(0xeceee9, 0.32),
    trim = metal(color),
    ink = metal(0x17243d);
  ball(body, shell, 0, 1.02, 0, 0.55).scale.set(0.78, 1, 0.76);
  box(body, ink, 0, 1.8, 0, 1.21, 0.99, 1.12, 0.4);
  box(body, trim, 0, 1.91, -0.16, 1.32, 1.13, 1.02, 0.39);
  box(body, light(color), 0, 1.15, 0.393, 0.35, 0.11, 0.05, 0.04);
  const feet = [];
  for (const side of [-1, 1]) {
    ball(body, light(0x58faff), side * 0.216, 1.82, 0.547, 0.069).scale.y = 1.76;
    cylinder(body, shell, side * 0.676, 1.86, 0, 0.196, 0.144).rotation.z = 1.57;
    ball(body, trim, side * 0.437, 1.21, 0, 0.157);
    const foot = group(body, side * 0.224, 0.61, 0);
    cylinder(foot, ink, 0, -0.13, 0, 0.105, 0.4);
    box(foot, shell, 0, -0.39, 0.067, 0.36, 0.26, 0.59, 0.09);
    box(foot, trim, 0, -0.51, 0.067, 0.369, 0.081, 0.603, 0.031);
    feet.push(foot);
  }
  const hand = group(body, 0.47, 1.11, 0);
  cylinder(hand, shell, 0.27, 0, 0, 0.11, 0.58).rotation.z = Math.PI / 2;
  ball(hand, ink, 0.62, 0, 0, 0.165);
  cylinder(hand, trim, 0.84, 0, 0, 0.053, 0.37).rotation.z = 1.57;
  solid(hand, new T.TorusGeometry(0.454, 0.051, 8, 28), trim, 1.44, 0, 0);
  for (let n = -2; n <= 2; n++) {
    const h = Math.sqrt(0.43 ** 2 - (n * 0.14) ** 2) * 2;
    box(hand, shell, 1.44, n * 0.14, 0, h, 0.02, 0.02);
    box(hand, shell, 1.44 + n * 0.14, 0, 0, 0.02, h, 0.02);
  }
  return { body, hand, feet };
}

export function rally(s: Stage) {
  const scene = s.scene;
  s.seconds = 126;
  if (s.people.length % 2 === 1) s.bots(s.people.length + 1, s.people.length + 1);
  s.frame(28, 0.935, 0, 0.55, 0.55);
  scene.background = new T.Color(0x225772);
  box(scene, surface(0x12749c, 'cloth', 3), 0, -0.28, 0, 38, 0.42, 27);
  box(scene, surface(0x30bfb9, 'cloth', 3), 0, -0.079, 0, 17, 0.16, 12.6);
  for (const side of [-1, 1]) {
    for (const x of [7.11, 8.4]) box(scene, 0xf6f7e0, x * side, 0.022, 0, 0.095, 0.048, 12.6);
    for (const z of [3.89, 6.19]) box(scene, 0xffffff, 0, 0.022, z * side, 16.8, 0.042, 0.097);
    cylinder(scene, 0x27356b, 8.77 * side, 0.72, 0, 0.105, 1.45);
    for (let i = -3; i <= 3; i++)
      s.model(i % 2 ? 'tree_single_A' : 'tree_single_B', side * 14.3, -0.2, i * 3, 3 + Math.cos(i));
    box(scene, 0x263057, side * 10.86, 0.55, 0, 0.24, 1.18, 18);
    box(scene, light(0x8eead9), side * 10.86, 1.16, 0, 0.21, 0.08, 18);
  }
  box(scene, 0xe0faff, 0, 0.028, 0, 0.085, 0.034, 7.8);
  box(scene, 0xffffff, 0, 1.17, 0, 17.56, 0.072, 0.069);
  const grid = new T.GridHelper(17.6, 64, 0x183b59, 0x183b59);
  grid.rotation.x = Math.PI / 2;
  grid.scale.z = 0.064;
  grid.position.y = 0.57;
  grid.material.transparent = true;
  grid.material.opacity = 0.62;
  scene.add(grid);
  // Colour blocks around the court, low courtside stands and LED perimeter boards.
  for (const side of [-1, 1]) {
    for (let j = -3; j <= 3; j++) {
      box(scene, j % 2 ? 0x121e51 : 0x384fc3, 10.22 * side, 0.31, j * 2.58, 0.29, 0.82, 2.51, 0.06);
      box(scene, light(j % 2 ? 0xb4f451 : 0x53e0ef), 10.22 * side, 0.74, j * 2.58, 0.33, 0.04, 2.4);
      for (let k = 0; k < 2; k++)
        box(scene, 0x43536a, side * (11.69 + k * 0.66), k * 0.51, j * 2.58, 0.81, 0.65, 2.43);
    }
  }
  const seats = new T.InstancedMesh(new T.SphereGeometry(0.19, 7, 6), new T.MeshStandardMaterial(), 192);
  for (let row = 0; row < 4; row++) {
    box(scene, 0x19355e, 0, row * 0.62, -8.43 - row * 0.78, 29, 0.63, 0.93);
    for (let i = 0; i < 48; i++) {
      seats.setMatrixAt(
        row * 48 + i,
        new T.Matrix4()
          .makeScale(1, 1.74, 1)
          .setPosition((i - 23.5) * 0.57, row * 0.62 + 0.52, -8.43 - row * 0.78),
      );
      seats.setColorAt(
        row * 48 + i,
        new T.Color([0xe9ab5b, 0x2a68af, 0xc24c57, 0xfcdfb7, 0x5b4184][Math.floor(Math.random() * 5)]),
      );
    }
  }
  scene.add(seats);
  const score = [0, 0],
    racket = s.people.map((p, i) => {
      const team = i % 2,
        z = (5.45 - (i >> 1) * 0.34) * (team ? -1 : 1),
        x = ((i >> 1) - (s.people.length / 2 - 1) * 0.5) * 3.74;
      return {
        p,
        team,
        x,
        z,
        home: x,
        visual: robot(scene, p.color),
        mark: ring(scene, p.color, 0, 0.071, z, 0.8, 0.095),
        strike: 0,
        cool: 0,
        smash: false,
      };
    });
  const orb = ball(scene, 0xe9ff1f, 0, 1, 0, 0.295),
    drop = shade(scene, 0, 0.064, 0, 0.39, 0.34);
  const landing = ring(scene, 0xffef58, 0, 0.075, 0, 0.67);
  const trail = Array.from({ length: 6 }, (_, i) => ball(scene, light(0xe8ff88), 0, 0, 0, 0.16 - i * 0.022));
  let from = 1,
    sx = 0,
    tx = 0,
    clock = -1.25,
    duration = 1.63,
    rallies = 0;
  function send(x: number, aim: number, power = false) {
    sx = x;
    tx = clamp(aim, -6.66, 6.66);
    clock = 0;
    duration = power ? 0.94 : Math.max(1.11, 1.63 - rallies * 0.044);
  }
  function award(team: number) {
    score[team]++;
    s.burst(orb.position.x, 1, orb.position.z, 0xffff72, 33, 6);
    sound('crowd');
    for (const r of racket) {
      r.p.score = score[r.team];
      r.p.info = (r.team ? 'N ' : 'S ') + score[r.team];
    }
    if (score[team] === 7) s.finish((team ? 'North' : 'South') + ' team wins!');
    from = team;
    rallies = 0;
    send(0, Math.random() * 9 - 4.5);
    clock = -1.58;
  }
  return (dt: number, t: number) => {
    clock += dt;
    const q = Math.max(0, clock / duration),
      z = (from ? -1 : 1) * (5.46 - 10.92 * q);
    orb.position.set(
      mix(sx, tx, q),
      q < 0.76 ? 1.11 + Math.sin((Math.PI * q) / 0.76) * 2.83 - q : Math.max(0.19, 0.35 + (q - 0.76) * 3.42),
      z,
    );
    drop.position.set(orb.position.x, 0.067, z);
    landing.position.set(tx, 0.073, from ? 5.32 : -5.32);
    landing.scale.setScalar(1 + 0.13 * Math.sin(t * 9));
    for (let i = trail.length - 1; i >= 0; i--)
      trail[i].position.lerp(i ? trail[i - 1].position : orb.position, 0.37);
    for (const r of racket) {
      const { p, team, visual } = r;
      const incoming = from !== team;
      const ai = incoming ? tx + 0.52 * Math.sin(t * 2.5) : r.home;
      const move = p.cpu ? clamp(ai - r.x, -1, 1) : p.input.x;
      r.x = clamp(r.x + move * dt * (p.cpu ? 5.34 : 8.8), -7.51, 7.51);
      for (const other of racket) {
        if (other === r || other.team !== team) continue;
        const gap = r.x - other.x;
        if (Math.abs(gap) < 1.07)
          r.x = clamp(r.x + Math.sign(gap || 1) * (1.07 - Math.abs(gap)) * 0.48, -7.51, 7.51);
      }
      r.strike = Math.max(0, r.strike - dt);
      r.cool -= dt;
      const close = Math.abs(orb.position.x - r.x);
      const can = incoming && q > 0.62 && r.cool <= 0;
      if (
        can &&
        (p.cpu
          ? q > 0.85 && close < 1.62
          : p.input.tap[0] || p.input.tap[1] || p.input.keys[0] || p.input.keys[1])
      ) {
        r.smash = !p.cpu && (p.input.keys[1] || p.input.tap[1]);
        r.strike = 0.43;
        r.cool = 0.44;
      }
      if (
        incoming &&
        r.strike > 0 &&
        clock > 0 &&
        q > (r.smash ? 0.91 : 0.79) &&
        close < (r.smash ? 1.32 : 2.22)
      ) {
        s.burst(orb.position.x, 1, z, p.color, 11);
        s.buzz(p);
        sound('return');
        rallies++;
        from = team;
        send(
          orb.position.x,
          p.cpu ? Math.sin(t * 2.4) * 5.92 : Math.abs(move) > 0.19 ? move * 6.39 : -tx * 0.79,
          r.smash,
        );
        r.strike = 0;
        r.cool = 0.36;
      }
      const swing = Math.max(0, r.cool / 0.44);
      visual.body.position.set(r.x, 0.073 + 0.09 * Math.abs(Math.sin(t * 10) * move), r.z);
      visual.body.rotation.y = (team ? 0 : Math.PI) + move * 0.21;
      visual.hand.rotation.y = -0.25 - Math.sin(swing * Math.PI) * 2.21;
      visual.hand.rotation.z = -0.21 + Math.sin(swing * Math.PI) * 0.7;
      visual.feet.forEach((f, i) => (f.rotation.x = Math.sin(t * 16 + i * Math.PI) * 0.61 * move));
      r.mark.position.x = r.x;
      p.info = (team ? 'N ' : 'S ') + score[team];
      p.score = score[team];
      p.hint =
        (team ? 'North' : 'South') +
        ' · ' +
        (from === team ? 'Watch the return' : q > 0.7 ? 'Swing now!' : 'Move to the yellow circle');
      s.mark(p.id, p.name, r.x, 2.74, r.z, p.color, true);
    }
    if (clock > duration * 1.12) award(from);
    s.headline = 'North  ' + score[1] + '   /   ' + score[0] + '  South';
    s.hint =
      clock < 0
        ? 'Get ready for the serve'
        : (rallies ? 'Rally ' + rallies + '   ·   ' : '') +
          'Meet the yellow ring  ·  Swing as the ball arrives';
    if (t >= s.seconds)
      s.finish(score[0] === score[1] ? 'Draw' : (score[0] > score[1] ? 'South' : 'North') + ' team wins!');
  };
}
