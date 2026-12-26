import { Bone, Group, MathUtils, Quaternion, Skeleton, Vector3 } from 'three'

export const sides = ['left', 'right'] as const
type Side = (typeof sides)[number]
type Limb = 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot'
export type Joint =
  'hips' | 'spine' | 'chest' | 'neck' | 'head' | `${Side}${Limb}`
export type SkinJoint =
  | 'upperLid'
  | 'lowerLid'
  | Joint
  | `${Side}Iris`
  | `${Side}Wrist`
  | `${Side}Deltoid`
  | `${Side}Elbow`
  | `${Side}ForearmSkin`
  | `${Side}Elbow${'Upper' | 'Lower'}`
  | `knuckle${number}`
  | `middle${number}`

// Distances in free hand coordinates. Separating the two flexion axes gives
// the fingers a low profile under the ball and a loose curl in recovery.
export const fingers = [0.075, 0.085, 0.079, 0.064].map((length, i) => ({
  length,
  z: 0.034 - i * 0.021,
  y: i === 3 ? -0.069 : -0.077,
  knuckle: `knuckle${i}` as const,
  middle: `middle${i}` as const,
}))

export function fingerMotion(hand: Bone) {
  const axes = fingers.map(({ knuckle, middle }) => ({
    base: hand.getObjectByName(knuckle)!,
    mid: hand.getObjectByName(middle)!,
  }))
  return () => {
    // The transformed negative X axis is the palm normal.
    const curl =
      1 - MathUtils.smoothstep(-hand.matrixWorld.elements[1], 0.35, 0.97)
    for (let i = 0; i < axes.length; i++) {
      const { base, mid } = axes[i]
      base.rotation.z = -(0.09 + 0.05 * i) * curl
      mid.rotation.z = -(0.38 + 0.12 * i) * curl
    }
  }
}
export type AthleteBones = Record<Joint, Bone>

