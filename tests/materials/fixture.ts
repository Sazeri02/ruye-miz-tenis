import { inspectMatchBall } from './match';
import { translationTest } from './translation';
import { diffusionTest } from './diffusion';
import { court } from './court';
import { fabric } from './fabric';
import { equipment } from './equipment';
import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, Mesh,
  PerspectiveCamera, Scene, SphereGeometry, WebGLRenderer,
} from 'three';
import { createModule, materialsFor, surfaces } from '../../src/materials';

const params = new URLSearchParams(location.search);
const requested = params.get('quality');
const quality = requested === 'auto' ? undefined :
  requested === 'low' || requested === 'medium' ? requested : 'high';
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
if (params.get('key') === 'side') key.position.set(5, 1, 0.3);
const rim = new DirectionalLight(0xc0e3ff, 3.5);
rim.position.set(2, 3, -4);
scene.add(key, rim, new HemisphereLight(0xe6f1ff, 0xd6aea0, 1.17));
const context = { canvas, root, scene, camera, renderer };
if (params.has('remount')) {
  const counts = [];
  const shape = new SphereGeometry(1, 16, 8);
  for (const tier of ['high', 'medium', 'low'] as const) {
    const temporary = createModule(context, { quality: tier });
    const batch = surfaces.map(kind => new Mesh(shape, temporary.get(kind)));
    scene.add(...batch);
    renderer.render(scene, camera);
    const loaded = renderer.info.memory.textures;
    scene.remove(...batch);
    temporary.dispose();
    counts.push([loaded, renderer.info.memory.textures, renderer.info.programs?.length]);
  }
  shape.dispose();
  canvas.dataset.remount = JSON.stringify(counts);
}
const module = createModule(context, { quality });
if (params.has('moisture')) module.setMoisture(Number(params.get('moisture')));
if (params.has('prepare')) {
  const costs: number[] = [];
  let ready = false;
  while (!ready) {
    await new Promise(requestAnimationFrame);
    const start = performance.now();
    ready = module.prepare(surfaces, 3);
    costs.push(performance.now() - start);
  }
  canvas.dataset.slices = JSON.stringify(costs);
}
const sphere = new SphereGeometry(0.93, 96, 64);
let disposeView: (() => void) | undefined;
const view = params.get('view') ?? 'swatches';
if (view === 'match') {
  disposeView = inspectMatchBall(context, module, Number(params.get('spin') || 0));
} else if (view === 'court') {
  renderer.setSize(960, 540, false);
  renderer.shadowMap.enabled = true;
  key.position.set(2, 7, params.get('key') === 'side' ? -4 : 2);
  key.shadow.intensity = 0.51;
  key.shadow.radius = 4;
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.001;
  rim.intensity = 1.15;
  disposeView = court(scene, camera, module, params.get('palette') === 'graphite' ? 'graphite' : 'blue');
} else if (['gear', 'play', 'replay'].includes(view)) {
  renderer.shadowMap.enabled = true;
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -0.24, right: 0.24, top: 0.24, bottom: -0.24 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.00035;
  equipment(scene, camera, module, view, Number(params.get('spin') || 0));
} else if (view === 'translation') {
  disposeView = translationTest(scene, camera, renderer, module);
} else if (view === 'diffusion') {
  disposeView = diffusionTest(scene, camera, renderer, module, params.get('key') === 'cool');
} else if (view === 'eye') {
  const globe = new Mesh(sphere, module.get('eye'));
  scene.add(globe);
  camera.position.z = 6.15;
  globe.rotation.y = params.get('key') === 'side' ? -0.44 : 0;
} else if (view === 'portrait') {
  const shape = new SphereGeometry(0.092, 96, 64);
  shape.deleteAttribute('uv');
  const paint = module.instantiate('skin', { uv: false });
  const head = new Mesh(shape, paint);
  scene.add(head);
  camera.position.z = 0.62;
  disposeView = () => paint.dispose();
} else if (view === 'fabric') {
  disposeView = fabric(scene, camera, module, params.has('paint'));
} else surfaces.forEach((surface, i) => {
  const mesh = new Mesh(sphere, materialsFor(scene).get(surface));
  mesh.position.set((i % 5 - 2) * 2.16, i < 5 ? 1.08 : -1.08, 0);
  mesh.lookAt(camera.position);
  scene.add(mesh);
  const label = document.createElement('span');
  label.textContent = surface;
  document.querySelector(i < 5 ? '#top' : '#bottom')!.append(label);
});
if (params.get('view') === 'skin') {
  camera.position.set(-4.32, 1.08, 6.9);
  const skin = scene.children.find(child => child instanceof Mesh)!;
  skin.rotation.set(0, 0, 0);
  for (const [x, y, r] of [[-0.32, 0.26, 0.095], [-0.16, 0.31, 0.042], [0.29, -0.08, 0.069]]) {
    const drop = new Mesh(sphere, module.get('sweat'));
    drop.scale.set(r, r * 1.18, r * 0.61);
    drop.position.set(x, y, Math.sqrt(0.93 ** 2 - x ** 2 - y ** 2));
    skin.add(drop);
  }
}
renderer.render(scene, camera);
document.querySelector('output')!.textContent =
  module.quality + ' · ' + renderer.info.render.calls + ' draws · ' + renderer.info.memory.textures + ' textures';

window.addEventListener('pagehide', () => {
  disposeView?.();
  module.dispose();
  scene.traverse(child => {
    if (child instanceof Mesh && child.geometry !== sphere) child.geometry.dispose();
  });
  sphere.dispose();
  key.shadow.dispose();
  renderer.dispose();
}, { once: true });
