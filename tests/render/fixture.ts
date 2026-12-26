import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { TABLE, type CreateModule } from '../../src/contracts';
import { createModule, framingFov, type RenderTier } from '../../src/render';
import { makeBall, makeCourt } from './court';

const root = document.querySelector('main')!;
const canvas = document.querySelector('canvas')!;
const scene = new Scene();
const camera = new PerspectiveCamera(30, 1, .04, 60);
const query = new URLSearchParams(location.search);
if (query.get('shot') === 'end') camera.position.set(.13, 2.58, 4.8);
else camera.position.set(1.53, 2.1, 4.41);
camera.lookAt(0, .67, 0);
const renderer = new WebGLRenderer({ canvas, antialias: true });
const tier = (['low', 'medium', 'high'] as RenderTier[]).find(t => t === query.get('tier')) ?? 'high';
const ctx = { root, canvas, camera, renderer, scene };
const still = query.has('still');
const stack = createModule(ctx, {
  tier, temporal: still, smoothing: query.has('raw') ? 0 : undefined,
});

// Only load siblings on demand, even when they are present in the integrated tree.
const siblings = import.meta.glob<{ createModule: CreateModule }>('../../src/{arena,lighting}/index.ts');
async function setup() {
  if (query.has('studio')) {
    for (const name of ['arena', 'lighting']) {
      const load = siblings['../../src/' + name + '/index.ts'];
      if (!load) throw Error('Integration requires src/' + name);
      (await load()).createModule(ctx);
    }
    return makeBall(scene);
  }
  return makeCourt(scene).ball;
}

const corners: Vector3[] = [];
for (const x of [-1, 1]) for (const z of [-1, 1]) {
  corners.push(new Vector3(x * TABLE.width / 2, TABLE.height, z * TABLE.length / 2));
  corners.push(new Vector3(.6 * x, 0, z * .96));
}
const ball = await setup();
const calibration = [renderer.toneMapping, renderer.toneMappingExposure, renderer.shadowMap.type];
stack.configure({ resolutionScale: 1 });
function draw() {
  stack.resize(innerWidth, innerHeight, devicePixelRatio);
  camera.fov = Math.max(30, framingFov(camera, corners, .055));
  camera.updateProjectionMatrix();
  if (still) {
    for (let i = 0; i < 8; ++i) stack.present('calibration');
  } else stack.present();
  const p = ball.position.clone().project(camera);
  const extent = Math.max(...corners.flatMap(point => {
    const q = point.clone().project(camera);
    return [Math.abs(q.x), Math.abs(q.y)];
  }));
  canvas.dataset.report = JSON.stringify({
    ...stack.stats(), ballX: (1 + p.x) * innerWidth / 2, ballY: (1 - p.y) * innerHeight / 2,
    extent, calibration, active: [renderer.toneMapping, renderer.toneMappingExposure, renderer.shadowMap.type],
    error: renderer.getContext().getError(),
  });
}
window.addEventListener('resize', draw);
draw();

// Exercise a real WebGL loss after the final sample. The first restored draw must
// use new GPU textures even when camera, viewport and shot ID are unchanged.
if (query.has('recover')) {
  const extension = renderer.getContext().getExtension('WEBGL_lose_context');
  if (!extension) throw Error('WEBGL_lose_context unavailable');
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    requestAnimationFrame(() => extension.restoreContext());
  }, { once: true });
  canvas.addEventListener('webglcontextrestored', () => {
    stack.present('calibration');
    canvas.dataset.recovered = JSON.stringify({
      ...stack.stats(), error: renderer.getContext().getError(),
    });
  }, { once: true });
  extension.loseContext();
}

// Repeated quality and still/live transitions on the same renderer and camera.
if (query.has('switch')) {
  const trace: Array<ReturnType<typeof stack.stats> & { label: string; textures: number }> = [];
  function record(label: string) {
    trace.push({ label, textures: renderer.info.memory.textures, ...stack.stats() });
  }
  for (let round = 0; round < 2; ++round) {
    stack.configure({ tier: 'high', temporal: true, glare: .045, shadows: false });
    ball.position.x = .32;
    stack.present('hold');
    stack.present('hold');
    record('still');
    ball.position.x = -.32;
    stack.present();
    record('live');
    stack.configure({ glare: 0 });
    stack.present();
    record('no-glare');
    stack.configure({ tier: 'low', temporal: false, resolutionScale: .75 });
    stack.present();
    record('direct');
    stack.configure({ resolutionScale: 1 });
  }
  draw();
  canvas.dataset.trace = JSON.stringify(trace);
}
