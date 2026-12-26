import { Bone, Group, Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { CreateModule } from '../../src/contracts'
import { fixture } from './fixture'
import { swing } from './trajectory'

// Stand-in for the published bind dimensions, to exercise retargeting even
// when the independent character branch isn't in the checkout.
const model: CreateModule = ({ scene }) => {
  for (let i = 0; i < 2; i++) {
    const root = new Group()
    root.name = 'athlete-' + i
    scene.add(root)
    function joint(parent: Group | Bone, name: string, x: number, y: number, z = 0) {
      const bone = new Bone()
      bone.name = name
      bone.position.set(x, y, z)
      parent.add(bone)
      return bone
    }
    const hips = joint(root, 'hips', 0, 0.92)
    const spine = joint(hips, 'spine', 0, 0.18)
    const chest = joint(spine, 'chest', 0, 0.188)
    joint(joint(chest, 'neck', 0, 0.197), 'head', 0, 0.086)
    for (const side of ['left', 'right']) {
      const s = side === 'left' ? 1 : -1
      const upper = joint(chest, side + 'UpperArm', s * 0.187, 0.13)
      const elbow = joint(upper, side + 'LowerArm', s * 0.08, -0.286, -0.014)
      joint(elbow, side + 'Hand', s * 0.038, -0.252, 0.034)
      const thigh = joint(hips, side + 'UpperLeg', s * 0.093, -0.007)
      const knee = joint(thigh, side + 'LowerLeg', s * 0.031, -0.409, 0.01)
      joint(knee, side + 'Foot', s * 0.019, -0.419, -0.01)
    }
  }
  return {}
}
const actual = Object.values(
  import.meta.glob<{ createModule: CreateModule }>('../../src/characters/index.ts', { eager: true }),
)[0]

it('maps the +Z skinned bind pose to mirrored player grips and ankles', () => {
  const { scene, frame, animation, state } = fixture(model)
  animation.cue(0, 'forehand', 240, 0)
  const point = new Vector3()
  let worst = 0
  for (let tick = 0; tick < 360; tick++) {
    swing(state.players[0], 'forehand', tick)
    frame(tick)
    for (const rig of animation.rigs) {
      const root = scene.getObjectByName('athlete-' + rig.side)!
      const hand = root.getObjectByName('rightHand')!
      hand.localToWorld(point.set(0, -0.085, 0))
      worst = Math.max(worst, point.distanceTo(rig.gripTarget))
      const foot = root.getObjectByName('leftFoot')!
      worst = Math.max(worst, Math.abs(foot.getWorldPosition(point).y - 0.092))
    }
  }
  expect(worst).toBeLessThan(1e-6)
  animation.dispose!()
  expect(scene.getObjectByName('athlete-0')).toBeDefined()
})

if (actual) {
  it('publishes the current pose for the character-owned retargeter during scene traversal', () => {
    const { scene, frame, animation, state } = fixture(actual.createModule)
    animation.cue(0, 'forehand', 240, 0)
    const point = new Vector3()
    for (const tick of [0, 180, 215, 240, 280, 360]) {
      swing(state.players[0], 'forehand', tick)
      frame(tick)
      scene.updateMatrixWorld(true)
      const root = scene.getObjectByName('athlete-0')!
      const hand = root.getObjectByName('rightHand')!
      const foot = root.getObjectByName('leftFoot')!
      expect(hand.getWorldPosition(point).distanceTo(animation.rigs[0].gripTarget)).toBeLessThan(0.105)
      expect(foot.getWorldPosition(point).y).toBeCloseTo(0.092, 4)
    }
  })
}
