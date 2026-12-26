import { BufferGeometry, Float32BufferAttribute } from 'three'

// Each segment overlaps the pivot to cover a bent joint.
export const overlap = 1.34

// Local +Z points from the wrist towards the tip. Reuse this closed
// cross-section for each independently scaled part of the official's hand.
export function digit() {
  const xyz = [0, 0, -0.5],
    idx: number[] = []
  for (const [z, w, h] of [
    [-0.361, 0.421, 0.456],
    [0.076, 0.514, 0.511],
    [0.365, 0.442, 0.391],
  ] as const) {
    const first = xyz.length / 3
    for (let i = 0; i < 8; i++) {
      const t = ((i + 0.5) * Math.PI) / 4
      const a = first + i,
        b = first + ((i + 1) % 8)
      xyz.push(w * Math.cos(t), h * Math.sin(t), z)
      if (first === 1) idx.push(0, b, a)
      else idx.push(a - 8, b - 8, a, b - 8, b, a)
      if (first === 17) idx.push(a, b, 25)
    }
  }
  xyz.push(0, 0, 0.5)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}
