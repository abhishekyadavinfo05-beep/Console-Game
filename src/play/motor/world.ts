import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Stage } from '../stage';
import type { Road } from './physics';
export const standard = (color: string | number, metalness = 0, roughness = 0.66) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
export const flat = (color: string | number) => new T.MeshBasicMaterial({ color, toneMapped: false });
const white = 0xfaf6e2;
export function labelMap(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  paint(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function imagePanel(text: string, base: string, ink: string, ratio = 4) {
  const map = labelMap(256 * ratio, 256, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 256 * ratio, 256);
    g.fillStyle = ink;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = 'italic 900 160px Arial, sans-serif';
    g.fillText(text, 128 * ratio, 136, 224 * ratio);
  });
  return new T.MeshStandardMaterial({ map, roughness: 0.53 });
}
export async function loadRoad(stage: Stage, dirt: boolean, update: (t: number) => void) {
  const files = dirt ? ['gravel_road', 'grass_path_2', 'quarry_wall_02'] : ['asphalt_track', 'grass_path_2'];
  const maps = new Map<string, T.Texture>();
  const names = files.flatMap((name, i) =>
    (i === 0 ? ['Diffuse', 'nor_gl', 'arm'] : i === 1 ? ['Diffuse'] : ['Diffuse', 'nor_gl']).map(
      (k) => name + '-' + k,
    ),
  );
  const textures = new T.TextureLoader();
  let done = 0;
  const notify = () => update(++done / (names.length + 1));
  const hdrName = dirt ? 'alps_field' : 'evening_road_01_puresky';
  await Promise.all([
    ...names.map(async (name) => {
      const map = await textures.loadAsync('/motor/' + name + '.jpg');
      if (stage.disposed) {
        map.dispose();
        return;
      }
      map.wrapS = map.wrapT = T.RepeatWrapping;
      if (name.endsWith('Diffuse')) map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = stage.low ? 2 : 8;
      maps.set(name, map);
      notify();
    }),
    new HDRLoader().loadAsync('/motor/' + hdrName + '-hdri.hdr').then((hdr) => {
      if (stage.disposed) {
        hdr.dispose();
        return;
      }
      hdr.mapping = T.EquirectangularReflectionMapping;
      stage.scene.background = hdr;
      stage.scene.backgroundIntensity = dirt ? 1.75 : 0.73;
      // Use the full panorama for distant scenery, and 512px IBL for bodywork.
      // A small sun disk is shaded by the moving directional shadow pass.
      const { data, width } = hdr.image;
      const pixels = new Uint16Array(512 * 256 * 4);
      for (let j = 0; j < 256; j++)
        for (let i = 0; i < 512; i++) {
          const k = (j * 4 * width + i * 4) * 4;
          for (let n = 0; n < 4; n++) pixels[(j * 512 + i) * 4 + n] = Math.min(data![k + n], 0x4500);
        }
      const env = new T.DataTexture(pixels, 512, 256, T.RGBAFormat, T.HalfFloatType);
      env.mapping = T.EquirectangularReflectionMapping;
      env.needsUpdate = true;
      stage.scene.environment = env;
      stage.scene.environmentIntensity = dirt ? 1.58 : 0.58;
      stage.cleanup.push(() => {
        hdr.dispose();
        env.dispose();
      });
      notify();
    }),
  ]);
  stage.cleanup.push(() => maps.forEach((m) => m.dispose()));
  return maps;
}
// Bake roadside geometry by material and section. Each batch keeps its own
// bounds for frustum culling, without one draw call per post or kerb.
export class Batch {
  data = new Map<T.Material, T.BufferGeometry[]>();
  constructor(public root: T.Object3D) {}
  add(mat: T.Material, g: T.BufferGeometry) {
    if (!this.data.has(mat)) this.data.set(mat, []);
    this.data.get(mat)!.push(g);
  }
  box(
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const geo = new T.BoxGeometry(w, h, d);
    geo.rotateX(rx);
    geo.rotateZ(rz);
    geo.rotateY(ry);
    geo.translate(x, y, z);
    this.add(mat, geo);
  }
  finish(shadow = true) {
    for (const [mat, parts] of this.data) {
      const geom = mergeGeometries(parts);
      const mesh = new T.Mesh(geom, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = shadow && !(mat instanceof T.MeshBasicMaterial);
      this.root.add(mesh);
      for (const g of parts) g.dispose();
    }
    this.data.clear();
  }
}
function conifer() {
  return labelMap(512, 1024, (g) => {
    let state = 841;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    g.fillStyle = '#342d23';
    g.fillRect(250, 310, 13, 713);
    function branch(
      x: number,
      y: number,
      dx: number,
      dy: number,
      size: number,
      depth: number,
      shade: number,
    ) {
      g.strokeStyle = 'hsl(' + (106 + Math.floor(random() * 21)) + ',23%,' + shade + '%)';
      g.lineWidth = size;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx, y + dy);
      g.stroke();
      if (depth === 0) {
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const u = random(),
            a = x + dx * u,
            b = y + dy * u;
          g.moveTo(a, b);
          g.lineTo(a + (random() - 0.5) * 13, b + random() * 18 - 12);
        }
        g.stroke();
        return;
      }
      for (let i = 0; i < 9; i++) {
        const t = 0.09 + i * 0.11;
        branch(
          x + dx * t,
          y + dy * t,
          dx * (0.13 + random() * 0.26),
          (random() - 0.47) * Math.abs(dx) * 0.36 + (depth === 2 ? 6 : -4),
          size * 0.69,
          depth - 1,
          shade + random() * 6,
        );
      }
    }
    for (let j = 0; j < 111; j++) {
      const y = 910 - j * 8 + random() * 11,
        side = j % 2 ? 1 : -1;
      const span = (4 + Math.pow(y / 900, 0.8) * 138) * (0.24 + random() * 0.94) * side;
      branch(
        251 + random() * 9,
        y,
        span,
        (0.05 + random() * 0.46) * Math.abs(span),
        3.3,
        2,
        10 + random() * 14,
      );
    }
  });
}
function markings() {
  const map = labelMap(1024, 1024, (g) => {
    for (const base of [238, 364, 660, 786]) {
      for (let i = 0; i < 125; i++) {
        const x = base + (Math.random() + Math.random() - 1) * 47;
        g.fillStyle = 'rgba(12,9,10,' + (0.035 + Math.random() * 0.08) + ')';
        g.fillRect(x, Math.random() * 530 - 60, 1 + Math.random() * 2, 350 + Math.random() * 600);
      }
    }
  });
  map.wrapT = T.RepeatWrapping;
  return new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}
