import * as THREE from 'three';
import { createModule } from '../../src/perf/index.ts';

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
  try {
    for (let i = -warmup; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      if (i >= 0) profiler.begin();
      ball.position.z = Math.sin(i / 10);
      renderer.render(scene, camera);
      if (i >= 0) profiler.end(renderer.info);
    }
    return { device, width, height, revision: THREE.REVISION, report: profiler.report() };
  } finally {
    monitor.dispose();
    for (const mesh of [table, ball]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    renderer.dispose();
    renderer.domElement.remove();
  }
}
