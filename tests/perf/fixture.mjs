import * as THREE from 'three';
import { createModule, GpuTimer } from '../../src/perf/index.ts';

// Small render-path control, isolated from the game. No surrogate physics.
export async function measureFixture({ width = 640, height = 360, frames = 120, warmup = 20 } = {}) {
  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(width, height);
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 50);
  camera.position.set(0.3, 1.8, 3.6);
  camera.lookAt(0, 0.76, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x505050, 2));
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.04, 2.74),
    new THREE.MeshStandardMaterial({ color: 0x144479 }));
  table.position.y = 0.74;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12),
    new THREE.MeshStandardMaterial());
  ball.position.y = 1;
  scene.add(table, ball);
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const device = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
  const monitor = createModule({ scene, camera, renderer, canvas: renderer.domElement, root: document.body }, { manual: true });
  const profiler = monitor.profiler;
  const timer = new GpuTimer(gl, ms => profiler.recordGpu(ms));
  try {
    for (let i = -warmup; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      if (i >= 0) profiler.begin();
      ball.position.z = Math.sin(i / 10);
      const timed = i >= 0 && timer.begin();
      renderer.render(scene, camera);
      if (timed) timer.end();
      if (i >= 0) profiler.end(renderer.info);
    }
    for (let i = 0; i < 6 && timer.outstanding; i++) {
      await new Promise(requestAnimationFrame);
      timer.poll();
    }
    const gpu = { supported: timer.supported, pending: timer.outstanding, skipped: timer.skipped, invalidated: timer.invalidated };
    return { gpu, device, width, height, revision: THREE.REVISION, report: profiler.report() };
  } finally {
    timer.dispose();
    monitor.dispose();
    for (const mesh of [table, ball]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    renderer.dispose();
    renderer.domElement.remove();
  }
}

// Verify requested caps against real drawing buffers, including fractional DPR.
export async function verifyScaling() {
  const { pixelRatioFor } = await import('../../src/perf/index.ts');
  const renderer = new THREE.WebGLRenderer();
  const gl = renderer.getContext();
  const cases = [];
  try {
    for (const [w, h, dpr] of [[390, 844, 3], [844, 390, 3], [3840, 2160, 2]]) {
      for (const tier of ['economy', 'balanced', 'high']) {
        renderer.setDrawingBufferSize(w, h, pixelRatioFor(tier, w, h, dpr));
        cases.push({ w, h, dpr, tier, pixels: gl.drawingBufferWidth * gl.drawingBufferHeight, native: w * h * dpr * dpr });
      }
    }
    return cases;
  } finally {
    renderer.dispose();
  }
}

export async function compareBatches() {
  const { batchStaticProps, FrameProfiler } = await import('../../src/perf/index.ts');
  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(320, 320);
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 10);
  camera.position.set(0, 5, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const material = new THREE.MeshBasicMaterial({ color: 0x3ba2bf });
  const transforms = [];
  const individual = new THREE.Scene();
  const instanced = new THREE.Scene();
  for (let i = 0; i < 256; i++) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((i % 16 - 7.5) / 4, 0, (Math.floor(i / 16) - 7.5) / 4);
    mesh.updateMatrix();
    individual.add(mesh);
    transforms.push(mesh.matrix);
  }
  const batch = batchStaticProps(geometry, material, transforms, 2);
  instanced.add(batch.group);
  const gl = renderer.getContext();
  function pixels(scene) {
    renderer.render(scene, camera);
    const data = new Uint8Array(320 * 320 * 4);
    gl.readPixels(0, 0, 320, 320, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  }
  try {
    // Readbacks only in correctness checks, excluded from all frame samples.
    const reference = pixels(individual);
    const actual = pixels(instanced);
    if (!reference[4 * (10 * 320 + 10)] || !reference.every((v, i) => v === actual[i])) {
      throw Error('Batch altered control geometry or frame was blank');
    }
    const scenes = [individual, instanced];
    const profiles = [new FrameProfiler(), new FrameProfiler()];
    for (let i = -10; i < 80; i++) {
      await new Promise(requestAnimationFrame);
      const index = i & 1;
      const p = profiles[index];
      if (i >= 0) p.begin();
      renderer.render(scenes[index], camera);
      if (i >= 0) p.end(renderer.info);
    }
    return profiles.map(p => {
      const { calls, triangles, cpuMs } = p.report();
      return { calls: calls.mean, triangles: triangles.mean, p95: cpuMs.p95, count: cpuMs.count };
    });
  } finally {
    batch.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  }
}

// Optional integration when the rendering department is present. Drive load
// decisions deterministically. GL dimensions and submissions are real.
export async function verifyPresenter(createRenderer) {
  const renderer = new THREE.WebGLRenderer();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 20);
  camera.position.z = 3;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  scene.add(mesh);
  const ctx = { renderer, scene, camera, canvas: renderer.domElement, root: document.body };
  const presenter = createRenderer(ctx);
  const monitor = createModule(ctx);
  const gl = renderer.getContext();
  try {
    presenter.resize(1280, 720, 1);
    monitor.bindPresentation(presenter, 'balanced');
    const readings = [];
    function sample(label) {
      monitor.frame({ tick: readings.length, phase: 'ready' }, 1 / 60, 0);
      presenter.present();
      const { calls, triangles } = presenter.stats();
      readings.push({ label, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight,
        exposure: renderer.toneMappingExposure, aspect: camera.aspect, calls, triangles,
        error: gl.getError() });
    }
    sample('initial');
    let now = performance.now();
    for (let i = 0; i <= 100; i++) monitor.profiler.sample(now += 20);
    sample('at ceiling');
    for (let i = 0; i <= 100; i++) monitor.profiler.sample(now += 20);
    sample('under load');
    for (let i = 0; i < 550; i++) monitor.profiler.sample(now += 1000 / 60);
    sample('recovery');
    monitor.bindPresentation(null);
    for (let i = 0; i < 250; i++) monitor.profiler.sample(now += 20);
    sample('detached');
    return readings;
  } finally {
    monitor.dispose();
    presenter.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    renderer.dispose();
  }
}

// Deliberate submission back-pressure on the control page only.
export async function alternateDraws() {
  const renderer = new THREE.WebGLRenderer();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const monitor = createModule({ renderer, scene, camera, canvas: renderer.domElement, root: document.body });
  try {
    for (let i = 0; i <= 20; i++) {
      await new Promise(requestAnimationFrame);
      monitor.frame({ tick: i, phase: 'ready' }, 1 / 60, 0);
      if (i % 2 === 0 && i < 20) renderer.render(scene, camera);
    }
    const { intervalMs, submittedIntervalMs, calls } = monitor.report();
    return { callbacks: intervalMs.count, intervals: submittedIntervalMs.count, renders: calls.count };
  } finally {
    monitor.dispose();
    renderer.dispose();
  }
}
