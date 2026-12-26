import { sectionPlate } from './marks'
import type { Venue } from './venue'
import type { Parts, Point } from './batches'
import { boundaries } from './court'

const landing = 2.15,
  rake = 0.365,
  run = 0.88,
  rows = 7
const rear = landing + rows * run + 1.5
const steel = 0x465264,
  basalt = 0x161d2a,
  edge = 0x506577

// Reserve the centre lane for a production riser at each end. Two separate
// staircases per stand lead to the landing beside the glazed balustrades.
export function forEachSeat(
  span: number,
  side: number,
  visit: (centre: Point, row: number, seat: number) => void,
) {
  for (let row = 0; row < rows; row++) {
    const y = (row + 1) * rake
    const z = -landing - (row + 0.61) * run
    const limit = Math.floor((span / 2 + landing + run * row - 0.19) / 0.55)
    for (let column = -limit; column < limit; column++) {
      const x = (column + 0.5) * 0.55
      if (Math.abs(Math.abs(x) - span * 0.32) < 0.75) continue
      if (side % 2 === 0 && Math.abs(x) < 1.1) continue
      visit([x, y, z], row, column)
    }
  }
}

function tier(p: Parts, span: number, side: number, venue: Venue) {
  const graphite = venue.name === 'graphite'
  const light = graphite ? 'display' : 'diode'
  const lane = span * 0.32
  for (let row = 0; row < rows; row++) {
    const y = (row + 1) * rake,
      z = -landing - run * row
    // Alternating spans tile the four corners without coincident top faces.
    const width = span + 2 * (-z + (side % 2 === 0 ? run : 0))
    p.box('vinyl', venue.riser, [0, (y - 0.012) / 2, z - run / 2], [width, y + 0.012, run])
    p.box('alloy', edge, [0, y - 0.028, z + 0.004], [width - 0.05, 0.04, 0.012])
    for (const s of [-1, 1]) {
      const x = s * lane
      p.box('vinyl', 0x263348, [x, y - rake * 0.75, z + run * 0.25], [1.06, rake / 2, run / 2])
      p.box(
        light,
        venue.stair,
        [x, y - rake / 2, z + run * 0.48],
        [1.05, graphite ? 0.014 : 0.009, 0.026],
        undefined,
        'aisle-guides',
      )
      p.box(
        light,
        venue.stair,
        [x, y, z - 0.014],
        [1.05, graphite ? 0.014 : 0.009, 0.026],
        undefined,
        'aisle-guides',
      )
      if (row % 2 === 0) p.box('alloy', steel, [x, y + 0.44, z - 0.1], [0.042, 0.89, 0.042])
    }
  }
  for (const s of [-1, 1]) {
    const x = s * lane
    sectionPlate(p, side * 2 + (s > 0 ? 1 : 0), x, -landing - 0.062, venue.ribbon)
    p.span(
      'alloy',
      edge,
      [x, rake + 0.88, -landing - 0.1],
      [x, rows * rake + 0.88, -landing - run * (rows - 1) - 0.1],
      0.05,
    )
  }
  forEachSeat(span, side, ([x, y, z], row, column) => {
    const base = row % 3 === 2 ? 0x203347 : 0x19293d
    const shell = graphite
      ? (column + row) % 5
        ? 0x191b21
        : 0x272b31
      : (column + row) % 7 === 0
        ? 0x355060
        : base
    p.solid('seat', 'seating', shell, [x, y, z], [1, 1, 1], undefined, 'seat-pans')
  })
}

