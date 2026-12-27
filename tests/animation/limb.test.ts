import { MathUtils, Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Limb } from '../../src/animation/limb'
import { fixture } from './fixture'

const origin = new Vector3(0.12, 0.81, -0.07)
const pole = new Vector3(0.3, -1, 0.4)

it('rejects reversed, singular and nonfinite opening intervals', () => {
  for (const range of [[0, 160], [45, 180], [80, 45], [45, 45], [NaN, 160]] as const)
    expect(() => new Limb(0.3, 0.34, range)).toThrow(RangeError)
})

it('eases shoulder travel into both limits without amplifying target speed', () => {
  const arm = new Limb(0.3, 0.34, [40, 160])
  for (const reserve of [0, 0.085]) {
    let last = arm.preferredReach(0, reserve)
    let previousStep = 0
    for (let mm = 1; mm <= 700; mm++) {
      const distance = arm.preferredReach(mm / 1000, reserve)
      const step = distance - last
      expect(step).toBeGreaterThanOrEqual(-1e-12)
      expect(step).toBeLessThanOrEqual(0.001 + 1e-12)
      expect(Math.abs(step - previousStep)).toBeLessThan(0.00002)
      last = distance
      previousStep = step
    }
    expect(arm.preferredReach(0, reserve)).toBeGreaterThan(arm.minReach)
    expect(arm.preferredReach(0.4, reserve)).toBe(0.4)
    expect(last).toBeLessThan(arm.maxReach - reserve)
  }
})

it.each([
  [0.3, 0.34, 40, 160],
  [0.41, 0.42, 55, 165],
])('respects the opening interval of a %f m upper segment', (a, b, min, max) => {
  const limb = new Limb(a, b, [min, max])
  for (const angle of [0, min - 5, min, 90, max, max + 5, 180]) {
    const distance = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(MathUtils.degToRad(angle)))
    const target = new Vector3(0.5, -0.2, -0.7).setLength(distance).add(origin)
    const residual = limb.solve(origin, target, pole)
    const hinge = new Vector3(0, -a, 0).applyQuaternion(limb.proximal).add(origin)
    const end = new Vector3(0, -b, 0).applyQuaternion(limb.distal).add(hinge)
    const opening = origin.clone().sub(hinge).angleTo(end.clone().sub(hinge))
    expect(MathUtils.radToDeg(opening)).toBeCloseTo(MathUtils.clamp(angle, min, max), 7)
    expect(end.distanceTo(target)).toBeCloseTo(residual, 9)
    expect(end.distanceTo(limb.end)).toBeLessThan(1e-9)
    if (angle >= min && angle <= max) expect(residual).toBeLessThan(1e-9)
  }
})

it('retains the bearing at a coincident target, then clears history on reset', () => {
  const limb = new Limb(0.3, 0.34, [40, 160])
  const target = origin.clone().add(new Vector3(0.001, 0, 0))
  limb.solve(origin, target, pole)
  const elbow = limb.hinge.clone()
  const hand = limb.end.clone()
  const orientation = new Quaternion().copy(limb.distal)
  limb.solve(origin, origin, pole)
  expect(limb.hinge.distanceTo(elbow)).toBeLessThan(1e-9)
  expect(limb.end.distanceTo(hand)).toBeLessThan(1e-9)
  expect(limb.distal.angleTo(orientation)).toBeLessThan(1e-7)
  limb.reset()
  limb.solve(origin, origin, pole)
  const fresh = new Limb(0.3, 0.34, [40, 160])
  fresh.solve(origin, origin, pole)
  expect(limb.hinge.distanceTo(fresh.hinge)).toBeLessThan(1e-9)
})

it.each([-1, Infinity])('drops the previous bend plane on a seek of %s seconds', (dt) => {
  const replay = new Limb(0.3, 0.34, [40, 160])
  const fresh = new Limb(0.3, 0.34, [40, 160])
  const parallel = new Vector3(0, 0, -1)
  replay.solve(origin, origin.clone().addScaledVector(parallel, 0.4), new Vector3(0, 1, 0))
  replay.solve(origin, origin, parallel, dt)
  fresh.solve(origin, origin, parallel)
  expect(replay.hinge.distanceTo(fresh.hinge)).toBeLessThan(1e-9)
  expect(replay.proximal.angleTo(fresh.proximal)).toBeLessThan(1e-7)
  expect(replay.distal.angleTo(fresh.distal)).toBeLessThan(1e-7)
})

