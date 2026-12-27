import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  gameFor,
  palette,
  neutral,
  type Prompt,
  type Pad,
  type Room,
  type Result,
  type Seat,
} from '../shared/catalog';
import { sound, type Joined } from '../connection';

export const tau = Math.PI * 2;
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
export const mix = T.MathUtils.lerp;
export type Player = Seat & { cpu: boolean; score: number; input: Pad; hint: string; info: string };
export type Tick = (dt: number, t: number) => void;
export type Factory = (stage: Stage) => Tick;
type Hue = string | number;
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const m = new T.Group();
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function solid(parent: T.Object3D, shape: T.BufferGeometry, c: Hue | T.Material, x = 0, y = 0, z = 0) {
  const mat = c instanceof T.Material ? c : new T.MeshStandardMaterial({ color: c, roughness: 0.64 });
  const m = new T.Mesh(shape, mat);
  m.position.set(x, y, z);
  m.castShadow = !(mat instanceof T.MeshBasicMaterial);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const box = (
  p: T.Object3D,
  c: Hue | T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) => solid(p, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), c, x, y, z);
export const cylinder = (
  p: T.Object3D,
  c: Hue | T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  bottom = r,
  n = 24,
) => solid(p, new T.CylinderGeometry(r, bottom, h, n), c, x, y, z);
export const ball = (p: T.Object3D, c: Hue | T.Material, x: number, y: number, z: number, r: number) =>
  solid(p, new T.SphereGeometry(r, 20, 14), c, x, y, z);
