import type { Venue } from './venue'
import { nameplate } from './marks'
import type { Parts } from './batches'

export const COURT = Object.freeze({ width: 8.4, length: 15.4, board: 0.76 })
export const MAT = Object.freeze({
  width: COURT.width + 0.15,
  length: COURT.length + 0.15,
  thickness: 0.012,
  roll: COURT.width / 5,
})

// From each boundary the local +Z axis points toward the net.
export function boundaries(p: Parts, build: (width: number, side: number) => void) {
  for (let side = 0; side < 4; side++) {
    const yaw = (Math.PI * side) / 2
    const offset = (side % 2 ? COURT.width : COURT.length) / 2
    p.at(-Math.sin(yaw) * offset, -Math.cos(yaw) * offset, yaw)
    build(side % 2 ? COURT.length : COURT.width, side)
  }
  p.at(0, 0)
}

// Split-arrow monogram in solid, gently emissive strips. No texture requests
// or changes to the boards during play.
function emblem(p: Parts, x: number, z: number, accent: number) {
  for (let i = -1; i <= 1; i++) {
    const a = x + i * 0.17
    p.span(
      'channel',
      i === 1 ? accent : 0x7390ab,
      [a - 0.08, 0.27, z],
      [a + 0.08, 0.51, z],
      0.076,
      0.016,
    )
  }
}

export function makeCourt(p: Parts, venue: Venue) {
  const graphite = venue.name === 'graphite'
  const accent = graphite ? venue.accent : 0x2b8aad
  const { board } = COURT
  p.box('vinyl', 0x131d2b, [0, -0.1 - MAT.thickness, 0], [32, 0.2, 38])
  p.solid('rolls', 'floor', venue.floor, [0, -MAT.thickness / 2, 0], [1, 1, 1], undefined, 'floor')
  boundaries(p, (span, side) => {
    // The lit perimeter is set behind the boards. Keep the light source
    // static throughout play and out of the ball's foreground silhouette.
    p.box('lacquer', graphite ? 0x211d20 : 0x162b48, [0, 0.772, -0.126], [span, 0.073, 0.086])
    p.box(
      'display',
      venue.ribbon,
      [0, 0.781, -0.081],
      [span, graphite ? 0.015 : 0.037, 0.012],
      undefined,
      'led-ribbon',
    )
    // A dim recessed lens on the graphite rail limits subpixel dropout
    // of the 15 mm emitter, especially on a compact broadcast camera.
    if (graphite) p.box('display', 0x88261d, [0, 0.781, -0.0821], [span, 0.033, 0.008])
    else p.box('diode', 0x245996, [0, 0.767, -0.074], [span, 0.011, 0.007])
    const count = side % 2 ? 8 : 4
    const pitch = span / count
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5 - count / 2) * pitch
      p.solid(
        'barrier',
        'casing',
        graphite ? 0xffe3dc : 0xc1ddff,
        [x, 0, 0],
        [pitch - 0.008, board, 1],
        undefined,
        'surrounds',
      )
      // Low locking shoe bridges adjacent bays, behind the signage plane.
      if (i > 0)
        p.box('lacquer', 0x475465, [x - pitch / 2, 0.042, 0.012], [0.117, 0.036, 0.008])
      if (side === 1 && Math.abs(x) < pitch) {
        // The umpire plinth hides the inner half of these two bays.
        // Move the monogram away from the plinth and omit obscured type.
        emblem(p, x + Math.sign(x) * 0.22, 0.009, accent)
      } else if (side === 3 && Math.abs(x) < pitch) {
        // The reverse camera sees this pair through the gap between the
        // towel stations. Keep whole words on either side of the joint.
        nameplate(p, x < 0 ? 'RUYE' : 'MIZ', x < 0 ? -0.423 : 0.313, 0.387, 0.009, 0.17)
      } else if (i % 2 === 0) {
        emblem(p, x - 0.575, 0.009, accent)
        nameplate(p, 'RUYE', x + 0.289, 0.386, 0.009, 0.225)
      } else {
        nameplate(p, 'MIZ', x, 0.387, 0.009, 0.238)
        for (const s of [-1, 1])
          p.box(
            'channel',
            graphite ? 0xbb624a : 0x3f8997,
            [x + s * 0.624, 0.395, 0.009],
            [0.334, 0.024, 0.016],
          )
      }
      for (const s of [-1, 1])
        p.solid('brace', 'casing', 0xffffff, [x + s * 0.68, 0, 0], [1, 1, 1], undefined, 'board-braces')
    }
  })
}
