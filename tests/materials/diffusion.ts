import {
  DirectionalLight, LinearSRGBColorSpace, Mesh, MeshPhysicalMaterial,
  NoToneMapping, PlaneGeometry, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import type { MaterialLibrary } from '../../src/materials';

// A white surface under a π-intensity key isolates the direct cosine in
// linear RGB. Sweep n·l from -1 to 1, with zero at the centre pixel.
export function diffusionTest(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer,
                              library: MaterialLibrary, cool: boolean) {
  const material = library.instantiate('skin', { tint: 0xffffff });
  if (!(material instanceof MeshPhysicalMaterial)) throw new Error('Expected high-tier skin');
  material.map = null;
  material.roughnessMap = null;
  material.bumpMap = null;
  material.clearcoat = 0;
  material.specularIntensity = 0;
  const key = new DirectionalLight(0xffffff, Math.PI);
  // Removing red entirely catches a warm tint added independently of light.
  if (cool) key.color.setRGB(0, 0.5, 1);
  key.position.set(1, 0, 0);
  scene.clear();
  scene.add(key);
  renderer.toneMapping = NoToneMapping;
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const count = 513;
  renderer.setSize(count, 64, false);
  camera.aspect = count / 64;
  camera.updateProjectionMatrix();
  const height = 2 * camera.position.z * Math.tan(camera.fov * Math.PI / 360);
  const strip = new PlaneGeometry(height * camera.aspect, height, count, 1);
  const normals = strip.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) {
    const mu = 2 * (i % (count + 1)) / count - 1;
    normals.setXYZ(i, mu, 0, Math.sqrt(1 - mu * mu));
  }
  scene.add(new Mesh(strip, material));
  return () => material.dispose();
}
