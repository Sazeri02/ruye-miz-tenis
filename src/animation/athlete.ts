import { Bone, Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import type { PlayerRig } from './rig'

// Department 12's neutral bind pose faces +Z, with an abducted arm and a
// wrist pivot. The control skeleton faces -Z and terminates at the palm.
const facing = new Quaternion(0, 1, 0, 0)
const down = new Vector3(0, -1, 0)
const jointNames = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot',
] as const
type Bones = Record<(typeof jointNames)[number], Bone>
type Chain = PlayerRig['rightArm']

function link(source: Chain, top: Bone, middle: Bone, end: Bone, leg: boolean) {
  const upper = new Quaternion().setFromUnitVectors(middle.position.clone().normalize(), down)
  const lower = new Quaternion().setFromUnitVectors(end.position.clone().normalize(), down)
  return { source, top, middle, end, upper, lower, leg }
}

/** Resolve once, then write only pose transforms. No ownership of meshes, materials or disposal. */
export function bindAthlete(root: Object3D, rig: PlayerRig) {
  // Newer AthleteRoot versions retarget during scene traversal. Never
  // perform a second write, which would fight their wrist and sole offsets.
  if ('follow' in root) return undefined
  const b = {} as Bones
  for (const name of jointNames) {
    const joint = root.getObjectByName(name)
    if (!(joint instanceof Bone)) return undefined
    b[name] = joint
  }
  const links = [
    link(rig.leftLeg, b.leftUpperLeg, b.leftLowerLeg, b.leftFoot, true),
    link(rig.rightLeg, b.rightUpperLeg, b.rightLowerLeg, b.rightFoot, true),
    link(rig.leftArm, b.leftUpperArm, b.leftLowerArm, b.leftHand, false),
    link(rig.rightArm, b.rightUpperArm, b.rightLowerArm, b.rightHand, false),
  ]
  const inverse = new Matrix4(),
    point = new Vector3(),
    q = new Quaternion(),
    parent = new Quaternion()
  function transfer(to: Bone, from: Bone) {
    to.quaternion.copy(facing).multiply(from.quaternion).multiply(facing).normalize()
  }
  return () => {
    root.position.copy(rig.root.position)
    root.quaternion.copy(rig.root.quaternion).multiply(facing)
    b.hips.position.copy(rig.hips.position).applyQuaternion(facing)
    transfer(b.hips, rig.hips)
    b.spine.position.copy(rig.spine.position).applyQuaternion(facing).setLength(0.18)
    transfer(b.spine, rig.spine)
    transfer(b.chest, rig.chest)
    transfer(b.neck, rig.neck)
    transfer(b.head, rig.head)
    root.updateMatrixWorld(true)
    for (const { source, top, middle, end, upper, lower, leg } of links) {
      const base = top.parent!
      top.position
        .copy(source.top.getWorldPosition(point))
        .applyMatrix4(inverse.copy(base.matrixWorld).invert())
      if (leg) top.position.y += 0.009
      base.getWorldQuaternion(parent)
      q.copy(rig.root.quaternion).multiply(source.solve.proximal).multiply(facing).multiply(upper)
      top.quaternion.copy(parent).invert().multiply(q)
      parent.copy(q)
      q.copy(rig.root.quaternion).multiply(source.solve.distal).multiply(facing).multiply(lower)
      middle.quaternion.copy(parent).invert().multiply(q)
      if (leg) {
        end.quaternion.copy(q).invert().multiply(source.end.getWorldQuaternion(parent)).multiply(facing)
      } else {
        // Centre the palm over the grip while keeping the wrist collinear with the forearm.
        end.quaternion.copy(lower).invert()
      }
    }
    root.updateMatrixWorld(true)
  }
}
