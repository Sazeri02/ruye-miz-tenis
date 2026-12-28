import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

// Cross-section of a single injection-moulded bucket seat, in metres.
// Each station holds height, depth, half-width and local light retention.
export function bucketSeat() {
  const stations = [
    [0.434, 0.223, 0.201, 1.12],
    [0.448, -0.178, 0.227, 0.43],
    [0.84, -0.232, 0.209, 1.06],
    [0.887, -0.281, 0.158, 1.38],
    [0.364, -0.247, 0.219, 0.29],
    [0.379, 0.188, 0.187, 0.54],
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
  const stripVertices = triangles.length
  for (const [a, b, c] of [
    [0, 1, 4],
    [0, 4, 5],
    [1, 2, 4],
    [2, 3, 4],
  ]) {
    triangles.push(a * 2, b * 2, c * 2, a * 2 + 1, c * 2 + 1, b * 2 + 1)
  }
  // The tapered mounting post penetrates both solid ends. Its buried caps
  // would be invisible. Use a triangular folded-steel post with a broad rear face.
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [0, 1],
  ]) {
    xyz.push(x * 0.077, -0.004, z * 0.072 - 0.09, x * 0.049, 0.379, z * 0.064 - 0.09)
    rgb.push(0.25, 0.25, 0.25, 0.57, 0.57, 0.57)
  }
  for (let i = 12; i < 18; i += 2) {
    const j = i === 16 ? 12 : i + 2
    triangles.push(i, i + 1, j + 1, i, j + 1, j)
  }
  const source = new BufferGeometry()
  source.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  source.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  source.setIndex(triangles)
  const shape = source.toNonIndexed()
  shape.computeVertexNormals()
  // Roll the shoulders into the narrowed crest. Give the broad front
  // surfaces a shallow transverse cup while keeping a hard side seam.
  const p = shape.getAttribute('position')
  const n = shape.getAttribute('normal')
  const normal = new Vector3()
  for (let i = 0; i < stripVertices; i++) {
    normal.fromBufferAttribute(n, i)
    const x = p.getX(i)
    const y = p.getY(i)
    if (y > 0.8 && normal.z > 0) {
      normal.set(-x, y > 0.86 ? 1.06 : 0.29, 1)
    } else if (normal.y > 0.9) {
      normal.set(-x * 0.65, 1, p.getZ(i) > 0 ? 0.29 : -0.04)
    } else continue
    normal.normalize()
    n.setXYZ(i, normal.x, normal.y, normal.z)
  }
  return shape
}
