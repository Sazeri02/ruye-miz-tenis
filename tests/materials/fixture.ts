import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, Mesh,
  PerspectiveCamera, Scene, SphereGeometry, WebGLRenderer,
} from 'three';
import { createModule, materialsFor, surfaces } from '../../src/materials';

const requested = new URLSearchParams(location.search).get('quality');
const quality = requested === 'low' || requested === 'medium' ? requested : 'high';
const canvas = document.querySelector('canvas')!;
const root = document.querySelector('main')!;
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1100, 440, false);
renderer.toneMapping = ACESFilmicToneMapping;
const scene = new Scene();
scene.background = new Color(0x202732);
const camera = new PerspectiveCamera(19, 2.5, 0.1, 30);
camera.position.z = 13;
const key = new DirectionalLight(0xfff6ed, 2.9);
key.position.set(-3, 5, 3);
const rim = new DirectionalLight(0xc0e3ff, 3.5);
rim.position.set(2, 3, -4);
scene.add(key, rim, new HemisphereLight(0xe6f1ff, 0xd6aea0, 1.17));
const module = createModule({ canvas, root, scene, camera, renderer }, { quality });
const sphere = new SphereGeometry(0.93, 96, 64);
surfaces.forEach((surface, i) => {
  const mesh = new Mesh(sphere, materialsFor(scene).get(surface));
  mesh.position.set((i % 5 - 2) * 2.16, i < 5 ? 1.08 : -1.08, 0);
  mesh.lookAt(camera.position);
  scene.add(mesh);
  const label = document.createElement('span');
  label.textContent = surface;
  document.querySelector(i < 5 ? '#top' : '#bottom')!.append(label);
});
renderer.render(scene, camera);
document.querySelector('output')!.textContent =
  quality + ' · ' + renderer.info.render.calls + ' draws · ' + renderer.info.memory.textures + ' textures';

window.addEventListener('pagehide', () => {
  module.dispose();
  sphere.dispose();
  renderer.dispose();
}, { once: true });
