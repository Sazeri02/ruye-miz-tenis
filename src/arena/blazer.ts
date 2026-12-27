import { Color, Float32BufferAttribute } from 'three'
import { profile } from './crowd'
import { appendSeatedLegs } from './umpireChair'

// Seated umpire in local desk metres. The shirt insert, tie knot and
// notched lapels share the coat buffer and the same neutral cloth finish.
export function blazer() {
  const mesh = profile(
    [
      [0.91, 0.158, 0.118, 0.167],
      [1.06, 0.17, 0.124, 0.173],
      [1.24, 0.188, 0.141, 0.19],
      [1.344, 0.207, 0.142, 0.196],
      [1.409, 0.215, 0.123, 0.202],
      [1.443, 0.193, 0.098, 0.208],
      [1.466, 0.092, 0.076, 0.214],
      [1.47, 0.057, 0.058, 0.214],
    ],
    18,
  )
  const xyz = Array.from(mesh.attributes.position.array)
  const indices = Array.from(mesh.index!.array)
  const colors: number[] = []
  const dye = new Color()
  for (let i = 0; i < xyz.length; i += 3) {
    const roll = Math.min(1, Math.max(0, (xyz[i + 1]! - 1.04) * 2.35))
    dye.setHex(0x263550).multiplyScalar(0.58 + 0.42 * roll)
    colors.push(...dye.toArray())
  }
  // Bottom to top. The y, left, right and front depth of each station
  // follow the chest profile as the shirt turns back into the collar.
  type Row = [number, number, number, number]
  function panel(tint: number, rows: Row[], sign = 1, bend = 1.67) {
    const base = xyz.length / 3
    for (const [height, left, right, z] of rows) {
      const n = xyz.length / 3
      for (const offset of [left, right]) {
        const x = offset * sign
        xyz.push(x, height, z - bend * x * x)
        colors.push(...dye.setHex(tint).toArray())
      }
      if (n === base) continue
      if (sign > 0) indices.push(n - 2, n - 1, n, n - 1, n + 1, n)
      else indices.push(n - 1, n - 2, n, n + 1, n - 1, n)
    }
  }
  panel(0xe2e5e1, [
    [1.229, -0.004, 0.004, 0.336],
    [1.265, -0.016, 0.016, 0.341],
    [1.35, -0.043, 0.043, 0.342],
    [1.41, -0.056, 0.056, 0.34],
    [1.456, -0.052, 0.052, 0.319],
    [1.473, -0.045, 0.045, 0.299],
  ])
  panel(0x198798, [
    [1.214, -0.001, 0.001, 0.335],
    [1.26, -0.016, 0.016, 0.344],
    [1.314, -0.019, 0.019, 0.349],
    [1.364, -0.015, 0.015, 0.35],
    [1.412, -0.011, 0.011, 0.346],
  ])
  for (const s of [-1, 1]) {
    panel(
      s < 0 ? 0x287984 : 0x3694a4,
      [
        [1.404, 0, 0.011, 0.348],
        [1.436, 0, 0.022, 0.347],
        [1.457, 0, 0.018, 0.337],
      ],
      s,
    )
    panel(
      0xc3d1dd,
      [
        [1.393, 0.036, 0.037, 0.353],
        [1.436, 0.019, 0.056, 0.35],
        [1.457, 0.011, 0.052, 0.339],
        [1.476, 0.043, 0.054, 0.301],
      ],
      s,
    )
    panel(
      0x3c4e6b,
      [
        [1.212, 0, 0.003, 0.337],
        [1.28, 0.017, 0.049, 0.349],
        [1.361, 0.041, 0.12, 0.355],
        [1.398, 0.056, 0.099, 0.344],
        [1.412, 0.062, 0.078, 0.337],
      ],
      s,
    )
    panel(
      0x324566,
      [
        [1.383, 0.053, 0.055, 0.35],
        [1.41, 0.055, 0.113, 0.336],
        [1.462, 0.053, 0.074, 0.303],
        [1.477, 0.047, 0.059, 0.272],
      ],
      s,
    )
  }
  // The breast pocket turns away more sharply than the lapels. Follow
  // that curve with a bound badge, carrying the three bars of the boards.
  function patch(color: number, rows: Row[]) {
    panel(
      color,
      rows.map(([y, l, r, z]) => [y, l, (l + r) / 2, z]),
      1,
      2.8,
    )
    panel(
      color,
      rows.map(([y, l, r, z]) => [y, (l + r) / 2, r, z]),
      1,
      2.8,
    )
  }
  patch(0x52657f, [
    [1.274, 0.084, 0.158, 0.346],
    [1.281, 0.084, 0.158, 0.347],
  ])
  patch(0xb5af90, [
    [1.191, 0.113, 0.118, 0.332],
    [1.208, 0.088, 0.143, 0.336],
    [1.227, 0.081, 0.15, 0.341],
    [1.265, 0.081, 0.15, 0.347],
  ])
  patch(0x174760, [
    [1.196, 0.114, 0.117, 0.336],
    [1.211, 0.092, 0.14, 0.34],
    [1.228, 0.086, 0.145, 0.344],
    [1.26, 0.086, 0.145, 0.35],
  ])
  for (const i of [-1, 0, 1]) {
    const x = 0.115 + i * 0.012
    panel(
      i ? 0xbfd9de : 0x46bdc4,
      [
        [1.223, x - 0.011, x - 0.003, 0.347],
        [1.249, x + 0.003, x + 0.011, 0.352],
      ],
      1,
      2.8,
    )
  }
  appendSeatedLegs(xyz, colors, indices)
  mesh.setIndex(indices)
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(colors, 3))
  mesh.deleteAttribute('normal')
  mesh.computeVertexNormals()
  return mesh
}
