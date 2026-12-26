import { Bone, Matrix4, Vector3, MathUtils } from 'three'
import type { Vec3 } from '../contracts'

/** Small eye movements remaining after the animation rig has turned the
 * head. The limbus follows the same curved section as the sculpted sclera. */
export function gaze(head: Bone) {
  const eyes = [-1, 1].map((s) => {
    const bone = head.getObjectByName(s === 1 ? 'leftIris' : 'rightIris')!
    return { bone, s, bind: bone.position.clone() }
  })
  const inverse = new Matrix4(),
    target = new Vector3(),
    local = new Vector3(),
    ray = new Vector3()
  let tracking = false
  return {
    aim(point?: Vec3) {
      tracking = !!point
      if (point) target.copy(point)
    },
    update() {
      if (tracking)
        local.copy(target).applyMatrix4(inverse.copy(head.matrixWorld).invert())
      for (const { bone, s, bind } of eyes) {
        ray.subVectors(local, bind)
        const forward = tracking ? MathUtils.smoothstep(ray.z, -0.15, 0.15) : 0
        ray.normalize()
        const dx = forward * MathUtils.clamp(0.0105 * ray.x, -0.0032, 0.0032)
        const dy = forward * MathUtils.clamp(0.006 * ray.y, -0.00085, 0.00085)
        const t = (s * dx) / 0.014
        bone.position.set(
          bind.x + dx,
          bind.y + dy,
          bind.z - 0.0062 * t - 0.0045 * t * t - 34 * dy * dy,
        )
        bone.rotation.set(-65 * dy, (0.009 * dx) / (0.014 * 0.014), 0)
        bone.updateMatrixWorld(true)
      }
    },
  }
}
