import { BufferGeometry, Float32BufferAttribute } from 'three'

// Two helical flanks with their roots buried in the 8 mm adjuster core.
// Duplicate the crest to keep a hard specular line between the flanks.
export function screwThread() {
  const xyz: number[] = [],
    indices: number[] = []
  const turns = 14,
    samples = 10,
    pitch = 0.0016
  for (let i = 0; i <= turns * samples; i++) {
    const theta = (i * 2 * Math.PI) / samples
    const y = (i / samples - turns / 2) * pitch
    for (const [r, d] of [
      [0.00376, -0.00061],
      [0.00463, 0],
      [0.00463, 0],
      [0.00376, 0.00061],
    ]) {
      xyz.push(Math.sin(theta) * r, y + d, Math.cos(theta) * r)
    }
    if (i > 0) {
      for (const j of [0, 2]) {
        const a = (i - 1) * 4 + j
        indices.push(a, a + 4, a + 1, a + 4, a + 5, a + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
