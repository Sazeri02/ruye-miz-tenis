import { Mesh, PlaneGeometry, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { MaterialLibrary } from '../../src/materials';

/** Move a planar sample by one raster pixel, then compare the same texels.
 * A screen-quad derivative can otherwise cause the glint to change phase. */
export function translationTest(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer,
                                library: MaterialLibrary) {
  camera.position.z = 0.35;
  const material = library.instantiate('skin', { uv: false });
  const geometry = new PlaneGeometry(0.24, 0.19);
  geometry.deleteAttribute('uv');
  const plane = new Mesh(geometry, material);
  scene.add(plane);
  const gl = renderer.getContext();
  const w = 200, h = 130;
  const pitch = 2 * camera.position.z * Math.tan(camera.fov * Math.PI / 360) / gl.drawingBufferHeight;
  function sample(offset: number) {
    plane.position.x = pitch * offset;
    renderer.render(scene, camera);
    const data = new Uint8Array(w * h * 4);
    gl.readPixels(450 + Math.round(offset), 155, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  }
  const first = sample(0);
  const half = sample(0.5);
  const second = sample(1);
  let sum = 0, max = 0, texture = 0, residual = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x) + 1;
    const diff = Math.abs(first[i] - second[i]);
    max = Math.max(max, diff);
    sum += diff;
    // Read one pixel to the right after a half-pixel shift. The result
    // should be close to the midpoint of the two reference samples.
    if (x === w - 1) continue;
    texture += Math.abs(first[i] - first[i + 4]);
    residual += Math.abs(half[i] - (first[i] + first[i + 4]) / 2);
  }
  renderer.domElement.dataset.translation = JSON.stringify({
    mean: sum / (w * h), max, texture: texture / ((w - 1) * h),
    halfPixel: residual / ((w - 1) * h),
  });
  return () => material.dispose();
}
