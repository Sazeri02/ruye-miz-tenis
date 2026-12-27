import { Color, MathUtils, Vector3 } from 'three'
import { fingers, sides, type Joint, type SkinJoint } from './rig'
import {
  mix,
  type Point,
  type Ring,
  type Surface,
  type Weight,
} from './surface'

export const kits = [
  {
    tone: 0xb97651,
    hair: 0x221b19,
    shirt: 0x116094,
    trim: 0x50e1da,
    ink: 0x10223d,
  },
  {
    tone: 0xe5a27c,
    hair: 0x352321,
    shirt: 0xb61e39,
    trim: 0xffb546,
    ink: 0x2b1e31,
  },
] as const
export type Kit = (typeof kits)[number]
const ivory = 0xe8ede8

export function body(
  skin: Surface,
  jersey: Surface,
  shorts: Surface,
  shoes: Surface,
  k: Kit,
) {
  const torso = (y: number): Weight =>
    y < 1.18
      ? mix('hips', 'spine', y, 0.905, 1.16)
      : mix('spine', 'chest', y, 1.18, 1.345)
  const dark = new Color(k.shirt).multiplyScalar(0.5)
  const light = new Color(k.shirt).multiplyScalar(1.25)
  // Share one dye ramp in bind space along the shoulder. Sleeve rows and
  // yoke rows meet obliquely and do not share vertex or cloth indices.
  const panel = (y: number) =>
    dark.clone().lerp(light, Math.max(0, Math.min(1, (y - 1.356) / 0.112)))
  jersey.loft(
    [
      [0.944, 0.184, 0.142, 0, -0.009],
      [0.949, 0.185, 0.143, 0, -0.009],
      [0.96, 0.183, 0.141, 0, -0.009],
      [0.98, 0.17, 0.127, 0, -0.006],
      [1.022, 0.164, 0.123],
      [1.058, 0.159, 0.119],
      [1.092, 0.157, 0.116],
      [1.124, 0.154, 0.114],
      [1.155, 0.152, 0.111],
      [1.19, 0.155, 0.111],
      [1.25, 0.168, 0.116],
      [1.3, 0.182, 0.126],
      [1.335, 0.188, 0.127],
      [1.344, 0.192, 0.125],
      [1.349, 0.194, 0.124],
      [1.354, 0.196, 0.123],
      [1.4, 0.212, 0.112],
      [1.432, 0.22, 0.1],
      [1.459, 0.202, 0.088],
      [1.476, 0.153, 0.08],
      [1.487, 0.09, 0.078],
      [1.488, 0.087, 0.076],
      [1.49, 0.083, 0.074],
      [1.491, 0.082, 0.073],
      [1.495, 0.076, 0.067],
      [1.496, 0.064, 0.058],
      [1.49, 0.035, 0.032],
    ],
    torso,
    k.shirt,
    (p, a, i) => {
      const side = Math.abs(Math.sin(a))
      const wrinkle =
        (0.002 * Math.sin(a * 12 + p[1] * 17) +
          0.0017 * Math.cos(a * 7 - p[1] * 8)) *
        (i < 12 ? 1 : 0.22)
      p[2] += wrinkle * Math.cos(a)
      p[0] += wrinkle * Math.sin(a)
      if (i >= 16) {
        // Ease the chest down to the neckline before turning under the
        // binding. Dropping only the collar pushes its trim into the body.
        const front = Math.max(0, Math.cos(a))
        const cut = front ** 4 * (1 - 0.47 * side)
        const drop = i === 16 ? 0.12 : i === 17 ? 0.46 : i === 18 ? 0.84 : 1
        p[1] -= cut * drop * 0.036
        if (i === 19 || i === 20) p[2] += cut * (i === 19 ? 0.004 : 0.002)
        // Preserve a constant binding rise along the full cut for cloth.
      }
      if (i > 10 && i < 18) {
        const sweep = 0.032 * Math.sin(a) + 0.027 * side ** 2
        p[1] -= sweep * (i < 12 ? 0.5 : i > 16 ? 0.6 : 1)
      }
      if (i < 10) {
        p[1] += 0.006 * Math.cos(4 * a + i * 0.41)
        p[2] += 0.003 * Math.sin(i * 2 + a * 4) * Math.cos(a)
      }
      if (i === 21 || i === 22 || i === 14) return k.trim
      if (i >= 23 || i === 0) return k.ink
      if (i >= 15) return panel(p[1])
      if (side > 0.88 && i < 13) return dark
      return k.shirt
    },
  )
  shorts.loft(
    [
      [0.824, 0.09, 0.068, 0, -0.01],
      [0.865, 0.15, 0.109, 0, -0.012],
      [0.899, 0.174, 0.119, 0, -0.012],
      [0.939, 0.172, 0.122, 0, -0.015],
      [0.957, 0.168, 0.114, 0, -0.008],
      [0.986, 0.151, 0.104],
    ],
    'hips',
    k.ink,
    (p, angle, row) => {
      // Ease the seat into the two legs without pulling the front of the
      // waistband into the shirt. The lower rear seam follows the glutes.
      const rear = Math.max(0, -Math.cos(angle))
      const seat = Math.sin(2 * angle) ** 2
      if (row < 3) {
        p[1] -= (rear * (0.011 + 0.016 * seat) * (3 - row)) / 3
        p[2] -= rear * (0.004 + 0.009 * seat)
      }
      return undefined
    },
  )

  for (const side of sides) {
    const s = side === 'left' ? 1 : -1
    const upper: Joint = `${side}UpperArm`,
      wrist: SkinJoint = `${side}Wrist`
    const thigh: Joint = `${side}UpperLeg`,
      shin: Joint = `${side}LowerLeg`,
      foot: Joint = `${side}Foot`
    function mirror(rings: Ring[]): Ring[] {
      return rings.map(([y, w, d, x = 0, z]) => [y, w, d, x * s, z])
    }
    const tissue: SkinJoint = `${side}ForearmSkin`
    const bend: SkinJoint[] = [
      tissue,
      `${side}ElbowLower`,
      `${side}Elbow`,
      `${side}ElbowUpper`,
      upper,
    ]
    const arm = (y: number): Weight => {
      // Carry the grip-side wrist into the forearm. At a deep pickup
      // the blade lies alongside the arm, beyond the edge of the cuff.
      const forearm =
        side === 'right'
          ? MathUtils.smoothstep(y, 0.954, 1.126)
          : MathUtils.smoothstep(y, 0.885, 1.04)
      if (y < 1.04) return [wrist, tissue, forearm]
      // Keep the bend wide enough to separate the flexor surfaces,
      // but complete it below the sleeve and above the wrist blend.
      const t = 4 * MathUtils.smoothstep(y, 1.024, 1.25)
      const i = Math.min(Math.floor(t), 3)
      if (forearm < 1)
        return [bend[i], bend[i + 1], (t - i) * forearm, wrist, 1 - forearm]
      return [bend[i], bend[i + 1], t - i]
    }
    skin.loft(
      mirror([
        [side === 'right' ? 0.869 : 0.862, 0.00008, 0.00008, 0.308, 0.023],
        [side === 'right' ? 0.872 : 0.866, 0.013, 0.015, 0.307, 0.022],
        [side === 'right' ? 0.876 : 0.873, 0.021, 0.024, 0.306, 0.021],
        [0.881, 0.0245, 0.029, 0.305, 0.02],
        [0.89, 0.026, 0.031, 0.304, 0.019],
        [0.932, 0.03, 0.035, 0.298, 0.013],
        [0.986, 0.039, 0.043, 0.29, 0.006],
        [1.04, 0.047, 0.051, 0.283, 0],
        [1.06, 0.0464, 0.0504, 0.279, -0.003],
        [1.08, 0.044, 0.048, 0.275, -0.006],
        [1.099, 0.0415, 0.046, 0.2725, -0.009],
        [1.108, 0.0402, 0.045, 0.2712, -0.0105],
        [1.116, 0.039, 0.044, 0.27, -0.012],
        [1.121, 0.038, 0.043, 0.269, -0.0127],
        [1.127, 0.037, 0.042, 0.268, -0.013],
        [1.132, 0.0363, 0.0413, 0.2675, -0.0128],
        [1.137, 0.036, 0.041, 0.267, -0.012],
        [1.143, 0.0363, 0.0413, 0.2655, -0.011],
        [1.149, 0.037, 0.042, 0.264, -0.01],
        [1.161, 0.039, 0.044, 0.261, -0.007],
        [1.173, 0.0412, 0.0475, 0.258, -0.0057],
        [1.187, 0.044, 0.0524, 0.254, -0.0043],
        [1.203, 0.047, 0.057, 0.25, -0.003],
        [1.224, 0.0497, 0.059, 0.244, -0.0014],
        [1.25, 0.052, 0.06, 0.237, 0],
        [1.302, 0.053, 0.059, 0.224, 0],
      ]),
      arm,
      k.tone,
      (p, a) => {
        const y = p[1],
          outer = s * Math.sin(a),
          front = Math.cos(a)
        const band = (centre: number, width: number) =>
          Math.exp(-(((y - centre) / width) ** 2))
        // Follow the lateral extensor mass and medial flexors. Separate
        // the biceps and triceps profiles above the elbow.
        const extensors =
          band(1.053, 0.048) * Math.max(0, outer - 0.28 * front) ** 3
        const flexors =
          band(1.016, 0.058) * Math.max(0, 0.68 * front - 0.7 * outer) ** 4
        const biceps = band(1.225, 0.041) * Math.max(0, front) ** 4
        const triceps =
          band(1.213, 0.035) * Math.max(0, -front + 0.17 * outer) ** 3
        const relief =
          (0.004 * extensors + 0.003 * flexors) *
            MathUtils.smoothstep(y, 0.935, 0.986) *
            (1 - MathUtils.smoothstep(y, 1.05, 1.095)) +
          (0.002 * biceps + 0.003 * triceps) *
            MathUtils.smoothstep(y, 1.16, 1.205)
        p[0] += relief * Math.sin(a)
        p[2] += relief * front
        return undefined
      },
    )
    if (side === 'right') {
      // A turned tubular cuff. Follow the same wrist/forearm weights and
      // taper as the underlying skin, independent of the jersey solver.
      const cuff: Ring[] = [
        [0.893, 0.024, 0.029, 0.3036, 0.0186],
        [0.892, 0.029, 0.034, 0.3037, 0.0187],
        [0.895, 0.031, 0.036, 0.3033, 0.0183],
        [0.9, 0.0318, 0.0368, 0.3026, 0.0176],
        [0.901, 0.032, 0.037, 0.3024, 0.0174],
        [0.904, 0.0323, 0.0373, 0.302, 0.017],
        [0.905, 0.0324, 0.0374, 0.3019, 0.0169],
        [0.926, 0.0345, 0.0395, 0.2989, 0.0139],
        [0.93, 0.0348, 0.0398, 0.2983, 0.0133],
        [0.932, 0.033, 0.038, 0.298, 0.013],
        [0.931, 0.029, 0.034, 0.2981, 0.0131],
      ]
      shoes.loft(
        mirror(cuff),
        arm,
        ivory,
        (_p, _a, i) => {
          if (i < 2 || i > 8) return k.ink
          if (i === 4 || i === 5) return k.trim
          return i === 3 || i === 6 ? k.ink : ivory
        },
        Math.min(shoes.detail, 18),
      )
    }
    jersey.loft(
      mirror([
        [1.261, 0.043, 0.052, 0.235],
        [1.258, 0.059, 0.067, 0.235],
        [1.26, 0.061, 0.068, 0.235],
        [1.264, 0.061, 0.068, 0.234],
        [1.265, 0.061, 0.067, 0.234],
        [1.272, 0.062, 0.067, 0.233],
        [1.29, 0.061, 0.069, 0.229],
        [1.325, 0.067, 0.074, 0.22],
        [1.355, 0.069, 0.082, 0.21],
        [1.405, 0.078, 0.085, 0.193],
        [1.432, 0.073, 0.078, 0.186],
        [1.453, 0.062, 0.067, 0.177],
        [1.465, 0.034, 0.045, 0.168],
        [1.468, 0.002, 0.004, 0.16],
      ]),
      (y) => {
        const f = MathUtils.smoothstep(y, 1.285, 1.49)
        const helper: SkinJoint = `${side}Deltoid`
        // Keep a direct arm-to-chest contribution across the cap. This
        // lets the whole sleeve follow shoulder roll and receive the
        // garment's posed normal correction, including the upper rows.
        const support = 1.88 * Math.min(f, 1 - f)
        return [upper, helper, support, 'chest', f - 0.5 * support]
      },
      k.shirt,
      (p, a, i) => {
        // Tip the sleeve cap down across the deltoid. Bury the inner seam
        // behind the shoulder yoke while preserving the folded outer cuff.
        if (i >= 9 && i <= 12)
          p[1] -= s * [0.004, 0.006, 0.009, 0.006][i - 9] * Math.sin(a)
        if (i < 7) p[1] += s * 0.016 * Math.sin(a)
        if (i === 2 || i === 3) return k.trim
        if (i < 6) return k.ink
        return i > 7 ? panel(p[1]) : undefined
      },
    )
    jersey.closeTop()
    if (side === 'right') gripHand(skin, k)
    else freeHand(skin, k)
    const leg = (y: number) =>
      y > 0.707
        ? mix(thigh, 'hips', y, 0.738, 0.92)
        : mix(shin, thigh, y, 0.447, 0.578)
    skin.loft(
      mirror([
        [0.166, 0.036, 0.038, 0.14, -0.001],
        [0.225, 0.041, 0.046, 0.137, -0.006],
        [0.29, 0.052, 0.061, 0.135, -0.015],
        [0.334, 0.059, 0.068, 0.134, -0.015],
        [0.373, 0.06, 0.067, 0.132, -0.011],
        [0.424, 0.05, 0.055, 0.129, -0.005],
        [0.466, 0.046, 0.05, 0.127, 0.005],
        [0.496, 0.05, 0.055, 0.125, 0.011],
        [0.516, 0.051, 0.054, 0.124, 0.014],
        [0.541, 0.052, 0.056, 0.122, 0.011],
        [0.575, 0.056, 0.062, 0.12, 0.004],
        [0.62, 0.064, 0.075, 0.118, 0.002],
        [0.691, 0.076, 0.087, 0.112, 0.002],
        [0.752, 0.081, 0.096, 0.107, 0.002],
        [0.8, 0.081, 0.099, 0.104, 0.002],
      ]),
      leg,
      k.tone,
    )
    shorts.loft(
      mirror([
        [0.672, 0.068, 0.081, 0.114],
        [0.67, 0.087, 0.099, 0.114],
        [0.671, 0.088, 0.1, 0.114],
        [0.675, 0.088, 0.1, 0.114],
        [0.676, 0.088, 0.1, 0.114],
        [0.689, 0.09, 0.101, 0.112],
        [0.724, 0.091, 0.106, 0.11],
        [0.768, 0.093, 0.108, 0.105],
        [0.811, 0.092, 0.114, 0.102],
        [0.856, 0.093, 0.118, 0.094, -0.003],
        [0.888, 0.09, 0.118, 0.088, -0.003],
        [0.92, 0.071, 0.086, 0.086, -0.007],
      ]),
      leg,
      k.ink,
      (p, a, i) => {
        p[1] += Math.cos(a) * 0.009
        const sidePanel = s * Math.sin(a) > 0.94
        const fold = 0.004 * Math.sin(9 * a + i * 0.13)
        p[0] += fold * Math.sin(a)
        p[2] += fold * Math.cos(a)
        if (i === 2 || i === 3) return k.trim
        return sidePanel && i >= 4 ? dark : undefined
      },
    )
    shoes.loft(
      mirror([
        [0.058, 0.039, 0.049, 0.143],
        [0.092, 0.04, 0.046, 0.143],
        [0.134, 0.036, 0.039, 0.141],
        [0.19, 0.041, 0.045, 0.139],
        [0.216, 0.045, 0.049, 0.138, -0.003],
        [0.222, 0.046, 0.05, 0.138, -0.004],
        [0.228, 0.047, 0.05, 0.138, -0.004],
        [0.238, 0.048, 0.05, 0.138, -0.004],
        [0.241, 0.042, 0.045, 0.138, -0.004],
      ]),
      (y) => mix(foot, shin, y, 0.065, 0.138),
      ivory,
      (_, a, i) => (i === 5 ? k.ink : undefined),
    )
    shoes.loft(
      mirror([
        [0, 0.0001, 0.0001, 0.143, 0.058],
        [0, 0.049, 0.123, 0.143, 0.058],
        [0.006, 0.058, 0.139, 0.143, 0.061],
        [0.009, 0.059, 0.14, 0.143, 0.061],
        [0.011, 0.059, 0.14, 0.143, 0.061],
        [0.014, 0.059, 0.141, 0.143, 0.061],
        [0.023, 0.058, 0.14, 0.143, 0.061],
        [0.032, 0.056, 0.138, 0.143, 0.06],
        [0.05, 0.055, 0.13, 0.143, 0.056],
        [0.062, 0.051, 0.114, 0.143, 0.041],
        [0.077, 0.048, 0.089, 0.143, 0.021],
        [0.096, 0.047, 0.067, 0.143, 0.004],
        [0.111, 0.045, 0.058, 0.143, -0.004],
        [0.115, 0.04, 0.051, 0.143, -0.004],
        [0.102, 0.034, 0.044, 0.143, -0.004],
      ]),
      foot,
      ivory,
      (p, a, i) => {
        p[0] = 0.143 * s + (p[0] - 0.143 * s) * (1 + 0.26 * Math.cos(a))
        if (i === 0) return k.ink
        if (i <= 5) p[1] += Math.max(0, Math.cos(a)) ** 7 * 0.009
        if (i > 7) {
          p[1] -= 0.01 * Math.abs(Math.sin(a)) ** 4
          if (Math.cos(a) < -0.55) return k.shirt
          if (i === 11 || i === 12) return k.ink
          const throat = Math.abs(Math.sin(a)) < 0.48
          if (i > 8 && Math.cos(a) > 0 && throat) return k.ink
        }
        return i <= 3 ? k.ink : i === 7 ? k.trim : undefined
      },
    )
    const shoe = (x: number, y: number, z: number): Point => [
      s * (0.143 + x * 0.001),
      y * 0.001,
      z * 0.001,
    ]
    // Cross laces over the tongue, with their tips buried in the upper.
    const rows = shoes.detail === 24 ? 5 : 3
    for (let i = 0; i < rows; i++) {
      const z = 141 - i * (62 / (rows - 1))
      const y = 65 + (141 - z) * 0.43
      for (const d of [-1, 1]) {
        const lace = [
          shoe(-24 * d, y - 9, z + 4),
          shoe(-16 * d, y + 1, z + 4),
          shoe(0, y + 4 + d, z),
          shoe(16 * d, y + 5, z - 5),
          shoe(24 * d, y - 7, z - 5),
        ]
        shoes.cord(
          lace,
          [0.0012, 0.0022, 0.0022, 0.0022, 0.0012],
          foot,
          ivory,
          5,
        )
      }
    }
    for (const d of [-1, 1]) {
      shoes.cord(
        [
          shoe(34 * d, 38, -31),
          shoe(47 * d, 48, 15),
          shoe(54 * d, 54, 57),
          shoe(57 * d, 38, 108),
          shoe(49 * d, 33, 144),
        ],
        [0.002, 0.006, 0.008, 0.006, 0.002],
        foot,
        k.shirt,
        7,
      )
      shoes.cord(
        [
          shoe(40 * d, 39, -26),
          shoe(51 * d, 32, 17),
          shoe(56 * d, 33, 52),
          shoe(54 * d, 47, 97),
          shoe(41 * d, 56, 126),
        ],
        [0.001, 0.003, 0.003, 0.004, 0.001],
        foot,
        k.trim,
        5,
      )
    }
  }
}

