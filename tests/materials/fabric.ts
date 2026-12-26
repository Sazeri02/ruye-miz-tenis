import { Mesh, PlaneGeometry, type PerspectiveCamera, type Scene } from 'three';
import type { MaterialLibrary } from '../../src/materials';

export function fabric(scene: Scene, camera: PerspectiveCamera, library: MaterialLibrary) {
  const panel = new PlaneGeometry(0.5, 0.4, 180, 72);
  const { position } = panel.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const fold = x * 95 + y * 16 + 0.44 * Math.sin(y * 33);
    position.setZ(i, 0.004 * Math.sin(fold) + 0.002 * Math.sin(2 * fold + 0.3));
  }
  panel.computeVertexNormals();
  const garment = new Mesh(panel, library.get('textile'));
  scene.add(garment);
  camera.near = 0.01;
  camera.position.set(0, 0, 0.126);
  camera.updateProjectionMatrix();
}
