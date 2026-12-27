import { Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { loadEngine } from '../../src/app/engine';
import { matchBall } from '../../src/app/matchBall';
import { paddles } from '../../src/app/paddles';
import { createModule as createRender } from '../../src/render';
import { createModule as createLibrary, paddleFinish, tableCoating } from '../../src/materials';
import { createModule as createArena } from '../../src/arena';
import { createModule as createLighting } from '../../src/lighting';
import { createModule as createAnimation } from '../../src/animation';
import { createModule as createCharacters } from '../../src/characters';
import { createModule as createCloth } from '../../src/cloth';
import { createLoop } from '../../src/app/loop';
import { BroadcastRig, createModule as createBroadcast } from '../../src/broadcast';
import { DT, type StudioModule } from '../../src/contracts';

const params = new URLSearchParams(location.search);
const engine = await loadEngine();
const root = document.querySelector('main')!;
const canvas = document.querySelector('canvas')!;
const scene = new Scene();
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const aspect = innerWidth / innerHeight;
const camera = new PerspectiveCamera(34, aspect, 0.04, 120);
const ctx = { root, canvas, renderer, scene, camera };
const render = createRender(ctx);
const tier = params.get('materialTier');
const library = createLibrary(ctx, {
  quality: tier === 'medium' || tier === 'low' || tier === 'high' ? tier : undefined,
});
const ball = matchBall(ctx, library);
const arena = createArena(ctx);
const lighting = createLighting(ctx);
const animation = createAnimation(ctx);
const characters = createCharacters(ctx);
const cloth = createCloth(ctx);
const rackets = paddles(ctx);
// Opt-in fixture only. Keep the host's meshes, UVs, inlay shader, lights
// and transforms. Surface ownership remains with the original modules.
const restore: Array<() => void> = [];
if (params.has('equipment')) {
  const { wood, red, black } = paddleFinish(library);
  const finishes = [wood, red, black, wood];
  for (const side of [0, 1]) {
    const paddle = scene.getObjectByName('Match paddle ' + side);
    finishes.forEach((finish, index) => {
      const part = paddle?.children[index];
      if (!(part instanceof Mesh)) throw new Error('Match paddle layout changed');
      const original = part.material;
      part.material = finish;
      restore.push(() => { part.material = original; });
    });
  }
}
if (params.has('paint')) {
  const panel = scene.getObjectByName('table-fields');
  if (!(panel instanceof Mesh) || !(panel.material instanceof MeshStandardMaterial)) {
    throw new Error('Arena table fields unavailable');
  }
  const ink = panel.material;
  const prior = {
    map: ink.map, bumpMap: ink.bumpMap, bumpScale: ink.bumpScale,
    roughnessMap: ink.roughnessMap, roughness: ink.roughness,
  };
  Object.assign(ink, tableCoating(library));
  restore.push(() => { Object.assign(ink, prior); });
}
const modules: StudioModule[] = [render, library, ball, arena, lighting, animation, characters, cloth, rackets];
const shot = params.get('shot');
const broadcast = shot === 'winner' ? createBroadcast(ctx) : undefined;
if (broadcast) modules.push(broadcast);
for (const module of modules) module.resize?.(innerWidth, innerHeight, 1);
if (shot === 'impact') {
  // Step through a real first service to the requested post-contact sample.
  let state = engine.reset(0);
  let contact = -1;
  const command = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, swing: false, serve: false };
  const delay = Number(params.get('after') ?? (params.has('macro') ? 20 : 0));
  for (let i = 0; i < 360; i++) {
    command.serve = state.tick === 12;
    for (const module of modules) module.input?.(command, state);
    const next = engine.step(command);
    state = next.state;
    for (const event of next.events) {
      if (event.kind === 'paddle' && contact < 0) contact = state.tick;
      for (const module of modules) module.event?.(event, state);
    }
    for (const module of modules) module.frame?.(state, DT, 0);
    if (contact >= 0 && state.tick === contact + delay) break;
  }
  if (contact < 0 || state.tick !== contact + delay) throw new Error('Missed first paddle contact');
  canvas.dataset.impactTick = String(contact);
  const { position } = state.ball;
  const rig = new BroadcastRig(1, camera);
  rig.frame({ shot: 'contact', impact: state.players[0].paddle, ball: position, relativeTime: delay * DT }, aspect);
  if (params.has('macro')) {
    const target = new Vector3().copy(position);
    camera.position.copy(target).add(new Vector3(0.035, 0.055, 0.25));
    camera.fov = 11;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
} else if (broadcast) {
  // Use a single service command, the engine's decisions and the app's
  // ordinary update order. Let the broadcast director make the cut.
  let winner: number | undefined;
  const service: StudioModule = {
    input(command, state) { command.serve = state.tick === 12; },
    event(event) { if (event.kind === 'point') winner = event.side; },
  };
  const loop = createLoop(engine, [service, ...modules], 0);
  // At the cut the winner can still be blinking. Inspect the settled
  // reaction 0.25 s into the shot without bypassing the eyelid animation.
  let cut: number | undefined;
  for (let frame = 0; frame <= 360; frame++) {
    const { tick } = loop.advance(frame * 1000 / 60);
    if (broadcast.shot === 'reaction') cut ??= frame;
    if (cut !== undefined && frame >= cut + 15) {
      canvas.dataset.reactionTick = String(tick);
      break;
    }
  }
  if (!canvas.dataset.reactionTick || winner === undefined || broadcast.shot !== 'reaction') throw new Error('No native point reaction');
  const head = scene.getObjectByName('studio.animation.' + winner)?.getObjectByName('Head');
  if (!head) throw new Error('No animated head for the winning player');
  if (params.has('detail')) {
    camera.updateMatrixWorld();
    const anchor = head.getWorldPosition(new Vector3());
    anchor.y += 0.03;
    anchor.project(camera);
    const zoom = params.has('eyes') ? 2.75 : 1;
    camera.setViewOffset(3840 * zoom, 2160 * zoom, (1 + anchor.x) * 1920 * zoom - 480,
      (1 - anchor.y) * 1080 * zoom - 270, 960, 540);
  }
} else {
  let state = engine.reset(0);
  const command = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, swing: false, serve: false };
  for (let i = 0; i < 12; i++) {
    for (const module of modules) module.input?.(command, state);
    const next = engine.step(command);
    state = next.state;
    for (const event of next.events) for (const module of modules) module.event?.(event, state);
    for (const module of modules) module.frame?.(state, DT, 0);
  }
  const rig = new BroadcastRig(1, camera);
  const side = params.get('side') === '1' ? 1 : 0;
  const player = state.players[side];
  if (shot === 'reaction') rig.frame({ shot, player: player.position, elapsed: 2.5 }, aspect);
  else if (shot === 'contact' || shot === 'follow' || shot === 'approach') rig.frame({
    shot, impact: player.paddle, ball: state.ball.position, relativeTime: 0,
  }, aspect);
  else rig.frame({shot: 'sideline', subjects: state.players, ball: state.ball.position}, aspect);
  // A fixed subfrustum keeps the earlier still comparisons repeatable.
  // Inspect the actual folded trim in a 960 × 540 window of the same 4K lens.
  if (shot === 'reaction' && params.has('kit')) {
    camera.setViewOffset(3840, 2160, (side ? 544 : 422) * 4 - 480, 342 * 4 - 270, 960, 540);
  } else if (shot === 'contact' && params.has('kit')) {
    camera.setViewOffset(3840, 2160, 263 * 4 - 480, 401 * 4 - 270, 960, 540);
  } else if (shot === 'reaction' && params.has('detail')) {
    camera.setViewOffset(3840, 2160, (side ? 522 : 446) * 4 - 480, 228 * 4 - 270, 960, 540);
  }
}
if (params.has('moisture')) library.setMoisture(Number(params.get('moisture')));
render.present();
canvas.dataset.ready = library.quality;
window.addEventListener('pagehide', () => {
  for (const reset of restore) reset();
  for (const module of modules.reverse()) module.dispose?.();
  renderer.dispose();
}, { once: true });