export function light(c: Hue) {
  return new T.MeshBasicMaterial({ color: c, toneMapped: false, side: T.DoubleSide });
}
export function metal(c: Hue, rough = 0.25) {
  return new T.MeshStandardMaterial({ color: c, metalness: 0.56, roughness: rough });
}
export function ring(p: T.Object3D, c: Hue, x: number, y: number, z: number, r: number, thick = 0.065) {
  const m = solid(p, new T.RingGeometry(r - thick, r, 42), light(c), x, y, z);
  m.rotation.x = -Math.PI / 2;
  return m;
}
export function shade(p: T.Object3D, x: number, y: number, z: number, w: number, h = w) {
  const m = solid(
    p,
    new T.CircleGeometry(1, 26),
    new T.MeshBasicMaterial({ color: 0x110e26, opacity: 0.32, transparent: true, depthWrite: false }),
    x,
    y,
    z,
  );
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, h, 1);
  return m;
}
export function line(p: T.Object3D, c: Hue | T.Material, points: T.Vector3[], r: number) {
  return solid(p, new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length * 4, r, 8), c);
}
// Seamless height and roughness fields. Each scene sets the world-space repeat.
export function surface(
  color: Hue,
  finish: 'stone' | 'road' | 'cloth' | 'timber' | 'water' = 'stone',
  repeat = 4,
) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d')!,
    image = g.createImageData(1024, 1024);
  const waves = new Float32Array(1024 * 1024);
  if (finish === 'water') {
    // Three intersecting wave trains break up regular bands on the ocean.
    // Integral wavelengths keep the height and specular fields tileable.
    const sine = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((tau * i) / 1024));
    for (let y = 0, i = 0; y < 1024; y++)
      for (let x = 0; x < 1024; x++, i++) {
        const sway = Math.round(sine[(x * 3 + y * 2) & 1023] * 222);
        waves[i] =
          18 * sine[(x * 3 + y * 10 + sway) & 1023] +
          13 * sine[(y * 17 - x * 4 + sway) & 1023] +
          7 * sine[(x * 9 + y * 34) & 1023];
      }
  }
  for (let y = 0, i = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++, i += 4) {
      const f =
        finish === 'cloth'
          ? (x % 4 < 2 ? 1 : -1) * (y % 4 < 2 ? 12 : -12)
          : finish === 'timber'
            ? Math.sin(y * 0.38 + Math.sin(x * 0.012) * 2) * 18
            : finish === 'water'
              ? waves[i / 4]
              : 0;
      const v = 175 + f + Math.random() * (finish === 'road' ? 88 : finish === 'water' ? 23 : 53) - 28;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  if (finish === 'stone' || finish === 'timber') {
    g.strokeStyle = '#585858';
    g.lineWidth = 4;
    for (let j = 0; j < 8; j++)
      for (let k = -1; k < 5; k++) g.strokeRect(k * 256 + (j % 2) * 128, j * 128, 256, 128);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    color,
    map,
    roughnessMap: map,
    bumpMap: map,
    roughness: finish === 'water' ? 0.28 : 0.93,
    metalness: finish === 'water' ? 0.34 : 0.04,
    bumpScale: finish === 'water' ? 0.12 : 0.045,
  });
}
export class Stage {
  scene = new T.Scene();
  view?: T.PerspectiveCamera;
  renderViews?: (dt: number) => void;
  cleanup: Array<() => void> = [];
  silence?: () => void;
  textures = new Map<string, T.Texture>();
  camera = new T.OrthographicCamera(-16, 16, 9, -9, 0.1, 190);
  renderer: T.WebGLRenderer;
  key = new T.DirectionalLight(0xffe4bc, 2.1);
  fill = new T.HemisphereLight(0xe5f2ff, 0xbb9bb1, 1.1);
  env?: T.WebGLRenderTarget;
  models = new Map<string, GLTF>();
  actors: T.AnimationMixer[] = [];
  tags = new Map<string, { label: HTMLSpanElement; pos: T.Vector3 }>();
  fx: T.InstancedMesh;
  particles = Array.from({ length: 120 }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    ttl: 0,
    hex: new T.Color(),
  }));
  cursor = 0;
  people: Player[] = [];
  game: ReturnType<typeof gameFor>;
  room: Room;
  headline = '';
  hint = '';
  time = 0;
  seconds = 75;
  done = false;
  result?: Result;
  software = false;
  motion = true;
  low = false;
  scale = 1;
  targetScale = 1;
  ratioFrames = 0;
  ratioTime = 0;
  observer: ResizeObserver;
  disposed = false;
  constructor(
    public el: HTMLDivElement,
    public labels: HTMLDivElement,
    public link: Joined,
    public quality: string,
    motion: boolean,
  ) {
    this.motion = motion;
    this.room = link.room;
    this.game = gameFor(this.room.game);
    this.headline = this.game.title;
    this.hint = this.game.text;
    const r = (this.renderer = new T.WebGLRenderer({
      antialias: quality !== 'Performance',
      powerPreference: 'high-performance',
      alpha: false,
    }));
    const gl = r.getContext(),
      debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.software =
      !!debug && /llvmpipe|swiftshader|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
    this.low = this.software || quality === 'Performance';
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.91;
    r.shadowMap.enabled = !this.low || quality === 'High';
    r.shadowMap.type = T.PCFShadowMap;
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(quality === 'High' ? 2048 : 1024);
    Object.assign(this.key.shadow.camera, { left: -23, right: 23, top: 22, bottom: -22, near: 0.5, far: 85 });
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.normalBias = 0.019;
    this.key.shadow.bias = -0.00032;
    this.key.position.set(-12, 24, 12);
    this.scene.add(this.key, this.key.target, this.fill);
    // Road games load their own HDR maps, so skip the fallback cubemap.
    if (this.game.id !== 'apex' && this.game.id !== 'summit') {
      const pmrem = new T.PMREMGenerator(r),
        room = new RoomEnvironment();
      this.env = pmrem.fromScene(room, 0.05, 0.1, 100, { size: this.low ? 16 : 64 });
      room.dispose();
      pmrem.dispose();
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = 0.37;
    }
    this.fx = new T.InstancedMesh(new T.OctahedronGeometry(1), light(0xffffff), 120);
    this.fx.frustumCulled = false;
    this.fx.count = 0;
    this.scene.add(this.fx);
    this.people = this.room.roster.map((p) => ({
      ...p,
      cpu: false,
      input: neutral(),
      hint: '',
      info: '',
      score: 0,
    }));
    this.el.replaceChildren(r.domElement);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(el);
    this.resize();
  }
  resize() {
    const w = this.el.clientWidth || 960,
      h = this.el.clientHeight || 540;
    this.targetScale = Math.min(
      this.software ? 0.8 : this.quality === 'High' ? 2 : 1.35,
      Math.sqrt(
        (this.software
          ? 340000
          : this.quality === 'Performance'
            ? 820000
            : this.quality === 'High'
              ? 3500000
              : 1850000) /
          (w * h),
      ),
    );
    this.renderer.setPixelRatio(this.targetScale * this.scale);
    this.renderer.setSize(w, h, false);
  }
  adapt(dt: number) {
    if (this.quality !== 'Auto' || this.software || dt > 0.3 || dt <= 0) return;
    this.ratioTime += dt;
    if (++this.ratioFrames < 80) return;
    const ms = (this.ratioTime / this.ratioFrames) * 1000;
    this.ratioTime = this.ratioFrames = 0;
    const next = clamp(this.scale + (ms > 20 ? -0.12 : ms < 17 ? 0.04 : 0), 0.6, 1);
    if (next !== this.scale) {
      this.scale = next;
      this.resize();
    }
  }
  bots(total: number, minimum = 2) {
    const n = this.room.bots ? total : minimum;
    while (this.people.length < n) {
      const i = this.people.length;
      this.people.push({
        id: 'cpu' + i,
        name: ['Sol', 'Mika', 'Taro', 'Pip', 'Lex', 'Bea', 'Ari', 'Jin'][i],
        online: true,
        cpu: true,
        input: neutral(),
        score: 0,
        info: '',
        hint: '',
        color: palette.find((c) => !this.people.some((p) => p.color === c))!,
      });
    }
  }
  async load(names: string[], progress: (n: number) => void) {
    let done = 0;
    const loader = new GLTFLoader();
    await Promise.all(
      names.map(async (name) => {
        const file = await loader.loadAsync('/models/' + name + '.glb');
        this.models.set(name, file);
        if (this.disposed) {
          this.release(file.scene);
          return;
        }
        progress(++done / names.length);
      }),
    );
  }
  model(name: string, x = 0, y = 0, z = 0, size = 1, rot = 0, parent: T.Object3D = this.scene) {
    const original = this.models.get(name)!;
    const obj = original.animations.length ? clone(original.scene) : original.scene.clone();
    obj.position.set(x, y, z);
    obj.rotation.y = rot;
    obj.scale.setScalar(size);
    obj.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    parent.add(obj);
    return obj;
  }
  hero(index: number, scale: number, fighter = false) {
    const type = ['Knight', 'Barbarian', 'Rogue_Hooded', 'Mage'][index % 4];
    const obj = this.model(type, 0, 0, 0, scale),
      mixer = new T.AnimationMixer(obj);
    const clips = this.models.get(type)!.animations;
    this.actors.push(mixer);
    const visible = ['1H_Sword', 'Badge_Shield', '1H_Axe', 'Barbarian_Round_Shield', 'Knife', '1H_Wand'];
    obj.traverse((o) => {
      if (o instanceof T.Mesh && !/^(Knight_|Barbarian_(?!Round)|Mage_|Rogue_)/.test(o.name))
        o.visible = fighter && visible.includes(o.name);
    });
    let previous: T.AnimationAction | undefined;
    function play(name: string, rate = 1, once = false) {
      const clip = clips.find((c) => c.name === name) ?? clips.find((c) => c.name === 'Idle')!;
      const a = mixer.clipAction(clip);
      if (previous === a && a.isRunning()) return;
      previous?.fadeOut(0.105);
      a.reset().fadeIn(0.105);
      a.timeScale = rate;
      a.clampWhenFinished = once;
      a.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity).play();
      previous = a;
    }
    play('Idle');
    mixer.update(0.13 * index);
    return { obj, play };
  }
  frame(w: number, angle: number, x = 0, y = 0, z = 0, yaw = 0) {
    const c = this.camera;
    Object.assign(c, { left: -w / 2, right: w / 2, top: (w * 9) / 32, bottom: (-w * 9) / 32 });
    c.position.set(
      x + Math.cos(angle) * Math.sin(yaw) * 54,
      y + Math.sin(angle) * 54,
      z + Math.cos(angle) * Math.cos(yaw) * 54,
    );
    c.lookAt(x, y, z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  mark(id: string, text: string, x: number, y: number, z: number, color = '#ffffff', small = false) {
    let data = this.tags.get(id);
    if (!data) {
      const label = document.createElement('span');
      label.className = small ? 'mini' : '';
      this.labels.append(label);
      data = { label, pos: new T.Vector3() };
      this.tags.set(id, data);
    }
    const { label, pos } = data;
    if (label.textContent !== text) label.textContent = text;
    if (label.dataset.tint !== color) {
      label.style.color = color;
      label.dataset.tint = color;
    }
    pos.set(x, y, z);
  }
  burst(x: number, y: number, z: number, color: Hue, n = 15, speed = 4) {
    for (let j = 0; j < n; j++) {
      const a = this.particles[this.cursor++ % 120];
      a.p.set(x, y, z);
      a.v.set((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed);
      a.ttl = 0.4 + Math.random() * 0.33;
      a.hex.set(color);
    }
  }
  buzz(p: Player) {
    if (!p.cpu) this.link.send({ type: 'buzz', id: p.id });
  }
  draw(dt: number) {
    this.actors.forEach((m) => m.update(dt));
    const mat = new T.Matrix4();
    this.fx.count = 0;
    for (const a of this.particles) {
      if (a.ttl <= 0) continue;
      a.ttl -= dt;
      a.p.addScaledVector(a.v, dt);
      a.v.y -= dt * 9;
      const d = Math.max(0, a.ttl) * 0.17;
      mat.makeScale(d, d * 1.55, d).setPosition(a.p);
      this.fx.setMatrixAt(this.fx.count, mat);
      this.fx.setColorAt(this.fx.count++, a.hex);
    }
    if (this.fx.count) {
      this.fx.instanceMatrix.needsUpdate = true;
      this.fx.instanceColor!.needsUpdate = true;
    }
    const cam = this.view ?? this.camera;
    if (this.renderViews) {
      this.renderViews(dt);
      return;
    }
    this.renderer.render(this.scene, cam);
    const v = new T.Vector3();
    const taken: { x: number; y: number; half: number }[] = [];
    this.tags.forEach(({ label, pos }, id) => {
      v.copy(pos).project(cam);
      label.hidden = v.z > 1 || v.z < -1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || !label.textContent;
      if (label.hidden) return;
      let x = (v.x + 1) * 50,
        y = (1 - v.y) * 50;
      if (this.game.id !== 'grill' && this.people.some((p) => p.id === id)) {
        // Estimate in viewport units to avoid reading layout on every tick.
        const half = Math.min(7, 0.71 + label.textContent!.length * (label.className ? 0.268 : 0.314));
        x = clamp(x, half, 100 - half);
        y = clamp(y, 9, 86);
        const origin = y;
        const collision = () =>
          taken.some((o) => Math.abs(o.x - x) < o.half + half && Math.abs(o.y - y) < 3.25);
        for (let n = 0; n < 8 && collision(); n++) y = origin - (n + 1) * 3.47;
        if (y < 9) {
          y = origin;
          for (let n = 0; n < 8 && collision(); n++) y = origin + (n + 1) * 3.47;
        }
        taken.push({ x, y, half });
      }
      const left = x.toFixed(2) + '%',
        top = y.toFixed(2) + '%';
      if (label.style.left !== left) label.style.left = left;
      if (label.style.top !== top) label.style.top = top;
    });
  }
  finish(title?: string, success = true) {
    if (this.done) return;
    this.done = true;
    const scores = this.people
      .map(({ id, name, color, score, info }) => ({
        id,
        name,
        color,
        points: Math.round(score),
        stat: info || Math.round(score) + ' pts',
      }))
      .sort((a, b) => b.points - a.points);
    this.result = {
      title: title || (scores[0].points === scores[1]?.points ? 'Draw' : scores[0].name + ' wins!'),
      scores,
      success,
    };
    sound(success ? 'crowd' : 'hit');
  }
  hud(): Prompt {
    return {
      headline: this.headline,
      hint: this.hint,
      stats: this.people.map((p) => p.info || Math.round(p.score) + ' pts'),
      personal: this.people.map((p) => p.hint),
      progress: Math.max(0, this.seconds - this.time),
    };
  }
  release(root: T.Object3D) {
    root.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
      if (o instanceof T.Mesh || o instanceof T.Points) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) {
          for (const v of Object.values(m)) if (v instanceof T.Texture) v.dispose();
          m.dispose();
        }
      }
    });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.observer.disconnect();
    this.cleanup.forEach((f) => f());
    this.actors.forEach((m) => m.stopAllAction());
    this.release(this.scene);
    this.key.shadow.dispose();
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labels.replaceChildren();
  }
}
