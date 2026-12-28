import { createLoop } from '../../src/app/loop';
import { PerspectiveCamera, type Mesh, type ShaderMaterial } from 'three';
import { expect, it } from 'vitest';
import { fixture } from './fixture';

it('keeps a speed cue after the wide shutter reaches its physical travel limit', () => {
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 40);
  camera.position.set(0, 1, 10);
  const { scene, velocity, render, fx } = fixture(undefined, camera, { height: 540 } as HTMLCanvasElement);
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const uniforms = mesh.material.uniforms;
  // The two end speeds are caption values in docs/reference/observations.json.
  // The direction and intermediate speeds are controlled test inputs.
  for (const speed of [5.2, 8.32, 12, 17.33, -17.33, 5.2]) {
    velocity.x = speed;
    render(1);
    expect(mesh.visible).toBe(true);
    const requested = Math.abs(speed) / 320;
    const travel = Math.min(.026, requested);
    expect(uniforms.travel.value.x).toBeCloseTo(Math.sign(speed) * travel, 7);
    expect(uniforms.shutterSlope.value).toBeCloseTo(travel / requested, 7);
  }
  fx.dispose!();
});

it('uses the projected travel limit in inserts and clears the speed cue in slow motion', () => {
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 40);
  camera.position.set(0, 1, 1);
  const { scene, velocity, render, fx } = fixture(undefined, camera, { height: 540 } as HTMLCanvasElement);
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const maxSpan = .018 * 2 / camera.projectionMatrix.elements[5];
  velocity.x = 17.33;
  render(1);
  expect(mesh.material.uniforms.shutterSlope.value).toBeCloseTo(maxSpan / (17.33 / 800), 7);
  fx.replay(.25);
  render(1);
  expect(mesh.visible).toBe(true);
  expect(mesh.material.uniforms.shutterSlope.value).toBe(1);
  fx.dispose!();
});

it('keeps a tracked ball sharp through a contact and its first departure frame', () => {
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 40);
  camera.position.set(0, 1, 1);
  const { scene, velocity, position, state, render, fx } = fixture(undefined, camera, { height: 540 } as HTMLCanvasElement);
  const shell = scene.getObjectByName('vfx.ballExposure')!;
  velocity.x = -6;
  render(0);
  velocity.x = 8;
  fx.event!({ kind: 'paddle', tick: 1, speed: 8, side: 0, position }, state);
  render(1);
  expect(shell.visible).toBe(false);
  camera.position.x = position.x = 8 / 240;
  render(2);
  expect(shell.visible).toBe(false);
  // As soon as the pan stops, relative motion must become visible.
  position.x += 8 / 240;
  render(3);
  expect(shell.visible).toBe(true);
  fx.dispose!();
});

function rebound(before: number, after: number, kind: 'paddle' | 'table' | 'net' = 'paddle') {
  const f = fixture();
  const { scene, state, velocity, fx, position, render } = f;
  state.tick = 119;
  velocity.x = before;
  fx.input!({ moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, swing: false, serve: false }, structuredClone(state));
  state.tick++;
  velocity.x = after;
  fx.event!({ kind, tick: state.tick, side: 0, position, speed: Math.abs(after) }, state);
  const shell = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  function interval(tick: number) {
    render(tick);
    return shell.visible ? shell.material.uniforms.shutter.value.toArray() : undefined;
  }
  return { ...f, interval };
}

it('briefly shortens only the trailing edge after a confirmed change of velocity', () => {
  const hit = rebound(-6, 8);
  const brush = rebound(7.9, 8);
  const slow = rebound(-6, 5, 'table');
  const fast = rebound(-6, 17.33);
  expect(hit.interval(120)).toBeUndefined();
  const [tail, front] = hit.interval(121);
  expect(front).toBe(.5);
  expect(tail).toBeLessThan(0);
  expect(tail).toBeGreaterThan(-.5);
  expect(brush.interval(121)[0]).toBeCloseTo(-.5, 3);
  expect(slow.interval(121)[0]).toBeGreaterThan(tail);
  expect(fast.interval(121)[0]).toBeLessThan(tail);
  expect(hit.interval(122)[0]).toBeLessThan(tail);
  for (const f of [hit, brush, slow, fast]) {
    expect(f.interval(124)).toEqual([-.5, .5]);
    expect(f.scene.getObjectByName('vfx.sweat')!.visible).toBe(false);
    expect(f.scene.getObjectByName('vfx.shoe')!.visible).toBe(false);
    f.fx.dispose!();
  }
});

