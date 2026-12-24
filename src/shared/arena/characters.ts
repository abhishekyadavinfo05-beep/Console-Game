import { explorer } from '../mascot';
import * as T from 'three';
import type { Stage } from './stage';

type Role = 'knight' | 'chef' | 'striker' | 'volley' | 'pilot' | 'host';
interface Actor {
  name: string;
  x: number;
  y: number;
  color: string;
  vx?: number;
  vy?: number;
  angle?: number;
  team?: string;
  isBot?: boolean;
}
const ivory = 0xfff8ed,
  ink = 0x151c32,
  gold = 0xffb835;
function rig(s: Stage, color: string, role: Role, i: number) {
  const root = new T.Group();
  const knight = role === 'knight',
    pilot = role === 'pilot';
  const skin = [0xcb8054, 0x894527, 0xf2b388, 0xa65831][i % 4];
  const suit = s.mat(color, knight || pilot ? 0.52 : 0.06, knight ? 0.25 : 0.65, 0.1);
  const steel = s.mat(0x96afc4, 0.75, 0.24),
    trim = s.mat(gold, 0.65, 0.29, 0.15);
  const limbs: T.Group[] = [];
  s.part(root, 'soft', suit, 0, 31, 0, 23, 25, 15);
  s.part(root, 'soft', ink, 0, 20, 0, 23, 9, 15);
  s.part(root, 'drum', ivory, 0, 43, 0, 13, 3, 12);
  for (const sign of [-1, 1]) {
    const leg = new T.Group();
    leg.position.set(5.6 * sign, 20, 0);
    root.add(leg);
    s.part(leg, 'soft', knight ? steel : skin, 0, -7, 0, 8, 14, 8);
    s.part(leg, 'soft', knight ? ink : ivory, 0, -13, 0, 8.6, 7, 8.6);
    s.part(leg, 'soft', pilot ? suit : ink, 0, -18, 2, 9.6, 6, 15);
    const arm = new T.Group();
    arm.position.set(14 * sign, 39, 0);
    root.add(arm);
    arm.rotation.z = sign * 0.14;
    s.part(arm, 'orb', knight ? steel : suit, 0, -2, 0, knight ? 16 : 11, 12, 13);
    s.part(arm, 'soft', knight || pilot ? ink : skin, 0, -11, 0, 7.5, 13, 8);
    s.part(arm, 'orb', knight ? trim : pilot ? ivory : skin, 0, -17, 1, 8.5);
    limbs.push(leg, arm);
  }
  const head = new T.Group();
  head.position.y = 51;
  root.add(head);
  if (knight || pilot) {
    s.part(root, 'soft', steel, 0, 33, 7, 14, 17, 5);
    s.part(root, 'soft', trim, 0, 34, 10, 3, 14, 1);
    s.part(head, 'soft', knight ? steel : suit, 0, 0, 0, 24, 23, 23);
    s.part(head, 'soft', ink, 0, 0, 9, 24, 11, 8);
    s.part(head, 'soft', s.neon(pilot ? 0x56e6ff : color), 0, 1, 13, 17, 2.5, 1.5);
    if (knight) {
      s.part(head, 'soft', trim, 0, 0, 14, 3.5, 20, 2);
      s.part(head, 'orb', suit, 0, 14, -5, 9, 13, 24).rotation.x = 0.2;
      s.part(root, 'soft', suit, 0, 25, -12, 29, 32, 4).rotation.x = 0.28;
      const sword = limbs[3];
      s.part(sword, 'soft', trim, 0, -16, 8, 20, 4, 4);
      s.part(sword, 'soft', steel, 0, -16, 26, 6, 3, 34);
      s.part(sword, 'tip', ivory, 0, -16, 46, 6, 9, 4).rotation.x = Math.PI / 2;
      s.part(limbs[1], 'drum', trim, -1, -14, 6, 25, 5, 25).rotation.x = Math.PI / 2;
      s.part(limbs[1], 'drum', suit, -1, -14, 9, 21, 4, 21).rotation.x = Math.PI / 2;
      s.part(limbs[1], 'jewel', trim, -1, -14, 12, 12);
    }
  } else {
    s.part(head, 'soft', skin, 0, 0, 0, 18, 19, 17);
    s.part(head, 'orb', i === 2 ? 0xcc7826 : 0x251729, 0, 6, -2, 21, 13, 20);
    for (const sign of [-1, 1]) {
      s.part(head, 'orb', ink, sign * 4, 0, 8.5, 2.1, 3, 1.6);
      s.part(root, 'soft', ivory, sign * 6, 33, -7.6, 2.5, 11, 1);
      s.part(root, 'soft', ivory, sign * 10, 38, 2, 3, 4, 12);
    }
    if (role === 'chef') {
      s.part(head, 'drum', ivory, 0, 12, 0, 21, 12, 21);
      for (let j = -1; j <= 1; j++) s.part(head, 'orb', ivory, j * 8, 19, 0, 16, 15, 23);
      s.part(root, 'soft', ivory, 0, 27, 8, 17, 18, 3);
    }
    if (role === 'volley') s.part(head, 'drum', suit, 0, 5, 0, 21, 4, 21);
  }
  return Object.assign(root, { limbs, head });
}

