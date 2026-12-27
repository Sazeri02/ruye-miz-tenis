import { Color, MathUtils } from 'three'
import type { Kit } from './body'
import type { NormalBlend, Point, Ring, Surface, Weight } from './surface'

// Distance across the lid (m), blend into the socket, relief (m),
// linear tint. The lower rim has a softer edge and no upper fold.
const upperLid = [
  [0, 0, 0.00075, 0.16],
  [0.0006, 0, 0.00112, 0.24],
  [0.00125, 0.05, 0.00134, 0.68],
  [0.0028, 0.24, 0.00123, 0.83],
  [0.0042, 0.53, 0.00132, 0.8],
  [0.0049, 0.7, 0.0011, 0.64],
  [0.0068, 0.93, 0.00056, 0.94],
  [0.0095, 1, -0.00035, 1],
]
const lowerLid = [
  [0, 0, 0.00056, 0.62],
  [0.00038, 0, 0.001, 0.79],
  [0.00085, 0.06, 0.00118, 1.04],
  [0.0017, 0.22, 0.00122, 1.08],
  [0.0032, 0.52, 0.0007, 0.98],
  [0.0052, 0.78, 0.0004, 0.99],
  [0.008, 1, -0.00045, 1],
]

// The lowest hairs and the skin beneath them must turn together.
function neckWeight(y: number, angle: number): Weight {
  // Keep the exposed binding on the thorax. Blend up the neck and
  // attach the chin to the skull sooner than the posterior hairline.
  const chin = MathUtils.smoothstep(Math.cos(angle), 0.05, 0.77)
  const head = MathUtils.smoothstep(
    y,
    1.518 - 0.017 * chin,
    1.596 - 0.061 * chin,
  )
  const neck = MathUtils.smoothstep(y, 1.475, 1.56)
  return ['chest', 'head', head, 'neck', neck * (1 - head)]
}

