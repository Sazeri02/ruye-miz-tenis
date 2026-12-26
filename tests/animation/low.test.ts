import { expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { fixture } from './fixture'

// Snapshot from the seed-0 service trace with engine 9d2f01a. Preserve
// this failure case even when a new engine changes the ball trajectory.
export const lowReturn = {
  position: { x: 0, y: 0, z: 1.92 },
  paddle: { x: 0.3687485479876855, y: 0.39287800663701533, z: 1.4457686689354035 },
  rotation: { x: 0, y: 0.9999221504291053, z: 0.012477703363755302, w: 0 },
}

it('squats into the low handle at tick 568 without moving the planted feet', () => {
  const { animation, state, frame } = fixture()
  state.players[0] = structuredClone(lowReturn)
  const rig = animation.rigs[0]
  animation.cue(0, 'forehand', 564, 546)
  const point = new Vector3()
  for (let tick = 548; tick <= 720; tick += 4) {
    frame(tick)
    const target = new Vector3(0, -0.13, 0)
      .applyQuaternion(new Quaternion().copy(lowReturn.rotation))
      .add(lowReturn.paddle)
    expect(rig.rightArm.end.getWorldPosition(point).distanceTo(target)).toBeLessThan(1e-6)
    expect(rig.leftLeg.end.getWorldPosition(point).distanceTo(rig.feet.left.anchor)).toBeLessThan(1e-6)
    expect(rig.rightLeg.end.getWorldPosition(point).distanceTo(rig.feet.right.anchor)).toBeLessThan(
      1e-6,
    )
    expect(rig.hips.position.y).toBeGreaterThan(0.5)
  }
  expect(state.players[0]).toEqual(lowReturn)
})

it('extends the free arm to counterbalance low swings on both ends', () => {
  const { animation, state, frame } = fixture()
  state.players[0] = structuredClone(lowReturn)
  state.players[1] = {
    position: { x: 0, y: 0, z: -1.92 },
    paddle: { x: -lowReturn.paddle.x, y: lowReturn.paddle.y, z: -lowReturn.paddle.z },
    rotation: { x: -lowReturn.rotation.z, y: 0, z: 0, w: lowReturn.rotation.y },
  }
  for (const side of [0, 1] as const) animation.cue(side, 'forehand', 564, 546)
  const elbow = new Vector3(),
    a = new Vector3(),
    b = new Vector3()
  for (let t = 548; t <= 720; t += 4) {
    frame(t)
    for (const rig of animation.rigs) {
      const arm = rig.leftArm
      arm.middle.getWorldPosition(elbow)
      arm.top.getWorldPosition(a)
      arm.end.getWorldPosition(b)
      expect(a.sub(elbow).angleTo(b.sub(elbow))).toBeGreaterThan(Math.PI / 3)
      expect(rig.gripError).toBeLessThan(1e-6)
    }
  }
})
