import { faceDetails } from './features'
import type { Venue } from './venue'
import type { Arm } from './applause'
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
import type { Parts, Point } from './batches'
import { boundaries } from './court'
import { forEachSeat } from './stands'

// Elliptical cross sections, from lower to upper. Fourth coordinate shifts
// each ring in depth to give the face a brow, jaw and chin.
export function profile(rings: [number, number, number, number][], steps = 7, phase = 0) {
  const positions: number[] = [],
    indices: number[] = []
  rings.forEach(([y, rx, rz, z], row) => {
    for (let i = 0; i < steps; i++) {
      const angle = ((i + phase) * Math.PI * 2) / steps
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
      [0.139, 0.442, 0.464, 0.011],
      [0.35, 0.321, 0.341, -0.008],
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
      tone = 0.82
    }
    if (row === 5 && u === 2) {
      relief = 0.01
      tone = 0.875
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
  // The eye, nostril and lip stations need full resolution only at the
  // front of the face. Collapse the corresponding rows behind the ears
  // and discard the degenerate triangles before generating normals.
  const compact = new BufferGeometry()
  const xyz: number[] = [],
    rgb: number[] = [],
    triangles: number[] = []
  const remap: number[] = []
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / 12),
      column = i % 12
    if (column >= 4 && column <= 8 && (row === 2 || row === 4 || row === 5)) {
      remap.push(remap[i - 12]!)
    } else {
      remap.push(xyz.length / 3)
      xyz.push(position.getX(i), position.getY(i), position.getZ(i))
      rgb.push(colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!)
    }
  }
  const index = mesh.index!
  for (let i = 0; i < index.count; i += 3) {
    const a = remap[index.getX(i)]!,
      b = remap[index.getX(i + 1)]!,
      c = remap[index.getX(i + 2)]!
    if (a !== b && b !== c && a !== c) triangles.push(a, b, c)
  }
  compact.setIndex(triangles)
  compact.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  compact.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  return faceDetails(compact)
}
// Both pivots stay at ±0.5. The domes extend a little past them so the
// elbow remains joined even at the maximum applause angle.
export function roundedLimb() {
  return roundedProfile([-0.647, 0], [-0.407, 0.524, 0.53, 0], [0.408, 0.45, 0.44, 0], [0.65, 0])
}

function roundedProfile(
  base: [number, number],
  lower: [number, number, number, number],
  upper: [number, number, number, number],
  tip: [number, number],
) {
  const vertices = [0, ...base],
    indices: number[] = []
  for (const [y, rx, rz, z] of [lower, upper]) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4
      vertices.push(Math.sin(a) * rx, y, Math.cos(a) * rz + z)
    }
  }
  vertices.push(0, ...tip)
  for (let i = 0; i < 5; i++) {
    const u = 1 + i,
      v = 1 + ((i + 1) % 5)
    indices.push(0, v, u, u, v, u + 5, v, v + 5, u + 5, u + 5, v + 5, 11)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const knuckle = 0.33,
  halfGrip = 0.027

// Two enclosed ends avoid a hollow tube at the elbow or the hand.
// The palm broadens after the narrow wrist and turns towards the lap.
export function galleryArm() {
  const xyz: number[] = [],
    indices: number[] = [0, 2, 1]
  for (const [y, r, z] of [
    [-0.56, 0.58, 0],
    [0.23, 0.37, 0],
    [0.5, knuckle, 0],
  ] as const) {
    const first = xyz.length / 3
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3,
        j = first + i,
        k = first + ((i + 1) % 3)
      // The two inner knuckles share a flat contact edge in the +X
      // direction. Keep the outside of the hand rounded toward the wrist.
      if (first === 6) {
        if (i === 2) xyz.push(-0.42, 0.434, 0)
        else xyz.push(r, y, i === 0 ? 0.32 : -0.32)
      } else xyz.push(r * Math.sin(a), y, z + r * Math.cos(a))
      if (first > 0) indices.push(j - 3, k - 3, j, k - 3, k, j)
      if (first === 6) indices.push(j, k, 9)
    }
  }
  xyz.push(-0.061, 0.611, 0)
  const arm = new BufferGeometry()
  arm.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  arm.setIndex(indices)
  arm.computeVertexNormals()
  return arm
}
// Match the forearm joint to the exact centre of the jacket cuff.
const cuff = (s: number): Point => [s * 0.425, -0.026, 0.197]
export function galleryJacket() {
  const mesh = profile(
    [
      [-0.5, 0.355, 0.445, 0.049],
      [0.32, 0.411, 0.497, 0.017],
      [0.476, 0.185, 0.268, 0],
    ],
    6,
    0.5, // Put a broad panel across the chest instead of a forward ridge.
  )
  const pos = mesh.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    // The front hem gathers above the legs. The back stays on the seat.
    if (i < 6) pos.setY(i, -0.5 + 0.16 * Math.max(0, pos.getZ(i)))
    // Round the shoulders without increasing the mesh density.
    if (i >= 6 && i < 12) pos.setY(i, 0.394 - 0.275 * Math.abs(pos.getX(i)))
    if (i >= 12) pos.setY(i, 0.49 - 0.14 * Math.abs(pos.getX(i)))
  }
  // Keep both short sleeves in the garment batch. The inside point of
  // the shoulder triangle sits inside the torso.
  const xyz = Array.from(pos.array),
    indices = Array.from(mesh.index!.array)
  for (const sign of [-1, 1]) {
    const [x, y, z] = cuff(sign)
    const first = xyz.length / 3
    for (const [cx, cy, cz, rx, rz] of [
      [x, y, z, 0.183, 0.234],
      [0.321 * sign, 0.291, 0.032, 0.231, 0.31],
    ] as const) {
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3 + (sign * Math.PI) / 6
        xyz.push(
          cx + rx * Math.sin(a),
          cy - (cy < 0 ? 0.023 : 0.064) * sign * Math.sin(a),
          cz + rz * Math.cos(a),
        )
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = first + i,
        b = first + ((i + 1) % 3)
      indices.push(a, b, a + 3, b, b + 3, a + 3)
    }
    indices.push(first, first + 2, first + 1, first + 3, first + 4, first + 5)
  }
  mesh.setIndex(indices)
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.deleteAttribute('normal')
  mesh.computeVertexNormals()
  return mesh
}