/** Original anatomical cross sections. Chin to crown, in metres. */
export function head(skin: Surface, hair: Surface, eyes: Surface, k: Kit) {
  const rings: Ring[] = [
    [1.531, 0.055, 0.07197, 0, 0.01303],
    [1.539, 0.056, 0.0769, 0, 0.0151],
    [1.55, 0.057, 0.0805, 0, 0.0145],
    [1.566, 0.059, 0.08475, 0, 0.01225],
    [1.58, 0.063, 0.087, 0, 0.009],
    [1.59, 0.067, 0.087, 0, 0.008],
    [1.602, 0.07, 0.087, 0, 0.008],
    [1.617, 0.074, 0.091, 0, 0.005],
    [1.63, 0.077, 0.092, 0, 0.002],
    [1.639, 0.077, 0.093, 0, 0.001],
    [1.65, 0.076, 0.093, 0, 0.001],
    [1.664, 0.075, 0.095, 0, 0.002],
    [1.675, 0.075, 0.097, 0, 0.002],
    [1.694, 0.076, 0.097, 0, 0.001],
    [1.714, 0.075, 0.093],
    [1.734, 0.068, 0.085],
    [1.75, 0.054, 0.07],
    [1.762, 0.033, 0.048],
    [1.766, 0.001, 0.003],
  ]
  const wide = k.shirt === 0x116094
  // Model choices in bind space, shared by both detail levels. Reverse the
  // dominant side between athletes without mirroring the whole head.
  const bias = wide ? 1 : -1
  const lips = new Color(k.tone).multiply(new Color(0xdeabb2))
  const crease = new Color(k.tone).multiplyScalar(0.28)
  const tone = new Color(k.tone)
  const socket = tone.clone().multiplyScalar(0.69)
  const ear = tone.clone().multiplyScalar(0.62)
  const compact = skin.detail < 20
  const gauss = (delta: number, width: number) =>
    Math.exp(-((delta / width) ** 2))
  // Sample the same coloration across the eyelid return and the orbit.
  function skinColor(ax: number, y: number) {
    const spot = (cx: number, cy: number, rx: number, ry: number) =>
      gauss(ax - cx, rx) * gauss(y - cy, ry)
    let color = tone
    const shade =
      spot(0.032, 1.646, 0.022, 0.011) +
      0.46 * spot(0.01, 1.598, 0.011, 0.0035) +
      0.33 * spot(0.018, 1.604, 0.0035, 0.006) +
      0.36 * spot(0.025, 1.573, 0.0045, 0.004) +
      0.24 * spot(0.005, 1.562, 0.017, 0.0045)
    if (shade > 0.01) color = tone.clone().lerp(socket, shade)
    const warmth =
      0.36 * spot(0.043, 1.613, 0.026, 0.017) +
      0.23 * spot(0.027, 1.634, 0.015, 0.005) +
      0.28 * spot(0, 1.607, 0.019, 0.013)
    if (warmth > 0.01)
      color = color
        .clone()
        .multiply(
          new Color(1 + 0.2 * warmth, 1 - 0.21 * warmth, 1 - 0.16 * warmth),
        )
    return color
  }
  // Concentrate samples on the nose, mouth and eyes. Extra loops share the
  // underlying cranial profile with the scalp and do not add material groups.
  // One connected surface from the collar to the skull. Keep the same
  // angular sampling around the posterior neck through head turns.
  const face: Ring[] = [
    [1.412, 0.087, 0.071],
    [1.46, 0.072, 0.064],
    [1.476, 0.065, 0.059],
    [1.486, 0.061, 0.057],
    [1.495, 0.059, 0.056],
    [1.509, 0.056, 0.058, 0, 0.003],
    [1.521, 0.055, 0.0606, 0, 0.0044],
    [1.528, 0.055, 0.065985, 0, 0.008015],
  ]
  for (const [i, ring] of rings.entries()) {
    face.push(ring)
    if (i < 1 || i > 11) continue
    const [y, w, d, , z = 0] = ring,
      [yn, wn, dn, , zn = 0] = rings[i + 1]
    const samples = i === 3 ? 5 : i === 5 || i === 6 ? 4 : 2
    for (let j = 1; j < samples; j++) {
      const f = j / samples
      face.push([
        y + (yn - y) * f,
        w + (wn - w) * f,
        d + (dn - d) * f,
        0,
        z + (zn - z) * f,
      ])
    }
  }
  const broad = wide ? 1.1 : 1
  const tipShift = bias * (wide ? 0.0011 : 0.0008)
  const around = compact ? 52 : 84
  const outline: { x: number; depth: number; column: number }[][] = face.map(
    () => [],
  )
  const sectionAt = (u: number, row: number): [Point, Weight, Color] => {
    const [y, w, d, , z = 0] = face[row]
    const phi = (u - 0.5) * Math.PI * 2
    const a = phi - 0.64 * Math.sin(phi)
    // Paired sternocleidomastoid ridges sweep from the clavicles to
    // behind each ear. Keep them continuous around the sides in profile.
    const path = MathUtils.smoothstep(y, 1.433, 1.602)
    const muscle =
      0.0035 *
      gauss(Math.abs(a) - (0.19 + 1.46 * path), 0.21) *
      gauss(y - 1.51, 0.056)
    const jaw = gauss(y - 1.55, 0.022)
    const x =
      (w + muscle) *
        Math.sin(a) *
        (1 +
          (wide ? 0.054 : 0.004) * gauss(y - 1.568, 0.025) -
          (wide ? 0.016 : 0.05) * gauss(y - 1.535, 0.016) +
          (wide ? 0.024 : 0.015) * gauss(y - 1.617, 0.018) -
          0.016 * gauss(y - 1.59, 0.016)) +
      bias * 0.0015 * jaw * Math.max(0, Math.cos(a))
    const ax = Math.abs(x)
    let depth = z + (d + muscle) * Math.cos(a)
    let color = tone
    if (Math.cos(a) > 0) {
      const spot = (cx: number, cy: number, rx: number, ry: number) =>
        gauss(ax - cx, rx) * gauss(y - cy, ry)
      depth +=
        0.0035 * spot(0, 1.49, 0.012, 0.011) -
        0.002 * spot(0.014, 1.487, 0.008, 0.018)
      // Under the chin the jaw narrows more sharply than the nape.
      depth -= 0.025 * Math.sin(a) ** 2 * gauss(y - 1.538, 0.021) * Math.cos(a)
      // Separate the upper cheek plane, buccal hollow and jaw muscle.
      const side = bias * Math.sign(x)
      depth += 0.007 * spot(0.042, 1.618, 0.027, 0.023)
      depth += side * 0.00075 * spot(0.041, 1.616, 0.022, 0.014)
      depth += 0.002 * spot(0.027, 1.609, 0.019, 0.017)
      depth -= 0.008 * spot(0.032, 1.644, 0.022, 0.01)
      depth += 0.005 * spot(0.031, 1.663, 0.023, 0.009)
      // Shallow trough under the medial corner, tapering into the cheek.
      depth -= 0.00135 * spot(0.024, 1.635 - 0.44 * (ax - 0.018), 0.013, 0.0042)
      // The bridge bends gently into the tip. Model both alae, their
      // attachment grooves and the columella on the connected facial mesh.
      const shift = tipShift * gauss(y - 1.607, 0.021)
      const nasal = Math.abs(x - shift)
      const root = MathUtils.smoothstep(y, 1.625, 1.639)
      const ridge = gauss(nasal, (0.011 + 0.0025 * root) * broad)
      const flare = gauss(nasal - 0.0128 * broad, 0.0058)
      depth +=
        MathUtils.lerp(wide ? 0.011 : 0.013, 0.013, root) *
        ridge *
        gauss(y - 1.623, 0.026)
      depth +=
        (wide ? 0.0115 : 0.0125) *
        gauss(nasal, 0.0106 * broad) *
        gauss(y - 1.609, 0.0092)
      depth += (0.0102 + side * 0.00065) * flare * gauss(y - 1.605, 0.0065)
      depth -=
        0.0018 * gauss(nasal - 0.018 * broad, 0.0038) * gauss(y - 1.605, 0.0075)
      depth += 0.004 * gauss(nasal, 0.0048) * gauss(y - 1.601, 0.006)
      depth -=
        0.0021 * gauss(nasal - 0.009 * broad, 0.0042) * gauss(y - 1.601, 0.003)
      depth += 0.0016 * spot(0.004, 1.588, 0.003, 0.009)
      depth += 0.0064 * spot(0, 1.578, 0.026, 0.016)
      depth -= 0.00125 * spot(0.025, 1.572 + 0.001 * side, 0.005, 0.005)
      depth += (wide ? 0.0054 : 0.004) * spot(0, 1.546, 0.024, 0.013)
      depth -= 0.0022 * spot(0, 1.561, 0.02, 0.006)
      depth -= (wide ? 0.0012 : 0.0019) * spot(0.046, 1.586, 0.018, 0.024)
      depth += 0.0014 * spot(0.054, 1.563, 0.015, 0.022)
      depth += 0.0026 * spot(0.029, 1.588, 0.014, 0.022)
      const fold = 0.018 + (1.602 - y) * (0.42 + side * 0.036)
      depth -= 0.0015 * spot(fold, 1.591, 0.0048, 0.014)
      color = skinColor(ax, y)
    }
    if (Math.cos(a) > 0 && y >= 1.55 && y <= 1.675)
      outline[row].push({ x, depth, column: Math.round(u * around) })
    const chin = Math.max(0, Math.cos(a)) ** 4
    const bone = neckWeight(y, a)
    // Lift the angle of the mandible towards the ear. Leave the neck,
    // central mouth sections and the occipital hairline on their rings.
    const lift =
      MathUtils.smoothstep(ax, 0.028, 0.058) *
      MathUtils.smoothstep(Math.cos(a), -0.48, 0.48) *
      MathUtils.smoothstep(y, 1.509, 1.53) *
      (1 - MathUtils.smoothstep(y, 1.536, 1.604))
    const height =
      y - 0.006 * chin * gauss(y - 1.535, 0.013) + lift * (wide ? 0.013 : 0.016)
    return [[x, height, depth], bone, color]
  }
  // Keep the six rings sampled by the collar on the original grid.
  const skullStart = 6
  const neck = skin.grid(skin.detail, skullStart - 1, (u, v) =>
    sectionAt(u, Math.round((skullStart - 1) * v)),
  )
  // Spend the fine sections on the chin and nasal tip. The five rings
  // entirely under the groom need only a fraction of the facial density.
  const crownStart = face.length - 5
  const rows = crownStart - skullStart - 1
  const skull = skin.grid(around, rows, (u, v) =>
    sectionAt(u, skullStart + Math.round(rows * v)),
  )
  const crown = skin.grid(compact ? 20 : 28, 4, (u, v) =>
    sectionAt(u, crownStart + Math.round(4 * v)),
  )
  skin.stitch(
    neck.ids.subarray(-neck.stride),
    skull.ids.subarray(0, skull.stride),
  )
  skin.stitch(
    skull.ids.subarray(-skull.stride),
    crown.ids.subarray(0, crown.stride),
  )
  // Follow the actual diagonal of Surface.grid, from the lower right to
  // the upper left. Mirroring the positive half or bilinear interpolation
  // puts small features through the skin on steep asymmetric sections.
  const faceAt = (x: number, y: number, strength = 0) => {
    const i = face.findIndex((p) => p[0] >= y)
    const lo = outline[i - 1],
      hi = outline[i]
    const v = (y - face[i - 1][0]) / (face[i][0] - face[i - 1][0])
    const j = lo.findIndex((p, k) => MathUtils.lerp(p.x, hi[k].x, v) >= x)
    const split = MathUtils.lerp(lo[j].x, hi[j - 1].x, v)
    const lower = x < split
    const row = lower ? lo : hi
    const u = (x - split) / (row[j].x - row[j - 1].x)
    const depth =
      MathUtils.lerp(lo[j].depth, hi[j - 1].depth, v) +
      u * (row[j].depth - row[j - 1].depth)
    let normal: NormalBlend | undefined
    if (strength > 0) {
      const c = (i - skullStart) * skull.stride + hi[j - 1].column
      const b = c + 1 - skull.stride
      normal = {
        triangle: [
          skull.ids[b],
          skull.ids[c],
          skull.ids[lower ? b - 1 : c + 1],
        ],
        weights: lower ? [1 - v + u, v, -u] : [1 - v, v - u, u],
        strength,
      }
    }
    return { depth, normal }
  }
  for (const s of [-1, 1]) {
    pinna(skin, s, tone, bias)
    // Taper the aperture towards the septum and roll the upper lip into
    // the ala. The last row sinks into the face on both sides of the tip.
    const aperture = [
      // radial fraction, relief (m), linear skin tint
      [0, 0.00034, 0.085],
      [0.39, 0.00046, 0.12],
      [0.52, 0.00078, 0.25],
      [0.63, 0.001, 0.42],
      [0.76, 0.0003, 0.59],
      [1, -0.00072, 0.7],
    ]
    skin.grid(compact ? 12 : 16, aperture.length - 1, (u, v) => {
      const [r, relief, tint] = aperture[Math.round(v * (aperture.length - 1))]
      const a = u * 2 * Math.PI
      const lateral = s * r * Math.sin(a)
      const up = r * Math.cos(a)
      const x = tipShift + s * broad * (0.0096 + 0.0062 * lateral)
      const y =
        1.6014 +
        s * bias * 0.00032 +
        0.0034 * up * (1 + 0.33 * lateral) -
        0.0013 * lateral
      // The low-detail perimeter spans several nasal triangles. Bury
      // the entire return, including the chords between its samples.
      const base = faceAt(x, y, MathUtils.smoothstep(r, 0.6, 0.9))
      const z = base.depth + (r === 1 ? relief : relief * (1 - 0.57 * up))
      return [[x, y, z], 'head', tone.clone().multiplyScalar(tint), base.normal]
    })
    // The iris and the sclera follow the same curved socket. Flat iris
    // discs disappear behind the nasal edge at three-quarter angles.
    const arc = (t: number) => Math.max(0, 1 - t * t) ** 0.74
    const eye = (t: number, h: number): Point => {
      const opening = arc(t)
      return [
        s * (0.032 + t * 0.014),
        1.644 + t * 0.00045 + h * opening,
        0.0853 -
          0.0062 * t -
          0.0045 * t * t -
          34 * h * h * opening -
          0.00295 * MathUtils.smoothstep(t, 0.59, 1) +
          0.00125 * MathUtils.smoothstep(-t, 0.59, 1),
      ]
    }
    // The medial corner has a shallow, warmer caruncle. Ease the
    // meniscus into the orbital rim so the eye tapers under the lid.
    const canthus = new Color(wide ? 0x974f48 : 0xbc7561)
    eyes.grid(
      compact ? 14 : 20,
      4,
      (u, v) => {
        const t = (2 * u - 1) * s
        const pt = eye(t, v * 0.0088 - 0.0042)
        const sclera = new Color(wide ? 0xc4b09e : 0xd1bcaa)
        sclera.lerp(
          ear,
          0.4 * Math.abs(t) ** 3 + (v === 1 ? 0.56 : v === 0 ? 0.28 : 0.075),
        )
        const medial = MathUtils.smoothstep(-t, 0.62, 0.92)
        const crest = Math.sin(v * Math.PI)
        sclera.lerp(canthus, medial * (0.78 + 0.18 * crest))
        pt[2] += 0.00036 * medial * crest * arc(t)
        return [pt, 'head', sclera]
      },
      false,
    )
    const pupilJoint = s > 0 ? 'leftIris' : 'rightIris'
    const iris = new Color(wide ? 0x50382c : 0x674733)
    const rim = new Color(0x281d19)
    const pupil = new Color(0x120d0a)
    const radii = [0, 0.39, 0.46, 0.69, 0.87, 1]
    eyes.grid(compact ? 12 : 18, 5, (u, v) => {
      const ring = Math.round(v * 5)
      const a = u * 2 * Math.PI
      const radius = radii[ring]
      const t = s * radius * Math.sin(a) * 0.375
      const h = 0.0002 + 0.0044 * radius * Math.cos(a)
      const point = eye(t, h)
      point[2] += 0.00023 + 0.00037 * (1 - radius * radius)
      // The lighter inner collarette gives way to uneven radial fibres
      // and a soft limbal ring. Keep the same pattern across detail levels.
      const fibre =
        0.13 * Math.sin(a * 5 + s) + 0.09 * Math.cos(a * 3 + 0.64 * ring + bias)
      const stroma = iris
        .clone()
        .lerp(rim, ring === 4 ? 0.42 : 0)
        .multiplyScalar((1 - 0.46 * Math.cos(a)) * (1 + fibre))
      if (ring === 2) stroma.multiply(new Color(1.14, 1.05, 0.87))
      const color = ring <= 1 ? pupil : ring === 5 ? rim : stroma
      return [point, pupilJoint, color]
    })
    const glint = eye(s * 0.096, 0.00145)
    glint[2] += 0.00076
    eyes.oval(glint, [0.00047, 0.00048, 0.00032], pupilJoint, 0xf1e8d1, 6)
    // A single rolled surface per lid, from the wet margin through
    // the tarsal plate to the skin fold. No separate tubular lash line.
    for (const direction of [-1, 1]) {
      const upper = direction > 0
      const rows = upper ? upperLid : lowerLid
      const joint = upper ? 'upperLid' : 'lowerLid'
      skin.grid(
        compact ? 10 : 14,
        rows.length - 1,
        (u, v) => {
          const t = (u * 2 - 1) * s * direction
          const [distance, blend, relief, tint] =
            rows[Math.round(v * (rows.length - 1))]
          const opening = arc(t)
          // The upper apex is nasal, the lower trough temporal. The two
          // margins meet just below the eye centre under the blink rig.
          const height = upper
            ? (wide ? 0.0027 : 0.003) + 0.00019 * s * bias - 0.0007 * t
            : (wide ? -0.0034 : -0.0037) - 0.00088 * t
          // At full closure the upper lid sits forward of the lower one.
          // Overlap the margins to seal the view from below during replays.
          const travel =
            (Math.abs(height + 0.0009) + 0.00038) / (upper ? 0.0055 : 0.0033)
          const point = eye(t, height)
          point[1] += distance * direction * (0.18 + 0.82 * opening)
          const base = faceAt(
            point[0],
            point[1],
            MathUtils.smoothstep(blend, 0.43, 0.92),
          )
          point[2] =
            MathUtils.lerp(point[2], base.depth, blend) +
            relief * (0.36 + 0.64 * opening)
          const color = skinColor(Math.abs(point[0]), point[1])
          return [
            point,
            ['head', joint, Math.min(1, travel) * opening * (1 - v * v)],
            color.clone().multiplyScalar(tint),
            base.normal,
          ]
        },
        false,
      )
    }
    // A tapered arch follows the brow ridge. Feather the edges into the
    // skin and break up the silhouette instead of extruding a dark tube.
    const brow = tone.clone().lerp(new Color(k.hair), 0.87)
    hair.grid(
      compact ? 10 : 16,
      4,
      (u, v) => {
        const t = s > 0 ? u : 1 - u
        const sweep = Math.sin(Math.PI * t)
        const x = 0.011 + 0.047 * t + (v - 0.5) * 0.002 * sweep
        const arch = Math.sin((0.73 * t + 0.02) * Math.PI)
        const archHeight = wide ? 0.0038 : 0.005
        const centre =
          1.6557 +
          archHeight * arch -
          0.0025 * t ** 5 +
          0.00085 * s * bias * (0.3 + 0.7 * sweep)
        const r =
          (wide ? 0.0042 : 0.0038) *
          (1 - 0.64 * t ** 1.6) *
          (0.08 + 0.92 * sweep ** 0.28)
        const grain = Math.sin(45 * t + 1.7 * v + s)
        const y = centre + (2 * v - 1) * r + 0.00022 * grain
        const z =
          faceAt(s * x, y).depth -
          0.00032 +
          (0.00065 + 0.00057 * sweep) * Math.sin(v * Math.PI)
        return [
          [s * x, y, z],
          'head',
          brow
            .clone()
            .lerp(
              tone,
              (v === 1 ? 0.59 : v === 0 ? 0.36 : 0.02) +
                0.09 * grain ** 2 +
                0.28 * (1 - sweep) ** 4,
            ),
        ]
      },
      false,
    )
  }
  skin.grid(
    compact ? 14 : 24,
    8,
    (u, v) => {
      // The mouth line dips below the central tubercle. Unequal corner
      // heights and a broader lower roll keep the resting lips relaxed.
      const t = u * 2 - 1
      const f = (1 - t * t) ** 0.76
      const bow = gauss(Math.abs(t) - 0.29, 0.22)
      const line =
        1.5736 +
        0.00032 * bow -
        0.0003 * gauss(t, 0.17) -
        0.0012 * t * t +
        bias * 0.00085 * t
      const h = v < 0.5 ? (wide ? 0.0074 : 0.0068) : 0.0046 + 0.0014 * bow
      const x = t * (wide ? 0.0265 : 0.025) + 0.0007 * bias
      const y = line + (2 * v - 1) * h * f
      const roll = Math.sin(2 * Math.PI * v) ** 2
      const edge = Math.abs(v - 0.5) * 2
      const relief =
        0.00062 + (v < 0.5 ? 0.00175 : 0.00138) * roll - 0.00105 * edge ** 4
      const base = faceAt(x, y, MathUtils.smoothstep(edge, 0.55, 1))
      const z = base.depth + relief * f - 0.00027 * t * t
      const shade =
        v === 0.5 ? crease : v < 0.5 ? lips : lips.clone().multiplyScalar(0.74)
      return [
        [x, y, z],
        'head',
        shade.clone().lerp(tone, 0.14 + 0.55 * edge ** 2 + 0.08 * t * t),
        base.normal,
      ]
    },
    false,
  )
  hairstyle(hair, k, rings)
}