it('turns through an unreachable pivot crossing without swapping sides in one tick', () => {
  const arm = new Limb(0.3, 0.34, [40, 160])
  const target = origin.clone()
  for (let i = -60; i <= 60; i++) {
    target.x = origin.x - i * 0.004
    const previous = arm.end.clone()
    const error = arm.solve(origin, target, pole)
    if (i > -60) expect(arm.end.distanceTo(previous)).toBeLessThan(0.02)
    expect(arm.end.distanceTo(target)).toBeCloseTo(error, 9)
    if (Math.abs(i) === 60) expect(error).toBeLessThan(1e-9)
    const frozen = arm.end.clone()
    arm.solve(origin, target, pole, 0)
    expect(arm.end.distanceTo(frozen)).toBeLessThan(1e-9)
  }
})

it.each([1, 4, 8, 16])(
  'makes room for a close grip and a wide plant every %i ticks',
  (stride) => {
    const { state, frame, animation } = fixture()
    const hand = new Vector3(), target = new Vector3(), joint = new Vector3()
    const rotation = new Quaternion(), face = new Quaternion()
    const previous = [new Vector3(), new Vector3()]
    let folded = 180, straight = 0, grip = 0, drift = 0, turn = 0, travel = 0
    const opening = (limb: typeof animation.rigs[0]['rightArm']) =>
      MathUtils.radToDeg(
        hand.subVectors(limb.start, limb.solve.hinge).angleTo(
          target.subVectors(limb.solve.end, limb.solve.hinge),
        ),
      )
    // Authored sweep into the shoulder, then the full-speed reversal
    // from rig.test.ts. Both ends must reach the actual paddle transform.
    for (let tick = 0; tick <= 720; tick += stride) {
      const tuck = tick <= 240 ? (1 - Math.cos(tick * Math.PI / 120)) / 2 : 0
      for (const { side } of animation.rigs) {
        const sign = side ? -1 : 1
        const player = state.players[side]
        player.position.x = sign * 0.95 * Math.sin(3.74 * Math.max(0, tick - 240) / 240)
        player.paddle = {
          x: player.position.x + sign * (0.35 - 0.155 * tuck),
          y: 1.18 + 0.14 * tuck,
          z: player.position.z - sign * (0.47 - 0.35 * tuck),
        }
      }
      frame(tick)
      for (const rig of animation.rigs) {
        const player = state.players[rig.side]
        const arm = rig.rightArm
        folded = Math.min(folded, opening(arm))
        arm.middle.getWorldPosition(joint)
        if (tick && tick <= 240)
          travel = Math.max(travel, joint.distanceTo(previous[rig.side]) / stride)
        previous[rig.side].copy(joint)
        target.set(0, -0.13, 0).applyQuaternion(player.rotation).add(player.paddle)
        grip = Math.max(grip, arm.end.getWorldPosition(hand).distanceTo(target))
        turn = Math.max(turn, arm.end.getWorldQuaternion(rotation).angleTo(face.copy(player.rotation)))
        for (const [leg, foot] of [
          [rig.leftLeg, rig.feet.left],
          [rig.rightLeg, rig.feet.right],
        ] as const) {
          straight = Math.max(straight, opening(leg))
          drift = Math.max(drift, leg.end.getWorldPosition(hand).distanceTo(foot.anchor))
        }
      }
    }
    expect(folded).toBeGreaterThanOrEqual(40)
    expect(straight).toBeLessThanOrEqual(165)
    expect(travel).toBeLessThan(0.006)
    expect(grip).toBeLessThan(1e-6)
    expect(drift).toBeLessThan(1e-6)
    expect(turn).toBeLessThan(1e-6)
    animation.dispose!()
  },
)
