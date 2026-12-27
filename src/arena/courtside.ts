import { BufferGeometry, Color, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three'

// Axial section of a broadcast lens, from the camera body to the recessed
// front element. The mounting end is inside the camera. Each collar shares
// its edge with the next instead of stacking capped cylinders.
export function cameraLens() {
  const housing = 0x1c2635,
    knurl = 0x394555,
    shade = 0x0c121d
  const profile = [
    [0.094, -0.025, housing],
    [0.094, 0.037, housing],
    [0.108, 0.041, knurl],
    [0.108, 0.095, knurl],
    [0.096, 0.101, shade],
    [0.096, 0.142, housing],
    [0.109, 0.147, knurl],
    [0.109, 0.202, knurl],
    [0.106, 0.203, 0x418397],
    [0.106, 0.218, 0x418397],
    [0.126, 0.298, housing],
    [0.126, 0.309, knurl],
    [0.115, 0.309, knurl],
    [0.097, 0.253, shade],
    [0.081, 0.253, shade],
    [0.076, 0.25, 0x2b5770],
    [0.047, 0.254, 0x13364f],
    [0, 0.258, 0x050e1b],
  ] as const
  const lens = new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), 12)
  const colors: number[] = []
  const tint = new Color()
  // At radius zero the last quad of each meridian is a triangle. Drop its
  // collapsed half and use a common axial normal at all copies of the pole.
  const indices: number[] = []
  const source = lens.index!
  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i)
    if (a % profile.length !== profile.length - 1)
      indices.push(a, source.getX(i + 1), source.getX(i + 2))
  }
  lens.setIndex(indices)
  for (let i = 0; i < lens.attributes.position.count; i++) {
    const row = i % profile.length
    tint.setHex(profile[row]![2]).toArray(colors, 3 * i)
    if (row === profile.length - 1) lens.attributes.normal.setXYZ(i, 0, 1, 0)
  }
  lens.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return lens
}

// A formed sheet with a recessed face. Each section is a rectangular loop
// ordered from rear to front. Split the normals at each bend so the rail
// catches the key light independently of the matte inset.
type Rim = [
  halfWidth: number,
  bottom: number,
  top: number,
  depth: number,
  lowerTint: number,
  upperTint?: number,
]