function freeHand(surface: Surface, k: Kit) {
  const joint = 'leftHand'
  const point = (x: number, y: number, z: number): Point => [
    0.305 + x,
    0.887 + y,
    0.02 + z,
  ]
  surface.oval(
    point(-0.0001, -0.048, 0.002),
    [0.0255, 0.061, 0.045],
    joint,
    k.tone,
    16,
  )
  for (const { z, length: len, y, knuckle, middle } of fingers) {
    const path = [
      point(0.006, y + 0.017, z),
      point(0.006, y, z),
      point(0.006, y - len * 0.31, z),
      point(0.006, y - len * 0.42, z),
      point(0.006, y - len * 0.54, z),
      point(0.005, y - len * 0.74, z),
      point(0.004, y - len * 0.93, z),
      point(0.004, y - len * 0.98, z),
      point(0.004, y - len, z),
    ]
    surface.cord(
      path,
      [0.009, 0.011, 0.0098, 0.01, 0.0093, 0.009, 0.007, 0.0045, 0.001],
      (i) =>
        i < 2 ? mix(joint, knuckle, i, 0, 2) : mix(knuckle, middle, i, 2, 4),
      k.tone,
      8,
    )
    surface.closeTop(8)
  }
  surface.cord(
    [
      point(0, -0.021, 0.018),
      point(-0.012, -0.032, 0.041),
      point(-0.028, -0.05, 0.056),
      point(-0.038, -0.073, 0.058),
      point(-0.04, -0.08, 0.055),
    ],
    [0.019, 0.017, 0.013, 0.01, 0.001],
    joint,
    k.tone,
    9,
  )
  surface.closeTop(9)
}