it('never exposes an interpolated velocity spanning a recorded reversal', () => {
  const { fx, interval, velocity } = rebound(-5.2, 17.33);
  const sample = (mix: number) => {
    fx.replay(.8, undefined, (119 + mix) / 240);
    velocity.x = -5.2 + (17.33 + 5.2) * mix;
    return interval(119);
  };
  expect(sample(0)).toEqual([-.5, .5]);
  // An interpolated sample can already point outwards before the hit.
  expect(sample(.75)).toBeUndefined();
  expect(sample(.95)).toBeUndefined();
  expect(sample(0)).toEqual([-.5, .5]);
  fx.dispose!();
});

it('looks up release by source time across repeated seeks, holds and live resets', () => {
  const { fx, interval, state, position } = rebound(-6, 8, 'net');
  const live = interval(121);
  fx.event!({ kind: 'paddle', tick: 400, side: 1, speed: 6, position }, state);
  interval(410);
  fx.replay(1, undefined, 121.5 / 240);
  const half = interval(121);
  expect(half[0]).toBeLessThan(live[0]);
  expect(half[0]).toBeGreaterThan(-.5);
  fx.replay(0);
  expect(interval(121)).toBeUndefined();
  fx.replay(1);
  expect(interval(400)).toBeUndefined();
  expect(interval(121)).toEqual(live);
  expect(interval(120)).toBeUndefined();
  expect(interval(121)).toEqual(live);
  fx.replay();
  interval(0);
  expect(interval(120)).toEqual([-.5, .5]);
  expect(interval(121)).toEqual([-.5, .5]);
  fx.dispose!();
});

it('preserves the same release when presentation skips the native contact tick', () => {
  function atStride(stride: number) {
    const { state, fx, scene } = fixture();
    function pose(tick: number) {
      const frame = structuredClone(state);
      frame.tick = tick;
      frame.ball.velocity.x = tick < 15 ? -6 : 8;
      return frame;
    }
    let tick = 0;
    const loop = createLoop({
      reset: () => pose(0),
      step() {
        const state = pose(++tick);
        return { state, events: tick === 15
          ? [{ tick, kind: 'paddle', side: 0, speed: 8, position: state.ball.position }]
          : [] };
      },
    }, [fx], 0);
    for (let i = 0; i <= 16; i += stride) loop.advance(i * 1000 / 240);
    expect(tick).toBe(16);
    const shell = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
    expect(shell.visible).toBe(true);
    const tail = shell.material.uniforms.shutter.value.x;
    fx.dispose!();
    return tail;
  }
  const reference = atStride(1);
  expect(reference).toBeGreaterThan(-.5);
  for (const stride of [2, 4, 8, 16]) expect(atStride(stride)).toBe(reference);
});

it('coalesces simultaneous contacts and discards old release data on wrap', () => {
  const { fx, interval, state, position } = rebound(-6, 8);
  for (let i = 1; i <= 64; ++i) {
    state.tick = 120 + i * 10;
    for (const kind of ['table', 'net'] as const)
      fx.event!({ tick: state.tick, kind, side: 0, position, speed: 8 }, state);
  }
  fx.replay(1);
  expect(interval(130)).toBeUndefined();
  expect(interval(120)).toEqual([-.5, .5]);
  expect(interval(760)).toBeUndefined();
  // No adjacent input snapshot was supplied for this later event.
  expect(interval(761)).toEqual([-.5, .5]);
  fx.dispose!();
});
