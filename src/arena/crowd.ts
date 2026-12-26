import type { Arm } from './applause'
import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import type { Parts, Point } from './batches'
import { boundaries } from './court'
import { forEachSeat } from './stands'

// Elliptical cross sections, from lower to upper. Fourth coordinate shifts
// each ring in depth to give the face a brow, jaw and chin.
export function profile(rings: [number, number, number, number][], steps = 7) {
  const positions: number[] = [],
    indices: number[] = []
  rings.forEach(([y, rx, rz, z], row) => {
    for (let i = 0; i < steps; i++) {
      const angle = (i * Math.PI * 2) / steps
      positions.push(rx * Math.sin(angle), y, z + rz * Math.cos(angle))
      if (!row) continue
      const a = (row - 1) * steps + i,
        b = (row - 1) * steps + ((i + 1) % steps)
      indices.push(a, b, a + steps, b, b + steps, a + steps)
    }
  })
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function head() {
  // Spend the twelve available samples per ring on the central face.
  // The back of the skull lies under the hair. A varying ring offset lets
  // the jaw recede without deforming the nose ridge.
  const mesh = profile(
    [
      [-0.5, 0.176, 0.174, 0.214],
      [-0.376, 0.326, 0.361, 0.123],
      [-0.286, 0.391, 0.424, 0.07],
      [-0.137, 0.451, 0.46, 0.058],
      [-0.022, 0.49, 0.456, 0.029],
      [0.044, 0.491, 0.468, 0.023],
      [0.139, 0.492, 0.499, 0.011],
      [0.365, 0.371, 0.377, -0.008],
    ],
    12,
  )
  const position = mesh.getAttribute('position')
  const colors = new Float32Array(position.count * 3).fill(1)
  const rings = position.clone()
  for (let i = 0; i < position.count; i++) {
    const column = i % 12
    const row = Math.floor(i / 12)
    const u = Math.min(column, 12 - column)
    // Move two columns inward around each eye and broaden the temples.
    const a = (column > 6 ? -1 : 1) * [0, 0.246, 0.532, 0.998, 1.626, 2.408, Math.PI][u]!
    const centre = i - column
    const rx = rings.getX(centre + 3)
    const min = rings.getZ(centre + 6)
    const max = rings.getZ(centre)
    const z = (min + max + (max - min) * Math.cos(a)) * 0.5
    let relief = 0,
      tone = 1
    if (row === 3 && u === 0) relief = 0.067
    if (row === 4 && u === 0) relief = 0.06
    if (row === 4 && u === 2) {
      relief = -0.009
      tone = 0.325
    }
    if (row === 5 && u === 2) {
      relief = 0.01
      tone = 0.48
    }
    if (row === 2 && u <= 1) {
      tone = 0.805
      relief = 0.014
    }
    if (row === 1 && u <= 1) relief = 0.008
    if (row === 0) tone = 0.74
    position.setXYZ(i, rx * Math.sin(a), position.getY(i), z + relief)
    colors.set([tone, row === 2 && u <= 1 ? tone * 0.849 : tone, tone], i * 3)
  }
  mesh.setAttribute('color', new Float32BufferAttribute(colors, 3))
  mesh.computeVertexNormals()
  return mesh
}
export function trouserLeg() {
  return profile(
    [
      [0.004, 0.056, 0.107, 0.365],
      [0.09, 0.056, 0.125, 0.365],
      [0.099, 0.052, 0.06, 0.312],
      [0.411, 0.068, 0.074, 0.319],
      [0.428, 0.08, 0.224, 0.166],
      [0.526, 0.075, 0.231, 0.156],
      [0.551, 0.061, 0.191, 0.125],
    ],
    5,
  )
}
export function shirt() {
  return profile([
    [-0.5, 0.4, 0.39, 0],
    [-0.25, 0.395, 0.42, 0],
    [0.26, 0.5, 0.5, 0.016],
    [0.414, 0.46, 0.418, 0],
    [0.5, 0.15, 0.24, 0],
  ])
}
export function hair() {
  return profile([
    [-0.39, 0.35, 0.238, -0.24],
    [0.07, 0.51, 0.53, 0],
    [0.41, 0.42, 0.45, 0.02],
    [0.535, 0.01, 0.01, 0],
  ])
}

const skin = [0x734b39, 0x915c45, 0xbc8261, 0xb17856, 0xd89a74, 0xcf997c, 0xa67256]
const hairColours = [0x17161a, 0x211c20, 0x382526, 0x242128, 0x5c4335, 0x8b7c68, 0x67402e]
const clothes = [
  0x244259, 0x232837, 0x2e2b35, 0x413647, 0x28374b, 0x674050, 0x6a717e, 0x882e44, 0x31616a, 0x34425d,
  0x68604b, 0x28323f,
]

// Seeded independently of match logic. Stable even when events rewind or
// the host resizes. No per-frame or gameplay random draws.
export function makeCrowd(p: Parts, compact: boolean) {
  const arms: Arm[] = []
  const locks = new Map<number, number>()
  let seed = 911
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const tint = new Color()
  const house = new Color(0.46, 0.66, 1)
  function pick(palette: number[], row: number) {
    // The upper banks sit under the gallery canopy.
    return tint
      .setHex(palette[Math.floor(random() * palette.length)]!)
      .multiply(house)
      .multiplyScalar(0.57 - row * 0.066)
      .getHex()
  }
  boundaries(p, (span, side) => {
    forEachSeat(span, side, ([x, y, z], row) => {
      if (random() > 0.84) return
      const face = pick(skin, row),
        cut = pick(hairColours, row),
        tee = pick(clothes, row)
      const pants = random() < 0.62 ? 0x202531 : 0x31333d
      const detailed = !compact && row < 3
      const height = 0.49 + random() * 0.082
      const width = 0.314 + random() * 0.092
      const lean = random() * 0.32 - 0.054
      const yaw = Math.atan2(-x, (side % 2 ? 4.2 : 7.7) - z) + 0.3 * (random() - 0.5)
      const shoulder = y + 0.46 + height
      const tilt = Math.min(0.34, 0.029 * (row + 1) + 0.13 * random())
      const chinX = x + 0.044 * Math.sin(yaw),
        chinZ = z + lean * 0.46
      const long = random() < 0.27
      const together = random() < 0.34
      const crest = shoulder + 0.142
      // At broadcast size rear faces occupy only a few pixels. Use a
      // continuous shoulder profile, bent lower-body mesh and overlapping
      // closed head volumes there. Preserve the deterministic seating map.
      if (!detailed) {
        p.solid(
          'jacket',
          'fabric',
          tee,
          [x, y + 0.456 + height / 2, z - 0.02 + lean * 0.228],
          [width + 0.094, height + 0.086, 0.31],
          [lean, yaw * 0.34, 0],
        )
        p.solid(
          'oval',
          'fabric',
          face,
          [chinX, crest - 0.018, chinZ + 0.014],
          [0.182, 0.259, 0.212],
          [tilt, yaw, 0],
          'gallery-heads',
        )
        p.solid(
          'oval',
          'fabric',
          cut,
          [chinX, crest + 0.058, chinZ - 0.032],
          [0.209, long ? 0.243 : 0.201, 0.225],
          [tilt - 0.31, yaw, 0],
        )
        for (const s of [-1, 1]) {
          p.span(
            'fabric',
            together ? tee : face,
            [x + s * width * 0.49, shoulder - 0.274, z + 0.08],
            [x + s * 0.043, together ? shoulder - 0.165 : y + 0.57, z + 0.21],
            0.077,
            0.084,
            'wire',
          )
        }
        p.solid('lap', 'fabric', pants, [x, y, z], [1, 1, 1])
        return
      }
      p.solid(
        'shirt',
        'fabric',
        tee,
        [x, y + 0.46 + height / 2, z - 0.04 + lean * 0.23],
        [width, height, 0.25],
        [lean, yaw * 0.3, 0],
      )
      const headIndex = p.solid(
        'head',
        'face',
        face,
        [chinX, crest, chinZ],
        [0.163 + 0.014 * Math.sin(x * z * 4.71), 0.226 + 0.009 * Math.cos(x * z * 2.85), 0.197],
        [tilt, yaw, 0],
        'crowd-heads',
      )
      p.solid(
        'hair',
        'fabric',
        cut,
        [chinX, crest + 0.032, chinZ - 0.012],
        [
          0.192 + 0.008 * Math.sin(x * z * 4.71),
          long ? 0.236 : 0.201 + 0.022 * Math.cos(headIndex * 4.3),
          0.228,
        ],
        [tilt - 0.224, yaw, 0.079 * Math.sin(headIndex)],
      )
      p.solid(
        'limb',
        'fabric',
        face,
        [chinX, shoulder + 0.027, chinZ - 0.026],
        [0.096, 0.135, 0.099],
        [lean, 0, 0],
      )
      if (long)
        locks.set(
          headIndex,
          p.solid(
            'oval',
            'fabric',
            cut,
            [chinX, crest - 0.068, chinZ - 0.097],
            [0.195, 0.285, 0.128],
            [lean, 0, 0],
          ),
        )
      for (const s of [-1, 1]) {
        const shift = Math.sin(headIndex * 5.11)
        const folded = !together && headIndex % 4 === 1
        const elbow: Point = [
          x + s * width * 0.566,
          shoulder - 0.302 + shift * 0.027,
          z + lean * 0.34 + 0.026,
        ]
        const wrist: Point = together
          ? [x + s * 0.033, shoulder - 0.163 + shift * 0.056, z + 0.251]
          : folded
            ? [x - s * 0.109, shoulder - 0.213 + s * 0.047, z + 0.19]
            : [
                x + s * (0.109 + shift * 0.058),
                y + 0.558 + 0.035 * Math.cos(headIndex + s),
                z + 0.261 + shift * 0.038,
              ]
        p.span(
          'fabric',
          tee,
          [x + s * width * 0.374, shoulder - 0.042, chinZ - 0.03],
          elbow,
          0.127,
          0.143,
          'limb',
        )
        p.solid('oval', 'fabric', tee, elbow, [0.117, 0.115, 0.129])
        const forearm = p.span(
          'fabric',
          together || folded ? tee : face,
          elbow,
          wrist,
          0.084,
          0.081,
          'limb',
        )
        const palm = p.solid('oval', 'fabric', face, wrist, [0.078, 0.081, 0.134])
        if (together) arms.push({ forearm, palm, actor: headIndex, side, sign: s })
        p.solid('leg', 'fabric', pants, [x + s * 0.113, y, z], [1, 1, 1], [0, s * 0.067, 0])
      }
    })
  })
  return { locks, arms }
}
