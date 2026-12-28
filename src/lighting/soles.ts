import { height, railX } from './ceiling'
import { TABLE } from '../contracts'
import { Bone, MathUtils, type Object3D, Vector3, Vector4 } from 'three'

// Optional character adapter. Read final world transforms after pose retargeting.
// Keep the root-based contact when the character department is absent.
export function soleContacts() {
  const soles = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const solePlanes = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const bodies = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const calves = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const calfAxes = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const knees: (Bone | undefined)[] = []
  const hands: (Bone | undefined)[] = []
  const palms = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const axes = Array.from({ length: 4 }, () => new Vector4())
  const joints: (Bone | undefined)[] = []
  const feet: (Bone | undefined)[] = []
  const point = new Vector3()
  const forward = new Vector3()
  const pivot = new Float32Array(4)
  const roots: (Object3D | undefined)[] = []
  let childCount = -1

  // Grip origin and palm offsets follow the character bind pose. A hand
  // hangs about its own long axis and does not follow the blade normal.
  function handContact(i: number, mapped: boolean) {
    const bone = hands[i]
    const patch = palms[i]
    patch.set(0, 0, 0, 0)
    if (!bone?.parent || !roots[i >> 1]?.visible) return
    const grip = i % 2 === 1
    if (grip) point.set(-0.008, 0, 0)
    else point.set(0, -0.068, 0.002)
    point.applyMatrix4(bone.matrixWorld)
    const gap = point.y - TABLE.height
    if (gap <= 0 || gap > 0.34) return
    const radius = (grip ? 0.08 : 0.109) + 0.4 * gap
    if (Math.abs(point.x) >= TABLE.width / 2 + radius || Math.abs(point.z) >= TABLE.length / 2 + radius) return
    forward.setFromMatrixColumn(bone.matrixWorld, 1)
    const span = Math.hypot(forward.x, forward.z)
    const minor = radius - (grip ? 0.016 : 0.04) * Math.min(1, span)
    const x = span > 1e-5 ? forward.x / span : 1
    const z = span > 1e-5 ? forward.z / span : 0
    axes[i].set(x / radius, z / radius, -z / minor, x / minor)
    const fade = MathUtils.smoothstep(gap, 0, 0.026) * (1 - MathUtils.smoothstep(gap, 0.17, 0.34))
    patch.set(point.x, point.z, radius, (mapped ? 0.26 : 0.48) * fade / (1 + 10 * gap + 72 * gap * gap))
  }

  function sample(scene: Object3D, mapped = false) {
    if (childCount !== scene.children.length ||
        (roots[0] && roots[0].parent !== scene) || (roots[1] && roots[1].parent !== scene)) {
      childCount = scene.children.length
      for (let side = 0; side < 2; side++) {
        const root = scene.children.find(item => item.name === 'athlete-' + side)
        roots[side] = root
        for (let j = 0; j < 2; j++) {
          const knee = root?.getObjectByName(j ? 'rightLowerLeg' : 'leftLowerLeg')
          knees[2 * side + j] = knee instanceof Bone ? knee : undefined
          const hand = root?.getObjectByName(j ? 'rightHand' : 'leftHand')
          hands[2 * side + j] = hand instanceof Bone ? hand : undefined
          const joint = root?.getObjectByName(j ? 'rightFoot' : 'leftFoot')
          const body = root?.getObjectByName(j ? 'chest' : 'hips')
          joints[2 * side + j] = body instanceof Bone ? body : undefined
          feet[2 * side + j] = joint instanceof Bone ? joint : undefined
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      handContact(i, mapped)
      // Project two overlapping lobes from the key through posed torso
      // joints. The footprint widens with distance from the floor.
      const body = joints[i]
      if (body?.parent && roots[i >> 1]?.visible) {
        point.setFromMatrixPosition(body.matrixWorld)
        const scale = height / (height - Math.min(height / 2, Math.max(0, point.y)))
        bodies[i].set(railX + scale * (point.x - railX), scale * point.z, scale, (mapped ? 0.065 : 0.11) / scale)
      } else {
        bodies[i].set(0, 0, 0, 0)
      }
      const foot = feet[i]
      const knee = knees[i]
      const calf = calves[i]
      calf.set(0, 0, 0, 0)
      if (!foot || !foot.parent || !roots[i >> 1]?.visible) {
        soles[i].set(0, 0, 0, 0)
        solePlanes[i].set(0, 0, 0, 0)
        pivot[i] = 0
        continue
      }
      // The projected calf bridges the gap between a planted ankle
      // and the much higher hips. Soften the lobe as the foot lifts.
      if (knee?.parent) {
        // Project the two endpoints separately, then integrate along
        // the segment. A wide stance stretches the patch toward the
        // bent knee while a vertical shin keeps a circular footprint.
        point.setFromMatrixPosition(knee.matrixWorld)
        forward.setFromMatrixPosition(foot.matrixWorld)
        const h = MathUtils.clamp(0.45 * point.y + 0.55 * forward.y, 0, height / 2)
        const upper = height / (height - MathUtils.clamp(point.y, 0, height / 2))
        const lower = height / (height - MathUtils.clamp(forward.y, 0, height / 2))
        const x = railX + (forward.x - railX) * lower
        const z = forward.z * lower
        const dx = railX + (point.x - railX) * upper - x
        const dz = point.z * upper - z
        const length = Math.hypot(dx, dz)
        const ux = length > 1e-6 ? dx / length : 1
        const uz = length > 1e-6 ? dz / length : 0
        const radius = 0.115 + h * 0.4
        const long = Math.hypot(radius, 0.78 * length)
        const depth = (mapped ? 0.095 : 0.16) / (1 + 4 * h * h)
        calfAxes[i].set(ux * long, uz * long, -uz * radius, ux * radius)
        calf.set(x + 0.45 * dx, z + 0.45 * dz, long, depth * Math.sqrt(radius / long))
      }
      // The rubber sole reaches from −65 to +181 mm in the bind pose.
      // Sample the two contact patches inside its rounded ends. Shift the
      // occlusion towards the planted end as the ankle rocks, and narrow
      // the footprint along its long axis. A parallel lift still fades both.
      point.set(0, -0.092, 0.058).applyMatrix4(foot.matrixWorld)
      forward.setFromMatrixColumn(foot.matrixWorld, 2)
      const rise = forward.y * 0.105
      const heel = Math.exp(-15 * Math.max(0, point.y - rise))
      const toe = Math.exp(-15 * Math.max(0, point.y + rise))
      const balance = (toe - heel) / Math.max(1e-6, toe + heel)
      pivot[i] = Math.abs(balance)
      // Keep the actual rubber plane separate from the broad, weighted
      // penumbra. Its local +X and +Z slopes also capture a sideways roll.
      const shift = 0.095 * balance
      solePlanes[i].set(point.y, foot.matrixWorld.elements[1], forward.y, shift)
      point.addScaledVector(forward, shift)
      forward.y = 0
      forward.normalize().multiplyScalar(Math.max(heel, toe))
      soles[i].set(point.x, point.z, forward.x, forward.z)
    }
  }
  return { soles, solePlanes, pivot, bodies, calves, calfAxes, palms, axes, sample }
}
