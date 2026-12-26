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
    gl.readPixels(450 + offset, 155, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  }
  const first = sample(0);
  const second = sample(1);
  let sum = 0, max = 0, texture = 0;
  for (let i = 1; i < first.length - 4; i += 4) {
    const diff = Math.abs(first[i] - second[i]);
    max = Math.max(max, diff);
    sum += diff;
    texture += Math.abs(first[i] - first[i + 4]);
  }
  renderer.domElement.dataset.translation = JSON.stringify({
    mean: sum / (w * h - 1), max, texture: texture / (w * h - 1),
  });
  return () => material.dispose();
}
