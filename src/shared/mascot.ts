import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Fuse the details of each rigid body part. Each animated joint costs a single
// draw, including its trim, stitches and contrasting materials.
export function explorer(tint: string, index: number, sport = false) {
  const root = new T.Group();
  const color = new T.Color(tint).getHex(),
    dark = 0x17213d,
    light = 0xfffcf4,
    gold = 0xffbb26;
  const skin = [0xd98957, 0x935036, 0xffbe87, 0xaf6340, 0x743d2b, 0xf4a378][index % 6];
  const hair = [0x342132, 0x1b1729, 0x9f4c2c, 0x382133, 0x201529, 0x46233c][index % 6];
  const accent = new T.Color(color).multiplyScalar(0.38).getHex();
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52 });
  const parts: T.BufferGeometry[] = [];
  const shapes = {
    ball: new T.SphereGeometry(0.5, 14, 10),
    box: new RoundedBoxGeometry(1, 1, 1, 2, 0.24),
    line: new T.CylinderGeometry(0.5, 0.5, 1, 10),
  };
  function add(
    form: keyof typeof shapes,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    tilt = 0,
  ) {
    const source = shapes[form],
      g = source.index ? source.toNonIndexed() : source.clone();
    g.scale(w, h, d).rotateZ(roll).rotateX(tilt).translate(x, y, z);
    const rgb = new T.Color(c),
      attr = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let v = 0; v < attr.count; v++) attr.setXYZ(v, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', attr);
    parts.push(g);
  }
  function joint(parent: T.Object3D, x: number, y: number, z: number) {
    const m = new T.Mesh(mergeGeometries(parts), material);
    parts.splice(0).forEach((g) => g.dispose());
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  add('box', dark, 0, 0.54, 0, 0.57, 0.32, 0.42);
  add('box', color, 0, 0.89, 0, 0.68, 0.67, 0.45);
  add('box', accent, 0, 0.64, 0, 0.685, 0.105, 0.459);
  add('box', light, 0, 1.07, 0.21, 0.56, 0.07, 0.06);
  add('box', accent, 0, 1.21, -0.045, 0.65, 0.17, 0.5);
  add('ball', gold, -0.174, 0.964, 0.236, 0.13, 0.132, 0.044);
  if (!sport) {
    add('box', dark, 0, 0.88, -0.286, 0.5, 0.56, 0.27);
    add('box', accent, 0, 0.845, -0.396, 0.39, 0.365, 0.134);
    add('box', light, 0, 0.88, -0.458, 0.28, 0.062, 0.03);
    add('box', light, 0, 0.882, 0.225, 0.038, 0.424, 0.033);
    for (const s of [-1, 1]) add('box', dark, 0.26 * s, 1.08, 0.17, 0.07, 0.28, 0.142, s * 0.16);
  } else {
    for (const side of [-1, 1]) add('box', light, 0.135 * side, 0.9, -0.223, 0.085, 0.3, 0.03);
  }
  const body = joint(root, 0, 0, 0);
  add('box', skin, 0, 0, 0, 0.89, 0.83, 0.8);
  add('ball', hair, 0, 0.15, -0.137, 1.026, 0.91, 0.84);
  for (const s of [-1, 1]) {
    add('ball', skin, 0.444 * s, -0.04, -0.024, 0.18, 0.244, 0.19);
    add('ball', 0xe57159, s * 0.29, -0.13, 0.36, 0.159, 0.068, 0.04);
    add('box', hair, 0.18 * s, 0.115, 0.393, 0.151, 0.045, 0.04, s * 0.15);
    add('box', hair, 0.413 * s, 0.154, 0.084, 0.103, 0.336, 0.33);
  }
  add('ball', skin, 0, -0.073, 0.394, 0.103, 0.109, 0.096);
  add('ball', 0x642939, 0, -0.203, 0.395, 0.174, 0.082, 0.035);
  add('ball', light, 0, -0.186, 0.412, 0.144, 0.041, 0.016);
  for (let i = -2; i <= 2; i++) {
    const style = index % 4,
      h = style === 1 ? 0.41 : style === 3 ? 0.24 : 0.33;
    add('ball', hair, 0.164 * i, 0.37 + 0.05 * Math.cos(i), 0.23, 0.36, h, 0.35, i * 0.28 + 0.26);
    if (style === 1) add('ball', hair, 0.177 * i, 0.49, 0.068, 0.354, 0.32, 0.41);
  }
  if (index % 4 === 2) for (const s of [-1, 1]) add('ball', hair, 0.437 * s, 0.412, -0.1, 0.41, 0.424, 0.413);
  if (index % 4 === 0 && !sport) {
    add('ball', color, 0, 0.47, -0.02, 1.05, 0.62, 1.036);
    add('box', accent, 0, 0.336, 0.347, 1.03, 0.104, 0.522);
    add('box', gold, 0, 0.55, 0.439, 0.182, 0.178, 0.056, 0.785);
  } else {
    add('box', color, 0, 0.268, 0.005, 1.016, 0.124, 0.966);
    add('box', light, 0.22, 0.27, 0.48, 0.064, 0.118, 0.023, 0.22);
  }
  const head = joint(body, 0, 1.58, 0.025);
  for (const s of [-1, 1]) {
    add('ball', dark, s * 0.179, 0, 0.398, 0.116, 0.172, 0.071);
    add('ball', light, s * 0.179 - 0.014, 0.038, 0.431, 0.034, 0.046, 0.02);
  }
  const eyes = joint(head, 0, -0.024, 0);
  const limbs = [-1, 1].map((s) => {
    add('box', color, 0, -0.122, 0, 0.233, 0.361, 0.306);
    add('box', light, 0, -0.245, 0, 0.235, 0.055, 0.314);
    const arm = joint(body, s * 0.414, 1.078, 0);
    add('box', sport ? skin : accent, 0, -0.092, 0, 0.19, 0.248, 0.229);
    add('ball', skin, 0, -0.228, 0.026, 0.242, 0.245, 0.246);
    add('ball', skin, -s * 0.084, -0.186, 0.109, 0.111, 0.131, 0.13);
    const hand = joint(arm, 0, -0.264, 0);
    add('box', dark, 0, -0.079, 0, 0.244, 0.27, 0.281);
    const thigh = joint(body, s * 0.16, 0.537, 0);
    add('box', sport ? color : accent, 0, -0.089, 0, 0.23, 0.25, 0.254);
    add('box', color, 0, -0.22, 0.056, 0.287, 0.196, 0.421);
    add('box', light, 0, -0.299, 0.056, 0.295, 0.075, 0.425);
    add('box', light, 0, -0.155, 0.163, 0.176, 0.051, 0.091);
    const boot = joint(thigh, 0, -0.201, 0);
    return { arm, hand, thigh, boot, s };
  });
  Object.values(shapes).forEach((g) => g.dispose());
  // Neutral feet rest on y=0, facing +Z. Action is a normalized throw/strike impulse.
  function pose(t: number, speed: number, air = 0, action = 0, stun = 0, kick = 0) {
    const phase = t * 14 + index * 1.15,
      run = Math.min(1, speed),
      stride = Math.sin(phase) * run;
    body.position.y = 0.018 * Math.sin(t * 3 + index) + 0.076 * Math.abs(stride) - 0.119 * stun;
    body.rotation.set(
      0.146 * run + 0.19 * action,
      0.146 * stride + 0.32 * action,
      stun * 0.26 * Math.sin(24 * t),
    );
    head.rotation.set(
      -0.08 * run + 0.08 * Math.sin(t * 3 + index),
      -0.178 * stride + 0.1 * Math.sin(t * 2.34),
      0.04 * Math.cos(phase * 0.5),
    );
    eyes.scale.y = (t + index * 0.72) % 3.3 < 0.117 ? 0.066 : 1;
    for (const { arm, hand, thigh, boot, s } of limbs) {
      thigh.rotation.x = -(s === 1 ? 1.58 * kick : 0) - s * stride * 0.84 - air * (s === 1 ? 0.99 : 0.23);
      boot.rotation.x = 0.1 + 0.84 * Math.max(0, -s * Math.cos(phase)) * run + 0.66 * air;
      arm.rotation.x = s * stride * 0.79 - 0.13 - (s === 1 ? 1.77 * action : -0.52 * action);
      arm.rotation.z = s * (0.147 + air * 1.48 + stun * 1.7);
      hand.rotation.x = -0.26 - 0.56 * run - 0.31 * action;
    }
  }
  return { group: root, pose, head, limbs: limbs.flatMap((l) => [l.thigh, l.arm]) };
}
