import * as T from 'three';
import {
  type Stage,
  group,
  box,
  ball,
  cylinder,
  solid,
  metal,
  light,
  surface,
  shade,
  clamp,
  tau,
  pick,
} from './stage';
import { sound } from '../connection';
export function grill(s: Stage) {
  const scene = s.scene;
  const num = s.people.length,
    cols = Math.min(4, num),
    wide = num > 4;
  s.seconds = 90;
  s.frame(23, 0.74, 0, 1, 0);
  scene.background = new T.Color(0xbd6e53);
  s.key.color.set(0xffe6cd);
  box(scene, surface(0xb06947, 'timber', 1.5), 0, -0.35, 0, 28, 0.68, 17);
  for (let i = -3; i <= 3; i++) {
    s.model('wall_orderwindow_decorated', i * 4, 0.1, -6.21, 1);
    s.model(i % 2 ? 'stove_multi_decorated' : 'kitchencounter_straight_A_decorated', i * 4, 0, -5.07, 0.86);
    s.model('oven', i * 4 + 1.86, 0, -5.07, 0.78);
  }
  const foods = ['burger_cooked', 'cheese_slice', 'lettuce', 'tomato_slice'];
  const words = ['Patty', 'Cheese', 'Lettuce', 'Tomato'],
    tones = ['#ff945c', '#ffce43', '#5eee89', '#ff5c72'];
  const bins = ['steak', 'cheese', 'lettuce', 'tomatoes'];
  const rackZ = wide ? 5.19 : 4.1;
  bins.forEach((b, i) => {
    const x = (i - 1.5) * 4.6;
    s.model('crate_' + b, x, 0.14, rackZ, 0.96);
    box(scene, light(tones[i]), x, 0.092, rackZ, 3.94, 0.12, 1.96, 0.05);
    s.mark('key' + i, i + 1 + '  ' + words[i], x, 0.19, rackZ + (wide ? 0.91 : 1.04), tones[i]);
  });
  s.model('pan_A', -10, 0.29, 3.72, 1.1, 0.26);
  s.model('food_burger', 9.54, 0.12, 3.6, 1.61);
  const quota = num * 6;
  let total = 0;
  const counters = s.people.map((p, i) => {
    const x = ((i % cols) - (cols - 1) / 2) * Math.min(5.1, 18 / cols),
      z = wide ? (i < 4 ? -2.54 : 1.78) : -0.5;
    const root = group(scene, x, 0.026, z);
    cylinder(root, metal(p.color), 0, 0.045, 0, 2.12, 0.114);
    s.model('plate', 0, 0.12, 0, 4.12, 0, root);
    s.model('food_ingredient_bun_bottom', 0, 0.54, 0, 2.31, 0, root);
    const lid = s.model('food_ingredient_bun_top', 0, 1.65, 0, 2.31, 0, root);
    const layers = Array.from({ length: 5 }, () =>
      foods.map((name, k) => {
        const food = s.model('food_ingredient_' + name, 0, 0, 0, k === 2 ? 1.61 : 2.31, 0, root);
        food.visible = false;
        if (k === 2) food.scale.y = 0.295;
        return food;
      }),
    );
    const meter = box(root, light(0x55fa9c), 0, 0.58, 1.77, 2.63, 0.11, 0.32);
    return {
      p,
      x,
      z,
      lid,
      layers,
      meter,
      done: 0,
      ticket: [0, 1, i % 2 ? 3 : 2],
      wait: 0,
      flash: 0,
      served: false,
      top: 1.01,
      drop: 0,
    };
  });
  return (dt: number, t: number) => {
    for (const [i, c] of counters.entries()) {
      const { p } = c;
      c.wait -= dt;
      c.drop = Math.max(0, c.drop - dt);
      c.flash = Math.max(0, c.flash - dt);
      const heat = (t * 0.48 + i * 0.12) % 1,
        good = heat > 0.25 && heat < 0.82;
      c.meter.material = good ? ready : heating;
      c.meter.scale.x = 0.17 + 0.83 * heat;
      if (c.wait <= 0 && c.served) {
        c.served = false;
        c.done = 0;
        c.top = 1.01;
        c.ticket = [0, ...Array.from({ length: p.score > 2 ? 4 : 3 }, () => pick([1, 2, 3]))];
        c.layers.flat().forEach((o) => (o.visible = false));
      }
      const press = p.input.tap.findIndex(Boolean);
      if (!c.served && c.wait <= 0 && press !== -1) {
        if (press === c.ticket[c.done] && (press !== 0 || good)) {
          const layer = c.layers[c.done][press];
          layer.visible = true;
          layer.position.y = c.top;
          c.top += [0.39, 0.17, 0.18, 0.18][press];
          c.done++;
          c.drop = 0.19;
          s.burst(c.x, c.top, c.z, tones[press], 6, 2);
          s.buzz(p);
          sound('kick');
          if (c.done === c.ticket.length) {
            p.score++;
            total++;
            c.wait = 1.24;
            c.served = true;
            s.burst(c.x, c.top + 0.36, c.z, p.color, 20, 4);
            sound('crowd');
          }
        } else {
          c.wait = 0.42;
          c.flash = 0.42;
          sound('hit');
          s.buzz(p);
        }
      }
      c.lid.visible = c.served;
      c.lid.position.y = c.top + Math.max(0, c.wait - 0.84) * 3;
      if (c.done) {
        const el = c.layers[c.done - 1][c.ticket[c.done - 1]];
        el.position.y =
          c.top - [0.39, 0.17, 0.18, 0.18][c.ticket[c.done - 1]] + Math.pow(c.drop / 0.19, 2) * 0.96;
      }
      const message = c.ticket
        .slice(c.done)
        .map((k) => words[k])
        .join(' → ');
      p.hint = c.flash
        ? 'Try again'
        : c.served
          ? 'Order served!'
          : c.done === 0 && !good
            ? 'Wait for green…'
            : message;
      p.info = p.score + ' served';
      s.mark(
        p.id,
        p.name +
          '  ·  ' +
          (c.served
            ? 'Served!'
            : c.flash
              ? 'Wait!'
              : c.done === 0 && !good
                ? 'Grilling…'
                : words[c.ticket[c.done]]) +
          '\n' +
          (c.served
            ? '✓'
            : num > 2
              ? c.ticket
                  .slice(c.done)
                  .map((k) => k + 1)
                  .join(' → ')
              : message),
        c.x,
        wide ? 2.02 : 2.67,
        c.z - 1.45,
        p.color,
        num > 2,
      );
    }
    s.headline = 'Orders ' + total + ' / ' + quota;
    s.hint = 'Read your ticket left to right  ·  Add the patty only when the grill bar turns green';
    if (total >= quota) s.finish('Dinner rush cleared!');
    else if (t >= s.seconds) s.finish(total + ' of ' + quota + ' orders served', false);
  };
}
const ready = light(0x4dff84),
  heating = light(0xff712c);

