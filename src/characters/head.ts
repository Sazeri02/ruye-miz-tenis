import { Color, MathUtils } from 'three'
import type { Kit } from './body'
import { type Point, type Ring, type Surface, type Weight } from './surface'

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
      spot(0.032, 1.646, 0.022, 0.011) + 0.65 * spot(0.01, 1.597, 0.014, 0.004)
    if (shade > 0.01) color = tone.clone().lerp(socket, shade)
    const warmth =
      0.34 * spot(0.043, 1.613, 0.026, 0.017) +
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
    if (i < 2 || i > 11) continue
    const [y, w, d, , z = 0] = ring,
      [yn, wn, dn, , zn = 0] = rings[i + 1]
    const samples = i === 3 ? 5 : i === 5 ? 4 : i === 6 ? 3 : 2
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
  const broad = wide ? 1.09 : 1
  const outline: Point[][] = face.map(() => [])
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
    const x =
      (w + muscle) *
      Math.sin(a) *
      (1 +
        (wide ? 0.068 : -0.005) * gauss(y - 1.566, 0.032) +
        (wide ? 0.024 : 0.015) * gauss(y - 1.617, 0.018) -
        0.016 * gauss(y - 1.59, 0.016))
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
      depth += 0.007 * spot(0.042, 1.618, 0.027, 0.023)
      depth -= 0.008 * spot(0.032, 1.644, 0.022, 0.01)
      depth += 0.005 * spot(0.031, 1.663, 0.023, 0.009)
      depth += 0.013 * spot(0, 1.623, 0.0135 * broad, 0.026)
      depth += 0.012 * spot(0, 1.609, 0.012 * broad, 0.01)
      depth += 0.01 * spot(0.012 * broad, 1.604, 0.007, 0.007)
      depth += 0.002 * spot(0.004, 1.587, 0.003, 0.01)
      depth += 0.004 * spot(0, 1.573, 0.021, 0.012)
      depth += 0.003 * spot(0, 1.55, 0.026, 0.01)
      depth -= 0.0034 * spot(0.016, 1.562, 0.021, 0.005)
      depth -= 0.0028 * spot(0.046, 1.586, 0.013, 0.019)
      depth += 0.0016 * spot(0.027, 1.593, 0.012, 0.017)
      color = skinColor(ax, y)
    }
    if (x >= 0 && Math.cos(a) > 0) outline[row].push([x, y, depth])
    const chin = Math.max(0, Math.cos(a)) ** 4
    const bone = neckWeight(y, a)
    const height = y - 0.006 * chin * gauss(y - 1.535, 0.013)
    return [[x, height, depth], bone, color]
  }
  const neck = skin.grid(skin.detail, 5, (u, v) =>
    sectionAt(u, Math.round(5 * v)),
  )
  const rows = face.length - 7
  const skull = skin.grid(compact ? 52 : 84, rows, (u, v) =>
    sectionAt(u, 6 + Math.round(rows * v)),
  )
  skin.stitch(
    neck.ids.subarray(-neck.stride),
    skull.ids.subarray(0, skull.stride),
  )
  // Fit small features to the sampled skin, even when detail changes.
  // Interpolate in the nasal and labial regions of the symmetric front.
  const section = (row: Point[], x: number) => {
    const i = row.findIndex((p) => p[0] >= x)
    if (i === 0) return row[0][2]
    if (i < 0) return row[row.length - 1][2]
    const a = row[i - 1],
      b = row[i]
    return a[2] + ((b[2] - a[2]) * (x - a[0])) / (b[0] - a[0])
  }
  const depthAt = (x: number, y: number) => {
    const i = face.findIndex((p) => p[0] >= y)
    const a = face[i - 1][0],
      b = face[i][0]
    const z0 = section(outline[i - 1], Math.abs(x)),
      z1 = section(outline[i], Math.abs(x))
    return z0 + ((z1 - z0) * (y - a)) / (b - a)
  }
  for (const s of [-1, 1]) {
    pinna(skin, s, tone, ear, compact)
    // Inset nostril with a raised alar rim, shaded from the aperture out.
    skin.grid(10, 4, (u, v) => {
      const a = u * 2 * Math.PI
      const x = s * 0.0095 * broad + 0.0046 * v * Math.sin(a)
      const y =
        1.6015 + 0.0018 * v * Math.cos(a) - 0.16 * (x - s * 0.0095 * broad) * s
      const z =
        depthAt(x, y) + (v === 1 ? -0.00016 : v === 0.75 ? 0.00053 : 0.00042)
      return [
        [x, y, z],
        'head',
        v <= 0.5
          ? tone.clone().multiplyScalar(0.06)
          : v === 0.75
            ? crease
            : socket,
      ]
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
          0.0026 * MathUtils.smoothstep(t, 0.59, 1) +
          0.00125 * MathUtils.smoothstep(-t, 0.59, 1),
      ]
    }
    const upper: Point[] = [],
      lower: Point[] = [],
      r: number[] = []
    const count = compact ? 8 : 12
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * 2 - 1
      upper.push(eye(t, 0.0046))
      lower.push(eye(t, -0.0042))
      r.push(0.00026 + 0.00057 * arc(t))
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
        const sclera = new Color(wide ? 0xd4bba8 : 0xe1cbbb)
        sclera.lerp(
          ear,
          0.3 * Math.abs(t) ** 3 + (v === 1 ? 0.52 : v === 0 ? 0.23 : 0),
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
    const iris = new Color(wide ? 0x523628 : 0x76533b)
    const rim = new Color(0x251811)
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
      const color =
        ring <= 1
          ? pupil
          : ring === 5
            ? rim
            : iris
                .clone()
                .multiplyScalar(
                  (1 - 0.32 * Math.cos(a)) * (1 + 0.18 * Math.sin(a * 7)),
                )
      return [point, pupilJoint, color]
    })
    const glint = eye(s * 0.096, 0.00145)
    glint[2] += 0.00076
    eyes.oval(glint, [0.00047, 0.00048, 0.00032], pupilJoint, 0xf1e8d1, 6)
    for (const direction of [-1, 1]) {
      skin.grid(
        count,
        3,
        (u, v) => {
          const t = (u * 2 - 1) * s * direction
          const pt = eye(t, direction > 0 ? 0.0046 : -0.0042)
          pt[1] += v * direction * 0.007 * arc(t)
          // Follow the sampled orbital rim before turning under the skin.
          const rim = depthAt(pt[0], pt[1]) - 0.00045
          pt[2] =
            MathUtils.lerp(pt[2], rim, v) +
            0.00074 * arc(t) * Math.sin(v * Math.PI)
          return [
            pt,
            [
              'head',
              direction > 0 ? 'upperLid' : 'lowerLid',
              arc(t) * (1 - v * v),
            ],
            v === 0
              ? socket
              : skinColor(Math.abs(pt[0]), pt[1])
                  .clone()
                  .lerp(tone, 0.44 * Math.sin(v * Math.PI)),
          ]
        },
        false,
      )
    }
    skin.cord(
      upper,
      r,
      (i) => ['head', 'upperLid', arc((i * 2) / count - 1)],
      crease,
      5,
    )
    skin.cord(
      lower,
      r,
      (i) => ['head', 'lowerLid', arc((i * 2) / count - 1)],
      ear,
      5,
    )
    // A tapered arch follows the brow ridge. Feather the edges into the
    // skin and break up the silhouette instead of extruding a dark tube.
    const brow = tone.clone().lerp(new Color(k.hair), 0.89)
    hair.grid(
      compact ? 10 : 16,
      4,
      (u, v) => {
        const t = s > 0 ? u : 1 - u,
          x = 0.013 + 0.044 * t
        const arch = Math.sin((0.79 * t + 0.05) * Math.PI)
        const archHeight = wide ? 0.0044 : 0.0058
        const centre = 1.658 + archHeight * arch - 0.003 * t ** 4
        const r =
          (0.0034 - 0.0022 * t) * (0.04 + 0.96 * Math.sin(Math.PI * t) ** 0.45)
        const y = centre + (2 * v - 1) * r + 0.00022 * Math.sin(31 * t)
        const dy = y - 1.664
        const z =
          0.002 +
          0.095 * Math.sqrt(1 - (x / 0.075) ** 2) +
          dy * 0.15 +
          0.005 * gauss(x - 0.031, 0.023) * gauss(y - 1.663, 0.009) -
          0.008 * gauss(x - 0.032, 0.022) * gauss(y - 1.644, 0.01) -
          0.0013 +
          0.00245 * Math.sin(v * Math.PI)
        return [
          [s * x, y, z],
          'head',
          brow
            .clone()
            .lerp(
              tone,
              (v === 1 ? 0.42 : v === 0 ? 0.23 : 0.015) +
                0.06 * Math.sin(47 * t) ** 2,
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
      const t = u * 2 - 1,
        f = 1 - t * t
      const line = 1.5718 + 0.00055 * Math.cos(5 * t) - 0.00043 * t * t
      const h =
        v < 0.5 ? 0.0059 : 0.0036 + 0.0025 * gauss(Math.abs(t) - 0.31, 0.22)
      const x = t * (wide ? 0.024 : 0.022)
      const y = line + (2 * v - 1) * h * f
      const roll = Math.sin(2 * Math.PI * v) ** 2
      const edge = Math.abs(v - 0.5) * 2
      const relief =
        0.00072 + (v < 0.5 ? 0.0015 : 0.0011) * roll - 0.001 * edge ** 4
      const z = depthAt(x, y) + relief * f - 0.00032 * t * t
      const shade =
        v === 0.5 ? crease : v < 0.5 ? lips : lips.clone().multiplyScalar(0.8)
      return [
        [x, y, z],
        'head',
        shade.clone().lerp(tone, 0.08 + 0.39 * edge ** 2 + 0.18 * t * t),
      ]
    },
    false,
  )
  hairstyle(hair, k, rings)
}

/** Ear shell in radial sections from concha to helix and back into
 * the temporal bone. The forward tilt moves the lobe ahead of the rim. */
function pinna(
  skin: Surface,
  s: number,
  tone: Color,
  ear: Color,
  compact: boolean,
) {
  const profile = [
    [0, 0.0795],
    [0.26, 0.0805],
    [0.4, 0.082],
    [0.55, 0.0846],
    [0.64, 0.083],
    [0.74, 0.0815],
    [0.81, 0.084],
    [0.9, 0.0862],
    [0.985, 0.082],
    [1, 0.078],
    [0.78, 0.068],
  ]
  const hollow = ear.clone().multiplyScalar(0.52)
  const rim = tone.clone().multiplyScalar(1.08)
  skin.grid(compact ? 14 : 20, profile.length - 1, (u, v) => {
    const row = Math.round(v * (profile.length - 1))
    const [r, x] = profile[row]
    const a = u * 2 * Math.PI
    const up = r * Math.cos(a),
      front = -s * r * Math.sin(a)
    const lobe = Math.max(0, -up) ** 3
    const y = 1.623 + 0.031 * up - 0.002 * front
    const z =
      0.001 + 0.018 * front * (1 + 0.28 * up) - 0.006 * up + 0.002 * lobe
    const across = x - 0.002 * front - 0.003 * lobe + 0.001 * up
    const shade =
      row === 0 ? hollow : row < 3 || row === 5 ? ear : row === 7 ? rim : tone
    return [[s * across, y, z], 'head', shade.clone().lerp(tone, lobe)]
  })
  // Short fork of the antihelix and a small tragus in front of the bowl.
  skin.cord(
    [
      [s * 0.081, 1.61, 0.001],
      [s * 0.085, 1.62, -0.006],
      [s * 0.085, 1.63, -0.006],
      [s * 0.0835, 1.636, -0.003],
      [s * 0.08, 1.637, 0.002],
    ],
    [0.00032, 0.0015, 0.0018, 0.0015, 0.00028],
    'head',
    tone,
    6,
  )
  skin.oval([s * 0.081, 1.619, 0.011], [0.0034, 0.0054, 0.004], 'head', tone, 7)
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