export function character(s: Stage, p: Actor, i: number, role: Role, action = 0, lift = 0, scale = 1) {
  const id = 'player' + i;
  const team = p.team === 'LEFT' ? '#ff4d25' : p.team === 'RIGHT' ? '#1475ff' : p.color;
  const ground = s.side ? s.y(p.y) : lift;
  const depth = s.side ? i * 3 : s.z(p.y);
  const model = s.get(id, () => {
    if (role === 'volley' || role === 'striker') {
      const athlete = explorer(team, i, true);
      return Object.assign(athlete.group, { limbs: athlete.limbs, head: athlete.head, pose: athlete.pose });
    }
    return rig(s, team, role, i);
  });
  if ('pose' in model) {
    model.position.set(p.x, ground, depth);
    model.rotation.y = Math.PI / 2 - (p.angle ?? 0);
    model.scale.setScalar(30 * scale);
    model.pose(
      s.time,
      Math.hypot(p.vx ?? 0, p.vy ?? 0) / 340,
      role === 'volley' ? action : 0,
      role === 'volley' ? action : 0,
      0,
      role === 'striker' ? action : 0,
    );
  } else {
    const stride = Math.sin(s.time * 13 + i) * Math.min(0.88, Math.hypot(p.vx ?? 0, p.vy ?? 0) / 340);

    model.position.set(p.x, ground + Math.abs(stride) * 3, depth);
    model.scale.setScalar(scale);
    model.rotation.y = Math.PI / 2 - (p.angle ?? 0);
    model.head.rotation.y = Math.sin(s.time * 2 + i) * 0.13;
    const [ll, la, rl, ra] = model.limbs;
    ll.rotation.x = stride;
    rl.rotation.x = -stride;
    la.rotation.x = -stride * 0.8 - 0.2;
    ra.rotation.x = stride * 0.8 - 0.12;
    if (role === 'knight') {
      ra.rotation.x = -0.36 - action * 1.18;
      ra.rotation.y = 0.5 - action * 1.9;
      model.rotation.y *= 0.74;
      model.rotation.x = action * 0.32;
    }
  }
  if (!s.side) {
    s.contact(id, p.x, p.y, 35);
    const marker = s.prop(
      'marker' + i,
      'hoop',
      s.neon(p.color),
      p.x,
      2,
      depth,
      45 + action * 17,
      32,
      46 + action * 17,
    );
    marker.castShadow = false;
  }
  s.tag(
    p.name,
    p.x,
    p.y - (role === 'chef' ? 85 : 68) * scale * s.cos - lift * s.cos - 16,
    p.isBot ? '#e6ebff' : '#fff8af',
  );
  return model;
}

export function matchBall(s: Stage, b: { x: number; y: number; r: number; spin?: number }, beach = false) {
  const ball = s.get('ball', () => {
    const g = new T.Group();
    s.part(g, 'orb', 0xfffff8, 0, 0, 0, 2);
    if (beach) {
      for (let i = 0; i < 6; i++) {
        const stripe = new T.Mesh(
          new T.SphereGeometry(1.01, 12, 20, (i * Math.PI) / 3, Math.PI / 3 - 0.04),
          s.mat([0xffb31a, 0x1a5ed4, ivory][i % 3]),
        );
        g.add(stripe);
      }
    } else {
      for (let j = 0; j < 12; j++) {
        const patch = s.part(g, 'drum', 0x121b38, 0, 0, 0, 0.62, 0.07, 0.62);
        const v = new T.Vector3().setFromSphericalCoords(0.97, Math.acos(1 - (j + 0.5) / 6), j * 2.4);
        patch.position.copy(v);
        patch.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
      }
    }
    return g;
  });
  ball.scale.setScalar(b.r);
  ball.position.set(b.x, beach ? s.y(b.y) : b.r, beach ? 8 : s.z(b.y));
  ball.rotation.set(0.42, b.spin ?? b.x * 0.025, b.spin ?? b.x * 0.017);
  if (!beach) s.contact('ball', b.x, b.y, b.r * 1.8);
}
