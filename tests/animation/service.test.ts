import { it, expect } from 'vitest'
import { Vector3 } from 'three'
import { fixture } from './fixture'

it.each([0, 1] as const)(
  'clears a rising service ball without reaching above the toss, server %i',
  (side) => {
    const { animation, frame, state } = fixture()
    const direction = side ? -1 : 1
    const release = { x: -0.16 * direction, y: 1.02, z: 1.54 * direction }
    state.server = side
    state.phase = 'ready'
    state.ball.position = { ...release }
    frame(0)
    const rig = animation.rigs[side]
    const palm = new Vector3()
    state.phase = 'rally'
    state.tick = 30
    animation.event!({ tick: 30, kind: 'serve', side, position: release, speed: 2.2 }, state)
    for (let i = 30; i <= 84; i++) {
      // Authored parabolic comparison path, slightly below the drag-free arc.
      const t = (i - 30) / 240
      state.ball.position.y = release.y + 2.2 * t - 5.1 * t * t
      frame(i)
      rig.leftArm.end.getWorldPosition(palm)
      expect(state.ball.position.y - palm.y).toBeGreaterThan(0.015)
    }
    expect(palm.distanceTo(state.ball.position)).toBeGreaterThan(0.2)
  },
)