// Sweep from the court surface towards the hip. Turning the section at
// the knee avoids folding a vertical cylinder back across itself.
export function trouserLeg() {
  const rings = [
    // Height, depth, horizontal radius, vertical and depth components of the forward radius.
    [0.003, 0.366, 0.061, 0, 0.137],
    [0.084, 0.349, 0.061, -0.033, 0.123],
    [0.126, 0.316, 0.055, 0, 0.065],
    [0.466, 0.316, 0.077, 0.065, 0.086],
    [0.489, 0.015, 0.092, 0.068, 0],
  ] as const
  const xyz: number[] = [],
    faces: number[] = []
  for (const [height, z, rx, ry, rz] of rings) {
    const first = xyz.length / 3
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI * 0.4 * i
      xyz.push(rx * Math.sin(angle), height + ry * Math.cos(angle), z + rz * Math.cos(angle))
      const j = first + i,
        k = first + ((i + 1) % 5)
      if (first) faces.push(j - 5, k - 5, j, k - 5, k, j)
    }
  }
  for (let j = 1; j < 4; j++) faces.push(0, j + 1, j, 20, 20 + j, 21 + j)
  const leg = new BufferGeometry()
  leg.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  leg.setIndex(faces)
  leg.computeVertexNormals()
  return leg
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
// The lower contour descends from the brow to the nape. The asymmetric
// parting has its own station above the brow and rejoins the crown.
export function hair() {
  const xyz: number[] = [],
    indices: number[] = []
  const contour = [
    [0.351, 0.019, 0.401],
    [0.521, -0.169, -0.015],
    [0.268, -0.376, -0.42],
    [-0.268, -0.376, -0.42],
    [-0.521, -0.169, -0.015],
    [-0.351, 0.032, 0.401],
  ] as const
  for (const [x, y, z] of contour) xyz.push(x, y, z)
  for (const [x, y, z] of contour) xyz.push(x * 0.902, 0.335 + 0.24 * y + 0.033 * x, z * 1.037 - 0.012)
  xyz.push(0.063, 0.448, -0.021, -0.046, 0.003, 0.506)
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    if (i === 5) indices.push(5, 13, 11, 13, 6, 11, 13, 0, 6)
    else indices.push(i, j, i + 6, j, j + 6, i + 6)
    indices.push(i + 6, j + 6, 12)
  }
  for (let i = 0; i < 5; i++) indices.push(13, i + 1, i)
  const cut = new BufferGeometry()
  cut.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  cut.setIndex(indices)
  cut.computeVertexNormals()
  return cut
}

