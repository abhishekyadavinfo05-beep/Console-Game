import * as T from 'three';
import { group, box, cylinder, solid, type Stage } from '../stage';
import { Batch, flat, standard, imagePanel, labelMap } from './world';
import type { Driver, Road } from './physics';
type Wheel = { pivot: T.Group; spin: T.Object3D; front: boolean };
function gt(
  s: Stage,
  body: T.Group,
  base: T.Group,
  wheels: Wheel[],
  coat: T.Material,
  stop: T.Material,
  lite: boolean,
) {
  const carbon = standard(0x161822, 0.36, 0.33),
    chrome = standard(0xaaaeb3, 0.84, 0.29);
  const mats: Record<string, T.Material> = {
    Paint: coat,
    Trim: carbon,
    Glass: standard(0x0e1922, 0.63, 0.116),
    Rubber: standard(0x141418, 0.02, 0.8),
    Rim: chrome,
    Light: flat(0xfafaf4),
    Stop: stop,
    Black: carbon,
  };
  const model = s.model(lite ? 'GTLow' : 'GT', 0, 0, 0, 1, 0, body);
  model.traverse((o) => {
    if (o instanceof T.Mesh) o.material = mats[o.material.name] || carbon;
  });
  for (const child of [...model.children]) {
    if (!child.name.startsWith('Wheel')) continue;
    const pivot = group(base);
    pivot.position.copy(child.position);
    pivot.add(child);
    child.position.set(0, 0, 0);
    wheels.push({ front: child.name.startsWith('WheelFront'), pivot, spin: child });
  }
  const b = new Batch(body);
  for (const side of [-1, 1]) {
    b.box(carbon, side * 0.585, 1.012, -1.68, 0.049, 0.37, 0.202, 0.23);
    b.box(carbon, side * 1.087, 1.172, -1.754, 0.034, 0.174, 0.445, 0.16);
    b.box(coat, side * 1.099, 1.193, -1.76, 0.024, 0.048, 0.444, 0.16);
    b.box(carbon, side * 1.01, 0.152, -0.12, 0.118, 0.082, 2.18);
  }
  b.box(carbon, 0, 0.65, -1.892, 1.79, 0.158, 0.114);
  b.box(stop, 0, 0.701, -1.957, 1.62, 0.023, 0.012);
  b.box(carbon, 0, 0.423, -1.94, 0.659, 0.192, 0.054);
  b.box(imagePanel('APEX  GT', '#15181f', '#ffefe0', 4), 0, 0.425, -1.97, 0.609, 0.155, 0.017);
  for (const side of [-1, 1]) {
    b.box(stop, side * 0.675, 0.649, -1.969, 0.351, 0.04, 0.02);
    b.box(stop, side * 0.81, 0.636, -1.962, 0.043, 0.077, 0.024);
    for (const k of [0, 1]) {
      const x = side * (0.584 + k * 0.144);
      cylinder(body, chrome, x, 0.246, -1.917, 0.074, 0.145, 0.074, 16).rotation.x = Math.PI / 2;
      cylinder(body, carbon, x, 0.246, -1.993, 0.057, 0.01, 0.057, 16).rotation.x = Math.PI / 2;
    }
    for (const x of [0.116, 0.244, 0.382]) b.box(carbon, side * x, 0.172, -1.91, 0.026, 0.132, 0.227, 0.12);
  }
  b.box(carbon, 0, 1.155, -1.75, 2.19, 0.044, 0.322, 0.126);
  b.box(carbon, 0, 1.189, -1.896, 2.15, 0.041, 0.061);
  b.box(stop, 0, 1.19, -1.932, 0.38, 0.03, 0.009);
  b.finish();
}
function hatch(
  body: T.Group,
  base: T.Group,
  wheels: Wheel[],
  paint: T.Material,
  brake: T.Material,
  lite: boolean,
  number: number,
) {
  const black = standard(0x111319, 0.23, 0.4),
    tyre = standard(0x17181a, 0.02, 0.83),
    silver = standard(0xafb4bc, 0.74, 0.27),
    glass = standard(0x142739, 0.58, 0.115);
  const enamel = standard(0xf3ecde, 0.25, 0.3),
    red = standard(0x9d1811, 0.24, 0.28),
    ice = flat(0xf6faff);
  // Closed transverse sections from rear bumper to nose. Arch relief is
  // evaluated at each sill vertex so the tyres can steer and compress.
  const profile = [
    [-2.08, 0.77, 0.96],
    [-2.04, 0.87, 1.03],
    [-1.94, 0.9, 1.085],
    [-1.61, 0.923, 1.09],
    [-0.9, 0.914, 1.064],
    [0.39, 0.914, 1.04],
    [1.04, 0.923, 1.02],
    [1.67, 0.908, 0.945],
    [1.98, 0.87, 0.852],
    [2.12, 0.72, 0.724],
  ];
  function loft(rows: number[][], mat: T.Material, window = false) {
    const vertices: number[] = [],
      indices: number[] = [];
    rows.forEach(([z, w, h, bottom = 0.19], j) => {
      const gap = Math.min(Math.abs(z - 1.32), Math.abs(z + 1.33));
      const sill = window ? bottom : gap < 0.414 ? 0.35 + Math.sqrt(0.414 ** 2 - gap * gap) : bottom;
      const arr = window
        ? [
            [0.98 * w, sill],
            [w, h - 0.09],
            [0.93 * w, h - 0.021],
            [0.81 * w, h],
            [0, h + 0.024],
          ]
        : [
            [w * 0.94, sill],
            [w, sill + 0.035],
            [w, h - 0.139],
            [w * 0.97, h - 0.056],
            [w * 0.82, h],
            [0, h + 0.025],
          ];
      const section = [
        ...arr,
        ...arr
          .slice(0, -1)
          .reverse()
          .map(([x, y]) => [-x, y]),
      ];
      const count = section.length;
      for (const [x, y] of section) vertices.push(x, y, z);
      if (j)
        for (let k = 0; k < count - 1; k++) {
          const i = (j - 1) * count + k;
          indices.push(i, i + 1, i + count, i + count, i + 1, i + count + 1);
        }
      if (j === 0 || j === rows.length - 1) {
        const c = j * count;
        for (let k = 1; k < count - 1; k++) indices.push(c, c + k + Number(!j), c + k + Number(!!j));
      }
    });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    mat.side = T.DoubleSide;
    solid(body, geo, mat);
  }
  const rows = [];
  for (let j = 0; j < 111; j++) {
    const z = -2.08 + j * 0.038;
    const i = profile.findIndex((a) => a[0] > z),
      a = profile[i - 1],
      b = profile[i];
    rows.push([z, ...[1, 2].map((k) => T.MathUtils.lerp(a[k], b[k], (z - a[0]) / (b[0] - a[0])))]);
  }
  loft(rows, paint);
  // Sloping rear glass, roof panel, and a low windscreen.
  loft(
    [
      [-1.87, 0.837, 1.12, 1.035],
      [-1.55, 0.774, 1.46, 1.03],
      [-1.36, 0.743, 1.548, 1.03],
      [-0.33, 0.74, 1.56, 1],
      [0.18, 0.739, 1.492, 1],
      [0.845, 0.84, 1.021, 0.93],
    ],
    glass,
    true,
  );
  box(body, paint, 0, 1.555, -0.636, 1.46, 0.073, 1.63, 0.06);
  box(body, black, 0, 1.593, 0.08, 0.68, 0.083, 0.27, 0.039);
  box(body, paint, 0, 1.64, 0.023, 0.735, 0.041, 0.37, 0.021);
  box(body, paint, 0, 0.485, -2.028, 1.823, 0.439, 0.188, 0.08);
  box(body, black, 0, 0.288, -2.086, 1.75, 0.143, 0.154, 0.045);
  box(body, black, 0, 0.879, -2.043, 1.749, 0.24, 0.144, 0.06);
  box(body, black, 0, 0.626, -2.137, 0.746, 0.246, 0.017, 0.006);
  box(body, imagePanel('SUMMIT', '#f2e6c8', '#181820', 3), 0, 0.63, -2.148, 0.668, 0.205, 0.019);
  const b = new Batch(body);
  b.box(black, 0, 0.403, -2.126, 1.738, 0.062, 0.037);
  b.box(enamel, 0, 0.472, -2.137, 1.686, 0.042, 0.029);
  b.box(black, 0, 1.093, -1.912, 0.516, 0.059, 0.024);
  b.box(black, 0.212, 1.166, -1.85, 0.517, 0.032, 0.043, 0, 0, 0.08);
  b.box(enamel, -0.36, 1.566, -0.681, 0.212, 0.043, 1.791);
  b.box(red, -0.514, 1.569, -0.681, 0.079, 0.04, 1.791);
  b.box(black, 0, 0.18, 0, 1.54, 0.105, 3.69);
  b.box(enamel, 0, 1.582, -1.813, 1.916, 0.065, 0.345, 0.106);
  b.box(black, 0, 1.611, -1.982, 1.947, 0.08, 0.062);
  b.box(brake, 0, 1.611, -2.02, 0.469, 0.043, 0.025);
  const badge = imagePanel(String(number).padStart(2, '0'), '#14181f', '#fff5e2', 1);
  const decal = imagePanel('ALPINE', '#f5f1dd', '#a91913', 4);
  box(body, black, 0, 0.502, 2.087, 1.57, 0.361, 0.152, 0.054);
  b.box(black, 0, 0.231, 2.082, 1.616, 0.084, 0.232);
  b.box(silver, 0, 0.576, 2.167, 1.43, 0.018, 0.012);
  for (let i = 0; i < 4; i++) b.box(black, 0, 0.37 + i * 0.057, 2.175, 1.46, 0.027, 0.025);
  b.box(silver, 0, 0.929, -2.119, 0.236, 0.019, 0.013);
  b.box(red, 0.096, 0.926, -2.129, 0.034, 0.034, 0.009);
  b.box(black, 0, 0.778, -2.121, 0.243, 0.025, 0.022);
  for (let j = 0; j < 6; j++) b.box(black, -0.28 + j * 0.115, 0.185, -2.091, 0.016, 0.084, 0.249, 0.1);
  for (let j = 0; j < 5; j++) b.box(silver, 0, 1.172 + j * 0.056, -1.85 + j * 0.05, 1.26, 0.004, 0.005);

  for (const k of [-1, 1]) {
    b.box(black, k * 0.721, 0.513, -2.116, 0.226, 0.073, 0.043);
    b.box(red, k * 0.721, 0.517, -2.143, 0.19, 0.041, 0.021);
    b.box(black, k * 0.729, 0.682, -2.126, 0.184, 0.089, 0.013);
    b.box(paint, k * 0.741, 1.317, -1.616, 0.124, 0.654, 0.144, -0.74);
    b.box(paint, k * 0.762, 1.242, 0.473, 0.099, 0.82, 0.098, -0.89);
    b.box(black, k * 0.763, 1.276, -0.447, 0.079, 0.56, 0.117);
    b.box(black, k * 0.863, 1.074, 0.388, 0.188, 0.14, 0.104);
    b.box(paint, k * 0.999, 1.132, 0.4, 0.27, 0.134, 0.182);
    b.box(black, k * 0.999, 1.129, 0.306, 0.211, 0.089, 0.016);
    b.box(black, k * 0.674, 1.385, -1.794, 0.061, 0.462, 0.14, -0.38);
    b.box(paint, k * 0.946, 1.561, -1.845, 0.052, 0.214, 0.466, 0.1);
    b.box(red, k * 0.839, 0.266, -1.796, 0.238, 0.414, 0.038);
    b.box(enamel, k * 0.631, 0.9, -2.117, 0.405, 0.142, 0.037);
    b.box(brake, k * 0.664, 0.926, -2.141, 0.343, 0.054, 0.032);
    b.box(brake, k * 0.664, 0.856, -2.141, 0.343, 0.041, 0.032);
    b.box(brake, k * 0.849, 0.91, -2.095, 0.075, 0.18, 0.092);
    b.box(black, k * 0.898, 0.246, 0, 0.112, 0.117, 1.84);
    b.box(enamel, k * 0.914, 0.608, -0.05, 0.026, 0.226, 1.73);
    b.box(red, k * 0.921, 0.46, -0.05, 0.019, 0.049, 1.724);
    b.box(black, k * 0.919, 0.942, -0.36, 0.016, 0.033, 0.185);
    b.box(black, k * 0.919, 0.73, -0.536, 0.009, 0.542, 0.008);
    b.box(black, k * 0.919, 0.73, 0.77, 0.009, 0.522, 0.008);
    b.box(black, k * 0.93, 0.608, -0.16, 0.029, 0.33, 0.36);
    b.box(badge, k * 0.947, 0.608, -0.16, 0.318, 0.306, 0.005, 0, (k * Math.PI) / 2);
    b.box(decal, k * 0.934, 0.608, 0.398, 0.596, 0.147, 0.007, 0, (k * Math.PI) / 2);
    b.box(black, k * 0.646, 0.382, 2.181, 0.222, 0.129, 0.052);
    for (let j = 0; j < 4; j++)
      b.box(black, k * 0.521, 1.008 - j * 0.007, 1.34 + j * 0.07, 0.202, 0.019, 0.017);
    for (const n of [-1, 1]) {
      cylinder(body, black, k * (0.143 + n * 0.122 + 0.128), 0.712, 2.134, 0.107, 0.079).rotation.x =
        Math.PI / 2;
      cylinder(body, ice, k * (0.143 + n * 0.122 + 0.128), 0.712, 2.179, 0.088, 0.014).rotation.x =
        Math.PI / 2;
    }
    b.box(ice, k * 0.654, 0.741, 2.02, 0.342, 0.118, 0.157);
    b.box(black, k * 0.52, 0.984, 1.47, 0.247, 0.036, 0.343, 0.085);
    for (const axis of [-1, 1]) {
      const pivot = group(base, k * 0.849, 0.352, axis * 1.326),
        spin = group(pivot);
      wheels.push({ pivot, spin, front: axis > 0 });
      cylinder(spin, tyre, 0, 0, 0, 0.352, 0.257, 0.352, lite ? 16 : 32).rotation.z = Math.PI / 2;
      cylinder(spin, silver, k * 0.132, 0, 0, 0.241, 0.011, 0.241, lite ? 16 : 32).rotation.z = Math.PI / 2;
      cylinder(spin, black, k * 0.142, 0, 0, 0.205, 0.016, 0.205, 20).rotation.z = Math.PI / 2;
      const spokes = new Batch(spin);
      for (let j = 0; j < 6; j++) spokes.box(enamel, k * 0.152, 0, 0, 0.024, 0.034, 0.439, (j * Math.PI) / 6);
      spokes.finish();
      cylinder(spin, black, k * 0.173, 0, 0, 0.062, 0.017, 0.062, 12).rotation.z = Math.PI / 2;
      cylinder(spin, silver, k * 0.184, 0, 0, 0.035, 0.007, 0.035, 6).rotation.z = Math.PI / 2;
    }
  }
  b.finish();
  for (const k of [-1, 1]) {
    cylinder(body, silver, k * 0.59, 0.253, -2.153, 0.072, 0.169).rotation.x = Math.PI / 2;
    cylinder(body, black, k * 0.59, 0.253, -2.24, 0.055, 0.01).rotation.x = Math.PI / 2;
  }
}
export function vehicle(s: Stage, d: Driver, road: Road) {
  const root = group(s.scene),
    body = group(root);
  const coat = new T.MeshPhysicalMaterial({
    color: d.player.color,
    metalness: 0.35,
    roughness: 0.245,
    clearcoat: 0.76,
    clearcoatRoughness: 0.15,
  });
  coat.color.multiplyScalar(road.dirt ? 0.88 : 0.72);
  const brake = flat(0xcd1008),
    wheels: Wheel[] = [];
  const lite = d.player.cpu || s.room.roster.length > 2;
  if (road.dirt) hatch(body, root, wheels, coat, brake, lite, d.slot + 1);
  else gt(s, body, root, wheels, coat, brake, lite);
  const map = labelMap(128, 128, (g) => {
    const shade = g.createRadialGradient(64, 64, 14, 64, 64, 64);
    shade.addColorStop(0, '#000000ff');
    shade.addColorStop(0.5, '#000000d7');
    shade.addColorStop(1, '#00000000');
    g.fillStyle = shade;
    g.fillRect(0, 0, 128, 128);
  });
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.64, 6.8),
    new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.74, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.032;
  root.add(shadow);
  return {
    root,
    update(t: number) {
      const q = road.point(d.s, d.x);
      root.position.set(q.x, q.y + 0.026, q.z);
      root.rotation.set(-q.slope, q.yaw - d.slip, 0, 'YXZ');
      body.rotation.z = d.roll;
      body.rotation.x = d.pitch;
      body.position.y = road.dirt ? 0.019 * Math.sin(t * 43) * Math.min(d.speed / 19, 1) : 0;
      brake.color.set(d.braking ? 0xff2711 : 0xb00908);
      for (const w of wheels) {
        w.spin.rotation.x = d.spin;
        w.pivot.rotation.y = w.front ? -d.steer * 0.24 : 0;
      }
    },
  };
}
