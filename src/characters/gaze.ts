import { Bone, Matrix4, Vector3, MathUtils } from 'three'
import type { Vec3, Phase, Side } from '../contracts'

/** Small eye movements remaining after the animation rig has turned the
 * head. The limbus follows the same curved section as the sculpted sclera. */
export function gaze(head: Bone) {
  const upper = head.getObjectByName('upperLid')!
  const lower = head.getObjectByName('lowerLid')!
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
    close(amount: number) {
      const value = MathUtils.clamp(amount, 0, 1)
      upper.position.set(0, -0.0055 * value, 0.0032 * value)
      lower.position.set(0, 0.0033 * value, 0.0029 * value)
    },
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
        // Turn by the change of the surface tangent, accounting for the
        // resting slope on each side of the nose.
        const tangent = (-s * 0.0062) / 0.014
        const turned = tangent - (0.009 * dx) / (0.014 * 0.014)
        bone.rotation.set(
          -Math.atan(68 * dy),
          Math.atan(tangent) - Math.atan(turned),
          0,
        )
        bone.updateMatrixWorld(true)
      }
    },
  }
}

// A faster descent than reopening. Stagger the two athletes and suppress
// idle blinks during play. The phase depends on simulation ticks, not FPS.
export function blinkAt(
  tick: number,
  side: Side,
  phase: Phase,
  pointTick: number,
) {
  if (phase === 'rally') return 0
  const period = side === 0 ? 1177 : 1351
  const idle = (tick + period - (side === 0 ? 592 : 881)) % period
  const sincePoint = tick - pointTick
  const step =
    phase === 'point' && sincePoint >= 0 && sincePoint < 240
      ? sincePoint - (side === 0 ? 31 : 53)
      : idle
  return (
    MathUtils.smoothstep(step, 0, 16) * (1 - MathUtils.smoothstep(step, 21, 44))
  )
}
