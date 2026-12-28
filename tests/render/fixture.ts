import { NeutralToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { TABLE, type CreateModule, type Snapshot, type StudioModule } from '../../src/contracts';
import { createModule, framingFov, measureCourt, readRenderStats, type RenderOptions, type RenderTier } from '../../src/render';
import { broadside } from './broadside';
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
  targetMiB: query.has('limited') ? 14 : query.has('headroom') ? 16 : undefined,
  tier: query.has('render') ? undefined : tier, temporal: still, smoothing: query.has('raw') ? 0 : undefined,
});

// Only load siblings on demand, even when they are present in the integrated tree.
const detail = query.get('detail');
const isBroadside = query.get('shot') === 'broadside';
const modules: StudioModule[] = [];
const siblings = import.meta.glob<{ createModule: CreateModule }>('../../src/{materials,arena,lighting,characters}/index.ts');
let calibrationKey: ReturnType<typeof makeCourt>['key'] | undefined;
async function setup() {
  if (query.has('studio')) {
    const requested = ['arena', 'lighting'];
    if (siblings['../../src/materials/index.ts']) requested.unshift('materials');
    if ((isBroadside || detail) && siblings['../../src/characters/index.ts']) requested.push('characters');
    for (const name of requested) {
      const load = siblings['../../src/' + name + '/index.ts'];
      if (!load) throw Error('Integration requires src/' + name);
      modules.push((await load()).createModule(ctx));
    }
    return makeBall(scene);
  }
  const court = makeCourt(scene);
  if (query.has('signed')) {
    // Fault injection. One floor fragment reproduces the negative channel
    // values observed at a grazing angle in the integrated half-float buffer.
    renderer.toneMapping = NeutralToneMapping;
    court.floor.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
        if (all(equal(ivec2(gl_FragCoord.xy), ivec2(70, 50)))) {
          gl_FragColor.rgb = vec3(-1.41, -.67, -.41);
        }
        // A second fault sits next to valid zero-radiance fragments.
        // A normalized-coordinate fetch can interpolate across them.
        ivec2 pos = ivec2(gl_FragCoord.xy);
        if (pos.x >= 80 && pos.x < 156 && pos.y >= 20 && pos.y < 76) {
          if (pos.x % 4 == 0) gl_FragColor.rgb = vec3(-1.41, -.67, -.41);
          if (pos.x % 2 != 0) gl_FragColor.rgb = vec3(0.);
        }
        // Isolate a signed fragment along each side of a hard vertical
        // edge. The matching surface continues above and below it.
        if (pos.x >= 160 && pos.x < 190 && pos.y >= 20 && pos.y < 76) {
          gl_FragColor.rgb = pos.x < 175 ? vec3(.03) : vec3(.64);
          // At a pair of adjacent failures the only complete axis runs
          // across the boundary. Two neighbours still see the right side.
          if ((pos.x == 174 && (pos.y == 40 || pos.y == 26 || pos.y == 27)) ||
              (pos.x == 175 && (pos.y == 54 || pos.y == 65 || pos.y == 66)))
            gl_FragColor.rgb = vec3(-1.41, -.67, -.41);
        }
        #include <tonemapping_fragment>
      `);
    };
  }
  calibrationKey = court.key;
  return court.ball;
}

const corners: Vector3[] = [];
for (const x of [-1, 1]) for (const z of [-1, 1]) {
  corners.push(new Vector3(x * TABLE.width / 2, TABLE.height, z * TABLE.length / 2));
  corners.push(new Vector3(.6 * x, 0, z * .96));
}
const ball = await setup();
const player = (z: number) => ({
  position: { x: 0, y: 0, z }, paddle: { x: .3, y: 1, z }, rotation: { x: 0, y: 0, z: 0, w: 1 },
});
const zero = { x: 0, y: 0, z: 0 };
const pose: Snapshot = {
  tick: 0, phase: 'ready', score: [0, 0], games: [0, 0], server: 0,
  players: [player(2.08), player(-2.08)], ball: { position: ball.position, velocity: zero, spin: zero },
};
// Match host ordering. Venue calibration follows creation of the render module.
if (query.has('rig')) renderer.toneMappingExposure = .9;
const calibration = [renderer.toneMapping, renderer.toneMappingExposure, renderer.shadowMap.type];
stack.configure({ resolutionScale: query.has('adaptive') ? .8 : 1 });
function draw() {
  stack.resize(innerWidth, innerHeight, devicePixelRatio);
  for (const module of modules) {
    module.resize?.(innerWidth, innerHeight, devicePixelRatio);
    module.frame?.(pose, 0, 0);
  }
  if (detail === 'feet' || detail === 'upper') {
    if (detail === 'feet') camera.position.set(1.15, .4, 1.5);
    else camera.position.set(1.6, 1.55, .88);
    camera.lookAt(0, detail === 'feet' ? .16 : 1.2, 2.08);
    camera.fov = 28;
  } else if (isBroadside) broadside(camera, innerWidth, innerHeight);
  else camera.fov = Math.max(30, framingFov(camera, corners, .055));
  camera.updateProjectionMatrix();
  if (still) {
    for (let i = 0; i < 8; ++i) stack.present('calibration');
  } else stack.present();
  if (query.has('reuse')) {
    const trace = [stack.stats().calls];
    for (const changes of [{}, { exposureEV: .5 }, { glare: .03 }, { glare: 0 }, { glare: .045, exposureEV: 0 }, {}]) {
      stack.configure(changes);
      stack.present('calibration');
      trace.push(stack.stats().calls);
    }
    canvas.dataset.reuse = JSON.stringify(trace);
  }
  const p = ball.position.clone().project(camera);
  const extent = Math.max(...corners.flatMap(point => {
    const q = point.clone().project(camera);
    return [Math.abs(q.x), Math.abs(q.y)];
  }));
  canvas.dataset.report = JSON.stringify({
    ...readRenderStats(canvas), ballX: (1 + p.x) * innerWidth / 2, ballY: (1 - p.y) * innerHeight / 2,
    court: measureCourt(camera, canvas.height, ball.position),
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

// Match the host's frame order. A paused tick may repeat. A live tick may also
// repeat between physics steps, so it must never implicitly reuse the image.
if (query.has('pause')) {
  const trace: ReturnType<typeof stack.stats>[] = [];
  function submit(paused: boolean, dt: number) {
    canvas.dataset.paused = String(paused);
    stack.frame?.(pose, dt, 0);
    stack.present();
    trace.push(stack.stats());
  }
  submit(false, 0);
  submit(true, .01);
  for (let i = 0; i < 9; i++) submit(true, 0);
  pose.tick++;
  submit(true, 0);
  submit(false, 0);
  canvas.dataset.trace = JSON.stringify(trace);
}

if (query.has('limited')) {
  canvas.dataset.paused = 'true';
  stack.frame?.(pose, 0, 0);
  stack.present();
  const first = stack.stats();
  stack.present();
  canvas.dataset.limited = JSON.stringify([first, stack.stats()]);
}

// Match the venue hook which synchronizes its casting light with the map.
if (query.has('relight') && calibrationKey) {
  const trace: number[] = [];
  function sample() {
    stack.present('calibration');
    trace.push(stack.stats().accumulated);
  }
  sample();
  stack.configure({ shadows: false });
  calibrationKey.castShadow = false;
  sample();
  scene.environmentIntensity = .8;
  sample();
  camera.layers.enable(2);
  sample();
  stack.invalidateStill();
  sample();
  for (let i = 1; i < 8; ++i) sample();
  canvas.dataset.relight = JSON.stringify(trace);
}

if (query.has('adjustAO')) {
  const trace: number[] = [];
  for (const occlusion of [.55, .65, .65, 0, .55]) {
    stack.configure({ occlusion });
    stack.present('calibration');
    trace.push(stack.stats().accumulated);
  }
  canvas.dataset.adjust = JSON.stringify(trace);
}

// Profiling is local to this test path. Reuse the same scene, camera and GL
// context so setup time and allocation can be excluded from steady-state data.
export function profileFrame(changes?: RenderOptions) {
  if (changes) stack.configure(changes);
  stack.present();
  return stack.stats();
}

// Twelve poses cross a drawing pixel of vertical camera motion. At each
// pose keep geometry identical between the two live draws and the reference.
export function motionFrame(phase: number, mode: 'raw' | 'reference' | 'live' | 'scaled') {
  const locked = mode === 'reference';
  stack.configure({ resolutionScale: mode === 'scaled' ? .8 : 1, temporal: locked, smoothing: mode === 'raw' ? 0 : .65 });
  broadside(camera, innerWidth, innerHeight);
  camera.position.z = .26;
  camera.lookAt(0, TABLE.height, 0);
  camera.setViewOffset(innerWidth, innerHeight, 0, -.095 * innerHeight + phase / 12, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
  ball.position.z = .645 - phase * .011;
  ball.position.y = 1.04 - phase * .0015;
  for (let i = 0; i < (locked ? 8 : 1); ++i) stack.present(locked ? phase : undefined);
  const p = ball.position.clone().project(camera);
  return { ...stack.stats(), x: (1 + p.x) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2 };
}

// A tiny 3D emitter calibrates the optical scatter centre near a screen edge.
// It is confined to the fixture. Place it with the actual inverse camera lens.
export function meterLight(u: number, v: number, glare: number) {
  camera.updateMatrixWorld();
  const ray = new Vector3(2 * u - 1, 1 - 2 * v, .5).unproject(camera).sub(camera.position).normalize();
  ball.position.copy(camera.position).addScaledVector(ray, 3);
  ball.scale.setScalar(.69);
  ball.material.emissive.setRGB(8, 8, 8);
  stack.configure({ glare, smoothing: 0, temporal: true });
  stack.present();
  return stack.stats();
}

// Exercise the real paused-frame path, including a forced map refresh.
export function shadowProbe(step: number) {
  canvas.dataset.paused = String(step !== 11);
  stack.frame?.(pose, 0, 0);
  if (step === 9) renderer.shadowMap.needsUpdate = true;
  stack.present();
  return { ...stack.stats(), automatic: renderer.shadowMap.autoUpdate, clear: renderer.autoClear };
}

// Change only the orientation of the actual arena probe, not its texture.
export function rotateProbe(mode: 'original' | 'rotated' | 'fresh') {
  if (!scene.environment) throw Error('Missing environment for relight test');
  scene.environmentRotation.y = mode === 'original' ? 0 : Math.PI * .5;
  if (mode === 'fresh') stack.invalidateStill();
  canvas.dataset.paused = 'true';
  stack.frame?.(pose, 0, 0);
  const trace: number[] = [];
  for (let i = 0; i < 9; ++i) {
    stack.present();
    trace.push(stack.stats().accumulated);
  }
  return trace;
}

// Translate the projection by a fraction of one pixel. A stationary camera
// and fixed lights isolate changes in raster coverage from physical motion.
export function edgeFrame(offset: number, ballX = .32) {
  camera.setViewOffset(innerWidth, innerHeight, offset, offset, innerWidth, innerHeight);
  ball.position.x = ballX;
  stack.present();
  const p = ball.position.clone().project(camera);
  return { ...stack.stats(), x: (1 + p.x) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2 };
}

// The lens probe holds geometry and lighting fixed while the real director
// changes camera pose between submissions. Keep broadcast optional here.
export function lensProbe(tick: number, poseCamera: (camera: PerspectiveCamera, position: Vector3) => void,
    options: RenderOptions, still = false) {
  stack.configure({ ...options, temporal: still });
  pose.tick = tick;
  stack.frame?.(pose, 1 / 60, 0);
  poseCamera(camera, ball.position);
  for (let i = 0; i < (still ? 8 : 1); ++i) stack.present(still ? 'lens' : undefined);
  const p = ball.position.clone().project(camera);
  const depth = -ball.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
  const radius = TABLE.ballRadius * canvas.height * camera.projectionMatrix.elements[5] / (2 * depth);
  return { ...stack.stats(), x: (p.x + 1) * canvas.width / 2, y: (p.y + 1) * canvas.height / 2, radius };
}