const skin = [0x734b39, 0x915c45, 0xbc8261, 0xb17856, 0xd89a74, 0xcf997c, 0xa67256]
const hairColours = [0x17161a, 0x211c20, 0x382526, 0x242128, 0x5c4335, 0x8b7c68, 0x67402e]
const clothes = [
  0x244259, 0x232837, 0x2e2b35, 0x413647, 0x28374b, 0x674050, 0x6a717e, 0x882e44, 0x31616a, 0x34425d,
  0x68604b, 0x28323f,
]

// The closed pose must be reachable from both cuffs at once. Project the
// desired contact onto the perpendicular bisector of the elbows, then use
// the common in-plane distance to enforce the forearm length limits.
function clapCentre(left: Vector3, right: Vector3, target: Vector3) {
  const mid = left.clone().lerp(right, 0.5)
  const axis = right.clone().sub(left)
  const span = axis.length() * 0.5 - halfGrip
  axis.normalize()
  const radial = target.sub(mid).projectOnPlane(axis)
  const distance = (length: number) => Math.sqrt(Math.max(0, length * length - span * span))
  radial.clampLength(distance(0.226), distance(0.334))
  return { centre: mid.add(radial), axis }
}

// Seeded independently of match logic. Stable even when events rewind or
// the host resizes. No per-frame or gameplay random draws.
export function makeCrowd(p: Parts, compact: boolean, venue: Venue) {
  const arms: Arm[] = [],
    gallery: Arm[] = []
  const locks = new Map<number, number>()
  const scalps: number[] = [],
    gaze: number[] = []
  let seed = 911
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const tint = new Color()
  const warm = venue.name === 'graphite'
  const wardrobe = warm
    ? [
        0xb7654d, 0x696373, 0xeadbc2, 0x475465, 0xa86a37, 0xbcb2a4, 0x28494c, 0x872f42, 0x53525f,
        0x2c3e48, 0x967568, 0x413740,
      ]
    : clothes
  const house = warm ? new Color(1, 0.92, 0.79) : new Color(0.46, 0.66, 1)
  // Cool aisle spill reaches the lower tiers. Preserve some warmth in skin
  // while the seats and upper canopy stay on the house colour.
  const fill = new Color(0.67, 0.84, 1)
  function pick(palette: number[], row: number) {
    // The upper banks sit under the gallery canopy.
    const face = !warm && palette === skin
    const exposure = warm ? 0.96 - row * 0.093 : face ? 0.88 - row * 0.117 : 0.73 - row * 0.092
    return tint
      .setHex(palette[Math.floor(random() * palette.length)]!)
      .multiply(face ? fill : house)
      .multiplyScalar(exposure)
      .getHex()
  }
  boundaries(p, (span, side) => {
    forEachSeat(span, side, ([x, y, z], row) => {
      if (random() > 0.84) return
      const face = pick(skin, row),
        cut = pick(hairColours, row),
        tee = pick(wardrobe, row)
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
      // Derive the cut from the seat, keeping the occupancy seed unchanged.
      const part = Math.sin(x * 12.28 + row * 4.85 + side * 2.39)
      const crown = long ? 0.234 : 0.181 + 0.042 * Math.abs(part)
      const fringe = 0.017 * Math.cos(x * 8.63 + row * 3.792)
      const sweep = 0.196 * part
      // At broadcast size rear faces occupy only a few pixels. Use a
      // continuous shoulder profile, bent lower-body mesh and overlapping
      // head and neck volumes there. Preserve the deterministic seating map.
      if (!detailed) {
        const centre: Point = [x, y + 0.456 + height / 2, z - 0.02 + lean * 0.228]
        const size: Point = [width + 0.094, height + 0.086, 0.31]
        const rotation: Point = [lean, yaw * 0.34, 0]
        p.solid('jacket', 'wardrobe', tee, centre, size, rotation)
        const actor = p.solid(
          'gallery',
          'complexion',
          face,
          [chinX, crest - 0.018, chinZ + 0.014],
          [0.182 + 0.014 * Math.cos(x * 5), 0.257, 0.211],
          [tilt, yaw, 0],
          'gallery-heads',
        )
        const scalp = p.solid(
          'hair',
          'fabric',
          cut,
          [chinX, crest + 0.026 + fringe * 0.4, chinZ + 0.014],
          [0.198 + 0.008 * part, crown, 0.227],
          [tilt - 0.054, yaw, sweep * 0.7],
        )
        if (compact && row < 2) {
          gaze.push(actor)
          scalps[actor] = scalp
        }
        const angle = Math.cos(2 * x + side + row)
        const toSeat = new Euler(...rotation)
        const scale = new Vector3(...size),
          origin = new Vector3(...centre)
        const joint = (s: number) =>
          new Vector3(...cuff(s)).multiply(scale).applyEuler(toSeat).add(origin)
        const left = joint(-1),
          right = joint(1)
        const meeting = together
          ? clapCentre(
              left,
              right,
              new Vector3(x, shoulder - 0.167 + 0.038 * angle, z + 0.235 + 0.028 * angle),
            )
          : undefined
        for (const s of [-1, 1]) {
          const elbow = s < 0 ? left : right
          // Some viewers fold their arms or rest one wrist on the other thigh.
          // Keep both palms together for the spectators that applaud.
          const folded = !together && actor % 5 === 1
          const offset = !together && !folded && actor % 3 === 1 && s === (actor % 2 ? -1 : 1)
          const wrist = meeting
            ? meeting.centre.clone().addScaledVector(meeting.axis, s * halfGrip)
            : folded
              ? new Vector3(x - s * 0.062, shoulder - 0.2 + s * 0.051, z + 0.196 + lean * 0.38)
              : new Vector3(
                  x + s * (offset ? -0.018 : 0.097 + 0.047 * angle),
                  y + (offset ? 0.674 : 0.57) + 0.017 * Math.sin(actor + s),
                  z + 0.257 + 0.022 * angle,
                )
          const reach = wrist.sub(elbow).clampLength(0.226, 0.334).add(elbow)
          if (meeting) {
            // Turn the palm toward its partner around the forearm axis.
            // Compensate for the foreshortening of the transverse contact
            // edge so both knuckles land exactly on the common plane.
            const arm = reach.clone().sub(elbow)
            const length = arm.length()
            arm.normalize()
            const inward = meeting.axis.clone().multiplyScalar(-s).projectOnPlane(arm)
            const breadth = halfGrip / (knuckle * inward.length())
            inward.normalize()
            const basis = new Matrix4().makeBasis(inward, arm, new Vector3().crossVectors(inward, arm))
            const forearm = p.solid(
              'forearm',
              'fabric',
              face,
              elbow.lerp(reach, 0.5).toArray(),
              [breadth, length, 0.105],
              new Quaternion().setFromRotationMatrix(basis),
            )
            gallery.push({ actor, forearm, sign: s, side })
          } else {
            p.span(
              'fabric',
              folded ? tee : face,
              elbow.toArray(),
              reach.toArray(),
              0.105,
              0.102,
              'forearm',
            )
          }
        }
        p.solid('lap', 'fabric', pants, [x, y, z], [1, 1, 1])
        return
      }
      p.solid(
        'shirt',
        'wardrobe',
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
      gaze.push(headIndex)
      scalps.push(
        p.solid(
          'hair',
          'fabric',
          cut,
          [chinX - 0.002 * part, crest + 0.032 + 0.34 * fringe, chinZ - 0.003],
          [0.192 + 0.005 * Math.sin(x * z * 4.71), crown, 0.228],
          [tilt - 0.068 + 4 * fringe, yaw + 0.48 * sweep, sweep],
        ),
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
          x + s * width * 0.543,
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
          [x + s * width * 0.354, shoulder - 0.056, chinZ - 0.033],
          elbow,
          0.139,
          0.144,
          'limb',
        )
        const forearm = p.span(
          'fabric',
          together || folded ? tee : face,
          elbow,
          wrist,
          0.093,
          0.092,
          'limb',
        )
        // In the near rows rotate the long hand axis out from each cuff.
        // Mated palms meet at the most lateral edge of an icosahedron.
        // Its support distance for unit diameter is cos(atan(1/phi))/2.
        const grip = 0.066 * Math.hypot(1, 2 / (1 + Math.sqrt(5)))
        const direction = new Vector3(...wrist).sub(new Vector3(...elbow)).normalize()
        const pitch = 0.72 + 0.19 * shift
        const rotation = together
          ? new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -pitch)
          : new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction)
        const centre = new Vector3(...wrist).add(
          new Vector3(0, 0, together ? 0.044 : 0.033).applyQuaternion(rotation),
        )
        const palm = p.solid(
          'oval',
          'fabric',
          face,
          centre.toArray(),
          together ? [grip, 0.103, 0.186] : [0.087, 0.073, 0.161],
          rotation,
        )
        if (together) arms.push({ forearm, palm, actor: headIndex, side, sign: s })
        p.solid('leg', 'fabric', pants, [x + s * 0.113, y, z], [1, 1, 1], [0, s * 0.067, 0])
      }
    })
  })
  return { locks, arms, scalps, gallery, gaze }
}