function magician(parent: T.Object3D) {
  const m = group(parent),
    violet = metal(0x5e339e, 0.51),
    gold = metal(0xffb126);
  ball(m, violet, 0, 0.66, 0, 0.62).scale.y = 1.09;
  ball(m, 0xfac584, 0, 0.64, 0.17, 0.5);
  for (const sign of [-1, 1]) {
    const x = sign * 0.31;
    ball(m, 0xfff3de, x, 0.93, 0.31, 0.328);
    ball(m, 0x341426, x, 0.966, 0.561, 0.193);
    ball(m, 0xffffff, x - 0.05, 1.02, 0.747, 0.048);
    ball(m, gold, x, 0.091, 0.17, 0.144).scale.z = 1.62;
    ball(m, violet, 0.54 * sign, 0.61, -0.033, 0.206).scale.y = 1.74;
  }
  cylinder(m, 0xfda330, 0, 0.748, 0.692, 0.11, 0.21, 0.002, 6);
  cylinder(m, violet, 0, 1.27, -0.025, 0.79, 0.085);
  cylinder(m, violet, -0.092, 1.72, 0, 0.021, 0.96, 0.592).rotation.z = 0.2;
  cylinder(m, gold, 0, 1.405, 0, 0.514, 0.097, 0.552);
  ball(m, gold, -0.19, 2.192, 0, 0.096);
  return m;
}
export function owl(s: Stage) {
  const scene = s.scene;
  s.seconds = 86;
  s.frame(21, 0.321, 0, 1.9, 0);
  s.key.color.set(0xffdcc0);
  s.fill.color.set(0xccadfd);
  scene.background = new T.Color(0x24123b);
  const velvet = surface(0x723e9a, 'cloth', 3),
    gold = metal(0xffb536);
  cylinder(scene, velvet, 0, -0.24, 0, 10.36, 0.46, 10.34, 64).scale.z = 0.61;
  cylinder(scene, gold, 0, -0.51, 0, 10.32, 0.14, 10.34, 64).scale.z = 0.61;
  for (let i = -15; i <= 15; i++)
    cylinder(
      scene,
      i % 2 ? 0x4e1857 : 0x77267a,
      i * 0.79,
      3,
      -6 + 0.13 * Math.sin(i * 2),
      0.61,
      14,
      0.66,
      14,
    );
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      s.model('candle_triple', side * (8.9 - i * 0.92), 0, -2.79 - i * 0.49, 1.12 + i * 0.42);
    const point = new T.PointLight(0xff7111, 34, 8);
    point.position.set(side * 7.7, 1.8, -2.91);
    scene.add(point);
    for (let n = 0; n < 14; n++)
      ball(scene, gold, side * 0.75 * n, 4.32 + Math.cos(n * 0.46) * 0.83, -4.91, 0.114);
  }
  const bird = magician(scene),
    xOf = (n: number) => (n - 1.5) * 4.28;
  const cups = Array.from({ length: 4 }, (_, i) => {
    const obj = group(scene, xOf(i), 0, 0);
    const enamel = new T.MeshStandardMaterial({ color: 0xba183b, metalness: 0.31, roughness: 0.25 });
    cylinder(obj, enamel, 0, 1.46, 0, 1.02, 2.82, 1.43, 48);
    for (const [y, r] of [
      [0.065, 1.48],
      [0.29, 1.428],
      [2.78, 1.087],
      [2.903, 1.042],
    ])
      cylinder(obj, gold, 0, y, 0, r, 0.103, r, 48);
    for (let j = 0; j < 6; j++) {
      const a = (tau * j) / 6;
      const gem = solid(
        obj,
        new T.OctahedronGeometry(0.28),
        gold,
        Math.sin(a) * 1.229,
        1.47,
        Math.cos(a) * 1.229,
      );
      gem.scale.y = 1.57;
    }
    const shadow = shade(scene, xOf(i), 0.017, 0, 1.52, 1.28);
    s.mark('cup' + i, 'ABCD'[i], xOf(i), 0, 2.7, '#ffdc75');
    return { obj, slot: i, shadow };
  });
  let round = 1,
    phase = 'show',
    timer = 1.97,
    target = pick(cups),
    a = cups[0],
    b = cups[1],
    moves = 0;
  const votes = s.people.map(() => -1);
  function swap() {
    a = Math.random() < 0.6 ? target : pick(cups);
    b = pick(cups.filter((c) => c !== a));
    timer = 1.03 - round * 0.064;
    phase = 'shuffle';
  }
  return (dt: number, t: number) => {
    timer -= dt;
    if (phase === 'show' && timer <= 0) {
      moves = 0;
      swap();
    }
    if (phase === 'shuffle') {
      const u = clamp(1 - timer / (1.03 - round * 0.064), 0, 1),
        ease = (1 - Math.cos(u * Math.PI)) / 2;
      for (const c of [a, b]) {
        c.obj.position.x = xOf(c.slot) * (1 - ease) + xOf(c === a ? b.slot : a.slot) * ease;
        c.obj.position.z = Math.sin(u * Math.PI) * (c === a ? -3.09 : 3.09);
        c.obj.rotation.z = Math.sin(u * tau) * 0.076;
        c.shadow.position.set(c.obj.position.x, 0.016, c.obj.position.z);
      }
      if (timer <= 0) {
        const n = a.slot;
        a.slot = b.slot;
        b.slot = n;
        moves++;
        sound('rush');
        if (moves >= 2 + Math.ceil(round * 0.65)) {
          phase = 'vote';
          timer = 4.51;
        } else swap();
      }
    }
    if (phase === 'vote') {
      s.people.forEach((p, i) => {
        if (votes[i] === -1) votes[i] = p.input.tap.findIndex(Boolean);
      });
      if (timer <= 0 || votes.every((v) => v !== -1)) {
        phase = 'reveal';
        timer = 1.97;
        s.people.forEach((p, i) => {
          if (votes[i] === target.slot) {
            p.score++;
            s.buzz(p);
          }
        });
        s.burst(xOf(target.slot), 1, 0, 0xffc131, 26, 6);
        sound('kick');
      }
    }
    if (phase === 'reveal' && timer <= 0) {
      if (round >= 7) return s.finish();
      votes.fill(-1);
      round++;
      target = pick(cups);
      phase = 'show';
      timer = 1.93;
    }
    const lifted = phase === 'show' || phase === 'reveal';
    for (const c of cups) {
      const y = lifted && target === c ? clamp(timer * 5, 0, 1) * 2.62 : 0;
      c.obj.position.y = mixHeight(c.obj.position.y, y, dt);
    }
    bird.visible = lifted;
    bird.position.set(xOf(target.slot), 0.04 + Math.abs(Math.sin(t * 4)) * 0.11, 0);
    bird.rotation.y = Math.sin(t * 4) * 0.27;
    s.people.forEach((p, i) => {
      p.info = p.score + ' pts';
      p.hint =
        phase === 'vote'
          ? votes[i] === -1
            ? 'Choose A, B, C or D'
            : 'Locked in · ' + 'ABCD'[votes[i]]
          : phase === 'reveal'
            ? votes[i] === target.slot
              ? 'Correct!'
              : 'It was ' + 'ABCD'[target.slot]
            : 'Watch the owl on the big screen';
    });
    s.headline =
      'Round ' +
      round +
      ' / 7   ·   ' +
      (phase === 'vote'
        ? 'Choose now!'
        : phase === 'reveal'
          ? 'Cup ' + 'ABCD'[target.slot]
          : phase === 'show'
            ? 'Find the owl'
            : 'Follow the cup');
    s.hint =
      phase === 'vote'
        ? 'Pick on your phone or press 1–4  ·  ' + Math.ceil(timer) + 's'
        : phase === 'reveal'
          ? 'Correct guesses score one point'
          : 'Keep your eyes on the owl. Choose after the shuffle.';
    if (t >= s.seconds) s.finish();
  };
}
function mixHeight(v: number, target: number, dt: number) {
  return v + (target - v) * Math.min(1, dt * 24);
}
