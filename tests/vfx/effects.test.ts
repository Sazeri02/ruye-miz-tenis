import { expect, it } from 'vitest';
import type { InstancedMesh, Mesh, ShaderMaterial } from 'three';
import { effectsFor } from '../../src/vfx';
import { fixture } from './fixture';

it('retains a sharp ball on contact, on hold and outside a rally', () => {
  const { scene, fx, render, state, position, velocity } = fixture();
  const exposure = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  render(0);
  expect(exposure.visible).toBe(true);
  expect(exposure.material.uniforms.travel.value.length()).toBeCloseTo(0.025);
  velocity.x = 100;
  render(1);
  expect(exposure.material.uniforms.travel.value.length()).toBeCloseTo(0.026);
  fx.event!({ kind: 'table', position, side: 0, speed: 10, tick: 2 }, state);
  render(2);
  expect(exposure.visible).toBe(false);
  render(3);
  expect(exposure.visible).toBe(true);
  fx.replay(0, 0.5);
  render(4);
  expect(exposure.visible).toBe(false);
  expect(scene.getObjectByName('vfx.replayDip')?.visible).toBe(true);
  fx.replay();
  state.phase = 'point';
  render(5);
  expect(exposure.visible).toBe(false);
  expect(scene.getObjectByName('vfx.replayDip')?.visible).toBe(false);
});

it('delays reactions and clears them on a seek or disposal', () => {
  const { scene, fx, render, state, position } = fixture();
  expect(effectsFor(scene)).toBe(fx);
  fx.event!({ kind: 'point', position, side: 1, speed: 12, tick: 10 }, state);
  render(30);
  expect(fx.crowd).toBe(0);
  render(100);
  expect(fx.crowd).toBeCloseTo(0.65);
  render(600);
  expect(fx.crowd).toBe(0);
  render(100);
  expect(fx.crowd).toBe(0);
  fx.dispose!();
  fx.dispose!();
  expect(effectsFor(scene)).toBeUndefined();
  expect(scene.children).toHaveLength(0);
});

it('caps and expires seeded emissions, rejecting airborne scuffs and small screens', () => {
  const { scene, fx, render, position, velocity } = fixture();
  const drops = scene.getObjectByName('vfx.sweat') as InstancedMesh;
  const dust = scene.getObjectByName('vfx.shoe') as InstancedMesh;
  const event = { origin: position, velocity, strength: 1, seed: 42 };
  fx.emit({ ...event, kind: 'shoe' }, 0);
  for (let i = 0; i < 100; i++) fx.emit({ ...event, kind: 'sweat' }, 0);
  render(12);
  expect(dust.count).toBe(0);
  expect(drops.count).toBe(24);
  const before = drops.instanceMatrix.array.slice(0, 16);
  fx.reset();
  fx.emit({ ...event, kind: 'sweat' }, 0);
  fx.emit({ ...event, kind: 'shoe', origin: { ...position, y: 0 } }, 0);
  render(12);
  expect(dust.count).toBe(7);
  expect(drops.instanceMatrix.array.slice(0, 16)).toEqual(before);
  render(120);
  expect(drops.count + dust.count).toBe(0);
  fx.resize!(390, 844, 3);
  fx.emit({ ...event, kind: 'sweat' }, 120);
  render(130);
  expect(drops.count).toBe(0);
});

it('keeps frame updates below a 0.25 ms per-frame CPU budget with full pools', () => {
  const { fx, render, position, velocity } = fixture();
  const start = performance.now();
  for (let tick = 0; tick < 10000; tick++) {
    if (tick % 4 === 0) {
      fx.emit({ kind: 'sweat', origin: position, velocity, strength: 1, seed: tick }, tick);
      fx.emit({ kind: 'shoe', origin: { ...position, y: 0 }, velocity, strength: 1, seed: tick }, tick);
    }
    render(tick);
  }
  const mean = (performance.now() - start) / 10000;
  console.log('VFX CPU ms/update', mean);
  expect(mean).toBeLessThan(0.25);
});

