import * as T from 'three';
import { type ChallengeId } from '../../shared/festival';
import { sound } from '../../utils/sound';
import {
  clamp,
  distance,
  nearest,
  towards,
  use,
  type Arena,
  type Rules,
  type Runner,
  type Point,
} from './rules';
import { forts, solid, luminous, star, ring } from './world';

const tau = Math.PI * 2;
const randomPoint = () => ({ x: Math.random() * 16.4 - 8.2, z: Math.random() * 8.8 - 4.4 });
function safeDistance(a: Point, b: Point, r: number) {
  const d = distance(a, b);
  if (d >= r) return;
  const dx = d ? (b.x - a.x) / d : 1,
    dz = d ? (b.z - a.z) / d : 0;
  b.x = a.x + dx * r;
  b.z = a.z + dz * r;
}
function bounds(p: Runner, snow: boolean) {
  if (snow)
    for (const f of forts) {
      const dx = p.x - f.x,
        dz = p.z - f.z;
      if (Math.abs(dx) < 1.96 && Math.abs(dz) < 1.02) {
        if (1.96 - Math.abs(dx) < 1.02 - Math.abs(dz)) p.x = f.x + 1.96 * Math.sign(dx || 1);
        else p.z = f.z + 1.02 * Math.sign(dz || 1);
      }
    }
  p.x = clamp(p.x, -9.05, 9.05);
  p.z = clamp(p.z, -5.06, 5.06);
}

function keepaway({ roster, effects, scene, vibrate }: Arena) {
  const crown = new T.Group();
  scene.add(crown);
  solid(crown, new T.CylinderGeometry(0.51, 0.4, 0.32, 12), 0xffb904, 0, 0, 0, true);
  for (let n = 0; n < 8; n++) {
    const a = (tau * n) / 8,
      x = 0.43 * Math.cos(a),
      z = 0.43 * Math.sin(a);
    solid(crown, new T.ConeGeometry(0.15, 0.45, 6), 0xffc319, x, 0.28, z, true);
    luminous(crown, new T.OctahedronGeometry(0.104), n % 2 ? 0xff2056 : 0x06edff, x * 1.12, 0.042, z * 1.12);
  }
  const aura = ring(scene, 0, 0, 1.03, 0xffbc14);
  let owner: Runner | undefined,
    seconds = 0;
  function intercept(p: Runner) {
    owner = p;
    seconds = 0;
    p.invulnerable = 1.3;
    sound.success();
    vibrate(p, 84);
    effects.emit(p.x, 1.45, p.z, 0xffcd27, 24, 0.13, 4);
  }
  return {
    status: (p: Runner) => (p === owner ? 'Run! +2 per second' : 'Dash into the crown'),
    seek(p: Runner, t: number, i: number) {
      if (owner === p) {
        const a = t * 0.93 + i;
        return towards(p, { x: 7.8 * Math.sin(a), z: 4.36 * Math.cos(a) }, Math.random() < 0.01);
      }
      const target = owner ?? { x: 0, z: 0 };
      return towards(p, target, distance(p, target) < 2.42 && Math.random() < 0.113);
    },
    step(dt: number, t: number) {
      if (!owner) {
        const p = nearest({ x: 0, z: 0 }, roster)!;
        if (Math.hypot(p.x, p.z) < 1) intercept(p);
      } else {
        const current = owner;
        if (!current.invulnerable) {
          const thief = roster.find((p) => p !== current && p.burst > 0 && distance(p, current) < 1.35);
          if (thief) {
            current.stun = 0.42;
            intercept(thief);
          }
        }
        seconds += dt;
        if (seconds >= 0.5) {
          seconds -= 0.5;
          owner.points++;
        }
      }
      crown.rotation.y = t * 2.77;
      crown.position.set(owner?.x ?? 0, (owner ? 2.42 : 1.08) + Math.sin(t * 4) * 0.116, owner?.z ?? 0);
      aura.position.set(crown.position.x, 0.086, crown.position.z);
    },
  };
}
function snowball({ roster, scene, vibrate, effects }: Arena) {
  const pool = roster.flatMap(() =>
    Array.from({ length: 3 }, () => {
      const mesh = solid(scene, new T.SphereGeometry(0.239, 12, 9), 0xfcffff);
      mesh.visible = false;
      return { mesh, x: 0, z: 0, vx: 0, vz: 0, ttl: 0, owner: roster[0] };
    }),
  );
  function fire(p: Runner) {
    const b = pool.find((b) => b.ttl <= 0);
    if (!b) return;
    use(p, 0.62);
    let x = p.fx,
      z = p.fz;
    const victim = nearest(
      p,
      roster.filter((q) => q !== p && (q.x - p.x) * x + (q.z - p.z) * z > 0.57 * distance(q, p)),
    );
    if (victim) {
      const dir = towards(p, { x: victim.x + victim.vx * 0.12, z: victim.z + victim.vz * 0.12 });
      x = dir.x;
      z = dir.z;
    }
    Object.assign(b, { owner: p, x: p.x, z: p.z, vx: x * 15, vz: z * 15, ttl: 1.4 });
    b.mesh.visible = true;
    sound.dash();
    vibrate(p, 16);
  }
  return {
    fire,
    step(dt: number) {
      for (const b of pool) {
        if (b.ttl <= 0) continue;
        b.ttl -= dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        const h = 1.16 + 0.65 * (1.4 - b.ttl) - 0.88 * (1.4 - b.ttl) ** 2;
        b.mesh.position.set(b.x, h, b.z);
        const victim = roster.find((p) => p !== b.owner && !p.invulnerable && distance(p, b) < 0.77);
        if (victim) {
          b.owner.points += 3;
          victim.stun = 0.34;
          victim.invulnerable = 0.91;
          victim.vx = b.vx * 0.62;
          victim.vz = b.vz * 0.62;
          sound.impact();
          vibrate(victim, 82);
        }
        if (
          victim ||
          b.ttl <= 0 ||
          Math.abs(b.x) > 9.84 ||
          Math.abs(b.z) > 5.97 ||
          forts.some((f) => Math.abs(f.x - b.x) < 1.67 && Math.abs(f.z - b.z) < 0.77)
        ) {
          effects.emit(b.x, h, b.z, 0xd9f6ff, 19, 0.1, 3.73);
          b.ttl = 0;
          b.mesh.visible = false;
        }
      }
    },
  };
}

