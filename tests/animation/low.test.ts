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

it('loads the knees progressively when the handle descends over a short swing', () => {
  const { animation, frame, state } = fixture()
  const rig = animation.rigs[0]
  const p = state.players[0]
  p.position.z = 1.92
  animation.cue(0, 'forehand', 484, 466)
  for (let t = 468; t <= 544; t += 4) frame(t)
  animation.cue(0, 'forehand', 564, 546)
  const previous = rig.chest.getWorldQuaternion(new Quaternion())
  const q = new Quaternion()
  let turn = 0
  for (const [tick, x, y, z] of [
    [548, 0.316, 0.799, 1.567],
    [552, 0.33, 0.659, 1.563],
    [556, 0.345, 0.518, 1.559],
    [560, 0.361, 0.378, 1.545],
    [564, 0.374, 0.253, 1.484],
    [568, 0.369, 0.263, 1.443],
  ]) {
    p.paddle = { x, y: y + 0.13, z }
    frame(tick)
    turn = Math.max(turn, rig.chest.getWorldQuaternion(q).angleTo(previous))
    previous.copy(q)
    expect(rig.gripError).toBeLessThan(1e-6)
  }
  expect(turn).toBeLessThan((15 * Math.PI) / 180)
})

it('relaxes the free fingers along the forearm in the deep pose', () => {
  const { animation, state, frame } = fixture()
  state.players[0] = structuredClone(lowReturn)
  animation.cue(0, 'forehand', 564, 546)
  const arm = animation.rigs[0].leftArm
  const a = new Vector3(),
    b = new Vector3(),
    q = new Quaternion()
  for (let t = 548; t <= 720; t += 4) {
    frame(t)
    const fingers = new Vector3(0, -Math.cos(1.1), -Math.sin(1.1)).applyQuaternion(
      arm.end.getWorldQuaternion(q),
    )
    const forearm = arm.end.getWorldPosition(a).sub(arm.middle.getWorldPosition(b))
    expect(forearm.angleTo(fingers)).toBeLessThan(Math.PI / 5)
  }
})

it('rotates the shoulder around a planted stance on a wide cross-body chop', () => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  const p = state.players[0]
  p.position.z = 1.92
  p.paddle = { x: -0.7116526542945931, y: 0.8645671369470596, z: 1.2402176905835507 }
  p.rotation = { x: 0, y: 0.9983186604310242, z: 0.035010352426586996, w: 0.04619661738884667 }
  animation.cue(0, 'chop', 409, 391)
  for (let t = 406; t <= 440; t++) {
    frame(t)
    expect(rig.gripError).toBeLessThan(0.02)
    const head = rig.head.getWorldPosition(new Vector3())
    const wrist = rig.leftArm.end.getWorldPosition(new Vector3())
    const fingers = new Vector3(0, -0.15 * Math.cos(1.1), -0.15 * Math.sin(1.1))
    fingers.applyQuaternion(rig.leftArm.end.getWorldQuaternion(new Quaternion()))
    const f = Math.max(0, Math.min(1, fingers.dot(head.clone().sub(wrist)) / fingers.lengthSq()))
    expect(wrist.addScaledVector(fingers, f).distanceTo(head)).toBeGreaterThan(0.16)
    for (const [leg, foot] of [
      [rig.leftLeg, rig.feet.left],
      [rig.rightLeg, rig.feet.right],
    ] as const) {
      expect(leg.end.getWorldPosition(new Vector3()).distanceTo(foot.anchor)).toBeLessThan(1e-6)
    }
  }
})

it('avoids flipping the trunk as a low grip passes just behind the hip axis', () => {
  // Rounded grip positions relative to the root on steps 410–414 of a
  // seed-34 chop. The paddle path itself remains engine-owned.
  const path = [
    [66, 617, 71],
    [53, 590, 89],
    [42, 558, 102],
    [37, 529, 104],
    [37, 516, 100],
  ]
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  const player = state.players[0]
  const prior = new Quaternion(),
    chest = new Quaternion()
  animation.cue(0, 'chop', 422, 404)
  for (const [i, [x, y, z]] of path.entries()) {
    player.paddle = { x: x / 1000, y: y / 1000 + 0.13, z: player.position.z + z / 1000 }
    frame(410 + i)
    rig.chest.getWorldQuaternion(chest)
    if (i > 0) expect(prior.angleTo(chest)).toBeLessThan(0.08)
    prior.copy(chest)
    expect(rig.gripError).toBeLessThan(1e-6)
  }
})

it('paces free hand withdrawal as the blade traverses the lead knee', () => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  const prior = new Vector3(),
    current = new Vector3()
  animation.cue(0, 'block', 486, 468)
  for (let n = 0; n <= 8; n++) {
    state.players[0].paddle = { x: -0.427 - 0.0275 * n, y: 0.9 - 0.0136 * n, z: 2 - 0.269 + 0.0174 * n }
    frame(475 + n)
    rig.leftArm.end.getWorldPosition(current)
    if (n) expect(current.distanceTo(prior)).toBeLessThan(0.042)
    prior.copy(current)
  }
})
