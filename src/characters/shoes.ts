import type { Kit } from './body'
import type { Point } from './surface'
import type { ShoeFinish, ShoeSurface } from './shoeSurface'

// Design dimensions in mm, not measurements from footage. The +Z last is
// centred on the bind ankle. Its narrower heel, medial arch and big toe
// mirror across the athlete. Lift is relative to the two floor patches.
type Section = [z: number, halfWidth: number, centre: number, lift: number]
const last: Section[] = [
  [-74, 0, 0, 6],
  [-67, 24, 0, 2],
  [-56, 37, 0, 0],
  [-28, 45, 0, 0],
  [6, 47, 0, 0],
  [31, 45, 3, 1.5],
  [54, 44, 6, 3.5],
  [77, 48, 5, 1.5],
  [101, 54, 3, 0],
  [126, 56, 1, 0],
  [150, 54, -1, 0],
  [169, 47, -4, 0],
  [184, 36, -7, 4],
  [194, 21, -10, 9],
  [198, 0, -11, 13],
]
const end = last.length - 1
// Half contours of the upper from Achilles to toe, [width, height, depth].
// The last two entries of throat and collar define the tongue edges and centre.
const vamp: Point[] = [
  [0, 71, -71],
  [23, 68, -64],
  [37, 64, -48],
  [42, 60, -25],
  [43, 58, 0],
  [43, 57, 23],
  [43, 57, 46],
  [43, 56, 68],
  [45, 54, 88],
  [46, 53, 109],
  [45, 51, 129],
  [40, 51, 148],
  [32, 53, 161],
  [17, 54, 170],
  [0, 55, 173],
]
const throat: Point[] = [
  [0, 91, -66],
  [16, 90, -63],
  [29, 87, -53],
  [39, 84, -37],
  [44, 81, -17],
  [44, 79, 4],
  [43, 78, 24],
  [42, 77, 44],
  [41, 75, 61],
  [40, 70, 79],
  [38, 66, 96],
  [34, 63, 115],
  [28, 61, 130],
  [19, 62, 142],
  [0, 65, 144],
]
const collar: Point[] = [
  [0, 113, -58],
  [11, 112, -56],
  [21, 109, -52],
  [31, 105, -44],
  [39, 102, -32],
  [44, 100, -18],
  [46, 98, -5],
  [46, 98, 6],
  [44, 99, 17],
  [41, 100, 27],
  [37, 102, 36],
  [33, 104, 44],
  [28, 106, 51],
  [22, 109, 56],
  [0, 114, 59],
]
const foam = 0xeeeae0
const weave = 0xe2e6e5
const seamShade = 0xc5cdd0
const rubber = 0xbc814b

function between(a: Point, b: Point, t: number): Point {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]
}

