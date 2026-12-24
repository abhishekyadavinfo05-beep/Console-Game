import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { detectSoftwareWebGL } from '../threeEngine';
import { renderRatio, resolutionBudget } from '../quality';

export type Paint = string | number | T.Material;
type Position = { x: number; y: number };
type Particle = Position & { color: string; size: number; life: number; maxLife: number };
const shapes = {
  box: () => new T.BoxGeometry(),
  soft: () => new RoundedBoxGeometry(1, 1, 1, 1, 0.14),
  orb: () => new T.SphereGeometry(0.5, 18, 12),
  drum: () => new T.CylinderGeometry(0.5, 0.5, 1, 24),
  tip: () => new T.ConeGeometry(0.5, 1, 10),
  jewel: () => new T.OctahedronGeometry(0.5),
  rock: () => new T.DodecahedronGeometry(0.5),
  hoop: () => new T.TorusGeometry(0.48, 0.022, 6, 48).rotateX(Math.PI / 2),
};
type Shape = keyof typeof shapes;
export type Theme = 'dusk' | 'beach' | 'sport' | 'night' | 'warm' | 'studio';

// The original canvas stays the input surface and high-resolution HUD. Project
// a unit on the simulation plane to exactly one logical pixel on that canvas.
export function stageFor(hud: HTMLCanvasElement | null, theme: Theme) {
  if (!hud) return;
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', {
    antialias: !detectSoftwareWebGL(),
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return; // Original canvas/DOM renderer remains playable without WebGL.
  return new Stage(hud, gl, theme);
}

