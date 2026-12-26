import { Box3, Scene, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { paddles } from '../../src/app/paddles'
import { decode } from '../../src/app/engine'
import type { StudioContext } from '../../src/contracts'

test('both world-space paddle grips and rubber surfaces follow the snapshot', () => {
  const scene = new Scene()
  const model = paddles({ scene } as StudioContext)
  const packet = new Float64Array(39)
  packet.set([1, 240])
  packet.set([.31, 1, 1.57, 0, 1, 0, 0], 21)
  packet.set([-.31, 1, -1.57, 0, 0, 0, 1], 31)
  const { state } = decode(packet)
  model.frame!(state, 0, 0)
  scene.updateMatrixWorld(true)
  for (const side of [0, 1]) {
    const paddle = scene.children[side]
    const grip = paddle.localToWorld(new Vector3(0, -.13, 0))
    expect(grip.y).toBeCloseTo(.87, 7)
    const face = new Box3().setFromObject(paddle.children[1])
    expect(face.getSize(new Vector3()).x).toBeCloseTo(.1496, 6)
    expect(side ? face.max.z : face.min.z).toBeCloseTo((side ? -1 : 1) * 1.564, 6)
  }
  model.dispose!()
  expect(scene.children).toHaveLength(0)
})