export function courtShoe(
  shoes: ShoeSurface,
  side: 'left' | 'right',
  kit: Kit,
) {
  const match = shoes.detail === 24
  const foot = `${side}Foot` as const
  const sign = side === 'left' ? 1 : -1
  const point = (x: number, y: number, z: number): Point => [
    (143 * sign + x) * 0.001,
    y * 0.001,
    z * 0.001,
  ]
  type Row = (i: number, flank: number) => Point

  function band(
    finish: ShoeFinish,
    rows: Row[],
    color: (row: number) => number,
  ) {
    shoes.piece(finish, end * 2, rows.length - 1, (u, v) => {
      const k = Math.round(u * end * 2)
      const i = Math.min(k, end * 2 - k)
      const row = Math.round(v * (rows.length - 1))
      return [rows[row](i, k < end ? -1 : 1), foot, color(row)]
    })
  }

  // Split on the panel boundaries for crisp changes of dye and finish.
  // Both flanks use the same seam points, with opposite winding.
  function panels(
    finish: ShoeFinish,
    rows: Row[],
    start: number,
    stop: number,
    color: number | number[],
  ) {
    const strip = (from: number, to: number) => {
      shoes.piece(
        finish,
        to - from,
        rows.length - 1,
        (u, v) => {
          const k = from + Math.round(u * (to - from))
          const i = Math.min(Math.abs(k), 2 * end - k)
          const row = Math.round(v * (rows.length - 1))
          return [
            rows[row](i, k < 0 || k > end ? 1 : -1),
            foot,
            typeof color === 'number' ? color : color[row],
          ]
        },
        false,
      )
    }
    if (!start) strip(-stop, stop)
    else if (stop === end) strip(start, 2 * end - start)
    else {
      strip(start, stop)
      strip(-stop, -start)
    }
  }

  const sole =
    (width: number, height: number): Row =>
    (i, flank) => {
      const [z, w, centre, lift] = last[i]
      return point(
        centre * sign + flank * width * w,
        height + lift,
        60 + (z - 60) * width,
      )
    }
  const profile =
    (ring: Point[], scale = 1, drop = 0): Row =>
    (i, flank) => {
      const [w, y, z] = ring[i]
      const shift = last[i][2] * Math.max(0, (z - 60) / 130)
      return point(flank * w * scale + sign * shift, y - drop, z * scale)
    }

  // At each side the tread and sidewall share the same line segments.
  // The heel and forefoot chevrons reverse direction across the arch.
  const base = sole(0.96, 3)
  const lip = sole(1, 9)
  const seat: Row = (i, flank) => {
    const [z, width, centre, lift] = last[i]
    const height = 18 + Math.max(0, (70 - z) * 0.045) + lift * 0.88
    return point(
      centre * sign + flank * width * 0.95,
      height,
      60 + (z - 60) * 0.985,
    )
  }
  // Integer rows form groove valleys. Each intermediate pair bounds a lug.
  const tread: number[] = [0]
  for (let i = 0; i < end; i++) {
    if ((i >= 1 && i < 5) || (i >= 7 && i < 12)) {
      tread.push(i + 0.16, i + 0.84)
    }
    tread.push(i + 1)
  }
  const edgePoint = (along: number, x: number) => {
    const i = Math.min(end - 1, Math.floor(along))
    return between(base(i, x), base(i + 1, x), along - i)
  }
  const columns = [-1, -0.88, 0, 0.88, 1]
  shoes.piece(
    'rubber',
    4,
    tread.length - 1,
    (u, v) => {
      const row = tread[Math.round(v * (tread.length - 1))]
      const arch = row >= 5 && row <= 7
      const tip = u === 0.5 && !arch && row > 0 && row < end
      const along = row + (tip ? (row < 5 ? -0.33 : 0.33) : 0)
      const x = columns[u * 4]
      const p = edgePoint(along, x)
      const pad = !Number.isInteger(row) && Math.abs(x) !== 1
      // Each pad edge follows one section's rocker across its whole width.
      // Interpolating the chevron tip would tilt a loaded edge off the court.
      if (pad) p[1] = last[Math.round(row)][3] * 0.001
      return [p, foot, arch ? 0x38414c : pad ? 0xd5995c : 0x855333]
    },
    false,
  )

  // Reuse every tread boundary sample. Collapse the extra points into the
  // coarser perimeter at the bevel, avoiding T-junctions along the rubber.
  const bevel = sole(0.99, 5.5)
  const steps = tread.length - 1
  shoes.piece('rubber', steps * 2, match ? 2 : 1, (u, v) => {
    const k = Math.round(u * steps * 2)
    const row = tread[Math.min(k, steps * 2 - k)]
    const flank = k < steps ? -1 : 1
    if (v === 0) return [edgePoint(row, flank), foot, 0x965c35]
    const ring = v === 1 ? lip : bevel
    return [ring(Math.round(row), flank), foot, rubber]
  })
  band('foam', match ? [lip, sole(1, 11), seat] : [lip, seat], (r) =>
    r === 0 ? 0xc3c4bd : foam,
  )

  // Sew the heel counter, side support and raised toe guard directly into
  // the shell. The two support seams taper together at station 12.
  const mid = profile(vamp)
  const tongue = profile(throat)
  const seam =
    (heights: number[]): Row =>
    (i, flank) => {
      const a = seat(i, flank),
        b = mid(i, flank)
      const y = heights[i] * 0.001
      const t = (y - a[1]) / (b[1] - a[1])
      return between(a, b, t)
    }
  const lower = seam([38, 37, 35, 31, 25, 24, 25, 28, 32, 30, 27, 25, 29])
  const support = seam([62, 60, 54, 47, 38, 34, 36, 43, 49, 44, 34, 27, 29])
  const welt = seam([
    65, 63, 57, 50, 41, 37, 39, 46, 51, 46, 36, 29, 29, 33, 37,
  ])
  panels('guard', [seat, lower], 0, 4, kit.ink)
  panels('mesh', [seat, lower], 4, 12, [seamShade, 0xd7dcde])
  panels('guard', [lower, support], 0, 12, kit.shirt)
  panels('guard', [support, welt], 0, 12, kit.trim)
  panels('guard', [seat, welt], 12, end, 0xbac5cc)
  panels('guard', [welt, mid, tongue], 0, 3, kit.shirt)

  const toeBox: Row = (i, flank) => {
    const a = welt(i, flank)
    const b = mid(i, flank)
    if (i <= 9) return a
    const curve = between(a, b, 0.62)
    const t = (i - 9) / (end - 9)
    curve[0] += flank * 0.0025 * Math.sin(t * Math.PI)
    curve[2] += t * 0.005
    curve[1] += t * 0.002
    return curve
  }
  panels('mesh', [welt, toeBox, mid, tongue], 3, end, [
    seamShade,
    0xd9e0e3,
    weave,
    0xd6dcde,
  ])

  const rim = profile(collar)
  const throatPoint = (i: number, flank: number, t: number) =>
    between(tongue(i, flank), rim(i, flank), t)
  const pad: Row = (i, flank) => throatPoint(i, flank, 0.6 + i * 0.022)
  const upper = [tongue, pad]
  panels('guard', upper, 0, 3, kit.shirt)
  panels('mesh', upper, 3, 12, [0xd6dcde, seamShade])
  panels('guard', upper, 12, 13, kit.shirt)
  panels('lining', upper, 13, end, kit.ink)
  const lining = [
    pad,
    rim,
    profile(collar, 0.91, -2),
    profile(collar, 0.65, 18),
  ]
  band('lining', lining, (r) => (r === lining.length - 1 ? 0x171e2b : kit.ink))

  // Raised, slightly crowned flat laces. Tuck both ends under the eyestay.
  const count = match ? 5 : 4
  const spans = [-1.2, -0.84, 0, 0.84, 1.2]
  for (let row = 0; row < count; row++) {
    const height = 0.12 + row * (0.65 / (count - 1))
    for (const cross of [-1, 1]) {
      const lace = (u: number, v: number): Point => {
        const x = spans[Math.round(u * 4)]
        const flank = Math.sign(x)
        const t = height + cross * x * 0.047 + (v - 0.5) * 0.046
        const edge = throatPoint(end - 1, flank, t)
        const tip = Math.abs(x) > 1
        const p = tip
          ? between(edge, throatPoint(end - 2, flank, t), 0.48)
          : between(throatPoint(end, 1, t), edge, Math.abs(x))
        const lift = tip ? -1.6 : 1.8 + (1.35 + cross * 1.2) * (1 - x * x)
        p[1] += (lift + (v === 0.5 ? 1 : 0)) * 0.001
        return p
      }
      // Split at the edges so the underside cannot darken the crown.
      shoes.piece(
        'lace',
        4,
        2,
        (u, v) => [lace(u, v), foot, v === 0.5 ? 0xf9f8ed : 0xc8cfcd],
        false,
      )
      if (match)
        shoes.piece(
          'lace',
          4,
          1,
          (u, v) => [lace(u, 1 - v), foot, 0xaeb6b4],
          false,
        )
    }
  }
}
