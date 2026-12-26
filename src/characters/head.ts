import { Color } from 'three'
import type { Kit } from './body'
import type { Ring, Surface } from './surface'

/** Original anatomical cross sections. Chin to crown, in metres. */
export function head(skin: Surface, hair: Surface, eyes: Surface, k: Kit) {
  const rings: Ring[] = [
    [1.531, 0.016, 0.018, 0, 0.067],
    [1.539, 0.036, 0.044, 0, 0.048],
    [1.55, 0.048, 0.062, 0, 0.033],
    [1.566, 0.061, 0.074, 0, 0.023],
    [1.58, 0.066, 0.08, 0, 0.016],
    [1.59, 0.067, 0.083, 0, 0.012],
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
  const lips = new Color(k.tone).multiply(new Color(0xe0a7b0))
  const crease = new Color(k.tone).multiplyScalar(0.32)
  skin.loft(
    rings,
    'head',
    k.tone,
    (p, a, i) => {
      if (Math.cos(a) < 0) return
      const x = Math.abs(p[0])
      // Zygomatic ridge, eye sockets, nasal bridge and philtrum.
      const gaussian = (centre: number, width: number) =>
        Math.exp(-(((x - centre) / width) ** 2))
      p[2] += gaussian(0.042, 0.021) * ([0.006, 0.01, 0.007][i - 6] ?? 0)
      p[2] -= gaussian(0.032, 0.019) * ([0.006, 0.008, 0.003][i - 9] ?? 0)
      p[2] +=
        gaussian(0, 0.011) *
        ([0.003, 0.02, 0.027, 0.021, 0.014, 0.009, 0.006, 0.002][i - 5] ?? 0)
      p[2] += gaussian(0.031, 0.021) * (i === 12 ? 0.005 : 0)
      p[2] += gaussian(0, 0.024) * (i === 3 ? 0.004 : 0)
      if ((i === 9 || i === 10) && x > 0.017 && x < 0.052)
        return new Color(k.tone).multiplyScalar(0.7)
      return
    },
    skin.detail * 2,
  )
  for (const s of [-1, 1]) {
    skin.oval([s * 0.075, 1.623, 0], [0.014, 0.032, 0.019], 'head', k.tone)
    skin.oval([s * 0.085, 1.625, 0.006], [0.005, 0.019, 0.011], 'head', crease)
    skin.oval([s * 0.011, 1.604, 0.101], [0.007, 0.007, 0.008], 'head', k.tone)
    skin.oval([s * 0.009, 1.6, 0.108], [0.004, 0.002, 0.003], 'head', crease)
    // Almond-shaped sclera, iris, eyelid and tapered brow.
    eyes.oval(
      [s * 0.031, 1.643, 0.079],
      [0.014, 0.0055, 0.007],
      'head',
      0xddd6cc,
      14,
    )
    eyes.oval([s * 0.03, 1.643, 0.085], [0.005, 0.005, 0.002], 'head', 0x3e261b)
    eyes.oval(
      [s * 0.03, 1.643, 0.0863],
      [0.0024, 0.0024, 0.001],
      'head',
      0x120e0f,
      8,
    )
    skin.cord(
      [
        [s * 0.016, 1.641, 0.085],
        [s * 0.026, 1.647, 0.086],
        [s * 0.035, 1.648, 0.084],
        [s * 0.046, 1.645, 0.08],
      ],
      [0.001, 0.002, 0.002, 0.001],
      'head',
      crease,
    )
    hair.cord(
      [
        [s * 0.013, 1.658, 0.097],
        [s * 0.025, 1.663, 0.094],
        [s * 0.041, 1.666, 0.087],
        [s * 0.054, 1.662, 0.075],
      ],
      [0.002, 0.004, 0.003, 0.0006],
      'head',
      k.hair,
    )
  }
  skin.oval([0, 1.575, 0.096], [0.021, 0.005, 0.005], 'head', lips)
  skin.oval([0, 1.568, 0.097], [0.018, 0.004, 0.005], 'head', lips)
  skin.cord(
    [
      [-0.021, 1.571, 0.094],
      [-0.012, 1.572, 0.1],
      [0, 1.571, 0.102],
      [0.012, 1.572, 0.1],
      [0.021, 1.571, 0.094],
    ],
    [0.0005, 0.001, 0.001, 0.001, 0.0005],
    'head',
    crease,
  )
  const high = k.shirt === 0x116094 ? 0.008 : 0.02
  const shine = new Color(k.hair).multiplyScalar(1.45)
  hair.grid(hair.detail * 2, 13, (u, v) => {
    const a = 2 * Math.PI * u,
      front = Math.cos(a),
      side = Math.sin(a)
    const base =
      front > 0
        ? 0.14 + 0.38 * front - 0.19 * Math.abs(side) ** 8
        : -0.05 + 0.67 * front
    const t = base + (Math.PI / 2 - base) * v
    const r = Math.cos(t) * (1.067 + 0.018 * Math.cos(19 * a + v * 4))
    return [
      [
        0.077 * side * r + 0.012 * v * v,
        1.653 + (0.117 + high) * Math.sin(t),
        0.096 * front * r + 0.008 * v,
      ],
      'head',
      Math.cos(17 * a + v * 6) > 0.5 ? shine : k.hair,
    ]
  })
}
