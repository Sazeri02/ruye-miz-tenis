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