/** One continuous ear shell. The concha, antihelix and tragus share
 * vertices with the lobe and the helix returns into the temporal bone. */
function pinna(skin: Surface, s: number, tone: Color, bias: number) {
  const radial = [
    [0, 0.079],
    [0.2, 0.0792],
    [0.34, 0.0798],
    [0.46, 0.0803],
    [0.56, 0.0807],
    [0.67, 0.0808],
    [0.74, 0.0815],
    [0.82, 0.0844],
    [0.89, 0.0862],
    [0.97, 0.0832],
    [1, 0.0785],
    [0.945, 0.0735],
    [0.78, 0.066],
  ]
  const warm = tone.clone().multiply(new Color(1.03, 0.85, 0.81))
  const side = bias * s
  skin.grid(skin.detail < 20 ? 16 : 22, radial.length - 1, (u, v) => {
    const row = Math.round(v * (radial.length - 1))
    const [r, x] = radial[row]
    const a = u * 2 * Math.PI
    const up = r * Math.cos(a)
    const front = -s * r * Math.sin(a)
    const spot = (z: number, y: number, w: number, h: number) =>
      Math.exp(-(((front - z) / w) ** 2 + ((up - y) / h) ** 2))
    const lobe = MathUtils.smoothstep(-up, 0.45, 0.86)
    const notch = spot(0.88, -0.14, 0.29, 0.3)
    const y =
      1.623 +
      (0.031 + 0.0006 * side) * up -
      0.002 * front +
      0.0006 * side +
      0.0014 * lobe
    const z =
      0.001 +
      0.018 * front * (1 + 0.27 * up + 0.14 * lobe) -
      (0.006 + 0.00055 * side) * up +
      0.0016 * lobe -
      0.0016 * notch

    // A curved posterior ridge forks above the concha. The two short
    // projections at its entrance leave an open notch above the lobe.
    const ridge = spot(-0.47 + 0.94 * up * up, 0, 0.16, 0.47)
    const fork =
      spot(-0.32 + (up - 0.34) * 0.5, 0.48, 0.15, 0.21) +
      spot(0, 0.33 - 0.12 * front, 0.34, 0.1)
    const tragus = spot(0.49, -0.115, 0.23, 0.15)
    const antitragus = spot(-0.13, -0.46, 0.25, 0.14)
    const hollow = spot(0.13, -0.04, 0.3, 0.25)
    const fold =
      0.0047 * ridge +
      0.0036 * fork +
      0.0067 * tragus +
      0.0038 * antitragus -
      0.001 * hollow
    const shell =
      x +
      fold -
      0.0042 * front +
      0.001 * up -
      0.0038 * notch +
      0.00052 * side * r
    const round =
      0.082 + 0.00045 * side - 0.005 * MathUtils.smoothstep(r, 0.84, 1)
    const across =
      row >= radial.length - 2 ? x : MathUtils.lerp(shell, round, lobe * 0.86)
    const shade =
      1 -
      0.64 * hollow -
      0.22 * notch -
      0.21 * spot(0, 0.56, 0.22, 0.14) -
      0.17 * spot(-0.61, 0, 0.105, 0.52) +
      0.06 * (ridge + tragus)
    return [
      [s * across, y, z],
      'head',
      warm.clone().lerp(tone, lobe).multiplyScalar(shade),
    ]
  })
}