it('keeps an explicit replay cut on a backwards seek and coalesces scoring signals', () => {
  const { scene, fx, render, state, position } = fixture();
  render(480);
  fx.replay(0, 0.5);
  render(30);
  expect(scene.getObjectByName('vfx.replayDip')?.visible).toBe(true);
  expect(scene.getObjectByName('vfx.ballExposure')?.visible).toBe(false);
  fx.replay();
  for (const kind of ['point', 'game', 'match', 'point'] as const) {
    fx.event!({ kind, tick: 60, side: 1, position, speed: 0 }, state);
  }
  render(150);
  expect(fx.crowd).toBe(1);
  fx.reset();
  render(0);
  expect(fx.crowd).toBe(0);
  expect(scene.getObjectByName('vfx.replayDip')?.visible).toBe(false);
});

it('keeps actual wide-angle rally speeds visible while preserving the travel cap', async () => {
  const { PerspectiveCamera } = await import('three');
  const camera = new PerspectiveCamera(24, 16 / 9, 0.04, 100);
  camera.position.set(1.05, 6.35, 9.4);
  camera.lookAt(0, 0.77, 0.15);
  const { scene, render, velocity, fx } = fixture(undefined, camera, { height: 540 } as HTMLCanvasElement);
  const exposure = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  velocity.x = 0;
  velocity.z = 8.07;
  render(1);
  expect(exposure.visible).toBe(true);
  expect(exposure.material.uniforms.travel.value.length()).toBeCloseTo(8.07 / 320, 5);
  velocity.z = 40;
  render(2);
  expect(exposure.material.uniforms.travel.value.length()).toBeCloseTo(0.026, 5);
  fx.replay(0.05);
  render(3);
  expect(exposure.visible).toBe(false);
  fx.dispose!();
});

it('keeps scuffs at a sliding sole and clears grains after landing', () => {
  const { scene, fx, render } = fixture();
  const dust = scene.getObjectByName('vfx.shoe') as InstancedMesh;
  const event = { kind: 'shoe' as const, seed: 42, strength: 1, origin: { x: 0, y: 0, z: 0 } };
  fx.emit({ ...event, velocity: { x: 0, y: -3, z: 0 } }, 0);
  render(0);
  expect(dust.count).toBe(0);
  fx.emit({ ...event, velocity: { x: 3, y: 0, z: 0 } }, 1);
  render(1);
  const centres = new Set<number>();
  for (let i = 0; i < dust.count; i++) {
    const matrix = dust.instanceMatrix.array;
    centres.add(matrix[i * 16 + 12]);
    expect(Math.abs(matrix[i * 16 + 14])).toBeLessThanOrEqual(0.008);
  }
  expect(centres.size).toBe(7);
  render(9);
  for (let i = 0; i < dust.count; i++)
    expect(dust.instanceMatrix.array[16 * i + 13]).toBeLessThan(0.014);
  render(28);
  expect(dust.count).toBe(0);
  fx.dispose!();
});

it('returns from an explicit backward replay without clearing the held point', () => {
  const { fx, state, position, render } = fixture();
  fx.event!({ kind: 'point', tick: 2900, side: 1, position, speed: 0 }, state);
  state.phase = 'point';
  render(3000);
  expect(fx.crowd).toBeCloseTo(0.65);
  fx.replay(0.1);
  render(2800);
  render(2500);
  expect(fx.crowd).toBe(0);
  fx.replay();
  render(3000);
  expect(fx.crowd).toBeCloseTo(0.65);
  render(0);
  render(3000);
  expect(fx.crowd).toBe(0);
  fx.dispose!();
});

it('keeps individual recorded contact ticks sharp when scrubbing', () => {
  const { scene, fx, state, position, render } = fixture();
  const shell = scene.getObjectByName('vfx.ballExposure')!;
  for (const [kind, tick] of [['paddle', 120], ['table', 240], ['net', 360], ['floor', 480]] as const) {
    fx.event!({ kind, tick, side: 0, position, speed: 12 }, state);
  }
  render(500);
  fx.replay(0.8);
  for (const tick of [480, 120, 360, 240]) {
    render(tick - 1);
    expect(shell.visible).toBe(true);
    render(tick);
    expect(shell.visible).toBe(false);
    render(tick + 1);
    expect(shell.visible).toBe(true);
  }
  fx.reset();
  fx.replay(0.8);
  render(120);
  expect(shell.visible).toBe(true);
  fx.dispose!();
});
