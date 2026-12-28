import type { Parts, Point } from './batches'
import type { Venue } from './venue'

// Authored dimensions, in metres. These four contact centres also anchor the
// sports floor's contact darkening. Neither frame changes the playing plane.
const padX = 0.522
const railZ = 0.745
const steel = 0x293545
const dark = 0x18202c
const nickel = 0xb3c0cc
const sides = [-1, 1] as const

function member(p: Parts, color: number, position: Point, size: Point) {
  p.box('powder', color, position, size, undefined, 'table-frame', true)
}

const towardEnd: Point = [Math.PI / 2, 0, 0]
const towardSide: Point = [0, 0, -Math.PI / 2]

export function bolt(p: Parts, at: Point, rotation: Point, radius = 0.017, height = 0.009) {
  p.solid('socket', 'fitting', nickel, at, [radius, height, radius], rotation, 'table-bolts')
}

// Work in end-local coordinates. +Z always points out toward the player.
// The V feet sit inside the sill and the shoulders inside the transom.
function trestle(p: Parts, accent: number) {
  for (const side of sides) {
    const x = side * 0.166
    const topX = side * 0.511
    p.span(
      'powder',
      0x324961,
      [x, 0.095, 0],
      [topX, 0.625, 0],
      0.112,
      0.09,
      'block',
      true,
      'table-frame',
    )
    member(p, dark, [side * 0.187, 0.115, 0], [0.197, 0.071, 0.144])
    member(p, steel, [side * 0.5, 0.624, 0], [0.193, 0.093, 0.127])
    // Run an insert along each visible face of the blade. Project
    // along its transverse axis so the narrow strip stays seated on the face.
    const offset = 0.057 / Math.hypot(0.53, topX - x)
    const dx = side * 0.53 * offset,
      dy = -Math.abs(topX - x) * offset
    p.span('lacquer', accent, [x + dx, 0.095 + dy, 0], [topX + dx, 0.625 + dy, 0], 0.003, 0.024)
    p.span('lacquer', accent, [x, 0.095, 0.0455], [topX, 0.625, 0.0455], 0.014, 0.003)
    // Diagonal stays run from the longitudinal stretchers up to the
    // inner faces of the V. Both ends terminate inside the members.
    member(p, 0x334256, [side * 0.176, 0.126, -0.416], [0.118, 0.1, 0.121])
    p.span(
      'powder',
      0x586a7b,
      [x, 0.121, -0.452],
      [side * 0.396, 0.448, 0],
      0.048,
      0.036,
      'block',
      true,
      'table-frame',
    )
    bolt(p, [topX, 0.624, 0.0635], towardEnd)
    bolt(p, [side * 0.187, 0.117, 0.072], towardEnd)
  }
}

// The two scissor blades have 6 mm between their broad faces. Offset each
// painted insert toward the outside of its own blade, clear of the other.
function scissors(p: Parts, accent: number) {
  const rotation: Point = [0, 0, Math.PI / 2]
  p.solid('round', 'alloy', nickel, [0.51, 0.376, 0], [0.131, 0.246, 0.131], rotation)
  p.solid('round', 'lacquer', accent, [0.636, 0.376, 0], [0.092, 0.01, 0.092], rotation)
  bolt(p, [0.641, 0.376, 0], towardSide, 0.031, 0.013)
  for (const end of sides) {
    const x = 0.506 + end * 0.054
    const z = end * railZ
    p.span(
      'powder',
      end === 1 ? 0x393f47 : 0x29303b,
      [x, 0.124, z],
      [x, 0.628, -z],
      0.102,
      0.092,
      'block',
      true,
      'table-frame',
    )
    p.span('lacquer', accent, [x + 0.0515, 0.124, z], [x + 0.0515, 0.628, -z], 0.003, 0.012)
    member(p, steel, [x, 0.619, -z], [0.117, 0.108, 0.18])
    member(p, steel, [x, 0.124, z], [0.117, 0.099, 0.18])
    // Mount on the outer end face, clear of the through transom.
    bolt(p, [x, 0.619, -end * (railZ + 0.09)], [(-end * Math.PI) / 2, 0, 0])
    bolt(p, [x + 0.0585, 0.143, z], towardSide)
  }
}

export function makeUndercarriage(p: Parts, venue: Venue) {
  for (const end of sides) {
    p.at(0, end * railZ, end === 1 ? 0 : Math.PI)
    member(p, 0x253040, [0, 0.088, 0], [1.246, 0.076, 0.134])
    member(p, 0x576678, [0, 0.635, 0], [1.39, 0.074, 0.11])
    for (const side of sides) {
      const x = side * padX
      p.solid('pad', 'vinyl', 0x27313c, [x, 0, 0], [1, 1, 1], undefined, 'table-pads')
      p.solid(
        'stud',
        'alloy',
        nickel,
        [x, 0.034, 0],
        [0.034, 0.036, 0.034],
        undefined,
        'table-studs',
      )
      p.box('vinyl', 0x364354, [side * 0.626, 0.088, 0], [0.008, 0.072, 0.13])
      p.box('lacquer', venue.accent, [side * 0.63, 0.088, 0], [0.003, 0.012, 0.094])
    }
    if (venue.name === 'blue') trestle(p, venue.accent)
  }
  p.at(0, 0)
  if (venue.name === 'blue') {
    for (const side of sides) {
      member(p, steel, [side * 0.166, 0.121, 0], [0.084, 0.078, 1.421])
    }
  } else {
    for (const side of sides) {
      p.at(0, 0, side === 1 ? 0 : Math.PI)
      scissors(p, venue.accent)
    }
    p.at(0, 0)
  }
}
