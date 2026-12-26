import { MathUtils, Quaternion, Vector3, Vector4 } from 'three'
import { TABLE, type PlayerState } from '../contracts'

// Ellipses on the table use a centre, major radius and opacity. The first
// axis is the projected face normal divided by the compressed radius.
// The second is perpendicular and scaled by the inverse major radius.
export function bladeContacts() {
  const patches = [new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 0)]
  const axes = [new Vector4(), new Vector4()]
  const orientation = new Quaternion()
  const normal = new Vector3()
  function sample({ paddle, rotation }: PlayerState, side: number, mapped: boolean) {
    const patch = patches[side]
    patch.set(0, 0, 0, 0)
    if (!paddle || !rotation) return
    const gap = paddle.y - TABLE.height
    if (gap <= 0 || gap >= 0.4) return
    const radius = 0.105 + gap * 0.52
    if (Math.abs(paddle.x) > TABLE.width / 2 + radius || Math.abs(paddle.z) > TABLE.length / 2 + radius) return
    normal.set(0, 0, 1).applyQuaternion(orientation.copy(rotation).normalize())
    const facing = Math.abs(normal.y)
    const minor = radius - 0.085 * (1 - facing)
    const projected = Math.hypot(normal.x, normal.z)
    const x = projected > 1e-5 ? normal.x / projected : 1
    const z = projected > 1e-5 ? normal.z / projected : 0
    axes[side].set(x / minor, z / minor, -z / radius, x / radius)
    // A vertical blade catches less of the broad bank. Avoid double
    // counting the direct component on shadow-mapped courts.
    const strength = (mapped ? 0.27 : 0.56) * (0.35 + 0.65 * facing)
    const fade = MathUtils.smoothstep(gap, 0, 0.012) * (1 - MathUtils.smoothstep(gap, 0.23, 0.4))
    patch.set(paddle.x, paddle.z, radius, strength * fade / (1 + 7 * gap + 62 * gap * gap))
  }
  return { patches, axes, sample }
}
