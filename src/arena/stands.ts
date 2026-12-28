import { sectionPlate } from './marks'
import type { Venue } from './venue'
import type { Parts, Point } from './batches'
import { boundaries } from './court'
import { rise, tread } from './terrace'

const landing = 2.15,
  rake = 2 * rise,
  run = 2 * tread,
  rows = 7
const rear = landing + rows * run + 1.5
const aisleWidth = 1.06
const aisleFraction = 0.32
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
      if (Math.abs(Math.abs(x) - span * aisleFraction) < 0.75) continue
      if (side % 2 === 0 && Math.abs(x) < 1.1) continue
      visit([x, y, z], row, column)
    }
  }
}

function tier(p: Parts, span: number, side: number, venue: Venue) {
  const graphite = venue.name === 'graphite'
  const light = graphite ? 'display' : 'diode'
  const lane = span * aisleFraction
  const half = aisleWidth / 2
  const outer = lane + half
  // Set the flight slightly behind the row face so the entry marker and
  // nosing fit within the riser. The seating datum and crowd stay fixed.
  const inset = 0.074
  for (let row = 0; row < rows; row++) {
    const y = (row + 1) * rake
    const z = -landing - run * row
    // Alternating spans tile the four corners without coincident top faces.
    const end = span / 2 - z + (side % 2 === 0 ? run : 0)
    const depth = row === 0 ? rake + 0.012 : rake
    p.solid('terrace', 'seating', venue.riser, [0, y, z], [2 * (lane - half), depth, run])
    for (const s of [-1, 1]) {
      const x = (s * (end + outer)) / 2
      p.solid('terrace', 'seating', venue.riser, [x, y, z], [end - outer, depth, run])
    }
  }
  for (const s of [-1, 1]) {
    const x = s * lane
    for (let i = 0; i < rows * 2; i++) {
      const y = (i + 1) * rise
      const z = -landing - inset - (i - 1) * tread
      const length = i === rows * 2 - 1 ? run - inset : tread
      p.solid(
        'terrace',
        'seating',
        graphite ? 0x393639 : 0x354456,
        [x, y, z],
        [aisleWidth, i ? rise : rise + 0.012, length],
      )
      p.solid(
        'nosing',
        light,
        venue.stair,
        [x, y + 0.001, z + 0.001],
        [aisleWidth - 0.06, graphite ? 0.011 : 0.016, 0.035],
        undefined,
        'aisle-guides',
      )
    }
    // Keep the centre open. Break the outer rail for access to each row.
    for (let row = 0; row < rows - 1; row++) {
      p.solid(
        'grab',
        'alloy',
        0x7f91a0,
        [x + s * 0.48, (row + 1) * rake, -landing - inset - row * run],
        [1, 1, 1],
        undefined,
        'aisle-rails',
      )
    }
    const section = side * 2 + (s > 0 ? 1 : 0)
    sectionPlate(p, section, [x, rise * 1.5, -landing - inset + 0.012], venue.ribbon, 'riser')
    sectionPlate(p, section, [x + s * 0.655, 1.1, -landing + 0.09], venue.ribbon, 'post')
  }
  // Darken the upper two rows beneath the canopy. The lighter shells
  // mark the aisle seats without adding another batch.
  const [lower, middle, upper, endSeat] = graphite
    ? [0x2d2d32, 0x22252b, 0x191c22, 0x3d4146]
    : [0x233951, 0x1c3046, 0x182638, 0x304e62]
  forEachSeat(span, side, ([x, y, z], row) => {
    const aisle = Math.abs(Math.abs(x) - lane) < 1
    const shell = aisle ? endSeat : row < 2 ? lower : row < 5 ? middle : upper
    p.solid('seat', 'seating', shell, [x, y, z], [1, 1, 1], undefined, 'seat-pans')
  })
}

// Size the bays *between* openings. Skipping every stock panel that touches
// a stair leaves whole front-row seats without a guard on the longer banks.
function balustrade(p: Parts, span: number, side: number, venue: Venue) {
  const lane = span * aisleFraction
  const opening = aisleWidth / 2 + 0.035
  const front = -landing + 0.055
  const corner = span / 2 - front
  const top = rake + 1
  function guard(start: number, end: number) {
    const width = end - start
    const panels = Math.ceil(width / 1.28)
    const pitch = width / panels
    const centre = (start + end) / 2
    p.box('alloy', steel, [centre, top, front], [width, 0.039, 0.052])
    p.box('alloy', edge, [centre, rake + 0.021, front], [width, 0.057, 0.05])
    for (let i = 0; i <= panels; i++) {
      const x = start + i * pitch
      // Share the mullion at each joint. Only the end banks own the corners.
      if (side % 2 === 0 || Math.abs(x) < corner - 0.001) {
        p.solid('open-beam', 'alloy', steel, [x, rake + 0.44, front], [0.034, 1.11, 0.043])
        p.box('alloy', edge, [x, rake - 0.072, front - 0.021], [0.074, 0.129, 0.092])
      }
      if (i < panels)
        p.solid(
          'pane',
          'glass',
          venue.glass,
          [x + pitch / 2, rake + 0.515, front],
          [pitch - 0.034, 0.94, 0.02],
          undefined,
          'glass-block',
        )
    }
  }
  guard(-corner, -lane - opening)
  if (side % 2) guard(-lane + opening, lane - opening)
  else {
    // The two endline camera decks are two metres wide.
    guard(-lane + opening, -1.04)
    guard(1.04, lane - opening)
  }
  guard(lane + opening, corner)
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
  // The lower panels stand proud of the rear wall, with a shadow gap
  // beneath the balcony. Return them into the recess on each jamb.
  const lane = span * aisleFraction
  const bay = 1.02
  const outer = full / 2 - (side % 2 ? 0.255 : 0)
  const wall = (start: number, end: number) =>
    p.solid(
      'terrace',
      'seating',
      venue.name === 'graphite' ? 0x373339 : 0x303f51,
      [(start + end) / 2, y + 2.08, -rear + 0.255],
      [end - start, 2.08, 0.26],
    )
  wall(-outer, -lane - bay)
  wall(-lane + bay, lane - bay)
  wall(lane + bay, outer)
  // Four portal piers per stand line up with the upper structure.
  for (const sign of [-1, 1]) {
    const x = sign * lane
    for (const hand of [-1, 1]) {
      p.solid(
        'terrace',
        'seating',
        0x485463,
        [x + hand * bay, 10, -rear + 0.34],
        [0.19, 10 - y, 0.345],
      )
    }
    // Recessed canopy and down-facing diffuser above each pair of doors.
    p.box('alloy', steel, [x, 4.995, -rear + 0.32], [2.22, 0.082, 0.65])
    p.box('diode', 0x89b3bd, [x, 4.954, -rear + 0.563], [1.68, 0.025, 0.132])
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
      p.box('diode', 0x294351, [centre, y + 1.588, front + 0.04], [0.304, 0.533, 0.006])
      p.solid(
        'pane',
        'glass',
        venue.glass,
        [centre, y + 1.588, front + 0.047],
        [0.304, 0.533, 0.008],
        undefined,
        'glass-block',
      )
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
      p.span('alloy', steel, [i * 1.4, y, z], [(i + 1) * 1.4, 20 - y, z], 0.068, 0.068, 'open-beam')
    }
  }
}