function territory({ scene, roster, effects, vibrate }: Arena) {
  const tiles = new T.InstancedMesh(
    new T.BoxGeometry(0.948, 0.041, 0.952),
    new T.MeshStandardMaterial({ metalness: 0.19, roughness: 0.53 }),
    180,
  );
  const cells = Array.from({ length: 180 }, (_, i) => {
    const x = (i % 18) - 8.5,
      z = Math.floor(i / 18) - 4.5;
    tiles.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0.017, z));
    tiles.setColorAt(i, new T.Color((Math.floor(i / 18) + i) % 2 ? 0x665b92 : 0x8174a1));
    return { x, z, i, owner: null as Runner | null };
  });
  tiles.receiveShadow = true;
  scene.add(tiles);
  return {
    paint(p: Runner, splash = false) {
      const stamp = (c: (typeof cells)[number]) => {
        if (c.owner === p) return;
        if (c.owner) c.owner.points--;
        c.owner = p;
        p.points++;
        tiles.setColorAt(c.i, new T.Color(p.tint));
        tiles.instanceColor!.needsUpdate = true;
      };
      if (splash) {
        use(p, 3.35);
        sound.bump(0.73);
        vibrate(p, 56);
        for (const c of cells) if (distance(p, c) < 2.47) stamp(c);
        effects.emit(p.x, 0.12, p.z, p.tint, 40, 0.168, 5.77);
      } else stamp(cells[clamp(Math.floor(p.x + 9), 0, 17) + 18 * clamp(Math.floor(p.z + 5), 0, 9)]);
    },
    seek(p: Runner) {
      const q = nearest(
        p,
        cells.filter((c) => c.owner !== p),
      );
      return towards(p, q ?? p, Math.random() < 0.055);
    },
  };
}

