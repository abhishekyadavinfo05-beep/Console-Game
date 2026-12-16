import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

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
  }
): StudioRig {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = mountEl.clientWidth || 1200;
  const height = mountEl.clientHeight || 675;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.skyColor);
  scene.fog = new THREE.Fog(options.fogColor, options.fogNear, options.fogFar);

  const camera = new THREE.PerspectiveCamera(
    options.fov ?? 60,
    width / height,
    0.2,
    options.far ?? 600
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  mountEl.innerHTML = '';
  mountEl.appendChild(renderer.domElement);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  // Studio PMREM reflection environment for PBR highlights
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  // Warm key + cool fill + rim lighting rig
  const hemiLight = new THREE.HemisphereLight(
    options.hemiSky ?? 0xbae6fd,
    options.hemiGround ?? 0x1e293b,
    options.hemiIntensity ?? 0.85
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(
    options.keyColor ?? 0xfff3db,
    options.keyIntensity ?? 2.2
  );
  keyLight.position.set(22, 42, 24);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 140;
    const d = 32;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
  rimLight.position.set(-20, 18, -28);
  scene.add(rimLight);

  const resizeObserver = new ResizeObserver(() => {
    const w = mountEl.clientWidth;
    const h = mountEl.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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
      renderer.render(scene, camera);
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
          m.dispose();
        });
      }
    });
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

export function createSnowTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#93C5FD');
  grad.addColorStop(0.14, '#E0F2FE');
  grad.addColorStop(0.5, '#F8FAFC');
  grad.addColorStop(0.86, '#E0F2FE');
  grad.addColorStop(1, '#93C5FD');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Groomed ski slope corduroy grooves + carved board tracks
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 3;
  for (let x = 24; x < 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(186,230,253,0.45)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 18);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createRoadTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Rumble curbs on shoulders
  const curbH = 64;
  for (let y = 0; y < 512; y += curbH) {
    const red = (y / curbH) % 2 === 0;
    ctx.fillStyle = red ? '#EF4444' : '#F8FAFC';
    ctx.fillRect(0, y, 22, curbH);
    ctx.fillRect(490, y, 22, curbH);
  }

  // Dashed lane dividers (4 lanes)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  for (const lx of [138, 256, 374]) {
    for (let y = 16; y < 512; y += 128) {
      ctx.fillRect(lx - 4, y, 8, 68);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createCheckerTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const sz = 32;
  for (let y = 0; y < 64; y += sz) {
    for (let x = 0; x < 256; x += sz) {
      ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(x, y, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
