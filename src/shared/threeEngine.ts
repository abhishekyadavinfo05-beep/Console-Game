import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface StudioRig {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  dispose: () => void;
  startLoop: (onTick: (dt: number, elapsed: number) => void) => () => void;
}

export interface StudioSkyOptions {
  zenithColor?: number;
  horizonColor?: number;
  sunColor?: number;
  sunDir?: [number, number, number];
}

export function createStudioScene(
  mountEl: HTMLElement,
  options: {
    skyColor: number;
    fogColor: number;
    fogNear: number;
    fogFar: number;
    fov?: number;
    far?: number;
    keyColor?: number;
    keyIntensity?: number;
    hemiSky?: number;
    hemiGround?: number;
    hemiIntensity?: number;
    exposure?: number;
    bloomStrength?: number;
    bloomRadius?: number;
    bloomThreshold?: number;
    vignetteDarkness?: number;
    skyDome?: StudioSkyOptions | false;
  }
): StudioRig {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = mountEl.clientWidth || 1200;
  const height = mountEl.clientHeight || 675;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.skyColor);
  scene.fog = new THREE.Fog(options.fogColor, options.fogNear, options.fogFar);

  const farPlane = options.far ?? 600;
  const camera = new THREE.PerspectiveCamera(
    options.fov ?? 60,
    width / height,
    0.2,
    farPlane
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.06;
  const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  mountEl.innerHTML = '';
  mountEl.appendChild(renderer.domElement);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  // Studio PMREM reflection environment for realistic PBR metallic/glass speculars
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.88;
  pmremGenerator.dispose();

  // Atmospheric gradient sky dome + sun halo
  let skyMesh: THREE.Mesh | null = null;
  if (options.skyDome !== false) {
    const domeOpts = options.skyDome ?? {};
    const zenith = new THREE.Color(domeOpts.zenithColor ?? options.skyColor);
    const horizon = new THREE.Color(domeOpts.horizonColor ?? options.fogColor);
    const sunCol = new THREE.Color(domeOpts.sunColor ?? options.keyColor ?? 0xfff3db);
    const sunVec = new THREE.Vector3(...(domeOpts.sunDir ?? [0.4, 0.35, -0.85])).normalize();

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: zenith },
        uHorizon: { value: horizon },
        uSunCol: { value: sunCol },
        uSunDir: { value: sunVec },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunCol;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.9 + 0.06, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));
          float sunDot = max(dot(dir, uSunDir), 0.0);
          float halo = pow(sunDot, 12.0) * 0.35 + pow(sunDot, 96.0) * 0.65;
          sky += uSunCol * halo;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    skyMesh = new THREE.Mesh(new THREE.SphereGeometry(farPlane * 0.86, 32, 20), skyMat);
    skyMesh.frustumCulled = false;
    scene.add(skyMesh);
  }

  // Three-point outdoor/studio lighting rig
  const hemiLight = new THREE.HemisphereLight(
    options.hemiSky ?? 0xbae6fd,
    options.hemiGround ?? 0x1e293b,
    options.hemiIntensity ?? 0.78
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(
    options.keyColor ?? 0xfff3db,
    options.keyIntensity ?? 2.35
  );
  keyLight.position.set(24, 46, 26);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 160;
    const d = 36;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.radius = 2.4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.82);
  rimLight.position.set(-22, 20, -30);
  scene.add(rimLight);

  // Hardware GPU Post-Processing (Bloom + Subtle Vignette + ACES OutputPass)
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
      options.bloomStrength ?? 0.28,
      options.bloomRadius ?? 0.42,
      options.bloomThreshold ?? 0.86
    );
    composer.addPass(bloomPass);

    const vignettePass = new ShaderPass(VignetteShader);
    vignettePass.uniforms['offset'].value = 1.04;
    vignettePass.uniforms['darkness'].value = options.vignetteDarkness ?? 0.65;
    composer.addPass(vignettePass);

    composer.addPass(new OutputPass());
  }

  const resizeObserver = new ResizeObserver(() => {
    const w = mountEl.clientWidth;
    const h = mountEl.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) {
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(Math.floor(w / 2), Math.floor(h / 2));
      }
    }
  });
  resizeObserver.observe(mountEl);

  if (!isSoftwareGl) {
    try {
      renderer.compile(scene, camera);
    } catch {
      // Safe fallback if shader compile skipped
    }
  }

  const startLoop = (onTick: (dt: number, elapsed: number) => void) => {
    let active = true;
    let frameId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (!active) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      onTick(dt, (now - startTime) / 1000);

      if (skyMesh) {
        skyMesh.position.copy(camera.position);
      }

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      active = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
  };

  const dispose = () => {
    resizeObserver.disconnect();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) std.map.dispose();
          if (std.roughnessMap) std.roughnessMap.dispose();
          if (std.bumpMap) std.bumpMap.dispose();
          if (std.emissiveMap) std.emissiveMap.dispose();
          m.dispose();
        });
      }
    });
    if (composer) composer.dispose();
    envTex.dispose();
    renderer.dispose();
  };

  return {
    scene,
    camera,
    renderer,
    isSoftwareGl,
    keyLight,
    hemiLight,
    dispose,
    startLoop,
  };
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  renderer: THREE.WebGLRenderer,
  srgb: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSnowTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  return createSnowPBR(renderer).map;
}