// The right-hand bone sits at the handle centre, 130 mm below the blade.
// Keep clearance on either face for a shakehand grip, with the extended
// index finger on the red rubber and thumb on the opposing black face.
function gripHand(surface: Surface, k: Kit) {
  const origin = new Vector3(-0.305, 0.887, 0.02)
  const handleRadius = (y: number) => 18 - (5 * (y + 56)) / 120
  const point = (x: number, y: number, z: number): Point => [
    origin.x + x / 1000,
    origin.y + y / 1000,
    origin.z + z / 1000,
  ]
  const joint = 'rightHand'

  // Across the knuckle roots the fingers share the palm's broad surface.
  // Fade this normal field before reaching the gaps between the digits.
  function join([px, py, pz]: Point) {
    const x = (px - origin.x) * 1000,
      y = (py - origin.y) * 1000,
      z = (pz - origin.z) * 1000
    const weight =
      (1 - MathUtils.smoothstep(x, z < 0 ? -13 : -22, z < 0 ? 1 : -4)) *
      MathUtils.smoothstep(Math.abs(z), 3, 15) *
      (1 - MathUtils.smoothstep(Math.abs(y), 26, 44))
    if (weight > 0) {
      return {
        direction: new Vector3(
          (x + 24) / 27,
          (y + 3) / 47,
          (z + 8) / 25,
        ).normalize(),
        weight,
      }
    }
  }

  // One continuous section through the thenar and hypothenar pads.
  // y, centre x/z and radii in the handle frame, in millimetres.
  const palm = [
    [-46, -34, -8, 0, 0],
    [-43, -34, -8, 9, 12],
    [-37, -34, -9, 15, 21],
    [-30, -34, -10, 19, 27],
    [-20, -34, -11, 22, 31],
    [-8, -34, -12, 24, 34],
    [4, -33, -12, 24, 35],
    [15, -31, -11, 24, 34],
    [24, -29, -10, 22, 31],
    [32, -27, -8, 18, 25],
    [39, -23, -6, 12, 18],
    [44, -21, -4, 0, 0],
  ]
  surface.grid(18, palm.length - 1, (u, v) => {
    const [y, cx, cz, w, d] = palm[Math.round(v * (palm.length - 1))]
    // Land the inner seam on the facet ridge so adjacent triangles
    // follow the wood instead of taking a chord through its centre.
    const a = u * 2 * Math.PI + (d ? Math.acos(-cz / d) : 0)
    const z = cz + d * Math.cos(a)
    // Palm contacts two facets on the side of the flared handle.
    const handle = handleRadius(y)
    const limit = -handle + Math.min(5, Math.abs(z) * 0.36) - 0.15
    const x = Math.min(cx + w * Math.sin(a), limit)
    const p = point(x, y, z)
    return [p, joint, k.tone, join(p)]
  })
  // Cross sections follow the actual vertices of the 12-sided wood.
  // The inner pad spans the facets while the dorsal surface follows a
  // rounder arc. Give the three fingertips different reach and elevation.
  const skin = new Color(k.tone)
  const nail = skin.clone().lerp(new Color(0xf7b8ad), 0.22)
  const edge = nail.clone().lerp(new Color(0xf8dfc9), 0.38)
  // Put the middle of each plate on a skin ring. Straddling this
  // ridge with an uninterrupted chord cuts a hole in a bent nail.
  function nailPlate(
    surfacePoint: (row: number, turn: number, offset: number) => Point,
    ridge: number,
    base: number,
    tip: number,
  ) {
    surface.grid(
      4,
      4,
      (u, v) => {
        const arc = 2 * u - 1
        const length = 2 * v - 1
        const row =
          ridge + length * (length < 0 ? base : tip) * (1 - 0.2 * arc ** 2)
        const width = 0.099 * (1 - 0.16 * length ** 4)
        const rise = 0.00028 + 0.00034 * (1 - arc ** 2) * (1 - length ** 2)
        const tint = (v === 1 ? edge : nail)
          .clone()
          .lerp(skin, v === 0 ? 0.5 : 0.28 * arc ** 2)
        return [surfacePoint(row, width * arc, rise), joint, tint]
      },
      false,
    )
  }
  for (let i = 0; i < 3; i++) {
    const scale = [1, 0.925, 0.815][i]
    const y = [18, -1.6, -19.4][i]
    const reach = [1, 0.73, 0.36][i]
    // Position in facets, centre height, half width, and knuckle depth.
    // Let the fifth digit approach at a shallower angle than the middle.
    const rings = [
      [-3, 2.8 - 1.4 * i, 13, 12],
      [-2, 2.6 - 1.1 * i, 12.5, 12.6],
      [-1, 1.3 - 0.7 * i, 11, 10.3],
      [0, -0.4 - 0.4 * i, 10, 9],
      [1, -2.1, 10.4, 10.65],
      [2, -3.5, 10.2, 10.1],
      [2.5, -4.1, 9.7, 9.54],
      [3, -4.7, 9.3, 8.6],
      [4, -5.8 + 0.45 * i, 8.8, 8.2],
      [4 + reach, -6.6 + 0.8 * i, 7.8, 7.1],
      [4 + reach, -6.9 + 0.9 * i, 5.8, 5.3],
      [4 + reach, -6.9 + 0.9 * i, 0, 0],
    ].map(([step, height, width, depth], row) => {
      const cy = y + height
      const r = depth * scale
      const radius = handleRadius(cy)
      const a = (step * Math.PI) / 6
      // Interpolate along the final facet for the two shorter fingers.
      const f = step - Math.floor(step)
      const b = (Math.floor(step) * Math.PI) / 6
      const x =
        radius * MathUtils.lerp(Math.sin(b), Math.sin(b + Math.PI / 6), f)
      const z =
        0.73 *
        radius *
        MathUtils.lerp(Math.cos(b), Math.cos(b + Math.PI / 6), f)
      const nx = Math.sin(a),
        nz = Math.cos(a) / 0.73
      const length = Math.hypot(nx, nz)
      const offset = r + 0.34
      const cx = row === 0 ? -34 : row === 1 ? -24 : x + (offset * nx) / length
      const cz = row === 0 ? 3 : row === 1 ? 16 : z + (offset * nz) / length
      const tip = row === 10 ? 3.5 : row === 11 ? 5.8 : 0
      return {
        center: new Vector3(...point(cx - tip, cy, cz - tip)),
        nx: nx / length,
        nz: nz / length,
        width: width * scale,
        r,
      }
    })
    const digit = surface.sweep(
      10,
      rings.map((ring) => ring.center),
      (u, v) => {
        const row = Math.round(v * (rings.length - 1))
        const { center, nx, nz, width, r } = rings[row]
        const a = u * 2 * Math.PI
        const side = Math.sin(a),
          out = Math.cos(a)
        // Flatten the soft pad against the wood, leaving the nail side round.
        const pad = out < 0 ? (1 + out) ** 2 - 1 : out
        const radial = (r * pad) / 1000
        const p: Point = [
          center.x + nx * radial,
          center.y - (width * side) / 1000,
          center.z + nz * radial,
        ]
        const fold = row === 3 || row === 7 ? 0.14 : 0
        const shade = 1 - 0.36 * side ** 4 - fold
        const flushed = row === 4 || row === 5 || row >= 9
        const color = skin.clone().multiplyScalar(shade)
        if (flushed) color.g *= 0.89
        return [p, joint, color, join(p)]
      },
    )
    nailPlate(digit, 8, 0.26, 0.82 + 0.07 * i)
  }
  // Opposing digits on the red and black rubber. Each cross section
  // specifies x/y, half width and the inner/outer distance from the
  // blade midplane. Follow the thicker shaft before landing on the face.
  type PadSection = [
    x: number,
    y: number,
    halfWidth: number,
    pad: number,
    back: number,
  ]
  function facePad(sign: -1 | 1, sections: PadSection[]) {
    const centers = sections.map(
      ([x, y, , pad, back]) =>
        new Vector3(...point(x, y, sign * (pad + back) * 0.5)),
    )
    return surface.sweep(10, centers, (u, v) => {
      const i = Math.round(v * (sections.length - 1))
      const [x, y, width, pad, back] = sections[i]
      const prev = sections[Math.max(0, i - 1)]
      const next = sections[Math.min(i + 1, sections.length - 1)]
      const dx = next[0] - prev[0],
        dy = next[1] - prev[1]
      const angle = u * 2 * Math.PI
      const side = (sign * Math.sin(angle) * width) / Math.hypot(dx, dy)
      const facing = 1 + Math.cos(angle)
      // Compress the pad, preserving the convex nail bed on top.
      const t = i >= 6 && facing < 1 ? facing ** 3 : facing
      const z = sign * MathUtils.lerp(pad, back, 0.5 * t)
      const shade = i === 6 ? 0.92 : 1
      const p = point(x + side * dy, y - side * dx, z)
      return [p, joint, skin.clone().multiplyScalar(shade), join(p)]
    })
  }
  const index = facePad(1, [
    [-33, 18, 10, 1, 19],
    [-30, 29, 13, 4, 25],
    [-22, 37, 12.5, 9.5, 30],
    [-12, 43, 11.7, 10.4, 30.5],
    [0, 47, 10.1, 10.25, 29],
    [13, 53.5, 10.35, 9.9, 28],
    [25, 61, 9.2, 6.55, 25.2],
    [36, 69, 8.9, 6.1, 23],
    [43, 72, 8.2, 6.1, 21],
    [48, 73, 5.8, 7.3, 18.4],
    [51, 73, 0, 12, 12],
  ])
  nailPlate(index, 8, 0.94, 0.86)
  const thumb = facePad(-1, [
    [-34, -4, 13, 10, 37],
    [-30, 7, 16, 11, 43],
    [-21, 17, 16, 12, 44],
    [-11, 28, 14.6, 11.2, 39],
    [0, 39, 12.6, 10.5, 34],
    [9, 49, 10.8, 9.85, 31],
    [17, 55, 10.8, 8.9, 27],
    [22, 61, 10.5, 6.12, 25],
    [27, 65, 8.3, 6.11, 22],
    [30, 67, 5.3, 7.2, 19],
    [32, 68, 0, 12, 12],
  ])
  nailPlate(thumb, 7, 0.94, 0.9)
}
