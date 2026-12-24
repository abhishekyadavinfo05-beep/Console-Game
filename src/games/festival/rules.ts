import type * as T from 'three';
import type { sparks } from '../../shared/course';
import type { explorer } from '../../shared/mascot';
import type { GameStanding } from '../AstroBumperGame';

export type Point = { x: number; z: number };
export type Runner = GameStanding &
  Point & {
    vx: number;
    vz: number;
    y: number;
    vy: number;
    fx: number;
    fz: number;
    aimX: number;
    aimY: number;
    cooldown: number;
    delay: number;
    burst: number;
    stun: number;
    action: number;
    invulnerable: number;
    carry: number;
    home: Point;
    model: ReturnType<typeof explorer>;
    marker: T.Group;
    tint: number;
  };
export type Command = { x: number; z: number; press: boolean };
export type Arena = {
  roster: Runner[];
  scene: T.Scene;
  effects: ReturnType<typeof sparks>;
  vibrate: (p: Runner, duration: number) => void;
};
export type Rules = {
  bot: (p: Runner, t: number, i: number) => Command;
  act: (p: Runner, cmd: Command, dt: number, i: number) => void;
  step: (dt: number, t: number) => void;
  status: (p: Runner) => string;
};
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
export function towards(a: Point, b: Point, press = false): Command {
  const d = Math.max(0.48, distance(a, b));
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d, press };
}
export function nearest<P extends Point>(p: Point, options: P[]) {
  return options.reduce<P | undefined>(
    (best, q) => (!best || distance(p, q) < distance(p, best) ? q : best),
    undefined,
  );
}
export function use(p: Runner, delay: number) {
  p.delay = delay;
  p.cooldown = delay;
  p.action = 0.39;
}

export function advanceTimers(p: Runner, dt: number) {
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.stun = Math.max(0, p.stun - dt);
  p.burst = Math.max(0, p.burst - dt);
  p.invulnerable = Math.max(0, p.invulnerable - dt);
  p.action = Math.max(0, p.action - dt);
}