export function createSnowPBR(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#A5C7E8');
  grad.addColorStop(0.12, '#DCEAF7');
  grad.addColorStop(0.5, '#F6FAFF');
  grad.addColorStop(0.88, '#DCEAF7');
  grad.addColorStop(1, '#A5C7E8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  rCtx.fillStyle = '#C8C8C8';
  rCtx.fillRect(0, 0, 512, 512);

  // Groomed ski corduroy grooves + wind-blown drifts
  for (let x = 16; x < 512; x += 24) {
    ctx.strokeStyle = 'rgba(125, 175, 225, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();

    bCtx.strokeStyle = 'rgba(200, 200, 200, 0.35)';
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 512);
    bCtx.stroke();
  }

  for (let i = 0; i < 1600; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const v = i % 3 === 0 ? 245 : 190;
    ctx.fillStyle = `rgba(${v}, ${Math.min(255, v + 8)}, 255, 0.25)`;
    ctx.fillRect(px, py, 2, 10);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(235,235,235,0.45)' : 'rgba(65,65,65,0.45)';
    bCtx.fillRect(px, py, 2, 8);
    // Ice sparkle crystals (lower roughness patches)
    if (i % 7 === 0) {
      rCtx.fillStyle = '#383838';
      rCtx.fillRect(px, py, 2, 2);
    }
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createRoadTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  return createAsphaltPBR(renderer).map;
}

export function createAsphaltPBR(
  renderer: THREE.WebGLRenderer,
  opts?: { wetSheen?: boolean; centerDoubleYellow?: boolean }
): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  ctx.fillStyle = '#22262E';
  ctx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, 512, 512);

  rCtx.fillStyle = opts?.wetSheen ? '#686868' : '#C8C8C8';
  rCtx.fillRect(0, 0, 512, 512);

  // Subtle tire wear lanes
  for (const laneCenter of [88, 198, 314, 424]) {
    const laneGrad = ctx.createLinearGradient(laneCenter - 38, 0, laneCenter + 38, 0);
    laneGrad.addColorStop(0, 'rgba(0,0,0,0)');
    laneGrad.addColorStop(0.3, 'rgba(8,10,14,0.22)');
    laneGrad.addColorStop(0.7, 'rgba(8,10,14,0.22)');
    laneGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = laneGrad;
    ctx.fillRect(laneCenter - 38, 0, 76, 512);

    // Polished tire path -> lower roughness for realistic specular reflection
    const rGrad = rCtx.createLinearGradient(laneCenter - 34, 0, laneCenter + 34, 0);
    rGrad.addColorStop(0, 'rgba(0,0,0,0)');
    rGrad.addColorStop(0.5, opts?.wetSheen ? 'rgba(35,35,35,0.75)' : 'rgba(90,90,90,0.45)');
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(laneCenter - 34, 0, 68, 512);
  }

  // Asphalt mineral aggregate
  for (let i = 0; i < 4500; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const sz = i % 5 === 0 ? 2 : 1;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(210,220,235,0.055)' : 'rgba(5,8,12,0.24)';
    ctx.fillRect(px, py, sz, sz);

    const bv = i % 2 === 0 ? 210 : 40;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(px, py, sz, sz);
  }

  // Rumble curbs on shoulders
  const curbH = 64;
  for (let y = 0; y < 512; y += curbH) {
    const red = (y / curbH) % 2 === 0;
    ctx.fillStyle = red ? '#B91C1C' : '#D4D8DF';
    ctx.fillRect(0, y, 18, curbH);
    ctx.fillRect(494, y, 18, curbH);
    bCtx.fillStyle = '#C8C8C8';
    bCtx.fillRect(0, y, 18, curbH - 2);
    bCtx.fillRect(494, y, 18, curbH - 2);
  }

  // Edge solid lines
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(24, 0, 5, 512);
  ctx.fillRect(483, 0, 5, 512);

  // Lane markings
  if (opts?.centerDoubleYellow) {
    ctx.fillStyle = 'rgba(234, 179, 8, 0.85)';
    ctx.fillRect(250, 0, 4, 512);
    ctx.fillRect(258, 0, 4, 512);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.75)';
    for (const lx of [140, 372]) {
      for (let y = 16; y < 512; y += 128) {
        ctx.fillRect(lx - 3, y, 6, 62);
      }
    }
  } else {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.76)';
    for (const lx of [138, 256, 374]) {
      for (let y = 16; y < 512; y += 128) {
        ctx.fillRect(lx - 3, y, 6, 64);
      }
    }
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createCanyonDirtPBR(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  // Warm compacted desert canyon dirt & gravel circuit
  const baseGrad = ctx.createLinearGradient(0, 0, 512, 0);
  baseGrad.addColorStop(0, '#5C4433');
  baseGrad.addColorStop(0.14, '#8A674C');
  baseGrad.addColorStop(0.5, '#9B7658');
  baseGrad.addColorStop(0.86, '#8A674C');
  baseGrad.addColorStop(1, '#5C4433');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#E0E0E0';
  rCtx.fillRect(0, 0, 512, 512);

  // Darkened tire ruts
  for (const rutX of [145, 215, 297, 367]) {
    const g = ctx.createLinearGradient(rutX - 24, 0, rutX + 24, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(55, 36, 22, 0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rutX - 24, 0, 48, 512);
  }

  // Pebbles & compacted grit
  for (let i = 0; i < 4200; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const sz = i % 9 === 0 ? 3 : 2;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(218, 185, 148, 0.14)'
        : i % 3 === 1
        ? 'rgba(42, 26, 16, 0.18)'
        : 'rgba(130, 92, 62, 0.12)';
    ctx.fillRect(px, py, sz, sz);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(220,220,220,0.4)' : 'rgba(45,45,45,0.4)';
    bCtx.fillRect(px, py, sz, sz);
  }

  // Painted motorsport red/off-white apex curbs on shoulders
  const curbH = 64;
  for (let y = 0; y < 512; y += curbH) {
    const red = (y / curbH) % 2 === 0;
    ctx.fillStyle = red ? '#991B1B' : '#E7E5E4';
    ctx.fillRect(0, y, 22, curbH);
    ctx.fillRect(490, y, 22, curbH);
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createStoneMasonryPBR(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  // Mortar base
  ctx.fillStyle = '#332E2A';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#262626';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#E8E8E8';
  rCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  const cols = 4;
  const colW = 512 / cols;

  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (colW / 2);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset + 3;
      const by = row * rowH + 3;
      const bw = colW - 6;
      const bh = rowH - 6;
      const tone = 112 + ((row * 17 + col * 31) & 31);
      ctx.fillStyle = `rgb(${tone + 14}, ${tone + 6}, ${tone - 4})`;
      ctx.fillRect(bx, by, bw, bh);

      bCtx.fillStyle = `rgb(${155 + ((row + col) % 3) * 20}, ${155 + ((row + col) % 3) * 20}, ${155 + ((row + col) % 3) * 20})`;
      bCtx.fillRect(bx, by, bw, bh);

      rCtx.fillStyle = `rgb(${175 + ((row * 7 + col * 11) % 35)}, ${175 + ((row * 7 + col * 11) % 35)}, ${175 + ((row * 7 + col * 11) % 35)})`;
      rCtx.fillRect(bx, by, bw, bh);
    }
  }

  for (let i = 0; i < 2800; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,240,0.06)' : 'rgba(20,18,15,0.16)';
    ctx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(240,240,240,0.22)' : 'rgba(30,30,30,0.28)';
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createBrushedSteelPBR(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  ctx.fillStyle = '#3B424D';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#757575';
  rCtx.fillRect(0, 0, 512, 512);

  // Brushed horizontal streaks
  for (let y = 0; y < 512; y += 2) {
    const lum = 54 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${lum}, ${lum + 6}, ${lum + 14})`;
    ctx.fillRect(0, y, 512, 1);
    const rLum = 90 + Math.floor(Math.random() * 55);
    rCtx.fillStyle = `rgb(${rLum},${rLum},${rLum})`;
    rCtx.fillRect(0, y, 512, 1);
  }

  // Industrial steel plate seams & rivets
  ctx.strokeStyle = '#1E232A';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 4;
  for (let p = 128; p < 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(512, p);
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, 512);
    bCtx.stroke();
  }

  for (let y = 14; y < 512; y += 128) {
    for (let x = 14; x < 512; x += 64) {
      ctx.fillStyle = '#64748B';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#E5E5E5';
      bCtx.beginPath();
      bCtx.arc(x, y, 3, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createLavaPBR(renderer: THREE.WebGLRenderer): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const e = document.createElement('canvas');
  e.width = 512;
  e.height = 512;
  const eCtx = e.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  ctx.fillStyle = '#1C1412';
  ctx.fillRect(0, 0, 512, 512);
  eCtx.fillStyle = '#2B0802';
  eCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fillRect(0, 0, 512, 512);

  // Glowing molten magma veins
  for (let i = 0; i < 42; i++) {
    const sx = Math.random() * 512;
    const sy = Math.random() * 512;
    const rad = 32 + Math.random() * 75;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
    g.addColorStop(0, '#FDE047');
    g.addColorStop(0.35, '#F97316');
    g.addColorStop(0.75, '#9A3412');
    g.addColorStop(1, 'rgba(28,20,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);

    eCtx.fillStyle = g;
    eCtx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
  }

  // Cooled dark basalt crust islands
  for (let i = 0; i < 55; i++) {
    const cx = Math.random() * 512;
    const cy = Math.random() * 512;
    const rx = 14 + Math.random() * 34;
    const ry = 10 + Math.random() * 24;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(24, 19, 18, 0.88)' : 'rgba(38, 30, 28, 0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    eCtx.fillStyle = 'rgba(10, 2, 0, 0.88)';
    eCtx.beginPath();
    eCtx.ellipse(cx, cy, rx * 0.85, ry * 0.85, Math.random() * Math.PI, 0, Math.PI * 2);
    eCtx.fill();

    bCtx.fillStyle = 'rgba(235, 235, 235, 0.7)';
    bCtx.beginPath();
    bCtx.ellipse(cx, cy, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: finalizeTex(c, renderer, true),
    emissiveMap: finalizeTex(e, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
  };
}

export function createTurfPBR(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rCtx = r.getContext('2d')!;

  ctx.fillStyle = '#2E6B34';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#D4D4D4';
  rCtx.fillRect(0, 0, 512, 512);

  // Fairway mowing stripes
  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(74, 222, 128, 0.08)' : 'rgba(5, 46, 22, 0.14)';
    ctx.fillRect(x, 0, 64, 512);
  }

  for (let i = 0; i < 4000; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 239, 172, 0.1)' : 'rgba(20, 83, 45, 0.22)';
    ctx.fillRect(px, py, 2, 4);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(210,210,210,0.35)' : 'rgba(55,55,55,0.35)';
    bCtx.fillRect(px, py, 2, 3);
  }

  return {
    map: finalizeTex(c, renderer, true),
    bumpMap: finalizeTex(b, renderer, false),
    roughnessMap: finalizeTex(r, renderer, false),
  };
}

export function createCheckerTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const sz = 32;
  for (let y = 0; y < 64; y += sz) {
    for (let x = 0; x < 256; x += sz) {
      ctx.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(x, y, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/**
 * Sculpted realistic PBR supercar / armed muscle coupe built with ExtrudeGeometry,
 * clearcoat metallic paint, glass canopy, multi-spoke rims + brake calipers, and LED optics.
 */
export function buildSupercarMesh(
  colorHex: string,
  opts?: { armed?: boolean; wing?: boolean; scale?: number }
): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  minigunBarrels?: THREE.Object3D;
} {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.35,
    roughness: 0.42,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1320,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    opacity: 0.88,
    transparent: true,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.86, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.92, roughness: 0.18 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.5, roughness: 0.35 });

  // Sculpted side-profile extruded chassis (car faces +Z or -Z; we align forward = -Z like existing games)
  // Extrude in XY (X = length along Z after rotateY, Y = height), centered in Z
  const profile = new THREE.Shape();
  profile.moveTo(-2.12, 0.24); // front splitter
  profile.lineTo(-2.06, 0.56); // nose tip
  profile.lineTo(-1.35, 0.74); // sculpted hood
  profile.lineTo(-0.55, 1.18); // windshield
  profile.lineTo(0.55, 1.19); // roof line
  profile.lineTo(1.52, 0.84); // fastback rear deck
  profile.lineTo(2.08, 0.76); // tail lip
  profile.lineTo(2.12, 0.28); // rear diffuser
  profile.lineTo(-2.12, 0.24);

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 3,
  });
  bodyGeo.translate(0, 0, -0.88);
  // Rotate so -X (nose) points to -Z (forward)
  bodyGeo.rotateY(-Math.PI / 2);

  const body = new THREE.Mesh(bodyGeo, paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Lower carbon splitter + side skirts + rear diffuser
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.14, 4.46), carbonMat);
  skirt.position.set(0, 0.24, 0.02);
  skirt.castShadow = true;
  group.add(skirt);

  // Hood intake scoop
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.12, 0.82), carbonMat);
  scoop.position.set(0, 0.81, -1.25);
  group.add(scoop);

  // Tinted panoramic cockpit glass
  const canopyProfile = new THREE.Shape();
  canopyProfile.moveTo(-0.72, 0.76);
  canopyProfile.lineTo(-0.42, 1.16);
  canopyProfile.lineTo(0.46, 1.16);
  canopyProfile.lineTo(1.18, 0.84);
  canopyProfile.lineTo(-0.72, 0.76);
  const canopyGeo = new THREE.ExtrudeGeometry(canopyProfile, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  canopyGeo.translate(0, 0, -0.72);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.y = 0.03;
  group.add(canopy);

  // Wide fender flares
  for (const [fx, fz] of [
    [-0.95, -1.35],
    [0.95, -1.35],
    [-0.98, 1.38],
    [0.98, 1.38],
  ]) {
    const flare = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.49, 0.22, 16, 1, false, 0, Math.PI),
      paintMat
    );
    flare.rotation.z = Math.PI / 2;
    flare.rotation.x = Math.PI / 2;
    flare.position.set(fx, 0.42, fz);
    group.add(flare);
  }

  // Dual LED headlights & full-width taillight bar (bright HDR emissive for bloom)
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 3.2,
  });
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.1), headMat);
    hl.position.set(sx, 0.56, -2.18);
    group.add(hl);
  }

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1f1f,
    emissiveIntensity: 3.0,
  });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 0.08), tailMat);
  tailBar.position.set(0, 0.66, 2.22);
  group.add(tailBar);

  // Carbon GT rear wing
  if (opts?.wing !== false) {
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.07, 0.34), carbonMat);
    wingBlade.position.set(0, 1.18, 1.98);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;
    group.add(wingBlade);
    for (const sx of [-0.58, 0.58]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.22), carbonMat);
      pylon.position.set(sx, 0.98, 1.96);
      group.add(pylon);
    }
  }

  // Multi-spoke alloy wheels + brake discs & red calipers
  const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.32, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.33, 0.46, 0.05);

  for (const [wx, wz] of [
    [-1.02, -1.35],
    [1.02, -1.35],
    [-1.04, 1.38],
    [1.04, 1.38],
  ]) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, 0.4, wz);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(tire, rim);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      wheelGroup.add(spoke);
    }
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.12), caliperMat);
    caliper.position.set(wx < 0 ? 0.08 : -0.08, 0.08, 0.14);
    wheelGroup.add(caliper);
    group.add(wheelGroup);
    wheels.push(wheelGroup);
  }

  let minigunBarrels: THREE.Object3D | undefined;
  if (opts?.armed) {
    const gunBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.16, 12),
      carbonMat
    );
    gunBase.position.set(0, 1.33, -0.05);
    group.add(gunBase);

    const barrelAssembly = new THREE.Group();
    barrelAssembly.position.set(0, 1.46, -0.38);
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.9, roughness: 0.25 });
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.95, 8), gunMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(Math.cos(a) * 0.075, Math.sin(a) * 0.075, -0.2);
      barrelAssembly.add(barrel);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), gunMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.52;
    barrelAssembly.add(collar);
    group.add(barrelAssembly);
    minigunBarrels = barrelAssembly;

    // Side missile pods
    for (const sx of [-1.06, 1.06]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.85), carbonMat);
      pod.position.set(sx, 0.94, 0.22);
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 2.0 })
      );
      tip.position.set(sx, 0.94, -0.22);
      group.add(pod, tip);
    }
  }

  if (opts?.scale) {
    group.scale.setScalar(opts.scale);
  }

  return { group, wheels, minigunBarrels };
}

/**
 * Sleek motorsport racing kart + helmeted driver (zero cartoon animal ears).
 */
export function buildF1KartMesh(colorHex: string): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.28 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.35, roughness: 0.45 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });

  // Lower tubular steel floorpan
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.75), steelMat);
  floor.position.y = 0.24;
  floor.castShadow = true;
  group.add(floor);

  // Aerodynamic tapered nose cone
  const noseShape = new THREE.Shape();
  noseShape.moveTo(-0.42, 0.24);
  noseShape.lineTo(-0.36, 0.56);
  noseShape.lineTo(0.45, 0.72);
  noseShape.lineTo(0.45, 0.24);
  const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  noseGeo.translate(0, 0, -0.36);
  noseGeo.rotateY(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, paintMat);
  nose.position.set(0, 0.05, -0.92);
  nose.castShadow = true;
  group.add(nose);

  // Sculpted aero sidepods
  for (const sx of [-0.74, 0.74]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.32, 1.45), paintMat);
    pod.position.set(sx, 0.38, 0.08);
    pod.castShadow = true;
    group.add(pod);
  }

  // Front & Rear carbon wings + LED rain light
  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.34), carbonMat);
  frontWing.position.set(0, 0.2, -1.45);
  group.add(frontWing);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.38), carbonMat);
  rearWing.position.set(0, 1.06, 1.25);
  rearWing.rotation.x = 0.15;
  rearWing.castShadow = true;
  group.add(rearWing);
  for (const sx of [-0.46, 0.46]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 0.2), steelMat);
    strut.position.set(sx, 0.74, 1.22);
    group.add(strut);
  }

  const rainLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.1, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1f1f, emissiveIntensity: 3.2 })
  );
  rainLight.position.set(0, 0.45, 1.44);
  group.add(rainLight);

  // Racing suit driver + full-face motorsport helmet & iridium visor
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7, metalness: 0.15 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.36, 8, 12), suitMat);
  torso.position.set(0, 0.78, 0.18);
  torso.rotation.x = 0.18;
  torso.castShadow = true;
  group.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), paintMat);
  helmet.position.set(0, 1.24, 0.14);
  helmet.castShadow = true;
  group.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.285, 0.285, 0.15, 16, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      metalness: 0.9,
      roughness: 0.08,
      clearcoat: 1.0,
    })
  );
  visor.rotation.y = Math.PI;
  visor.position.set(0, 1.24, 0.13);
  group.add(visor);

  // Wide slick motorsport tires
  const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.28, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.3, 14);
  rimGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz, sc] of [
    [-0.92, -1.04, 0.92],
    [0.92, -1.04, 0.92],
    [-0.96, 0.96, 1.08],
    [0.96, 0.96, 1.08],
  ] as const) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.32 * sc, wz);
    wg.scale.setScalar(sc);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wg.add(tire, rim);
    group.add(wg);
    wheels.push(wg);
  }

  return { group, wheels };
}

/**
 * Sleek armored futuristic/parkour runner (zero cartoon googly eyes).
 */
export function buildArmoredRunnerMesh(colorHex: string): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const group = new THREE.Group();

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.65,
    roughness: 0.28,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const underSuitMat = new THREE.MeshStandardMaterial({
    color: 0x181e29,
    metalness: 0.3,
    roughness: 0.72,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.6,
    metalness: 0.85,
    roughness: 0.15,
  });

  // Chestplate + backpack thruster
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.72, 12), armorMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  group.add(torso);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.22), underSuitMat);
  pack.position.set(0, 1.06, 0.26);
  group.add(pack);

  // Helmet + glowing optical visor slit
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), armorMat);
  helmet.position.set(0, 1.56, 0);
  helmet.scale.set(0.95, 1.06, 1.08);
  helmet.castShadow = true;
  group.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.12), visorMat);
  visor.position.set(0, 1.56, -0.22);
  group.add(visor);

  // Articulated limbs
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.42, 6, 10);
  const leftLeg = new THREE.Mesh(legGeo, underSuitMat);
  leftLeg.position.set(-0.15, 0.36, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, underSuitMat);
  rightLeg.position.set(0.15, 0.36, 0);
  rightLeg.castShadow = true;

  const armGeo = new THREE.CapsuleGeometry(0.09, 0.38, 6, 10);
  const leftArm = new THREE.Mesh(armGeo, armorMat);
  leftArm.position.set(-0.4, 1.02, 0);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, armorMat);
  rightArm.position.set(0.4, 1.02, 0);
  rightArm.castShadow = true;

  group.add(leftLeg, rightLeg, leftArm, rightArm);
  return { group, leftLeg, rightLeg, leftArm, rightArm };
}