/** Bind in metres, +Z forward. All local bind rotations are identity. */
export function bindRig(root: Group) {
  const bones = {} as AthleteBones
  function joint(
    name: Joint,
    parent: Joint | null,
    x: number,
    y: number,
    z: number,
  ) {
    const bone = new Bone()
    bone.name = name
    bone.position.set(x, y, z)
    bones[name] = bone
    const base = parent ? bones[parent] : root
    base.add(bone)
  }
  joint('hips', null, 0, 0.927, 0)
  joint('spine', 'hips', 0, 0.18, 0)
  joint('chest', 'spine', 0, 0.188, 0)
  joint('neck', 'chest', 0, 0.197, 0)
  joint('head', 'neck', 0, 0.086, 0.015)
  for (const side of sides) {
    const s = side === 'left' ? 1 : -1
    joint(`${side}UpperArm`, 'chest', s * 0.187, 0.13, 0)
    joint(`${side}LowerArm`, `${side}UpperArm`, s * 0.08, -0.286, -0.014)
    joint(`${side}Hand`, `${side}LowerArm`, s * 0.038, -0.252, 0.034)
    joint(`${side}UpperLeg`, 'hips', s * 0.093, -0.007, 0)
    joint(`${side}LowerLeg`, `${side}UpperLeg`, s * 0.031, -0.409, 0.01)
    joint(`${side}Foot`, `${side}LowerLeg`, s * 0.019, -0.419, -0.01)
  }
  // Independent wrist supports follow the palm base through grip twists.
  const wrists = sides.map((side) => {
    const helper = new Bone()
    helper.name = side + 'Wrist'
    helper.position.copy(bones[`${side}Hand`].position)
    bones[`${side}LowerArm`].add(helper)
    return helper
  })
  const digits = fingers.flatMap(({ y, z, length, knuckle, middle }) => {
    const base = new Bone(),
      mid = new Bone()
    base.name = knuckle
    mid.name = middle
    base.position.set(0.006, y, z)
    mid.position.set(0, -length * 0.42, 0)
    bones.leftHand.add(base)
    base.add(mid)
    return [base, mid]
  })
  const irises = sides.map((side) => {
    const bone = new Bone()
    bone.name = side + 'Iris'
    bone.position.set(side === 'left' ? 0.032 : -0.032, 0.0662, 0.0709)
    bones.head.add(bone)
    return bone
  })
  const lids = ['upperLid', 'lowerLid'].map((name) => {
    const bone = new Bone()
    bone.name = name
    bones.head.add(bone)
    return bone
  })
  // Divide the relative rotation between shorter skinning spans.
  // The helper follows the original joint pivot, including IK translations.
  function support(arm: Bone, name: SkinJoint, fraction = 0.5) {
    const helper = new Bone()
    helper.name = name
    helper.position.copy(arm.position)
    arm.parent!.add(helper)
    return { arm, helper, fraction }
  }
  const shoulders = sides.map((side) =>
    support(bones[`${side}UpperArm`], `${side}Deltoid`),
  )
  const supports = [
    ...shoulders,
    ...sides.map((side) => support(bones[`${side}LowerArm`], `${side}Elbow`)),
    ...sides.map((side) =>
      support(bones[`${side}LowerArm`], `${side}ElbowUpper`, 0.25),
    ),
    ...sides.map((side) =>
      support(bones[`${side}LowerArm`], `${side}ElbowLower`, 0.75),
    ),
  ]
  const bend = new Vector3(),
    axis = new Vector3()
  const swing = new Quaternion()
  const flexors = sides.map((side, index) => {
    const joint = bones[`${side}LowerArm`]
    const points = supports.filter((s) => s.arm === joint)
    const forearm = support(joint, `${side}ForearmSkin`, 1)
    supports.push(forearm)
    return {
      joint,
      wrist: wrists[index],
      hand: bones[`${side}Hand`],
      points: [...points, forearm],
    }
  })
  function supportJoints() {
    for (const { arm, helper, fraction } of shoulders) {
      helper.position.copy(arm.position)
      // Fade the bisector at the antipode where its two paths exchange.
      const t =
        fraction * MathUtils.smoothstep(Math.abs(arm.quaternion.w), 0, 0.15)
      helper.quaternion.identity().slerp(arm.quaternion, t)
    }
    // In a tight fold, the centre lines of the two limb segments pass
    // closer than their combined radii. Offset only the soft tissue
    // supports along the separating direction. The wrist and hand keep
    // the unmodified IK transforms. Lengths are in metres.
    for (const { joint, hand, wrist, points } of flexors) {
      // The elbow bends about a hinge. Axial roll belongs to the grip,
      // and interpolating that roll at the crease reverses the half-angle
      // path whenever the IK frame crosses 180 degrees.
      axis.copy(hand.position).normalize()
      bend.copy(axis).applyQuaternion(joint.quaternion)
      swing.setFromUnitVectors(axis, bend)
      for (const { helper, fraction } of points) {
        helper.position.copy(joint.position)
        helper.quaternion.identity().slerp(swing, fraction)
      }
      // The distal ring shares the swing frame with the forearm. Leave
      // its translation and the original hand transform under IK control.
      wrist.quaternion.copy(joint.quaternion).invert().multiply(swing)
      bend.add(axis.copy(joint.position).normalize())
      // Half the difference between the two outgoing unit directions
      // is the sine of half the opening angle, independent of axial twist.
      const sep = 0.5 * bend.length()
      // Drive clearance by fold alone. Roll of the paddle frame must
      // not pump the elbow outwards while the forearm axis is still.
      const load = Math.min(
        0.07,
        Math.max(0, 0.082 - 0.132 * sep) +
          0.02 * (1 - MathUtils.smoothstep(sep, 0.28, 0.43)),
      )
      if (load <= 0) continue
      bend.normalize()
      // Below a 46-degree opening, the broadest forearm section
      // approaches the biceps before the elbow crease closes. Give
      // only that section the last millimetres of transverse clearance.
      const pad = 0.011 * (1 - MathUtils.smoothstep(sep, 0.195, 0.39))
      for (const { helper, fraction } of points) {
        helper.position.addScaledVector(
          bend,
          load * MathUtils.smoothstep(fraction, 0, 1) +
            // Draw the two quarter supports toward the crease evenly.
            (fraction === 1 ? pad : 6 * (0.5 - fraction) * pad),
        )
      }
    }
  }
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton([
    ...Object.values(bones),
    ...wrists,
    ...digits,
    ...irises,
    ...lids,
    ...supports.map((pair) => pair.helper),
  ])
  return { bones, skeleton, supportJoints }
}
