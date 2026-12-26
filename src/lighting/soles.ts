import { height, railX } from './ceiling'
import { Bone, type Object3D, Vector3, Vector4 } from 'three'

// Optional character adapter. Read final world transforms after pose retargeting.
// Keep the root-based contact when the character department is absent.
export function soleContacts() {
  const soles = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const bodies = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const joints: (Bone | undefined)[] = []
  const feet: (Bone | undefined)[] = []
  const point = new Vector3()
  const forward = new Vector3()
  const pivot = new Float32Array(4)
  const roots: (Object3D | undefined)[] = []
  let childCount = -1

  function sample(scene: Object3D, mapped = false) {
    if (childCount !== scene.children.length ||
        (roots[0] && roots[0].parent !== scene) || (roots[1] && roots[1].parent !== scene)) {
      childCount = scene.children.length
      for (let side = 0; side < 2; side++) {
        const root = scene.children.find(item => item.name === 'athlete-' + side)
        roots[side] = root
        for (let j = 0; j < 2; j++) {
          const joint = root?.getObjectByName(j ? 'rightFoot' : 'leftFoot')
          const body = root?.getObjectByName(j ? 'chest' : 'hips')
          joints[2 * side + j] = body instanceof Bone ? body : undefined
          feet[2 * side + j] = joint instanceof Bone ? joint : undefined
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      if (!mapped) {
        // Project two overlapping lobes from the key through posed torso
        // joints. The footprint widens with distance from the floor.
        const body = joints[i]
        if (body?.parent && roots[i >> 1]?.visible) {
          point.setFromMatrixPosition(body.matrixWorld)
          const scale = height / (height - Math.min(height / 2, Math.max(0, point.y)))
          bodies[i].set(railX + scale * (point.x - railX), scale * point.z, scale, 0.125 / scale)
        } else {
          bodies[i].set(0, 0, 0, 0)
        }
      }
      const foot = feet[i]
      if (!foot || !foot.parent || !roots[i >> 1]?.visible) {
        soles[i].set(0, 0, 0, 0)
        continue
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
      point.addScaledVector(forward, 0.095 * balance)
      forward.y = 0
      forward.normalize().multiplyScalar(Math.max(heel, toe))
      soles[i].set(point.x, point.z, forward.x, forward.z)
    }
  }
  return { soles, pivot, bodies, sample }
}
