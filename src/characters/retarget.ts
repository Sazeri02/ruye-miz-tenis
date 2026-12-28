import {
  Bone,
  Group,
  MathUtils,
  Matrix4,
  Object3D,
  Quaternion,
  Vector3,
} from 'three'
import { fingerMotion, type AthleteBones, type Joint } from './rig'

import type { gaze } from './gaze'
const sourceNames: Record<Joint, string> = {
  hips: 'Hips',
  spine: 'Spine',
  chest: 'Chest',
  neck: 'Neck',
  head: 'Head',
  leftUpperArm: 'LeftUpperArm',
  leftLowerArm: 'LeftForearm',
  leftHand: 'LeftHand',
  rightUpperArm: 'RightUpperArm',
  rightLowerArm: 'RightForearm',
  rightHand: 'RightHand',
  leftUpperLeg: 'LeftThigh',
  leftLowerLeg: 'LeftShin',
  leftFoot: 'LeftFoot',
  rightUpperLeg: 'RightThigh',
  rightLowerLeg: 'RightShin',
  rightFoot: 'RightFoot',
}

/** The app can run characters before animation. Read the final IK transforms
 * during scene traversal, before any shadow, culling or skeleton upload. */
export class AthleteRoot extends Group {
  supportJoints?: () => void
  gaze?: ReturnType<typeof gaze>
  follow?: ReturnType<typeof retarget>
  override updateMatrixWorld(force?: boolean) {
    if (this.follow) {
      if (this.follow.source.parent) this.follow.sample()
      else this.follow = undefined
    }
    this.supportJoints?.()
    super.updateMatrixWorld(force)
    this.gaze?.update()
  }
}

export function retarget(source: Object3D, bones: AthleteBones) {
  const forward = new Quaternion(0, 1, 0, 0)
  const down = new Vector3(0, -1, 0)
  const local = new Matrix4(),
    base = new Matrix4(),
    world = new Matrix4()
  const scale = new Vector3()
  const samples: { ref: Bone; target: Bone; bind: Matrix4 }[] = []
  for (const joint of Object.keys(bones) as Joint[]) {
    const ref = source.getObjectByName(sourceNames[joint])
    if (!(ref instanceof Bone)) return
    const target = bones[joint]
    const offset = new Vector3()
    // Chest origin in the animation rig lies on the shoulder line.
    if (joint === 'chest') offset.y = -0.13
    if (joint === 'head') offset.set(0, -0.046, -0.015)
    if (joint.endsWith('Foot')) offset.y = 0.009
    const correction =
      joint === 'rightHand' ? new Quaternion() : forward.clone()
    // RightHand already inherits the snapshot paddle orientation.
    if (joint === 'leftHand')
      correction.multiply(
        new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.1),
      )
    if (joint.endsWith('Arm') || joint.endsWith('Leg')) {
      // The mesh's relaxed limbs splay out, while the IK rig binds vertically.
      const child = target.children[0]
      correction.multiply(
        new Quaternion().setFromUnitVectors(
          child.position.clone().normalize(),
          down,
        ),
      )
    }
    const bind = new Matrix4()
      .makeRotationFromQuaternion(correction)
      .setPosition(offset)
    samples.push({ ref, target, bind })
  }
  const poseFingers = fingerMotion(bones.leftHand)
  const updateGrip = wristFlexion(bones)
  const freeWrist = bones.leftLowerArm.getObjectByName('leftWrist')!
  const freeBase = new Vector3(0.002, -0.016, 0.003)
  return {
    source,
    sample() {
      // Parent first. Scene transforms are expressed relative to the same root.
      const group = bones.hips.parent!
      group.updateMatrix()
      base.copy(group.matrix)
      if (group.parent) base.premultiply(group.parent.matrixWorld)
      for (const { ref, target, bind } of samples) {
        world.multiplyMatrices(ref.matrixWorld, bind)
        const parent = target.parent!
        local
          .copy(parent === group ? base : parent.matrixWorld)
          .invert()
          .multiply(world)
        local.decompose(target.position, target.quaternion, scale)
        target.matrixWorld.copy(world)
      }
      poseFingers()
      // In forearm space, move the end of the sleeve of skin to the base
      // of the palm. The final forearm ring must not rotate with the blade.
      updateGrip()
      freeWrist.position
        .copy(freeBase)
        .applyQuaternion(bones.leftHand.quaternion)
        .add(bones.leftHand.position)
    },
  }
}

// On a low pickup the elbow points up along the blade. Move the wrist
// crease onto the heel of the palm as the forearm flexes. The grip and
// all hand-weighted vertices retain the exact paddle-relative transform.
export function wristFlexion({ rightLowerArm, rightHand: hand }: AthleteBones) {
  const helper = rightLowerArm.getObjectByName('rightWrist')!
  const palmFrame = new Quaternion()
  const elbowDirection = new Vector3()
  return () => {
    elbowDirection
      .copy(hand.position)
      .normalize()
      .negate()
      .applyQuaternion(palmFrame.copy(hand.quaternion).invert())
    const flex = MathUtils.smoothstep(elbowDirection.y, 0.55, 0.93)
    // The cuff extends 37 mm around the wrist. As the forearm crosses
    // the shaft, seat the crease farther back on the thumb-side heel.
    // Both offsets are continuous and expressed in the blade frame.
    const across = MathUtils.smoothstep(elbowDirection.x, -0.7, 0.55)
    helper.position
      .set(-0.041, -0.005 + 0.012 * flex, -0.017 - 0.03 * across - 0.027 * flex)
      .applyQuaternion(hand.quaternion)
      .add(hand.position)
  }
}
