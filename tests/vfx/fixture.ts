import { type PerspectiveCamera, Scene } from 'three';
import type { Snapshot, StudioContext } from '../../src/contracts';
import { createModule } from '../../src/vfx';

export function fixture(scene = new Scene(), camera?: PerspectiveCamera, canvas?: HTMLCanvasElement) {
  const position = { x: 0, y: 1, z: 0 };
  const velocity = { x: 20, y: 0, z: 0 };
  const player = { position, paddle: { x: 0, y: 1, z: 1.8 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const state: Snapshot = {
    tick: 0, ball: { position, velocity, spin: { x: 0, y: 0, z: 0 } },
    players: [player, { ...player, paddle: { x: 0, y: 1, z: -1.8 } }], score: [0, 0], games: [0, 0], server: 0, phase: 'rally',
  };
  const fx = createModule({ scene, camera, canvas } as StudioContext);
  function render(tick: number) {
    state.tick = tick;
    fx.frame!(state, 1 / 60, 0);
  }
  return { scene, state, fx, render, position, velocity };
}