function pickups(arena: Arena, id: ChallengeId) {
  const { scene, roster, vibrate, effects } = arena;
  const lava = id === 'lava-loop',
    fruit = id === 'fruit-fall',
    delivery = id === 'star-courier';
  const bar = new T.Group();
  scene.add(bar);
  if (lava) {
    solid(scene, new T.CylinderGeometry(0.67, 0.84, 1.24, 16), 0x3f3153, 0, 0.62, 0, true);
    luminous(scene, new T.CylinderGeometry(0.53, 0.62, 0.22, 16), 0xffb735, 0, 1.26, 0);
    for (const s of [-1, 1]) {
      luminous(bar, new T.BoxGeometry(10.65, 0.236, 0.213), 0xff3a0b, s * 5.41, 0.64, 0);
      luminous(bar, new T.BoxGeometry(9.76, 0.095, 0.24), 0xfff365, s * 5.22, 0.71, 0);
      for (let j = 1; j <= 9; j++)
        solid(bar, new T.OctahedronGeometry(0.172), 0xff7219, j * s, 0.73, 0, true);
    }
  }
  const baggage = delivery
    ? roster.map((p) => {
        const mark = ring(scene, p.home.x, p.home.z, 1.08, p.tint, 0.223);
        const base = solid(
          scene,
          new T.CylinderGeometry(0.88, 0.91, 0.05, 40),
          p.tint,
          p.home.x,
          0.021,
          p.home.z,
          true,
        );
        mark.position.y = 0.086;
        base.material.emissive.setHex(p.tint).multiplyScalar(0.32);
        return Array.from({ length: 3 }, () => {
          const s = star(scene);
          s.scale.setScalar(0.47);
          s.visible = false;
          return s;
        });
      })
    : [];
  const loot = Array.from({ length: lava ? 4 : fruit ? 10 : 9 }, (_, i) => {
    const mesh = new T.Group();
    scene.add(mesh);
    const stone = fruit && i % 4 === 0,
      gold = fruit && i === 3;
    const tint = stone ? 0xff2d4b : gold ? 0xffda12 : fruit ? 0xf5232e : lava ? 0x27ffef : 0xffb314;
    if (stone) solid(mesh, new T.DodecahedronGeometry(0.58), 0x484156);
    else if (fruit) {
      for (const sign of [-1, 1])
        solid(mesh, new T.SphereGeometry(0.334, 16, 12), tint, 0.132 * sign, 0, 0, gold);
      solid(mesh, new T.CylinderGeometry(0.035, 0.041, 0.34, 6), 0x672b2a, 0, 0.37).rotation.z = 0.23;
      solid(mesh, new T.SphereGeometry(0.139, 10, 8), 0x56971b, 0.09, 0.418).scale.set(1.45, 0.55, 0.86);
    } else if (lava) {
      const gem = solid(mesh, new T.OctahedronGeometry(0.463), tint, 0, 0, 0, true);
      gem.material.emissive.setHex(0x008e96);
      gem.scale.y = 1.38;
    } else star(mesh);
    const mark = ring(
      scene,
      0,
      0,
      fruit ? 1 : 0.368,
      stone ? 0x330b25 : fruit ? (gold ? 0xffc70c : 0xffffff) : tint,
    );
    return { mesh, mark, stone, gold, tint, ...randomPoint(), life: fruit ? 1 + i * 0.32 : 0 };
  });
  function recycle(q: (typeof loot)[number]) {
    Object.assign(q, randomPoint());
    q.life = fruit ? 2.62 + Math.random() * 1.28 : 1.2;
    if (lava && Math.hypot(q.x, q.z) < 1.89) q.x += 3.69;
    q.mesh.visible = q.mark.visible = false;
  }
  for (const q of loot) {
    if (lava && Math.hypot(q.x, q.z) < 1.89) q.x += 3.69;
    q.mesh.position.set(q.x, fruit ? 6 : 0.8, q.z);
    q.mark.position.set(q.x, 0.074, q.z);
  }
  const crossing = new Set<Runner>();
  let angle = 0;
  return {
    seek(p: Runner) {
      if (delivery && p.carry >= 2) return towards(p, p.home, true);
      const q = nearest(
        p,
        loot.filter((q) => !q.stone && q.mesh.visible && (!fruit || q.life < 2)),
      );
      const ahead = angle + 0.22;
      const jump = Math.abs(p.x * Math.sin(ahead) + p.z * Math.cos(ahead)) < 0.53 && Math.random() < 0.2;
      return towards(p, q ?? p, lava ? jump : Math.random() < 0.007);
    },
    step(dt: number, t: number) {
      if (lava) {
        angle += (0.84 + t * 0.013) * dt;
        bar.rotation.y = angle;
        for (const p of roster) {
          safeDistance({ x: 0, z: 0 }, p, 1.17);
          const dist = Math.abs(p.x * Math.sin(angle) + p.z * Math.cos(angle));
          if (dist < 0.46 && !crossing.has(p)) {
            crossing.add(p);
            if (p.y > 0.67) {
              p.points += 3;
              effects.emit(p.x, p.y, p.z, 0xffce18, 18);
              sound.success();
            } else {
              p.stun = 0.48;
              p.points = Math.max(0, p.points - 1);
              vibrate(p, 78);
              effects.emit(p.x, 0.93, p.z, 0xff4411, 17);
              sound.bump();
            }
          } else if (dist > 0.73) crossing.delete(p);
        }
      }
      if (delivery)
        roster.forEach((p, i) => {
          if (p.carry > 0 && distance(p, p.home) < 1.1) {
            p.points += p.carry * (1 + p.carry);
            p.carry = 0;
            effects.emit(p.x, 0.65, p.z, p.tint, 31, 0.12, 5);
            sound.cheer();
            vibrate(p, 53);
          }
          baggage[i].forEach((gem, n) => {
            gem.visible = p.carry > n;
            gem.position.set(p.x + (n - (p.carry - 1) / 2) * 0.37, 2.23, p.z);
          });
        });
      for (const q of loot) {
        q.life -= dt;
        if (!fruit && q.life > 0) continue;
        q.mesh.visible = q.mark.visible = true;
        const h = fruit
          ? 0.35 + Math.max(0, 8.2 - 1.36 * (2.46 - Math.min(2.46, q.life)) ** 2)
          : 0.7 + 0.085 * Math.sin(t * 3 + q.x);
        q.mesh.position.set(q.x, h, q.z);
        q.mesh.rotation.y = t * 2 + q.x;
        q.mark.position.set(q.x, 0.076, q.z);
        if (fruit) {
          q.mark.scale.setScalar(0.75 + Math.max(0, q.life) * 0.147);
          if (q.life > 0.095) continue;
        }
        const p = nearest(
          q,
          roster.filter((r) => !r.stun && (!delivery || r.carry < 3)),
        );
        if (p && distance(q, p) < (fruit ? 1.14 : 0.83)) {
          if (q.stone) {
            p.points = Math.max(0, p.points - 2);
            p.stun = 0.515;
            sound.impact();
          } else {
            if (delivery) p.carry++;
            else p.points += q.gold ? 5 : 2;
            sound.success();
          }
          effects.emit(q.x, 1, q.z, q.tint, 16);
          vibrate(p, q.stone ? 85 : 24);
          recycle(q);
        } else if (fruit && q.life < -0.26) recycle(q);
      }
    },
  };
}

