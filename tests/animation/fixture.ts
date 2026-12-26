import { Scene } from 'three'
import type { CreateModule, Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/animation'

export function rally(): Snapshot {
  return {
    tick: 0,
    phase: 'rally',
    score: [0, 0],
    games: [0, 0],
    server: 0,
    players: [
      {
        position: { x: 0, y: 0, z: 2 },
        paddle: { x: 0.35, y: 1.18, z: 1.53 },
        rotation: { x: 0, y: 1, z: 0, w: 0 },
      },
      {
        position: { x: 0, y: 0, z: -2 },
        paddle: { x: -0.35, y: 1.18, z: -1.53 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    ball: {
      position: { x: 0, y: 1, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      spin: { x: 0, y: 0, z: 0 },
    },
  }
}

export function fixture(characters?: CreateModule) {
  const scene = new Scene()
  const skin = characters?.({ scene } as StudioContext)
  const animation = createModule({ scene } as StudioContext)
  const state = rally()
  function frame(tick: number) {
    state.tick = tick
    skin?.frame?.(state, 1 / 60, 0)
    animation.frame!(state, 1 / 60, 0)
  }
  return { animation, state, frame, scene }
}
