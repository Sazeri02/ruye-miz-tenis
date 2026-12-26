import { BufferGeometry, Float32BufferAttribute } from 'three'

// Straight tensioned cable, two cloth returns and a lower folded hem.
// Profile samples are millimetres relative to the middle of the tape.
// Only length is scaled when installing between the two sleeves.
export function binding() {
  const side = [
    [-7.5, 1.06, 0.73],
    [-7.2, 1.23, 0.96],
    [-6.5, 1.23, 0.99],
    [-6.15, 1.05, 0.73],
    [-5.9, 1.13, 0.96],
    [4.01, 1.13, 0.98],
    [4.53, 1.02, 0.78],
    [4.94, 1.34, 0.96],
    [5.91, 1.59, 1],
    [6.71, 1.38, 1],
    [7.28, 0.8, 1],
  ]
  const outline = [
    ...side,
    [7.5, 0, 1],
    ...side
      .slice()
      .reverse()
      .map(([y, z, tone]) => [y, -z, tone]),
  ]
  const points: number[] = [],
    shades: number[] = [],
    idx: number[] = []
  const n = outline.length
  for (let i = 0; i < n; i++) {
    const [y, z, tone] = outline[i]!
    for (const x of [-0.5, 0.5]) {
      points.push(x, y * 0.001, z * 0.001)
      shades.push(tone, tone, tone)
    }
    const a = i * 2,
      b = ((i + 1) % n) * 2
    idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  // Cap the section separately so its normals never tilt the long seam.
  for (const sign of [-1, 1]) {
    const centre = points.length / 3
    points.push(sign * 0.5, 0, 0)
    shades.push(0.8, 0.8, 0.8)
    for (let i = 0; i < n; i++) {
      const [y, z, tone] = outline[i]!
      points.push(sign * 0.5, y * 0.001, z * 0.001)
      shades.push(tone, tone, tone)
      const a = centre + i + 1,
        b = centre + 1 + ((i + 1) % n)
      if (sign > 0) idx.push(centre, b, a)
      else idx.push(centre, a, b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(shades, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}
