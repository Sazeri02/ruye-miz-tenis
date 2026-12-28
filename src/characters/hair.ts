import { Color, MathUtils } from 'three'
import type { Kit } from './body'
import type { Point, Ring, Surface, Weight } from './surface'

const { lerp, smoothstep } = MathUtils
const tau = Math.PI * 2
const bell = (x: number, width: number) => Math.exp(-((x / width) ** 2))

/** Angle zero is the positive Z axis in bind space. Follow the temples, sideburns
 * and upper helix separately so the fade does not cover the ear. */
function edge(a: number, swept: boolean) {
  const turn = Math.acos(Math.cos(a))
  const front = Math.max(0, Math.cos(a))
  return (
    1.7 +
    front *
      (swept ? -0.006 * Math.sin(3 * a + 0.45) : 0.004 * Math.sin(3 * a)) +
    0.006 * bell(turn - 0.74, 0.24) -
    0.042 * smoothstep(turn, 0.76, 1.24) -
    0.021 * bell(turn - 1.32, 0.139) -
    0.076 * smoothstep(turn, 1.73, 2.82) -
    0.009 * bell(turn - 2.06, 0.19) +
    0.002 * Math.sin(5 * a) +
    0.0008 * Math.sin(18 * a)
  )
}

export function hairstyle(
  hair: Surface,
  k: Kit,
  rings: Ring[],
  neckWeight: (y: number, angle: number) => Weight,
) {
  const compact = hair.detail < 20
  const swept = k.shirt !== 0x116094
  const pigment = new Color(k.hair)
  const skin = new Color(k.tone)
  const rise = swept ? 0.078 : 0.07
  const domeBase = 1.71

  // Trace a continuous family of curves from the edge into an offset whorl.
  // The forelock turns faster than the clipped sides and nape. Both meshes
  // sample the same paths, including the tangent field between raised locks.
  function guide(root: number, v: number) {
    const front = Math.max(Math.cos(root), 0)
    const sweep = swept ? 0.22 + 0.72 * front ** 2 : -0.18 - 0.29 * front
    return (
      root +
      lerp(sweep * v, swept ? 0.89 : -0.79, smoothstep(v, 0.44, 1)) +
      (0.022 * Math.sin(5 * root + 5 * v) +
        0.012 * Math.sin(11 * root - 3 * v)) *
        Math.sin(Math.PI * v)
    )
  }

  // Follow the skull up to the start of the dome. Fade the contribution
  // of the uneven hairline quadratically so the top rings turn smoothly.
  function strand(root: number, v: number, lift: number): Point {
    const a = guide(root, v)
    const side = Math.sin(a),
      front = Math.cos(a)
    const fringe = Math.max(front, 0) ** 3
    const base = edge(a, swept)
    const distance =
      (domeBase - base) * (2 - v) * v + ((rise * Math.PI) / 2) * v
    const above = distance + base - domeBase
    const angle = Math.max(0, above) / rise
    const arch = Math.sin(angle)
    const radius = Math.cos(angle)
    const y = Math.min(domeBase, base + distance)
    const index = rings.findIndex(([level]) => level >= y)
    const [y0, w0, d0, , z0 = 0] = rings[index - 1]
    const [y1, w1, d1, , z1 = 0] = rings[index]
    const t = (y - y0) / (y1 - y0)
    const taper = smoothstep(distance, 0.005, 0.044 - 0.013 * fringe)
    const volume = lerp(
      0.0001,
      0.0055 + (swept ? 0.009 : 0.003) * fringe,
      taper,
    )
    const tilt = swept ? 0.012 : -0.011
    const width =
      lerp(w0, w1, t) *
      (1 +
        (swept ? -0.005 : 0.068) * bell(y - 1.566, 0.032) +
        (swept ? 0.015 : 0.024) * bell(y - 1.617, 0.018) -
        0.016 * bell(y - 1.59, 0.016))
    const part = bell(Math.sin((root - (swept ? 0.38 : -0.66)) / 2), 0.065)
    const roll = Math.sin(6 * root + 0.6 * Math.sin(2 * root) + 2 * v)
    const crest = swept ? 0.012 * Math.max(0, -side) * fringe : 0
    const wave = swept ? 0.023 * (1 - 1.05 * side) : 0.005
    // The compact fringe samples fewer ridge peaks. Support the brow and
    // positive X shoulder where the coarse mesh cuts into the silhouette.
    const support = compact
      ? (0.00088 * fringe +
          0.00195 * Math.max(side, 0) ** 2 * Math.max(front, 0)) *
        Math.sin(Math.PI * v) ** 2
      : 0
    const relief =
      lift +
      support +
      taper *
        radius *
        smoothstep(radius, 0, 0.4) *
        (crest +
          (0.001 + 0.0014 * fringe) * roll -
          part * (swept ? 0.006 : 0.002))
    return [
      radius * side * (width + volume + relief) + tilt * arch ** 2,
      y +
        (rise + relief) * arch +
        wave * arch * radius * Math.max(0, front) * smoothstep(radius, 0, 0.45),
      radius * front * (lerp(d0, d1, t) + volume + relief) +
        lerp(z0, z1, t) +
        0.004 * arch ** 2 -
        0.016 * arch ** 4,
    ]
  }

  // Give each wave a few smaller folds on the same surface. Express
  // everything in guide coordinates so raised locks follow those folds.
  function layers(root: number, v: number) {
    const front = Math.max(Math.cos(root), 0) ** 2
    const group = 16 * root + 1.3 * Math.sin(4 * root + 2 * v)
    const split = Math.sin(41 * root + 1.6 * Math.sin(group + v) - 3 * v)
    const grain =
      0.65 * Math.sin(67 * root - 3 * v) + 0.35 * Math.cos(37 * root + v)
    const tuft = Math.cos(group) + (compact ? 0.18 : 0.68) * split
    const density = smoothstep(v + 0.022 * grain, 0.031, 0.192 - 0.071 * front)
    const fullness = density * Math.sin(Math.PI * Math.max(0, v)) ** 0.75
    const lift =
      (0.0012 + 0.00062 * front) *
      tuft *
      fullness *
      smoothstep(1 - v, 0.04, 0.33)
    return { density, lift, tuft, grain }
  }
  const count = compact ? 56 : 152
  hair.lock(
    count,
    compact ? 13 : 19,
    (u, t) => {
      const root = tau * u
      const v = t * (1 - 0.52 * (1 - t) ** 4)
      const { density, lift, tuft, grain } = layers(root, v)
      const p = strand(root, v, lift)
      const tone = pigment
        .clone()
        .multiplyScalar(
          0.87 + (0.21 * tuft + 0.19 * grain) * smoothstep(1 - v, 0, 0.26),
        )
      tone.lerp(skin, (1 - density) ** 1.7)
      return [p, neckWeight(p[1], guide(root, v)), tone]
    },
    'scalp',
  )

  // Fine tapered locks break up the rim of the forelock and parting.
  const locks = 32
  for (let i = 0; i < locks; i++) {
    const jitter = Math.sin(i * 71.39 + 1.7)
    const azimuth = -1.04 + (2.08 * (i + 0.4 * jitter)) / (locks - 1)
    const front = Math.cos(azimuth) ** 2
    const bias = 0.5 + 0.5 * Math.sin(i * 43)
    const start = (swept ? 0.045 : 0.072) + 0.128 * bias - 0.042 * front
    const end = (swept ? 0.53 : 0.38) + 0.31 * (0.5 + 0.5 * Math.cos(i * 29))
    const width = 0.076 + 0.052 * bias
    hair.lock(
      compact ? 2 : 4,
      compact ? 4 : 9,
      (u, t) => {
        const v = lerp(start + (compact ? 0.026 : 0), end, t)
        const ridge = Math.sin(t * Math.PI) ** 0.62
        const root =
          azimuth + (u - 0.5) * width * ridge + 0.035 * Math.sin(i * 45 + 5 * t)
        const fold = Math.sin(u * Math.PI) * (1 + 0.19 * Math.sin(tau * u + i))
        const bump =
          (0.0027 + 0.0014 * bias + 0.00045 * front) * fold * ridge - 0.00135
        const { lift, density } = layers(root, v)
        const p = strand(root, v, lift + bump)
        const tone = pigment
          .clone()
          .multiplyScalar(0.65 + 0.42 * bias + 0.26 * fold * ridge)
        tone.lerp(skin, 0.82 * (1 - density) ** 1.5)
        return [p, 'head', tone]
      },
      [azimuth, width],
    )
  }

  // Give the whorl its own short crossing locks. Each hook starts in
  // a radial fold, curves around the pole and sinks under its neighbour.
  const hooks = 14
  for (let i = 0; i < hooks; i++) {
    const seed = Math.sin(i * 47.1)
    const azimuth = (tau * (i + 0.26 * seed)) / hooks
    const length = 0.26 + 0.11 * seed
    hair.lock(
      compact ? 2 : 4,
      compact ? 4 : 8,
      (u, t) => {
        const ridge = Math.sin(Math.PI * t) ** 0.76
        const x =
          (u - 0.5) * 0.085 * ridge +
          (swept ? 1 : -1) * (0.037 + 0.018 * seed) * t
        const z = lerp(length, -0.032, t)
        const root = azimuth + Math.atan2(x, z)
        const v = 1 - Math.hypot(x, z)
        const fold = Math.sin(Math.PI * u) * ridge
        const relief = (0.0031 + 0.0006 * seed) * fold - 0.0015
        const p = strand(root, v, layers(root, v).lift + relief)
        return [
          p,
          'head',
          pigment.clone().multiplyScalar(0.71 + 0.2 * seed + 0.36 * fold),
        ]
      },
      [azimuth, 0.11],
    )
  }
}