export function scramble(arena: Arena, id: ChallengeId): Rules {
  const { roster, vibrate, effects } = arena;
  const island = id === 'crown-cove' ? keepaway(arena) : null;
  const snow = id === 'snow-skirmish' ? snowball(arena) : null;
  const tiles = id === 'paint-stampede' ? territory(arena) : null;
  const loot = !(island || snow || tiles) ? pickups(arena, id) : null;
  const lava = id === 'lava-loop';
  return {
    status(p) {
      if (island) return island.status(p);
      if (snow) return 'Face a rival and throw';
      if (tiles) return 'Splash to capture nearby tiles';
      if (lava) return 'Time your jump over the bar';
      if (id === 'star-courier')
        return p.carry ? p.carry + '/3 • Return to your dock' : 'Collect stars for your dock';
      return 'Catch apples • Avoid rocks';
    },
    bot(p, t, i) {
      if (island) return island.seek(p, t, i);
      if (tiles) return tiles.seek(p);
      if (loot) return loot.seek(p);
      const q =
        nearest(
          p,
          roster.filter((r) => r !== p),
        ) ?? p;
      if (t % 2.8 < 1.48) return towards(p, q, Math.random() < 0.042);
      return towards(p, { x: 8 * Math.cos(t + i), z: 4 * Math.sin(t + i) });
    },
    act(p, cmd, dt) {
      if (!p.stun) {
        const d = Math.hypot(cmd.x, cmd.z);
        if (d > 0.11 && p.burst <= 0) {
          p.fx = cmd.x / d;
          p.fz = cmd.z / d;
        }
        if (cmd.press && p.cooldown <= 0) {
          if (snow) snow.fire(p);
          else if (tiles) tiles.paint(p, true);
          else if (lava) {
            if (!p.y) {
              use(p, 0.78);
              p.vy = 8.94;
              vibrate(p, 26);
              sound.dash();
            }
          } else {
            use(p, 1.96);
            p.burst = 0.221;
            vibrate(p, 21);
            sound.dash();
            effects.emit(p.x, 0.34, p.z, p.tint, 13);
          }
        }
      }
      p.vy -= 24 * dt;
      p.y = Math.max(0, p.y + p.vy * dt);
      if (!p.y) p.vy = 0;
      const v = p.stun ? 0 : p.isBot ? 4.28 : 5.52;
      const factor = 1 - Math.exp(-(p.stun ? 6 : 18) * dt);
      p.vx += ((p.burst > 0 ? 13 * p.fx : cmd.x * v) - p.vx) * factor;
      p.vz += ((p.burst > 0 ? 13 * p.fz : cmd.z * v) - p.vz) * factor;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      bounds(p, !!snow);
      tiles?.paint(p);
    },
    step(dt, t) {
      for (let i = 0; i < roster.length; i++)
        for (let j = i + 1; j < roster.length; j++) {
          const a = roster[i],
            b = roster[j],
            d = distance(a, b);
          if (d > 0.894 || Math.abs(a.y - b.y) > 1) continue;
          const r = (0.9 - d) * 0.5;
          const dx = d ? ((a.x - b.x) * r) / d : r,
            dz = d ? ((a.z - b.z) * r) / d : 0;
          a.x += dx;
          a.z += dz;
          b.x -= dx;
          b.z -= dz;
          bounds(a, !!snow);
          bounds(b, !!snow);
        }
      island?.step(dt, t);
      snow?.step(dt);
      loot?.step(dt, t);
    },
  };
}
