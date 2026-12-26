import { BufferGeometry, Float32BufferAttribute } from 'three'

// Cross-section of a single injection-moulded bucket seat, in metres.
// Each station holds height, depth, half-width and local light retention.
export function bucketSeat() {
  const stations = [
    [0.436, 0.207, 0.203, 1.16],
    [0.448, -0.178, 0.227, 0.54],
    [0.887, -0.249, 0.189, 1.3],
    [0.883, -0.299, 0.189, 0.92],
    [0.364, -0.244, 0.222, 0.31],
    [0.372, 0.183, 0.2, 0.66],
  ] as const
  const xyz: number[] = [],
    rgb: number[] = [],
    triangles: number[] = []
  for (const [y, z, w, d] of stations) {
    xyz.push(-w, y, z, w, y, z)
    rgb.push(d, d, d, d, d, d)
  }
  for (let i = 0; i < 12; i += 2) {
    const j = (i + 2) % 12
    triangles.push(i, i + 1, j + 1, i, j + 1, j)
  }
  for (const [a, b, c] of [
    [0, 1, 4],
    [0, 4, 5],
    [1, 2, 4],
    [2, 3, 4],
  ]) {
    triangles.push(a * 2, c * 2, b * 2, a * 2 + 1, b * 2 + 1, c * 2 + 1)
  }
  // The tapered mounting post penetrates both solid ends. Its buried caps
  // would be invisible in every shot. Keep only its four outside walls.
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    xyz.push(x * 0.077, -0.004, z * 0.072 - 0.09, x * 0.049, 0.379, z * 0.064 - 0.09)
    rgb.push(0.25, 0.25, 0.25, 0.57, 0.57, 0.57)
  }
  for (let i = 12; i < 20; i += 2) {
    const j = i === 18 ? 12 : i + 2
    triangles.push(i, i + 1, j + 1, i, j + 1, j)
  }
  const source = new BufferGeometry()
  source.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  source.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  source.setIndex(triangles)
  const shape = source.toNonIndexed()
  shape.computeVertexNormals()
  return shape
}