export function landscape(s: Stage, road: Road, maps: Map<string, T.Texture>) {
  const { scene } = s,
    dirt = road.dirt,
    half = road.half;
  const asphalt = dirt ? 'gravel_road' : 'asphalt_track';
  const surface = new T.MeshStandardMaterial({
    map: maps.get(asphalt + '-Diffuse'),
    normalMap: maps.get(asphalt + '-nor_gl'),
    roughnessMap: maps.get(asphalt + '-arm'),
    roughness: 0.96,
  });
  surface.color.setScalar(dirt ? 1.55 : 2.7);
  surface.normalScale.setScalar(dirt ? 0.75 : 0.46);
  const grass = new T.MeshStandardMaterial({
    map: maps.get('grass_path_2-Diffuse'),
    color: dirt ? 0x8f9859 : 0x90a557,
    roughness: 1,
  });
  const cliff = dirt
    ? new T.MeshStandardMaterial({
        map: maps.get('quarry_wall_02-Diffuse'),
        normalMap: maps.get('quarry_wall_02-nor_gl'),
        roughness: 0.92,
        side: T.DoubleSide,
      })
    : grass;
  const ink = standard(0x20232a, 0.27),
    steel = standard(0x777b79, 0.46, 0.38),
    cement = standard(0x8b8a85),
    paint = standard(white),
    orange = standard(0xe5371b),
    blue = standard(0x135a72);
  const glowing = flat(0xffd896),
    stop = flat(0xff4422);
  const scuff = markings();
  let seed = 1056;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const trees = new T.MeshBasicMaterial({ map: conifer(), alphaTest: 0.39, side: T.DoubleSide });
  const trunk = new T.PlaneGeometry(1, 1);
  const ads = [
    imagePanel('V E L O C E', '#f4eee3', '#161b1e'),
    imagePanel('APEX  /  GT', '#101722', '#fd5431'),
    imagePanel('NORTHLINE', '#105570', '#f3efe7'),
  ];
  const boards = [150, 100, 50].map((n) => imagePanel(String(n), '#faf9e4', '#0d1b29', 2));
  const arrows = [-1, 1].map((dir) => {
    const mat = flat(0xffffff);
    mat.map = labelMap(256, 256, (g) => {
      g.fillStyle = '#191d23';
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#ffbb19';
      g.lineWidth = 55;
      g.beginPath();
      g.moveTo(128 - dir * 56, 24);
      g.lineTo(128 + dir * 53, 128);
      g.lineTo(128 - dir * 56, 232);
      g.stroke();
    });
    return mat;
  });
  scene.backgroundRotation.y = dirt ? 0 : 1.5;
  scene.environmentRotation.copy(scene.backgroundRotation);
  s.key.color.set(dirt ? 0xffeed6 : 0xffd2a1);
  s.key.intensity = dirt ? 2.12 : 2.35;
  s.fill.color.set(0xb7d3ff);
  s.fill.groundColor.set(0x95765e);
  s.fill.intensity = dirt ? 0.66 : 0.57;
  s.key.shadow.bias = -0.00016;
  s.key.shadow.normalBias = 0.022;
  scene.fog = new T.FogExp2(dirt ? 0xabc1d0 : 0xe9c8a2, dirt ? 0.0045 : 0.0039);
  // The strip follows elevation and the road tangent across every material.
  function strip(
    start: number,
    end: number,
    a: number,
    b: number,
    y: number,
    material: T.Material,
    step = 2,
    repeat = 9,
    heights?: (v: number, side: number) => number,
  ) {
    const position = [],
      uv = [],
      indices = [];
    const count = Math.max(1, Math.ceil((end - start) / step));
    for (let i = 0; i <= count; i++) {
      const v = start + ((end - start) * i) / count;
      for (const offset of [a, b]) {
        const p = road.point(v, offset);
        position.push(p.x, p.y + y + (heights?.(v, offset) || 0), p.z);
        uv.push((offset - a) / repeat, v / repeat);
      }
      const j = i * 2;
      if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const o = new T.Mesh(geo, material);
    o.receiveShadow = true;
    scene.add(o);
    return o;
  }
  const min = dirt ? -48 : 0,
    max = dirt ? road.finish + 99 : road.length;
  for (let start = min; start < max; start += 128) {
    const end = Math.min(max, start + 128),
      batch = new Batch(scene);
    const pine: T.Matrix4[] = [],
      tint: T.Color[] = [];
    strip(start, end, -half, half, 0, surface, 1.2, 2 * half);
    strip(start, end, -half, half, 0.008, scuff, 1.2, 2 * half);
    function prop(
      at: number,
      offset: number,
      y: number,
      mat: T.Material,
      w: number,
      h: number,
      d: number,
      rot = 0,
      rx = 0,
    ) {
      const p = road.point(at, offset);
      batch.box(mat, p.x, p.y + y, p.z, w, h, d, rx - p.slope, p.yaw + rot);
    }
    for (const side of [-1, 1]) {
      const edge = side * half;
      function verge(
        a: number,
        b: number,
        mat: T.Material,
        level: number,
        fn?: (v: number, l: number) => number,
      ) {
        strip(start, end, side > 0 ? a : -b, side > 0 ? b : -a, level, mat, 2, 7, fn);
      }
      verge(half - 0.04, half + 2, dirt ? surface : grass, -0.025);
      const wall = dirt && side === -1;
      const H = (v: number, l: number) => {
        const dist = Math.abs(l) - half - 2;
        return dist < 0.01
          ? 0
          : wall
            ? dist * (1.8 + 0.64 * Math.sin(v * 0.054) + 0.32 * Math.cos(v * 0.53))
            : dirt
              ? -dist * 0.65
              : Math.max(0, dist - 6) * 0.21 * (1.2 + Math.sin(v * 0.05));
      };
      verge(half + 2, half + 6, wall ? cliff : grass, -0.025, H);
      verge(half + 6, half + (wall ? 12 : 17), wall ? cliff : grass, -0.025, H);
      if (!dirt) verge(half - 0.32, half - 0.17, paint, 0.018);
      for (let v = start; v < end; v += 4) {
        const len = Math.min(4, end - v),
          mid = v + len / 2,
          bend = road.bend(mid, 24);
        if (!dirt && Math.abs(bend) > 0.005) {
          prop(
            mid,
            side * (half + 0.46),
            0.026,
            Math.floor(v / 4) % 2 ? paint : orange,
            0.98,
            0.068,
            len + 0.08,
          );
        }
        if (wall && v % 8 === 0) {
          const r = 1 + random() * 2,
            q = road.point(v, -half - 2.6);
          const rock = new T.DodecahedronGeometry(r, 0);
          rock.scale(1, 1.64, 1.19);
          rock.rotateY(q.yaw + random());
          rock.translate(q.x, q.y - 0.5, q.z);
          batch.add(cliff, rock);
        }
        if (!wall) {
          for (const h of [0.42, 0.68])
            prop(mid, edge + side * 1.98, h, steel, 0.102, 0.24, len + Math.abs(bend) * 38 + 0.02);
          prop(v, edge + side * 2.04, 0.39, ink, 0.13, 1.05, 0.13);
          if (v % 12 === 0) prop(v, edge + side * 1.92, 0.84, side > 0 ? stop : glowing, 0.14, 0.18, 0.08);
        }
        if (!dirt) {
          const straight = v < 109 || v > road.length - 32;
          const sector = Math.floor(v / 32) % 3;
          if (!straight && Math.floor(v / 4) % 2 === 0 && Math.abs(bend) < 0.016)
            prop(v, edge + side * 2.25, 1.34, ads[sector], 7.77, 1.42, 0.21, side * 1.571);
          if (straight) {
            prop(mid, side * 9.61, 1.01, cement, 1.63, 2.82, 4.03);
            prop(mid, side * 9.6, 2.39, blue, 1.7, 0.18, 4.02);
            prop(mid, side * 8.77, 1.44, ads[sector], 3.96, 1.13, 0.12, (side * Math.PI) / 2);
            if (side === -1) {
              for (let row = 0; row < 3; row++) {
                prop(mid, -15, 2.52 + row * 2.19, row === 0 ? ink : blue, 8.3, 2.12, 4.05);
                prop(mid, -10.81, 3.16 + row * 2.19, paint, 0.36, 0.48, 4.02);
                prop(v, -10.7, 4.36, steel, 0.36, 7.9, 0.21);
              }
              prop(mid, -14.9, 8.3, cement, 10.7, 0.28, 4.05);
            } else {
              for (let row = 0; row < 7; row++)
                prop(mid, 11.38 + row * 0.83, 2.34 + row * 0.54, row % 3 ? blue : cement, 1.1, 0.57, 4.04);
              for (let j = 0; j < 11; j++) {
                const k = Math.floor(random() * 7);
                prop(
                  mid + random() * 3 - 1.5,
                  11.46 + k * 0.83,
                  2.92 + k * 0.54,
                  [ink, paint, orange, blue][Math.floor(random() * 4)],
                  0.33,
                  0.63,
                  0.32,
                );
              }
              if (v % 12 === 0) prop(v, 15.5, 5.28, steel, 0.32, 10.3, 0.32);
              prop(mid, 14, 10.26, ink, 10, 0.23, 4.03);
              prop(mid, 9.16, 10.05, orange, 0.35, 0.55, 4.02);
            }
          }
          if (v % 36 === 0) {
            prop(v, side * 9.08, 5.75, steel, 0.155, 11.8, 0.155);
            prop(v, side * 9.08, 11.51, ink, 3.6, 1.7, 0.21);
            prop(v, side * 9.08, 11.51, glowing, 3.38, 1.39, 0.24);
          }
        }
        if (Math.abs(bend) > 0.018 && side * bend < 0 && v % 8 === 0) {
          prop(v, edge + side * 1.47, 1, steel, 0.089, 2.23, 0.1);
          prop(v, edge + side * 1.47, 1.85, arrows[bend > 0 ? 1 : 0], 1.26, 1.31, 0.09);
        }
        const x = half + 2 + random() * (wall ? 6 : 13);
        if (dirt || (v > 110 && v < road.length - 34)) {
          const pos = road.point(v, x * side),
            size = (dirt ? 6 : 5) + random() * 11;
          const y = pos.y + H(v, x) - 0.86;
          const tone = new T.Color().setScalar(0.45 + random() * 0.65);
          for (let j = 0; j < 2; j++) {
            const m = new T.Matrix4().makeRotationY(pos.yaw + (j * Math.PI) / 2 + 0.41);
            pine.push(m.scale(new T.Vector3(size * 0.67, size, 1)).setPosition(pos.x, y + size * 0.5, pos.z));
            tint.push(tone);
          }
        }
      }
    }
    if (pine.length) {
      const forest = new T.InstancedMesh(trunk, trees, pine.length);
      pine.forEach((m, i) => {
        forest.setMatrixAt(i, m);
        forest.setColorAt(i, tint[i]);
      });
      forest.castShadow = true;
      scene.add(forest);
    }
    batch.finish();
  }
  const flags = new Batch(scene);
  function overhead(v: number, mat: T.Material) {
    const p = road.point(v);
    for (const side of [-1, 1]) {
      const q = road.point(v, (half + 0.92) * side);
      flags.box(steel, q.x, q.y + 3.3, q.z, 0.48, 6.8, 0.65, 0, p.yaw);
    }
    flags.box(ink, p.x, p.y + 6, p.z, 2 * half + 2.6, 2.15, 0.66, 0, p.yaw);
    flags.box(mat, p.x, p.y + 6, p.z, 2 * half, 1.85, 0.68, 0, p.yaw);
  }
  if (!dirt) {
    overhead(5, imagePanel('APEX  GT     ///     VELOCE', '#151b26', '#ffffff', 7));
    for (let j = 0; j < 24; j++)
      for (let k = 0; k < 2; k++) {
        const p = road.point(0.28 + k * 0.5, -half + ((j + 0.5) * half) / 12);
        flags.box((k + j) % 2 ? paint : ink, p.x, p.y + 0.02, p.z, half / 12, 0.024, 0.51, 0, p.yaw);
      }
    for (let i = 0; i < 8; i++) {
      const s = -2.8 - (i >> 1) * 6.45,
        offset = i % 2 ? 2.22 : -2.22;
      for (const side of [-1, 1]) {
        const p = road.point(s, offset + side * 1.37);
        flags.box(paint, p.x, p.y + 0.026, p.z, 0.09, 0.025, 5, 0, p.yaw);
      }
    }
    for (const start of [154, 490, 805]) {
      boards.forEach((mat, i) => {
        const at = start - 150 + i * 50,
          p = road.point(at, -half - 1.37);
        flags.box(steel, p.x, p.y + 0.94, p.z, 0.14, 2.28, 0.14, 0, p.yaw);
        flags.box(mat, p.x, p.y + 1.86, p.z, 2.11, 1.16, 0.12, 0, p.yaw);
      });
    }
  } else {
    overhead(road.finish, imagePanel('F I N I S H', '#142432', '#ffc043', 6));
    for (const { s: v, x } of road.gates) {
      for (const side of [-1, 1]) {
        const q = road.point(v, x + side * 2.36);
        flags.box(orange, q.x, q.y + 1.6, q.z, 0.27, 3.25, 0.27, 0, q.yaw);
        for (let j = 0; j < 3; j++)
          flags.box(paint, q.x, q.y + 0.38 + j * 0.71, q.z, 0.29, 0.27, 0.29, 0, q.yaw);
      }
      const p = road.point(v, x);
      flags.box(orange, p.x, p.y + 3.17, p.z, 5.06, 0.55, 0.19, 0, p.yaw);
      flags.box(
        imagePanel(
          'S U M M I T    /    ' + String(road.gates.findIndex((g) => g.s === v) + 1).padStart(2, '0'),
          '#e03917',
          '#ffffff',
          8,
        ),
        p.x,
        p.y + 3.17,
        p.z,
        4.69,
        0.55,
        0.22,
        0,
        p.yaw,
      );
    }
  }
  flags.finish();
  if (!dirt) {
    const soil = new T.Mesh(new T.PlaneGeometry(1600, 1600), grass);
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = -2;
    scene.add(soil);
  }
}