function panel(rims: Rim[]) {
  const xyz: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const tint = new Color()
  function quad(...corners: number[]) {
    const start = xyz.length / 3
    for (const corner of corners) {
      const [w, low, high, z, base, top = base] = rims[corner >> 2]!
      const i = corner % 4
      xyz.push(i === 0 || i === 3 ? -w : w, i < 2 ? low : high, z)
      tint.setHex(i < 2 ? base : top).toArray(colors, colors.length)
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  quad(3, 2, 1, 0)
  for (let row = 1; row < rims.length; row++) {
    const base = 4 * (row - 1)
    for (let edge = 0; edge < 4; edge++) {
      const a = base + edge,
        b = base + ((edge + 1) % 4)
      quad(a, b, b + 4, a + 4)
    }
  }
  const last = (rims.length - 1) * 4
  quad(last, last + 1, last + 2, last + 3)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Width and height follow each bay. Depth stays in metres so all 22
// channel backs at +1 mm seat 0.5 mm inside the inset on both pitches.
export function barrier() {
  return panel([
    [0.5, 0, 1, -0.113, 0x0f131c, 0x232b36],
    [0.5, 0, 1, -0.011, 0x10151f, 0x3d4956],
    [0.495, 0.022, 0.984, 0.013, 0x1e2934, 0x596575],
    [0.488, 0.089, 0.954, 0.013, 0x222f3e, 0x344251],
    [0.482, 0.103, 0.941, 0.0015, 0x090d13, 0x11141b],
    [0.478, 0.113, 0.931, 0.0015, 0x151c24, 0x293442],
  ])
}

// The front of the scoring cabinet is inset between two folded corner
// returns. The socket at 652 mm carries the lower badge and upper display.
export function cabinet() {
  return panel([
    [0.449, 0, 1.038, 0.58, 0x101825, 0x1c2937],
    [0.449, 0, 1.038, 0.644, 0x152134, 0x30445b],
    [0.434, 0.017, 1.021, 0.663, 0x324359, 0x55647a],
    [0.417, 0.115, 1.013, 0.663, 0x213043, 0x2a3d56],
    [0.407, 0.125, 1.003, 0.652, 0x101621, 0x121b2c],
    [0.398, 0.134, 0.994, 0.652, 0x1d2f44, 0x354c65],
  ])
}

// One six-sided diffuser. The open back sits inside the opaque display.
// Keep the emitting face flat: a sloping ridge disappears behind the
// backing at grazing subpixel samples. Taper the ends to separate digits.
export function scoreLens() {
  const outline = [
    [-0.5, 0],
    [-0.39, -0.5],
    [0.39, -0.5],
    [0.5, 0],
    [0.39, 0.5],
    [-0.39, 0.5],
  ] as const
  const xyz: number[] = [],
    indices = [0, 1, 5, 1, 2, 5, 5, 2, 4, 2, 3, 4]
  for (const z of [0.5, -0.5])
    for (const [x, y] of outline) xyz.push(x, y, z)
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    indices.push(6 + i, 6 + j, j, 6 + i, j, i)
  }
  const lens = new BufferGeometry()
  lens.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  lens.setIndex(indices)
  lens.computeVertexNormals()
  return lens
}

// A 38 mm folded towel. The open hems fold back on themselves on one
// side of the stack. The outside stations compress at the selvedge.
export function foldedTowel() {
  // Height, depth, diffuse light retained in the folds.
  const fold = [
    [-0.019, -0.09, 0.53],
    [-0.019, 0.09, 0.63],
    [-0.012, 0.102, 0.84],
    [0.011, 0.102, 1],
    [0.019, 0.09, 1],
    [0.019, -0.09, 0.98],
    [0.011, -0.101, 0.91],
    [0, -0.086, 0.29],
    [-0.009, -0.101, 0.82],
  ] as const
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = []
  const stations = [-0.164, -0.146, 0.14, 0.164]
  const n = fold.length
  for (const [i, x] of stations.entries()) {
    const edge = i === 0 || i === stations.length - 1
    for (const [y, z, light] of fold) {
      xyz.push(x, y * (edge ? 0.78 : 1), z * (edge ? 0.95 : 1) + (i === 1 ? 0.004 : 0))
      const dye = light * (edge ? 0.62 : 1)
      rgb.push(dye, dye, dye)
    }
    if (i === 0) continue
    for (let j = 0; j < n; j++) {
      const a = (i - 1) * n + j,
        b = (i - 1) * n + ((j + 1) % n)
      indices.push(a, a + n, b, b, a + n, b + n)
    }
  }
  for (const side of [-1, 1]) {
    const start = side === -1 ? 0 : (stations.length - 1) * n
    const centre = xyz.length / 3
    xyz.push(side * 0.164, 0, 0)
    rgb.push(0.81, 0.81, 0.81)
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n)
      if (side < 0) indices.push(centre, a, b)
      else indices.push(centre, b, a)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// A folded triangular brace between the back of each bay and the rubber
// foot. Both tube ends are buried. The heel closes at the aisle, the sole
// rests on the lower slab 12 mm below the playing floor.
export function barrierBrace() {
  const geometry = new BufferGeometry()
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([
      -0.036, -0.012, -0.43,  0.036, -0.012, -0.43,  0, 0.028, -0.43,
      -0.036, -0.012, -0.05,  0.036, -0.012, -0.05,  0, 0.028, -0.05,
      -0.016, -0.004, -0.411,  0.016, -0.004, -0.411,  0, -0.004, -0.377,
      -0.022, 0.58, -0.105,  0.022, 0.58, -0.105,  0, 0.58, -0.071,
      // Folded mounting flange, sunk into the rear panel.
      -0.047, 0.61, -0.106,  0.047, 0.61, -0.106,
      -0.047, 0.556, -0.143,  0.047, 0.556, -0.143,
      -0.047, 0.497, -0.106,  0.047, 0.497, -0.106,
    ], 3),
  )
  geometry.setIndex([
    0, 2, 1,  1, 2, 5,  1, 5, 4,  2, 0, 3,  2, 3, 5,
    6, 8, 11,  6, 11, 9,  8, 7, 10,  8, 10, 11,  7, 6, 9,  7, 9, 10,
    12, 13, 15,  12, 15, 14,  14, 15, 17,  14, 17, 16,  12, 14, 16,  13, 17, 15,
  ])
  const rgb: number[] = []
  const tint = new Color()
  for (const paint of [0x161c27, 0x48576a, 0x2c3b50]) {
    tint.setHex(paint)
    for (let i = 0; i < 6; i++) tint.toArray(rgb, rgb.length)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  const folded = geometry.toNonIndexed()
  folded.computeVertexNormals()
  return folded
}
