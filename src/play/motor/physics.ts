import * as T from 'three';
import type { Player } from '../stage';
export type Discipline = 'apex' | 'summit';
const { clamp, lerp } = T.MathUtils;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const gtRoute = [
  [0, 0, 0],
  [0, 1, 112],
  [-20, 2, 175],
  [-87, 3, 201],
  [-175, 3, 189],
  [-225, 5, 142],
  [-239, 7, 85],
  [-219, 8, 22],
  [-240, 6, -12],
  [-312, 4, -62],
  [-318, 3, -124],
  [-264, 1, -171],
  [-197, 0, -153],
  [-121, 0, -103],
  [-64, 0, -130],
  [-15, 0, -103],
  [0, 0, -46],
];
const passRoute = [
  [0, 0, -50],
  [0, 0, 0],
  [2, 2, 85],
  [36, 6, 143],
  [112, 9, 173],
  [147, 11, 220],
  [136, 13, 284],
  [68, 18, 330],
  [3, 21, 358],
  [-12, 22, 402],
  [11, 23, 440],
  [109, 29, 460],
  [156, 34, 497],
  [145, 35, 548],
  [52, 39, 602],
  [-48, 42, 623],
  [-80, 44, 658],
  [-66, 46, 702],
  [-21, 45, 742],
  [54, 42, 767],
  [84, 38, 814],
  [61, 34, 876],
  [23, 31, 955],
  [46, 24, 1014],
  [120, 20, 1082],
  [160, 19, 1108],
  [180, 18, 1205],
];
export function clock(t: number) {
  const ticks = Math.round(t * 100);
  return Math.floor(ticks / 6000) + ':' + ((ticks % 6000) / 100).toFixed(2).padStart(5, '0');
}
export class Road {
  length: number;
  finish: number;
  half: number;
  dirt: boolean;
  gates: { s: number; x: number }[] = [];
  private path: { x: number; y: number; z: number; yaw: number; slope: number }[] = [];
  constructor(kind: Discipline) {
    this.dirt = kind === 'summit';
    const points = (this.dirt ? passRoute : gtRoute).map((a) => new T.Vector3(...a));
    const curve = new T.CatmullRomCurve3(points, !this.dirt);
    curve.arcLengthDivisions = 5000;
    this.length = Math.round(curve.getLength());
    this.finish = this.dirt ? this.length - 157 : this.length * 2;
    this.half = this.dirt ? 4.65 : 6.55;
    for (let i = 0; i <= this.length; i++) {
      const at = i / this.length,
        p = curve.getPointAt(at),
        v = curve.getTangentAt(at);
      this.path.push({ x: p.x, y: p.y, z: p.z, yaw: Math.atan2(v.x, v.z), slope: Math.asin(v.y) });
    }
    if (this.dirt) {
      for (let i = 0; i < 12; i++)
        this.gates.push({
          s: Math.round(85 + ((this.finish - 159) * i) / 11),
          x: [-1.86, 1.84, 1.84, -1.88, 1.9, -1.86][i % 6],
        });
    }
  }
  // Curve samples spaced at approximately one metre. The signed offset goes
  // to the driver's right, independent of the current camera direction.
  point(s: number, x = 0) {
    const d = this.dirt
      ? clamp(s + 50, 0, this.length - 0.001)
      : ((s % this.length) + this.length) % this.length;
    const i = Math.floor(d),
      a = this.path[i],
      b = this.path[i + 1],
      u = d - i;
    const yaw = a.yaw + angle(b.yaw - a.yaw) * u;
    return {
      x: lerp(a.x, b.x, u) - Math.cos(yaw) * x,
      y: lerp(a.y, b.y, u),
      z: lerp(a.z, b.z, u) + Math.sin(yaw) * x,
      yaw,
      slope: lerp(a.slope, b.slope, u),
    };
  }
  bend(s: number, span = 12) {
    return angle(this.point(s - span * 0.5).yaw - this.point(s + span * 0.5).yaw) / span;
  }
}
export class Driver {
  s = 0;
  x = 0;
  speed = 0;
  side = 0;
  steer = 0;
  slip = 0;
  roll = 0;
  pitch = 0;
  spin = 0;
  gear = 1;
  rpm = 1050;
  finish = 0;
  penalty = 0;
  gate = 0;
  hits = 0;
  lap = 1;
  lapTime = 0;
  bestLap = Infinity;
  impact = 0;
  touching = false;
  flash = '';
  flashUntil = 0;
  braking = false;
  place = 1;
  engine = 0;
  turn = 0;
  advice = 0;
  constructor(
    public player: Player,
    public slot: number,
    dirt: boolean,
  ) {
    if (!dirt) {
      this.s = -2.8 - Math.floor(slot / 2) * 6.45;
      this.x = slot % 2 ? 2.22 : -2.22;
    }
  }
  note(message: string, t: number) {
    this.flash = message;
    this.flashUntil = t + 1.42;
  }
}
export type DrivingEffect = (d: Driver, type: 'contact' | 'gate' | 'miss' | 'lap' | 'finish') => void;
export class Race {
  road: Road;
  field: Driver[];
  cutoff: number;
  over = false;
  constructor(
    kind: Discipline,
    people: Player[],
    public effect: DrivingEffect = () => {},
  ) {
    this.road = new Road(kind);
    this.field = people.map((p, i) => new Driver(p, i, this.road.dirt));
    this.cutoff = this.road.dirt ? 125 : 155;
  }
  private contact(d: Driver, t: number) {
    if (d.impact > 0) return;
    d.impact = 0.62;
    d.speed *= 0.69;
    if (this.road.dirt) {
      d.penalty += 1;
      d.note('Edge  +1s', t);
    } else d.note('Barrier contact', t);
    this.effect(d, 'contact');
  }
  private drive(d: Driver, dt: number, t: number) {
    const { road } = this,
      off = road.dirt,
      v = d.speed,
      p = d.player;
    d.impact = Math.max(0, d.impact - dt);
    const bend = road.bend(d.s, 16),
      slope = road.point(d.s).slope;
    const ahead = road.bend(d.s + Math.max(v * 1.25, 21), 32);
    d.turn = ahead;
    // Corner speed estimate from lateral grip and radius.
    const mu = off ? 7.65 : 12.9;
    d.advice = clamp(Math.sqrt(mu / Math.max(0.001, Math.abs(ahead))), 12, off ? 39 : 63);
    let gas = p.input.keys[0],
      brake = p.input.keys[1],
      steer = p.input.x;
    if (p.cpu) {
      const lane = Math.sin(t * 0.55 + d.slot * 3.8) * 1.3 + clamp(ahead * 85, -1.7, 1.7);
      const front = this.field.find(
        (c) => c !== d && !c.finish && c.s > d.s && c.s - d.s < 13 && Math.abs(d.x - c.x) < 2.35,
      );
      steer = clamp(
        ((front ? (front.x >= 0 ? -3.64 : 3.64) : lane) - d.x) * 0.27 -
          d.side * 0.12 +
          clamp(bend * v * v * 0.023, -0.55, 0.55),
        -1,
        1,
      );
      const target = Math.min(44 - d.slot * 1.65, d.advice * (1.015 + d.slot * 0.015));
      gas = v < target;
      brake = v > target + 3.3;
    }
    d.braking = brake;
    d.engine = lerp(d.engine, gas && !brake ? 1 : 0, dt * 9);
    d.steer = lerp(d.steer, steer, dt * (off ? 6 : 10));
    const grass = Math.abs(d.x) > road.half - 0.84;
    const grip = mu * (grass ? 0.53 : 1) * (1 - 0.21 * Math.abs(d.steer));
    const demand = bend * v * v;
    const slide = clamp(demand - clamp(demand, -grip, grip), -28, 28);
    // A steering assist follows the road tangent. Tyre slip, lane choice,
    // throttle, load transfer and braking still determine the driven line.
    const throttle = off ? 6.45 : 9.25;
    const acceleration = brake
      ? -(off ? 10.4 : 15.8)
      : gas
        ? throttle * (1 - (0.39 * v) / (off ? 42 : 62))
        : -1.1;
    const drag =
      (off ? 0.00235 : 0.00139) * v * v +
      (grass ? 1.55 + v * (off ? 0.14 : 0.225) : 0) +
      0.014 * Math.abs(demand) +
      9.81 * Math.sin(slope);
    d.speed = clamp(v + (acceleration - drag) * dt, 0, off ? 43 : 68);
    const steeringSpeed = Math.min(v * 0.48, off ? 6.5 : 8.8);
    const damping = off ? (brake ? 2.3 : 4.15) : 6.4;
    const lateral =
      (d.steer * steeringSpeed - d.side) * damping - slide * (off ? 0.78 : 0.99) - demand * 0.072;
    d.side += clamp(lateral, -grip * 1.62, grip * 1.62) * dt;
    d.side *= Math.min(1, d.speed * 0.45);
    d.x += d.side * dt;
    const edge = road.half + 0.76;
    if (Math.abs(d.x) > edge) {
      d.x = clamp(d.x, -edge, edge);
      if (d.side * d.x > 0) d.side *= -0.47;
      if (v > 4 && !d.touching) this.contact(d, t);
      d.touching = true;
    }
    if (Math.abs(d.x) < edge - 0.44) d.touching = false;
    d.slip = lerp(
      d.slip,
      clamp(
        Math.atan2(d.side, Math.max(9, v)) * 0.63 + d.steer * 0.07 + slide * (off ? 0.008 : 0.002),
        -0.33,
        0.33,
      ),
      dt * 8,
    );
    d.roll = lerp(d.roll, clamp((demand + lateral * 0.75) * 0.004, -0.096, 0.096), dt * 5);
    d.pitch = lerp(d.pitch, clamp(((v - d.speed) / Math.max(dt, 1e-6)) * 0.003, -0.04, 0.052), dt * 7);
    d.spin += (d.speed * dt) / (off ? 0.348 : 0.384);
    const gears = off ? [10, 17, 24, 32, 41, 49] : [13, 22, 31, 42, 54, 67];
    if (v > gears[d.gear - 1] * 0.96 && d.gear < 6) d.gear++;
    if (d.gear > 1 && v < gears[d.gear - 2] * 0.79) d.gear--;
    d.rpm = lerp(d.rpm, Math.min(8200, 1050 + (6850 * v) / gears[d.gear - 1] + d.engine * 460), dt * 13);
    const previous = d.s;
    d.s +=
      (Math.sqrt(Math.max(0, d.speed * d.speed - d.side * d.side)) * dt) / clamp(1 - d.x * bend, 0.73, 1.25);
    const target = road.gates[d.gate];
    if (target && d.s >= target.s) {
      d.gate++;
      if (Math.abs(d.x - target.x) <= 1.72) {
        d.hits++;
        d.note('Clear  ' + d.hits + ' / 12', t);
        this.effect(d, 'gate');
      } else {
        d.penalty += 2;
        d.note('Missed  +2s', t);
        this.effect(d, 'miss');
      }
    }
    if (!off && previous < road.length && d.s >= road.length && d.lap === 1) {
      d.lap = 2;
      d.lapTime = t;
      d.bestLap = t;
      d.note('Lap  ' + clock(t), t);
      this.effect(d, 'lap');
    }
    if (d.s >= road.finish) {
      d.finish = t - (dt * (d.s - road.finish)) / (d.s - previous || 1);
      d.bestLap = Math.min(d.bestLap, d.finish - d.lapTime);
      d.note(clock(d.finish + d.penalty), t);
      this.effect(d, 'finish');
      if (!off) this.cutoff = Math.min(this.cutoff, t + 19);
    }
  }
  step(dt: number, t: number) {
    if (this.over) return;
    for (const d of this.field) {
      if (!d.finish) this.drive(d, dt, t);
      else {
        d.speed = Math.max(0, d.speed - 8 * dt);
        d.s += d.speed * dt;
        d.spin += (dt * d.speed) / 0.38;
        d.braking = true;
      }
    }
    if (!this.road.dirt)
      for (const a of this.field)
        for (const b of this.field) {
          if (a.slot >= b.slot || a.finish || b.finish) continue;
          const dist = a.s - b.s,
            side = a.x - b.x;
          if (Math.abs(dist) >= 4.41 || Math.abs(side) >= 2.16) continue;
          const front = dist >= 0 ? a : b,
            back = dist >= 0 ? b : a;
          if (4.41 - Math.abs(dist) < 2.16 - Math.abs(side)) {
            back.s = front.s - 4.41;
            if (back.speed - front.speed > 5) {
              this.effect(back, 'contact');
              back.note('Contact', t);
            }
            back.speed = Math.min(back.speed, front.speed * 0.88);
          } else {
            const push = Math.sign(side || 1) * (2.16 - Math.abs(side)) * 0.5;
            a.x += push;
            b.x -= push;
            if ((a.side - b.side) * push < 0) {
              const impulse = (a.side - b.side) * 0.73;
              a.side -= impulse;
              b.side += impulse;
            }
          }
        }
    const order = [...this.field].sort((a, b) =>
      a.finish && b.finish
        ? a.finish + a.penalty - b.finish - b.penalty
        : a.finish
          ? -1
          : b.finish
            ? 1
            : b.s - a.s,
    );
    order.forEach((d, i) => {
      d.place = i + 1;
      const km = Math.round(d.speed * 3.6),
        p = d.player;
      p.score = d.finish
        ? 1000000 - Math.round((d.finish + d.penalty) * 1000)
        : Math.floor(10000 * clamp(d.s / this.road.finish, 0, 1));
      const target = this.road.gates[d.gate];
      const nav = this.road.dirt
        ? target
          ? (target.x > 0 ? 'Right' : 'Left') + ' gate · ' + Math.round(target.s - d.s) + ' m'
          : 'Finish straight'
        : 'Lap ' + d.lap + ' / 2';
      p.hint = d.finish
        ? 'Finished · ' + clock(d.finish + d.penalty)
        : km < 2
          ? 'Hold Gas to start'
          : km + ' km/h · ' + (d.flashUntil > t ? d.flash : nav);
      p.info = d.finish
        ? clock(d.finish + d.penalty)
        : this.road.dirt
          ? d.hits + '/12 · +' + d.penalty + 's'
          : '#' + d.place + ' · ' + km + ' km/h';
    });
    this.over = t >= this.cutoff || this.field.every((d) => d.finish > 0);
    if (this.over)
      for (const d of this.field)
        if (!d.finish) d.player.info = 'DNF · ' + Math.floor(d.player.score / 100) + '%';
  }
}
