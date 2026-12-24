import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { scenery, balloons } from '../../shared/course';
import type { ChallengeId } from '../../shared/festival';
import {
  createStudioScene,
  createSnowPBR,
  createTurfPBR,
  createStoneMasonryPBR,
  createLavaPBR,
  createBrushedSteelPBR,
} from '../../shared/threeEngine';

export const forts = [
  { x: -3, z: -1.5 },
  { x: 3, z: 1.5 },
];
const tau = 2 * Math.PI;
export function solid(
  parent: T.Object3D,
  geom: T.BufferGeometry,
  color: number,
  x = 0,
  y = 0,
  z = 0,
  shine = false,
) {
  const mesh = new T.Mesh(
    geom,
    new T.MeshStandardMaterial({ color, metalness: shine ? 0.53 : 0.04, roughness: shine ? 0.22 : 0.63 }),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export function luminous(parent: T.Object3D, geom: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geom, new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
export function ring(parent: T.Object3D, x: number, z: number, r: number, color: number, thickness = 0.075) {
  const m = luminous(parent, new T.RingGeometry(r - thickness, r, 44), color, x, 0.045, z);
  m.rotation.x = -Math.PI / 2;
  return m;
}
export function star(parent: T.Object3D, c = 0xffbd11) {
  const outline = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 0.205 : 0.4;
    if (i === 0) outline.moveTo(0, r);
    else outline.lineTo(r * Math.sin(a), r * Math.cos(a));
  }
  outline.closePath();
  const m = solid(
    parent,
    new T.ExtrudeGeometry(outline, {
      depth: 0.072,
      bevelSize: 0.048,
      bevelThickness: 0.06,
      bevelSegments: 3,
    }),
    c,
    0,
    0,
    0,
    true,
  );
  m.material.emissive.setHex(c).multiplyScalar(0.26);
  return m;
}
// Oiled planks, joints and brass fastenings share the same UVs as their
// height and gloss maps so highlights follow the grain.
function sunDeck(renderer: T.WebGLRenderer) {
  const maps = [0, 1, 2].map((channel) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const g = canvas.getContext('2d')!;
    g.fillStyle = channel === 0 ? '#703728' : channel === 1 ? '#262626' : '#dfdfdf';
    g.fillRect(0, 0, 1024, 512);
    for (let row = 0; row < 16; row++)
      for (let col = -1; col < 5; col++) {
        const x = col * 256 + (row % 3) * 84,
          y = row * 32,
          k = (row * 13 + col * 5) % 23;
        g.fillStyle =
          channel === 0
            ? 'rgb(' + (204 + k) + ',' + (132 + k) + ',' + (70 + k) + ')'
            : channel === 1
              ? '#cccccc'
              : '#8d8d8d';
        g.fillRect(x + 1, y + 1, 254, 30);
        for (let n = 0; n < 21; n++) {
          g.strokeStyle = n % 2 ? '#ffebc833' : '#530e0a17';
          g.lineWidth = 0.88;
          const px = x + 4 + ((n * 977 + row) % 88),
            py = y + 3 + ((n * 11 + row * 7) % 26);
          g.beginPath();
          g.moveTo(px, py);
          g.quadraticCurveTo(px + 59, py + 4 * Math.sin(n), px + 95 + ((n * 67) % 62), py);
          g.stroke();
        }
        for (const dx of [6, 250])
          for (const dy of [8, 24]) {
            g.fillStyle = '#664331';
            g.beginPath();
            g.arc(x + dx, y + dy, 1.3, 0, tau);
            g.fill();
          }
      }
    const tex = new T.CanvasTexture(canvas);
    if (!channel) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  });
  return { map: maps[0], bumpMap: maps[1], roughnessMap: maps[2] };
}

function particleField(scene: T.Scene, c: number, size: number, count: number) {
  const geo = new T.BufferGeometry(),
    p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    p[i * 3] = Math.random() * 32 - 16;
    p[i * 3 + 1] = Math.random() * 15;
    p[i * 3 + 2] = Math.random() * 24 - 14;
  }
  geo.setAttribute('position', new T.BufferAttribute(p, 3));
  const dots = new T.Points(
    geo,
    new T.PointsMaterial({ color: c, size, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  scene.add(dots);
  return (t: number, dt: number, rise: number) => {
    dots.position.x = Math.sin(t * 0.8) * 0.82;
    for (let i = 1; i < p.length; i += 3) p[i] = (p[i] + dt * rise * (1 + 0.19 * Math.sin(i)) + 15) % 15;
    geo.attributes.position.needsUpdate = true;
  };
}

export function createWorld(mount: HTMLElement, id: ChallengeId) {
  const lava = id === 'lava-loop',
    snow = id === 'snow-skirmish',
    night = id === 'star-courier',
    neon = id === 'pin-strike',
    paint = id === 'paint-stampede',
    forest = id === 'arrow-woods',
    orchard = id === 'fruit-fall',
    beach = id === 'crown-cove';
  const dusk = night || neon || lava;
  const sky = lava ? 0x441636 : neon ? 0x180a3b : night ? 0x191145 : forest ? 0x54add5 : 0x44bcee;
  const mist = lava ? 0xf25b37 : neon ? 0x382262 : night ? 0xf49bb6 : snow ? 0xe6faff : 0xffddbf;
  const studio = createStudioScene(mount, {
    skyColor: sky,
    fogColor: mist,
    fogNear: 26,
    fogFar: night ? 65 : 67,
    fov: forest ? 44 : 46,
    skyDome: {
      zenithColor: sky,
      horizonColor: mist,
      sunColor: dusk ? 0xff9446 : 0xfff3c0,
      sunDir: [-0.43, 0.27, -1],
    },
    keyColor: lava ? 0xff925e : night ? 0xffbc9f : neon ? 0xd2c8ff : snow ? 0xffe7ce : 0xffe3a1,
    hemiGround: dusk ? 0x462049 : 0x795c6b,
    hemiSky: dusk ? 0x889cff : 0xcaeaff,
    keyIntensity: dusk ? 2 : 2.64,
    hemiIntensity: dusk ? 0.88 : 0.98,
    exposure: dusk ? 0.99 : snow ? 0.72 : 0.87,
    bloomStrength: dusk ? 0.3 : 0.11,
    bloomThreshold: 0.92,
  });
  const { scene, renderer, keyLight } = studio;
  scene.userData.festival = id;
  keyLight.position.set(-18, 16, 9);
  scene.environmentIntensity = 0.47;
  Object.assign(keyLight.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 0.5, far: 52 });
  keyLight.shadow.camera.updateProjectionMatrix();
  const kit = scenery(scene),
    { put } = kit;
  const highlight = neon ? 0x7f49ff : night ? 0x40dbff : lava ? 0xff4000 : 0xffe4a5;
  const rim = new T.DirectionalLight(highlight, dusk ? 1.13 : 0.63);
  rim.position.set(4, 5, -10);
  scene.add(rim);
  if (dusk) {
    scene.environmentIntensity = 0.52;
    for (const s of [-1, 1]) {
      const light = new T.PointLight(s < 0 ? highlight : lava ? 0xff5420 : 0xff337c, 65, 15);
      light.position.set(s * 6, 3, -3);
      scene.add(light);
    }
  }
  const baseMat = beach
    ? sunDeck(renderer)
    : snow
      ? createSnowPBR(renderer)
      : forest || orchard
        ? createTurfPBR(renderer)
        : neon || paint
          ? createBrushedSteelPBR(renderer)
          : createStoneMasonryPBR(renderer);
  const floor = new T.Mesh(
    new RoundedBoxGeometry(20, 0.75, 12.4, 3, 0.34),
    new T.MeshStandardMaterial({
      ...baseMat,
      bumpScale: neon ? 0.015 : 0.055,
      roughness: neon ? 0.22 : 0.81,
      metalness: neon ? 0.52 : paint ? 0.15 : 0,
      color: lava
        ? 0x564465
        : night
          ? 0xcba4bc
          : beach
            ? 0xffffff
            : paint
              ? 0x604f88
              : neon
                ? 0x3c164c
                : snow
                  ? 0xbee5fc
                  : 0xd6f6cb,
    }),
  );
  floor.position.y = -0.376;
  floor.receiveShadow = true;
  scene.add(floor);
  put('pad', dusk ? 0x311736 : 0xae6741, 0, -1, 0, 20, 1, 12.5);
  put('pad', highlight, 0, -0.71, 0, 20.14, 0.18, 12.61);
  const ocean = solid(
    scene,
    new T.PlaneGeometry(140, 140),
    night || neon ? 0x143764 : beach ? 0x01b0cd : snow ? 0x9cd9f4 : paint ? 0x6136b8 : 0x5cba83,
    0,
    -1.5,
    0,
    true,
  );
  ocean.material.roughness = 0.34;
  ocean.rotation.x = -Math.PI / 2;
  ocean.receiveShadow = true;
  ocean.castShadow = false;
  if (lava) {
    const maps = createLavaPBR(renderer);
    Object.values(maps).forEach((t) => t.repeat.set(13, 13));
    Object.assign(ocean.material, maps, { bumpScale: 0.1, metalness: 0.13 });
    ocean.material.color.setHex(0x944129);
    ocean.material.emissive.setHex(0xff653a);
  }
  function pine(x: number, z: number, h: number) {
    put('pole', 0x6c403d, x, h * 0.19, z, h * 0.12, h * 0.53, h * 0.12);
    for (let n = 0; n < 3; n++) {
      const y = (0.44 + n * 0.21) * h,
        w = h * (0.71 - n * 0.15);
      put('tip', n === 1 ? 0x1e7b65 : 0x155458, x, y, z, w, h * 0.57, w);
      if (snow) put('tip', 0xf1fbff, x, y + h * 0.076, z, w * 0.94, h * 0.51, w * 0.94);
    }
  }
  function palm(x: number, z: number, h: number) {
    for (let j = 0; j < 8; j++)
      put(
        'pole',
        j % 2 ? 0x945131 : 0xb56635,
        x + 0.006 * j * j,
        (h * (j + 0.5)) / 8,
        z,
        0.39 - j * 0.018,
        h * 0.144,
        0.4 - j * 0.018,
        0,
        -0.025 * j,
      );
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8;
      put(
        'ball',
        i % 2 ? 0x97cf17 : 0x02ab6a,
        x + 0.35 + Math.sin(a),
        h,
        z + Math.cos(a),
        0.82,
        0.23,
        2.64,
        a,
        0,
        i % 2 ? 0.26 : -0.18,
      );
      put(
        'ball',
        0x914124,
        x + 0.33 + 0.22 * Math.sin(a),
        h - 0.22,
        z + 0.22 * Math.cos(a),
        0.32,
        0.39,
        0.32,
      );
    }
  }
  for (let i = 0; i < 38; i++) {
    const a = (tau * i) / 38,
      x = Math.sin(a) * (17 + Math.random() * 9),
      z = Math.cos(a) * (14 + Math.random() * 7),
      h = 3 + Math.random() * 10;
    // Keep the first row of scenery out of the entry camera's path.
    if (z > 5 && Math.abs(x) < 12) continue;
    if (lava) {
      put('rock', i % 2 ? 0x332036 : 0x4d2d4c, x * 0.82, h * 0.17 - 2, z * 0.85, 4, h, 4, a, 0.32);
      put('rock', 0xff5527, x * 0.82 + 0.56, h * 0.17 - 2, z * 0.85, 3.2, h * 0.86, 3, a, 0.32);
    } else if (night || paint || neon) {
      put('block', i % 2 ? 0x33265a : 0x425796, x, h * 0.5 - 1, z, 3.7, h, 3.2);
      for (let j = 0; j < h - 1; j += 1.05)
        for (const side of [-1, 1])
          if (Math.random() > 0.3)
            put('block', side === 1 ? 0xffbc47 : 0x46f1ed, x + 0.73 * side, j, z + 1.61, 0.94, 0.45, 0.15);
      put('block', i % 2 ? highlight : 0xfc4583, x, h - 1, z, 3.8, 0.32, 3.31);
    } else if (beach) {
      put('ball', 0xffdf9d, x, -0.6, z, 9, 2.3, 6);
      if (i % 2) palm(x, z, 2 + h * 0.29);
      for (let j = 0; j < 3; j++)
        put('ball', 0xc5fffe, x * 0.76, -1.48, z * 0.72 + j * 0.26, 0.6 + Math.random(), 0.06, 0.11);
    } else {
      put('tip', i % 2 ? 0x597fa3 : 0x779caf, x, h * 0.33, z, 11, h * 1.8, 10);
      put('tip', 0xebf6ff, x, h * 1.03, z, 3, h * 0.5, 2.8);
      pine(x * 0.72, z * 0.76, h * 0.46);
    }
  }
  for (let i = 0; i < 12; i++) {
    const z = i < 8 ? -7.15 : -4 + (i % 2) * 8,
      x = i < 8 ? -10 + i * 2.88 : i < 10 ? -11 : 11;
    if (orchard) {
      put('pole', 0x8c492d, x, 1, z, 0.42, 3, 0.41);
      for (let j = 0; j < 5; j++) {
        const a = (tau * j) / 5;
        put(
          'rock',
          j % 2 ? 0x91c930 : 0x46a445,
          x + Math.sin(a) * 0.76,
          2.3 + Math.cos(a) * 0.5,
          z + Math.cos(a) * 0.7,
          2.28,
          2.5,
          2.34,
        );
        put('ball', 0xff2d2a, x + Math.sin(a) * 1.35, 2.16 + Math.cos(a), z + 1.35, 0.37, 0.41, 0.38);
      }
    } else if (snow || forest) pine(x, z, 3.5 + Math.random() * 3);
    else if (beach && (i === 0 || i === 7 || i >= 8)) palm(x, z, 3 + Math.random() * 2);
    else // Keep the first row of scenery out of the entry camera's path.
    if (z > 5 && Math.abs(x) < 12) continue;
    if (lava) {
      put('rock', 0x361832, x, 0.05, z, 2, 2.9, 2);
      put('tip', 0xff8426, x, 1.4, z, 0.59, 1.94, 0.63);
    }
  }
  if (beach) {
    for (const s of [-1, 1]) {
      for (let j = -4; j <= 4; j++) {
        put('block', j % 2 ? 0xe65c36 : 0xecd58a, j * 2.08, 0.008, s * 5.65, 2.06, 0.025, 0.23);
      }
      put('block', 0x167e80, s * 9.23, 0.008, 0, 0.14, 0.025, 10.9);
      for (let k = -2; k <= 2; k++)
        put('ball', 0xfff4d7, s * (10.5 + 0.39 * (k % 2)), -1.47, k * 1.5, 0.26, 0.06, 1.52);
    }
    const crest = ring(scene, 0, 0, 2.13, 0xfdf2bf, 0.075);
    crest.position.y = 0.019;
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12;
      put('block', 0xffe6a1, Math.sin(a) * 2.46, 0.009, Math.cos(a) * 2.46, 0.19, 0.025, 0.37, a);
    }
  }
  if (orchard || forest || snow || beach) {
    for (let j = 0; j < 3; j++)
      balloons(kit, -12 + 12 * j, 7 + (j % 2) * 3, -14, [0xff4855, 0xffbf35, 0x22b9e8][j], 0.58);
    for (let i = 0; i <= 16; i++) {
      const x = (i - 8) * 1.17;
      put('pole', 0xad5934, x, 0.47, -5.92, 0.11, 1.9, 0.11);
      if (i < 16) {
        put('block', 0xfde4b8, x + 0.58, 1.29, -5.92, 1.19, 0.033, 0.034);
        put(
          'tip',
          [0xff684e, 0x1bcafa, 0xffb72e][i % 3],
          x + 0.58,
          1.04,
          -5.92,
          0.64,
          0.49,
          0.065,
          0,
          Math.PI,
        );
      }
    }
  }
  if (night || beach) {
    for (const s of [-1, 1]) {
      const x = s * 8;
      put('ball', 0x935134, x, -0.65, -10, 4.9, 1.72, 2.3);
      put('pole', 0xbf875a, x, 2, -10, 0.121, 5, 0.12);
      put('tip', s < 0 ? 0xff6958 : 0xffebac, x + 0.83, 2.48, -10, 2.07, 3.7, 0.26, 0, 0.3);
      for (let j = -5; j <= 5; j++) put('ball', 0xffb830, j * 1.72, 0.32, -5.97, 0.49, 0.69, 0.49);
    }
  }
  if (snow)
    for (const { x, z } of forts) {
      for (let j = 0; j < 3; j++)
        for (let k = -1; k <= 1; k++)
          put('pad', (j + k) % 2 ? 0x9de4fb : 0xc4f7ff, x + k * 0.99, j * 0.59 + 0.296, z, 0.975, 0.58, 1.17);
      put('pad', 0xffffff, x, 1.79, z, 3.15, 0.16, 1.25);
    }
  if (neon) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const edge = luminous(
          scene,
          new T.TorusGeometry(2.3 + i * 0.33, 0.064, 5, 64, Math.PI),
          i % 2 ? 0xff47aa : 0x53d5ff,
          s * 5,
          0.29,
          -6.92,
        );
        edge.scale.y = 1.3;
      }
    }
    put('block', 0x210e42, 0, 2, -7.4, 24, 7, 0.3);
  }
  if (paint || neon || night) {
    for (const side of [-1, 1]) {
      luminous(
        scene,
        new T.BoxGeometry(19.34, 0.066, 0.099),
        side === 1 ? 0xff4398 : 0x54fffe,
        0,
        0.07,
        side * 5.83,
      );
      luminous(
        scene,
        new T.BoxGeometry(0.099, 0.066, 11.72),
        side === 1 ? 0xff4398 : 0x54fffe,
        side * 9.61,
        0.07,
        0,
      );
    }
  }
  kit.finish();
  const floaters = particleField(
    scene,
    snow ? 0xffffff : lava ? 0xff751c : night ? 0xffd953 : 0xfff6c8,
    snow ? 0.087 : 0.047,
    snow ? 540 : lava ? 260 : 96,
  );
  return {
    ...studio,
    ambient(t: number, dt: number) {
      floaters(t, dt, snow ? -1.78 : lava ? 1.97 : 0.48);
      if (lava && ocean.material.emissiveMap) {
        ocean.material.emissiveMap.offset.x = t * 0.019;
        ocean.material.emissiveIntensity = 1.1 + 0.19 * Math.sin(t * 4);
      }
    },
  };
}