export class Stage {
  readonly scene = new T.Scene();
  readonly camera: T.OrthographicCamera;
  readonly renderer: T.WebGLRenderer;
  readonly decor = new T.Group();
  readonly width: number;
  readonly height: number;
  readonly side: boolean;
  readonly software: boolean;
  readonly sin: number;
  readonly cos: number;
  readonly hud: CanvasRenderingContext2D;
  private objects = new Map<string, T.Object3D>();
  private geometry = new Map<Shape, T.BufferGeometry>();
  private materials = new Map<string, T.Material>();
  private textures = new Set<T.Texture>();
  private lights: T.DirectionalLight;
  private environment?: T.WebGLRenderTarget;
  private observer: ResizeObserver;
  private prev = performance.now();
  private adapt: (dt: number) => void;
  private scale = 1;
  private sparks: T.InstancedMesh;
  private dummy = new T.Object3D();
  private tint = new T.Color();
  private ready = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  time = 0;
  dt = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    readonly theme: Theme,
  ) {
    const { width: w, height: h } = canvas;
    this.width = w;
    this.height = h;
    this.hud = canvas.getContext('2d')!;
    this.side = ['dusk', 'beach', 'studio'].includes(theme);
    this.sin = this.side ? 0.185 : theme === 'sport' ? 0.755 : 0.83;
    this.cos = Math.sqrt(1 - this.sin ** 2);
    this.camera = new T.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 7500);
    this.camera.position.set(w / 2, 3000 * this.sin, 3000 * this.cos);
    this.camera.lookAt(w / 2, 0, 0);
    this.renderer = new T.WebGLRenderer({ canvas: gl.canvas as HTMLCanvasElement, context: gl });
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.software = /SwiftShader|llvmpipe|Software|softpipe/i.test(
      gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    );
    const surface = this.renderer.domElement;
    const host = canvas.parentElement!;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    surface.className = canvas.className;
    Object.assign(surface.style, {
      position: 'absolute',
      inset: '0',
      margin: 'auto',
      pointerEvents: 'none',
      width: '100%',
      height: '100%',
      objectFit: getComputedStyle(canvas).objectFit,
    });
    surface.dataset.arcade = theme;
    canvas.style.position = 'relative';
    host.insertBefore(surface, canvas);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.software;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    const resize = () => {
      const ratio = renderRatio(w, h, this.software) * this.scale;
      this.renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
    };
    this.observer = new ResizeObserver(resize);
    this.observer.observe(canvas);
    this.adapt = resolutionBudget(this.software, (scale) => {
      this.scale = scale;
      resize();
    });
    resize();
    const sunset = theme === 'dusk',
      night = theme === 'night' || theme === 'studio';
    this.scene.background = new T.Color(night ? 0x04091a : 0x193446);
    this.scene.add(
      this.decor,
      new T.HemisphereLight(night ? 0x9fcaff : 0xfff9ef, sunset ? 0xa56757 : 0x786691, night ? 1.15 : 1.45),
    );
    const key = (this.lights = new T.DirectionalLight(
      sunset ? 0xffbe79 : night ? 0xadebff : 0xfff0d9,
      sunset ? 3.3 : 2.3,
    ));
    key.position.set(-270, 1100, 450);
    key.target.position.set(w / 2, 0, 0);
    key.castShadow = !this.software;
    key.shadow.mapSize.set(1536, 1536);
    Object.assign(key.shadow.camera, {
      left: -820,
      right: 820,
      top: 780,
      bottom: -780,
      near: 40,
      far: 2550,
    });
    key.shadow.normalBias = 0.9;
    key.shadow.bias = -0.0003;
    const rim = new T.DirectionalLight(sunset ? 0xff733a : night ? 0xbd60ff : 0x71caff, 2.1);
    rim.position.set(500, 300, -800);
    this.scene.add(key, key.target, rim);
    if (!this.software) {
      const room = new RoomEnvironment(),
        pmrem = new T.PMREMGenerator(this.renderer);
      this.environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 64 });
      this.scene.environment = this.environment.texture;
      this.scene.environmentIntensity = 0.65;
      room.dispose();
      pmrem.dispose();
    }
    this.sparks = new T.InstancedMesh(this.shape('rock'), new T.MeshBasicMaterial(), 512);
    this.sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.sparks.frustumCulled = false;
    this.sparks.count = 0;
    this.scene.add(this.sparks);
  }
  z(y: number) {
    return (y - this.height / 2) / this.sin;
  }
  y(y: number) {
    return (this.height / 2 - y) / this.cos;
  }
  shape(kind: Shape) {
    if (!this.geometry.has(kind)) this.geometry.set(kind, shapes[kind]());
    return this.geometry.get(kind)!;
  }
  mat(paint: Paint, metal = 0.18, rough = 0.45, glow = 0) {
    if (paint instanceof T.Material) return paint;
    const key = [paint, metal, rough, glow].join('/');
    if (!this.materials.has(key))
      this.materials.set(
        key,
        new T.MeshStandardMaterial({
          color: paint,
          metalness: metal,
          roughness: rough,
          emissive: paint,
          emissiveIntensity: glow,
        }),
      );
    return this.materials.get(key)!;
  }
  neon(color: Paint) {
    return this.mat(color, 0.2, 0.24, 1.65);
  }
  part(
    parent: T.Object3D,
    kind: Shape,
    paint: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
  ) {
    const mesh = new T.Mesh(this.shape(kind), this.mat(paint));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  texture(source: HTMLCanvasElement, color = true) {
    const map = new T.CanvasTexture(source);
    if (color) map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    this.textures.add(map);
    return map;
  }
  surface(color: Paint, grain: number, roughness = 0.65, metalness = 0.1) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 256;
    const c = tile.getContext('2d')!;
    const data = c.createImageData(256, 256);
    for (let i = 0; i < data.data.length; i += 4) {
      const n = 95 + Math.random() * 155;
      data.data.set([n, n, n, 255], i);
    }
    c.putImageData(data, 0, 0);
    const bump = this.texture(tile, false);
    bump.wrapS = bump.wrapT = T.RepeatWrapping;
    bump.repeat.set(4, 3);
    const material = new T.MeshStandardMaterial({
      color: color as T.ColorRepresentation,
      roughness,
      metalness,
      bumpMap: bump,
      bumpScale: grain,
      roughnessMap: bump,
    });
    this.materials.set('surface' + this.materials.size, material);
    return material;
  }
  floor(image: HTMLCanvasElement, grain = 0.5, roughness = 0.82, metalness = 0.08) {
    const material = this.surface(0xffffff, grain, roughness, metalness);
    material.map = this.texture(image);
    return this.part(
      this.decor,
      'box',
      material,
      this.width / 2,
      -8,
      0,
      this.width,
      16,
      this.height / this.sin,
    );
  }
  // Named slots reuse geometry and materials as the simulation changes.
  get<TObj extends T.Object3D>(name: string, build: () => TObj) {
    let obj = this.objects.get(name);
    if (!obj) {
      obj = build();
      this.objects.set(name, obj);
      this.scene.add(obj);
    }
    obj.visible = true;
    return obj as TObj;
  }
  prop(key: string, kind: Shape, paint: Paint, x: number, y: number, z: number, w: number, h = w, d = w) {
    const mesh = this.get(key, () => new T.Mesh(this.shape(kind), this.mat(paint)));
    mesh.material = this.mat(paint);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  }
  contact(key: string, x: number, y: number, size: number) {
    const m = this.prop('shadow' + key, 'drum', 0x000000, x, 0.55, this.z(y), size, 1, size * 0.86);
    if (!this.materials.has('contact'))
      this.materials.set(
        'contact',
        new T.MeshBasicMaterial({ color: 0x000311, transparent: true, opacity: 0.38, depthWrite: false }),
      );
    m.material = this.materials.get('contact')!;
    m.castShadow = false;
  }
  tag(text: string, x: number, y: number, color = '#ffffff', size = 13) {
    const c = this.hud;
    c.save();
    c.font = 'bold ' + size + 'px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const w = c.measureText(text).width + 18;
    x = Math.max(w / 2 + 2, Math.min(this.width - w / 2 - 2, x));
    c.fillStyle = 'rgba(5,12,27,.84)';
    c.beginPath();
    c.roundRect(x - w / 2, y - size * 0.84, w, size * 1.68, 6);
    c.fill();
    c.fillStyle = color;
    c.fillText(text, x, y);
    c.restore();
  }
  dot(x: number, y: number, z: number, size: number, color: string | number) {
    const i = this.sparks.count;
    if (i >= 512 || size <= 0) return;
    const obj = this.dummy;
    obj.position.set(x, y, z);
    obj.scale.setScalar(size);
    obj.updateMatrix();
    this.sparks.setMatrixAt(i, obj.matrix);
    this.sparks.setColorAt(i, this.tint.set(color).multiplyScalar(2));
    this.sparks.count++;
  }
  particles(items: Particle[]) {
    for (const p of items)
      this.dot(
        p.x,
        this.side ? this.y(p.y) : 12,
        this.side ? 40 : this.z(p.y),
        (p.size * 2 * p.life) / p.maxLife,
        p.color,
      );
  }
  begin(now: number) {
    this.dt = Math.max(0, (now - this.prev) / 1000);
    this.prev = now;
    this.time = now / 1000;
    this.adapt(this.dt);
    this.hud.clearRect(0, 0, this.width, this.height);
    this.objects.forEach((obj) => (obj.visible = false));
    this.sparks.count = 0;
  }
  // Static architecture and vegetation use one draw per geometry/material pair.
  private batch() {
    const sets = new Map<string, T.Mesh[]>();
    for (const mesh of this.decor.children) {
      if (!(mesh instanceof T.Mesh)) continue;
      const id = mesh.geometry.id + '-' + mesh.material.id;
      if (!sets.has(id)) sets.set(id, []);
      sets.get(id)!.push(mesh);
    }
    for (const group of sets.values()) {
      if (group.length < 3) continue;
      const batch = new T.InstancedMesh(group[0].geometry, group[0].material, group.length);
      batch.castShadow = batch.receiveShadow = true;
      group.forEach((mesh, i) => {
        mesh.updateMatrix();
        batch.setMatrixAt(i, mesh.matrix);
        this.decor.remove(mesh);
      });
      this.decor.add(batch);
    }
  }
  draw(shake = 0) {
    if (!this.ready) {
      this.batch();
      this.ready = true;
    }
    if (this.sparks.count) {
      this.sparks.instanceMatrix.needsUpdate = true;
      this.sparks.instanceColor!.needsUpdate = true;
    }
    this.camera.position.x =
      this.width / 2 + (this.reduced ? 0 : Math.sin(this.time * 95) * Math.min(shake, 10) * 0.45);
    this.renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.observer.disconnect();
    this.scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        for (const m of [obj.material].flat()) m.dispose();
      }
    });
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.lights.shadow.dispose();
    this.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