/** Sample the same skull sections as skin, then add a tapered layer of hair.
 * An independently fitted ellipsoid can intersect at the occiput or temples. */
function hairstyle(hair: Surface, k: Kit, rings: Ring[]) {
  const swept = k.shirt !== 0x116094
  const shade = new Color(k.hair).multiplyScalar(0.72)
  const shine = new Color(k.hair).multiplyScalar(1.8)
  const stubble = new Color(k.hair).lerp(new Color(k.tone), 0.28)
  function strand(a: number, v: number): Point {
    const front = Math.cos(a),
      side = Math.sin(a)
    const fade = Math.abs(side) ** 8
    const line =
      1.657 +
      (front > 0 ? 0.043 : 0.083) * front -
      0.022 * fade +
      0.004 * Math.sin(4 * a) +
      0.0018 * Math.sin(21 * a) +
      Math.max(front, 0) ** 3 *
        (swept ? -0.011 * Math.sin(2 * a + 0.47) : 0.006 * Math.sin(3 * a)) +
      0.004 * Math.max(-front, 0) ** 2
    // Follow the upper rim so the hairline clears the hollow of the ear.
    const earLine = 1.656 - 0.024 * ((front + 0.085) / 0.22) ** 2
    const base = Math.max(line, earLine)
    const level = base + (1.766 - base) * v
    const index = rings.findIndex(([y]) => y >= level - 1e-7)
    const [y0, w0, d0, , z0 = 0] = rings[index - 1]
    const [y1, w1, d1, , z1 = 0] = rings[index]
    const t = (level - y0) / (y1 - y0)
    const loft = swept ? 0.024 : 0.012
    const lift =
      0.006 +
      v * 0.003 +
      (swept ? 0.013 : 0.006) * Math.max(front, 0) * Math.sin(v * Math.PI)
    const comb = Math.cos(
      a * (hair.detail < 20 ? 13 : 23) - (swept ? 8 : -6) * v,
    )
    const tilt = (swept ? 0.021 : -0.008) * v * v
    // Retain coverage on the trailing side of the part as the crown shifts.
    const support = Math.max(0, -tilt * side - 0.01 * v * v * front)
    const taper = MathUtils.smoothstep(v, 0, 0.18 - 0.098 * Math.max(0, front))
    const margin =
      (-0.0016 * (1 - taper) +
        (lift + support * 0.56 + comb * 0.00064) * taper) *
      (1 - v ** 10)
    return [
      side * (w0 + (w1 - w0) * t + margin) + tilt,
      level + loft * v ** 2,
      front * (d0 + (d1 - d0) * t + margin) +
        z0 +
        (z1 - z0) * t +
        0.01 * v ** 2,
    ]
  }
  const count = hair.detail * (hair.detail < 20 ? 2 : 3)
  hair.grid(count, hair.detail < 20 ? 14 : 21, (u, v) => {
    const a = 2 * Math.PI * u
    const p = strand(a, v)
    return [
      p,
      neckWeight(p[1], a),
      v < 0.16
        ? stubble.clone().lerp(shade, MathUtils.smoothstep(v, 0, 0.16))
        : Math.sin((hair.detail < 20 ? 13 : 31) * a - v * 7) > 0.7
          ? shine
          : k.hair,
    ]
  })
  hair.closeTop(count)
  // Bow each lock over the crown and tuck both edges beneath the scalp.
  // Vary its starting line, arc length and taper so the parting does not
  // read as parallel round cords in replay.
  const compact = hair.detail < 20
  const locks = compact ? 32 : 77
  for (let i = 0; i < locks; i++) {
    const jitter = Math.sin(i * 71.39 + 1.7)
    const azimuth = ((i + 0.26 * jitter) * 2 * Math.PI) / locks
    const bias = 0.5 + 0.5 * Math.sin(i * 43)
    const length = (compact ? 0.56 : 0.66) + 0.26 * bias
    const root = 0.025 + 0.049 * (0.5 + 0.5 * Math.cos(i * 29))
    const sweep = (swept ? 0.51 : -0.26) * (0.82 + 0.16 * jitter)
    const pigment = new Color(k.hair).multiplyScalar(0.68 + 1.04 * bias)
    hair.lock(compact ? 2 : 4, compact ? 6 : 9, (u, t) => {
      const v = root + length * t
      const ridge = Math.sin(t * Math.PI) ** 0.52
      const width =
        (0.24 + 0.76 * ridge) * (0.7 + 0.22 * bias) * ((Math.PI * 2) / locks)
      const a =
        azimuth +
        sweep * v +
        0.032 * Math.sin(i * 45 + 6 * v) +
        (u - 0.5) * width
      const p = strand(a, v)
      const bump =
        (0.0017 + 0.0018 * bias) * Math.sin(u * Math.PI) * ridge - 0.00072
      p[0] += bump * Math.sin(a) * (1 - v * v)
      p[1] += bump * v * v
      p[2] += bump * Math.cos(a) * (1 - v * v)
      const shade = pigment
        .clone()
        .multiplyScalar(0.76 + 0.38 * Math.sin(u * Math.PI))
      return [p, neckWeight(p[1], a), shade]
    })
  }
}
