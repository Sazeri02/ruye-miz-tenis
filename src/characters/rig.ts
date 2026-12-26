import { Bone, Group, Skeleton } from 'three'

export const sides = ['left', 'right'] as const
type Side = (typeof sides)[number]
type Limb = 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot'
export type Joint =
  'hips' | 'spine' | 'chest' | 'neck' | 'head' | `${Side}${Limb}`
export type SkinJoint = Joint | `${Side}Wrist`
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
  // Translation-only helpers preserve forearm volume through grip twists.
  const wrists = sides.map((side) => {
    const helper = new Bone()
    helper.name = side + 'Wrist'
    helper.position.copy(bones[`${side}Hand`].position)
    bones[`${side}LowerArm`].add(helper)
    return helper
  })
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton([...Object.values(bones), ...wrists])
  return { bones, skeleton }
}
