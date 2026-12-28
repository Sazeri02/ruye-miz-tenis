import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'

// Design dimensions in metres. Two stair treads per existing seat row.
export const rise = 0.1825
export const tread = 0.44

// The two spaced faces retain the thickness of the glass. Omit the
// perimeter returns where the frame holds each pane.
export function glazing() {
  const pane = new BoxGeometry()
  const normals = pane.getAttribute('normal')
  pane.clearGroups()
  pane.setIndex(Array.from(pane.getIndex()!.array).filter((i) => normals.getZ(i) !== 0))
  return pane
}

type Corner = [x: number, y: number, z: number, light: number]

// Local origin at the top front edge. +Z faces the court. The same folded
// profile makes a recessed guide lens or a full tread with exposed cheeks.
// Rears and undersides face the interior of the bank.
export function terraceSection(shape: 'terrace' | 'nosing') {
  const position: number[] = []
  const color: number[] = []
  const indices: number[] = []
  function face(a: Corner, b: Corner, c: Corner, d: Corner) {
    const i = position.length / 3
    for (const [x, y, z, light] of [a, b, c, d]) {
      position.push(x, y, z)
      color.push(light, light, light)
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  // Keep the front edge bright, falling into the occluded crease at the
  // foot of the next riser. Separate normals keep the folds sharp.
  face([-0.5, -1, 0, 0.36], [0.5, -1, 0, 0.36], [0.5, 0, 0, 0.84], [-0.5, 0, 0, 0.84])
  face([-0.5, 0, 0, 1.24], [0.5, 0, 0, 1.24], [0.5, 0, -1, 0.45], [-0.5, 0, -1, 0.45])
  if (shape === 'terrace') {
    face([-0.5, -1, -1, 0.33], [-0.5, -1, 0, 0.41], [-0.5, 0, 0, 0.75], [-0.5, 0, -1, 0.51])
    face([0.5, -1, 0, 0.41], [0.5, -1, -1, 0.33], [0.5, 0, -1, 0.51], [0.5, 0, 0, 0.75])
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(position, 3))
  if (shape === 'terrace') mesh.setAttribute('color', new Float32BufferAttribute(color, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}

// A bent steel grab occupies the seat end of each row. The feet finish
// just inside adjacent treads. The 38 mm section turns through bevels
// without open joints or separate cap, upright and grip submissions.
export function grabRail() {
  const path = [
    [-0.006, -0.18],
    [0.924, -0.18],
    [0.972, -0.215],
    [rise + 0.9425, -tread - 0.145],
    [rise + 0.9195, -tread - 0.18],
    [rise - 0.006, -tread - 0.18],
  ] as const
  const position: number[] = []
  const normal: number[] = []
  const indices: number[] = []
  // Angles run from straight up to straight down in [0, pi]. Using -Z
  // as the direction of travel keeps the last bend off the atan2 seam.
  const direction = (j: number) =>
    Math.atan2(path[j - 1][1] - path[j][1], path[j][0] - path[j - 1][0])
  for (let i = 0; i < path.length; i++) {
    const [y, z] = path[i]
    const entry = direction(Math.max(1, i))
    const exit = direction(Math.min(path.length - 1, i + 1))
    const angle = (entry + exit) / 2
    // Bisect each turn and lengthen the miter to maintain grip thickness.
    const sy = Math.sin(angle)
    const sz = Math.cos(angle)
    for (let j = 0; j < 4; j++) {
      const dx = j < 2 ? 1 : -1
      const side = j === 1 || j === 2 ? 1 : -1
      const offset = (side * 0.019) / Math.cos((exit - entry) / 2)
      position.push(dx * 0.019, y + sy * offset, z + sz * offset)
      normal.push(dx * Math.SQRT1_2, side * sy * Math.SQRT1_2, side * sz * Math.SQRT1_2)
      if (i) {
        const a = 4 * i + j
        const b = 4 * i + ((j + 1) % 4)
        indices.push(a - 4, a, b, a - 4, b, b - 4)
      }
    }
  }
  const rail = new BufferGeometry()
  rail.setAttribute('position', new Float32BufferAttribute(position, 3))
  rail.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  rail.setIndex(indices)
  return rail
}
