import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Bake static track furniture into one draw call per geometry, including color.
export function scenery(parent: T.Object3D) {
  const types = {
    block: () => new T.BoxGeometry(),
    ball: () => new T.SphereGeometry(0.5, 16, 10),
    pole: () => new T.CylinderGeometry(0.46, 0.5, 1, 10),
    rock: () => new T.DodecahedronGeometry(0.5),
    pad: () => new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
    tip: () => new T.ConeGeometry(0.5, 1, 10),
  };
  type Shape = keyof typeof types;
  const lists = new Map<Shape, { matrix: T.Matrix4; color: T.Color }[]>();
  const pivot = new T.Object3D();
  function put(
    shape: Shape,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    roll = 0,
    pitch = 0,
  ) {
    pivot.position.set(x, y, z);
    pivot.scale.set(w, h, d);
    pivot.rotation.set(pitch, yaw, roll, 'YXZ');
    pivot.updateMatrix();
    if (!lists.has(shape)) lists.set(shape, []);
    lists.get(shape)!.push({ matrix: pivot.matrix.clone(), color: new T.Color(c) });
  }
  function finish(shadows = true) {
    for (const [shape, list] of lists) {
      const mesh = new T.InstancedMesh(
        types[shape](),
        new T.MeshStandardMaterial({ roughness: shape === 'pad' ? 0.36 : 0.75 }),
        list.length,
      );
      list.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.receiveShadow = true;
      mesh.castShadow = shadows;
      parent.add(mesh);
    }
    lists.clear();
  }
  return { put, finish };
}

// Recycle all particles in a single dynamic instance buffer.
export function sparks(scene: T.Scene, gravity = 7, limit = 112) {
  const batch = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ toneMapped: false }),
    limit,
  );
  batch.count = 0;
  batch.frustumCulled = false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(batch);
  const pool = Array.from({ length: limit }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    life: 0,
    size: 0,
    color: new T.Color(),
  }));
  const transform = new T.Object3D();
  let index = 0;
  function emit(x: number, y: number, z: number, c: number, n = 10, s = 0.09, speed = 3) {
    for (let i = 0; i < n; i++) {
      const p = pool[index++ % limit];
      p.p.set(x, y, z);
      p.color.setHex(c);
      p.v.set(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(speed);
      p.life = 0.35 + Math.random() * 0.55;
      p.size = s;
    }
  }
  function update(dt: number, scroll = 0) {
    batch.count = 0;
    for (const p of pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.v.y -= gravity * dt;
      p.p.addScaledVector(p.v, dt);
      p.p.z += scroll;
      transform.position.copy(p.p);
      transform.rotation.set(p.life * 6, p.life * 8, 0);
      transform.scale.set(1, 1.8, 0.7).multiplyScalar(p.size * Math.min(1, Math.max(0, p.life) * 3));
      transform.updateMatrix();
      batch.setColorAt(batch.count, p.color);
      batch.setMatrixAt(batch.count++, transform.matrix);
    }
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
  }
  return { emit, update };
}

export function contact(parent: T.Object3D, w: number, d: number, height = 0.04) {
  const disc = new T.Mesh(
    new T.CircleGeometry(1, 24),
    new T.MeshBasicMaterial({ color: 0x15102e, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = height;
  disc.scale.set(w, d, 1);
  parent.add(disc);
  return disc;
}

export function balloons(
  kit: ReturnType<typeof scenery>,
  x: number,
  y: number,
  z: number,
  tint: number,
  scale = 1,
) {
  const { put } = kit;
  put('ball', tint, x, y, z, 4 * scale, 4.8 * scale, 4 * scale);
  put('pole', 0xffffff, x, y, z, 4.25 * scale, 0.48 * scale, 4.25 * scale);
  for (const s of [-1, 1])
    put(
      'pole',
      0x79544d,
      x + s * 0.4 * scale,
      y - 2.72 * scale,
      z,
      0.06 * scale,
      1.15 * scale,
      0.06 * scale,
      0,
      -s * 0.17,
    );
  put('pad', 0xbd703a, x, y - 3.45 * scale, z, 1.1 * scale, 0.78 * scale, 1.1 * scale);
}

export function coastalRoad(scene: T.Scene) {
  const boulevard = new T.Group();
  scene.add(boulevard);
  const city = scenery(scene),
    road = scenery(boulevard);
  for (let i = 0; i < 62; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * (34 + ((i * 7) % 31)),
      z = -((i * 19) % 187),
      h = 6 + ((i * 13) % 21);
    city.put('block', i % 3 ? 0x483e62 : 0x816379, x, h / 2, z, 6, h, 7);
    for (let floor = 2; floor < h - 1; floor += 2) {
      city.put('block', floor % 6 ? 0xffb063 : 0x748abd, x - s * 3.03, floor, z, 0.1, 0.5, 5.6);
      city.put('block', floor % 4 ? 0xffcb73 : 0x667aa1, x, floor, z + 3.03, 5, 0.5, 0.1);
    }
  }
  city.finish(false);
  for (const s of [-1, 1])
    for (let j = 0; j < 28; j++) {
      const z = 36 - j * 9,
        x = s * (13 + (j % 3) * 2),
        h = 6 + (j % 4);
      road.put('pole', 0x4a2932, x, h / 2, z, 0.48, h, 0.5);
      for (let f = 0; f < 9; f++) {
        const a = (f * Math.PI * 2) / 9;
        road.put(
          'ball',
          f % 2 ? 0x163937 : 0x264837,
          x + Math.cos(a) * 1.34,
          h + (f % 3) * 0.5,
          z - Math.sin(a) * 1.34,
          3.95,
          0.29,
          1.03,
          a,
          ((f % 3) - 1) * 0.46,
        );
      }
      if (j % 2 === 0) {
        road.put('pole', 0x3e4557, s * 9.25, 3.6, z, 0.14, 7.2, 0.14);
        road.put('block', 0x485068, s * 8.37, 7.2, z, 1.95, 0.16, 0.24);
        road.put('block', 0xffeca4, s * 7.8, 7.08, z, 0.96, 0.1, 0.23);
      }
      for (let k = 0; k < 3; k++) road.put('block', 0xff6422, s * 8.19, 0.78, z + k * 3, 0.12, 0.15, 0.51);
    }
  road.finish();
  return (distance: number) => {
    boulevard.position.z = distance % 36;
  };
}
