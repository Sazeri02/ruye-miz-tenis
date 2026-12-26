import { Color, Float32BufferAttribute, Mesh, PlaneGeometry, type PerspectiveCamera, type Scene } from 'three';
import type { MaterialLibrary } from '../../src/materials';

export function fabric(scene: Scene, camera: PerspectiveCamera, library: MaterialLibrary, painted: boolean) {
  const panel = new PlaneGeometry(0.5, 0.4, 180, 72);
  const { position } = panel.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const fold = x * 95 + y * 16 + 0.44 * Math.sin(y * 33);
    position.setZ(i, 0.004 * Math.sin(fold) + 0.002 * Math.sin(2 * fold + 0.3));
  }
  panel.computeVertexNormals();
  if (painted) {
    const paint = [];
    for (let i = 0; i < position.count; i++) {
      const pigment = new Color(position.getX(i) < 0 ? 0x163f6a : 0x961d38);
      paint.push(pigment.r, pigment.g, pigment.b);
    }
    panel.setAttribute('color', new Float32BufferAttribute(paint, 3));
  }
  const material = painted ? library.instantiate('textile', { vertexColors: true }) : library.get('textile');
  const garment = new Mesh(panel, material);
  scene.add(garment);
  camera.near = 0.01;
  camera.position.set(0, 0, 0.126);
  camera.updateProjectionMatrix();
  return () => { if (painted) material.dispose(); };
}