function balustrade(p: Parts, span: number, side: number, venue: Venue) {
  const width = span + 2 * (landing - 0.14)
  const sections = Math.ceil(width / 1.28)
  const pitch = width / sections
  for (let i = 0; i < sections; i++) {
    const x = (i + 0.5) * pitch - width / 2
    if (
      Math.abs(Math.abs(x) - span * 0.32) < pitch / 2 + 0.55 ||
      (side % 2 === 0 && Math.abs(x) < pitch / 2 + 1.1)
    )
      continue
    p.box('glass', venue.glass, [x, 0.854, -landing + 0.055], [pitch - 0.026, 0.96, 0.02])
    p.box('alloy', steel, [x, 1.345, -landing + 0.055], [pitch, 0.04, 0.048])
    for (const s of [-1, 1]) {
      const post = x + s * (pitch / 2 - 0.029)
      p.box('alloy', steel, [post, 0.834, -landing + 0.035], [0.026, 1, 0.039])
      p.box('alloy', edge, [post, 0.649, -landing + 0.077], [0.043, 0.058, 0.049])
    }
  }
}

function enclosure(p: Parts, span: number, side: number, venue: Venue) {
  const full = span + 2 * rear
  const y = rows * rake
  p.box('vinyl', basalt, [0, y / 2, -rear + 0.75], [full - (side % 2 ? 3 : 0), y, 1.5])
  p.box('vinyl', 0x0d121e, [0, 5.82, -rear - 0.1], [full + 0.2, 11.7, 0.2])
  p.box('alloy', 0x293946, [0, 5.29, -rear + 0.265], [full, 0.54, 0.55])
  p.box(
    venue.name === 'graphite' ? 'display' : 'diode',
    venue.name === 'graphite' ? venue.ribbon : 0x398f99,
    [0, 5.13, -rear + 0.549],
    [full - 0.3, 0.039, 0.018],
  )
  p.box('alloy', edge, [0, 5.58, -rear + 0.25], [full, 0.05, 0.59])
  for (let i = -5; i <= 5; i++) {
    const x = (full * i) / 11
    p.box('lacquer', 0x202734, [x, 7.79, -rear + 0.095], [0.19, 4.42, 0.22])
    p.box('vinyl', 0x1e2635, [x, 3.49, -rear + 0.016], [full / 11 - 0.1, 1.73, 0.08])
  }
  // The landing continues to the two full-height doors at each bank.
  // Leave the centre free above the endline camera risers.
  for (const sign of [-1, 1]) {
    const x = sign * span * 0.32
    const front = -rear + 0.129
    for (const hand of [-1, 1]) {
      const centre = x + hand * 0.377
      p.box(
        'lacquer',
        0x111924,
        [centre, y + 1.044, front],
        [0.746, 2.088, 0.08],
        undefined,
        'concourse-doors',
      )
      p.box('alloy', steel, [x + hand * 0.78, y + 1.077, front + 0.028], [0.064, 2.154, 0.153])
      p.box('alloy', edge, [centre, y + 1.034, front + 0.084], [0.633, 0.065, 0.096])
      p.box('glass', venue.glass, [centre, y + 1.588, front + 0.044], [0.304, 0.533, 0.006])
    }
    p.box('alloy', steel, [x, y + 2.12, front + 0.029], [1.51, 0.064, 0.153])
    p.box('lacquer', basalt, [x, y + 2.247, front + 0.034], [0.57, 0.18, 0.133])
    p.box('diode', 0x287b72, [x, y + 2.247, front + 0.106], [0.496, 0.128, 0.017])
    for (const d of [-1, 1])
      p.span(
        'diode',
        0xdaefe9,
        [x + d * 0.065, y + 2.217, front + 0.119],
        [x, y + 2.278, front + 0.119],
        0.019,
        0.007,
      )
  }
}

export function makeStands(p: Parts, venue: Venue) {
  boundaries(p, (span, side) => {
    tier(p, span, side, venue)
    balustrade(p, span, side, venue)
    enclosure(p, span, side, venue)
  })
  p.box('vinyl', 0x0d1119, [0, 11.64, 0], [30, 0.18, 36])
  for (let z = -15; z <= 15; z += 5) {
    for (const height of [9.55, 10.45]) p.box('alloy', steel, [0, height, z], [28, 0.13, 0.13])
    for (let i = -10; i < 10; i++) {
      const y = i % 2 === 0 ? 9.55 : 10.45
      p.span('alloy', steel, [i * 1.4, y, z], [(i + 1) * 1.4, 20 - y, z], 0.068)
    }
  }
}
