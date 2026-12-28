import type { Venue } from './venue'
import { inlaidPaint } from './inlay'
import { nameplate } from './marks'
import { TABLE as SPEC } from '../contracts'
import type { Parts } from './batches'
import { bolt, makeUndercarriage } from './undercarriage'

// ITTF Statutes 2026 §§2.1–2.2. Post offset is measured to the outside edge.
export const TABLE = Object.freeze({
  ...SPEC,
  border: 0.02,
  centre: 0.003,
  overhang: 0.1525,
})

const black = 0x151b25,
  silver = 0x9eacb3,
  jade = 0x31a0bc,
  white = 0xf6f7f3
const W = TABLE.width / 2,
  L = TABLE.length / 2,
  H = TABLE.height
const top = H + TABLE.netHeight

function makeNet(p: Parts) {
  const outer = W + TABLE.overhang,
    radius = 0.009
  const sleeve = outer - radius * 2 + 0.0004
  const capHeight = 0.009
  const binding = 0.014,
    tape = 0.015,
    half = sleeve - binding
  const strands = 192,
    rows = 15
  p.solid('tape', 'binding', white, [0, top - tape / 2, 0], [2 * sleeve, 1, 1], undefined, 'net-tape')
  p.box('fabric', black, [0, H + 0.0015, 0], [2 * sleeve, 0.003, 0.0018])
  for (let i = 1; i < strands; i++) {
    const x = half * ((2 * i) / strands - 1)
    p.span(
      'yarn',
      black,
      [x, H + 0.002, 0.00032],
      [x, top - tape, 0.00032],
      0.00088,
      0.00088,
      'wire',
      false,
      'net-threads',
    )
  }
  for (let i = 1; i < rows; i++) {
    const y = H + 0.002 + ((TABLE.netHeight - tape - 0.002) * i) / rows
    p.span(
      'yarn',
      black,
      [-half, y, -0.00032],
      [half, y, -0.00032],
      0.00088,
      0.00088,
      'wire',
      false,
      'net-threads',
    )
  }
  for (const s of [-1, 1]) {
    const x = s * (outer - radius)
    p.box(
      'fabric',
      0x233246,
      [s * (sleeve - binding / 2), H + (TABLE.netHeight - tape + 0.001) / 2, 0],
      [binding, TABLE.netHeight - tape + 0.001, 0.0018],
    )
    p.solid(
      'round',
      'alloy',
      silver,
      [x, H + (TABLE.netHeight - capHeight + 0.001) / 2, 0],
      [0.0176, TABLE.netHeight - capHeight + 0.001, 0.0176],
      undefined,
      'net-posts',
    )
    p.solid(
      'round',
      'alloy',
      black,
      [x, top - capHeight / 2, 0],
      [0.018, capHeight, 0.018],
      undefined,
      'net-posts',
    )
    // Cantilever, jaw, rubber pad and height adjuster.
    p.box(
      'lacquer',
      black,
      [(s * (outer + W - 0.025)) / 2, H + 0.004, 0],
      [outer - W + 0.025, 0.008, 0.032],
    )
    p.box('lacquer', black, [s * (W + 0.01), H - 0.03, 0], [0.017, 0.065, 0.031])
    p.box('lacquer', black, [s * (W - 0.016), H - 0.057, 0], [0.065, 0.01, 0.03])
    p.solid('round', 'alloy', silver, [s * (W - 0.019), H - 0.062, 0], [0.008, 0.061, 0.008])
    p.solid('round', 'lacquer', black, [s * (W - 0.019), H - 0.031, 0], [0.021, 0.006, 0.021])
    // Tangential ribs on a moulded thumbwheel, contrasting recessed boss
    // and a short sliding bar for the last turn of the lower jaw.
    const axis = s * (W - 0.019)
    const knob = H - 0.092
    p.solid('screw', 'alloy', silver, [axis, H - 0.0736, 0], [1, 1, 1])
    p.solid('round', 'lacquer', black, [axis, knob, 0], [0.023, 0.013, 0.023])
    for (let tooth = 0; tooth < 10; tooth++) {
      const a = (tooth * Math.PI) / 5
      p.box(
        'lacquer',
        0x354259,
        [axis + 0.0116 * Math.sin(a), knob, 0.0116 * Math.cos(a)],
        [0.0034, 0.011, 0.0026],
        [0, a, 0],
      )
    }
    p.solid('round', 'alloy', silver, [axis, knob - 0.006, 0], [0.017, 0.004, 0.017])
    p.solid('round', 'lacquer', jade, [axis, knob - 0.008, 0], [0.013, 0.002, 0.013])
    p.solid('round', 'alloy', silver, [axis, knob, 0.003], [0.004, 0.055, 0.004], [Math.PI / 2, 0, 0])
    for (const end of [-1, 1])
      p.solid(
        'round',
        'lacquer',
        black,
        [axis, knob, 0.003 + end * 0.027],
        [0.008, 0.004, 0.008],
        [Math.PI / 2, 0, 0],
      )
    // Move the collar inboard by the difference in radii and overlap the
    // underside of the cantilever by 1 mm. Its outside face stays on limit.
    p.solid(
      'round',
      'alloy',
      silver,
      [s * (outer - 0.0135), H - 0.012, 0],
      [0.027, 0.026, 0.027],
      undefined,
      'net-posts',
    )
  }
}

// The end rails butt into the sides. Keep the badge faces at their original
// depths and close all four joins with protective corner shoes.
function makeApron(p: Parts, accent: number) {
  const sideFace = W - 0.0475,
    endFace = L - 0.0495
  function rail(halfLength: number) {
    p.solid(
      'rail',
      'apron',
      0x192435,
      [0, H, 0],
      [2 * halfLength, 1, 1],
      undefined,
      'apron-block-shadow',
      true,
    )
    p.box('lacquer', accent, [0, H - 0.0825, -0.0015], [2 * (halfLength - 0.003), 0.005, 0.002])
  }
  for (const side of [-1, 1]) {
    p.at(side * sideFace, 0, (side * Math.PI) / 2)
    rail(endFace)
    for (const end of [-1, 1]) {
      nameplate(p, 'RUYE MIZ', end * 0.818, H - 0.055, 0.0005, 0.032)
      const x = end * (endFace - 0.016)
      p.box(
        'powder',
        0x3b4757,
        [x, H - 0.061, -0.016],
        [0.04, 0.065, 0.04],
        undefined,
        'table-frame',
        true,
      )
      bolt(p, [x, H - 0.059, 0.004], [Math.PI / 2, 0, 0], 0.01, 0.0065)
    }
    p.at(0, side * endFace, side === 1 ? 0 : Math.PI)
    rail(sideFace - 0.033)
    nameplate(p, 'RUYE MIZ', 0, H - 0.055, 0.0005, 0.032)
  }
  p.at(0, 0)
}

export function makeTable(p: Parts, venue: Venue) {
  const { line: white, accent: jade, table: paint } = venue
  const { border, centre, length, width } = TABLE
  // Keep the deck first. All powder-coated members share a single instance
  // buffer for colour and depth. The apron alone needs polygon offset.
  p.box(
    'powder',
    venue.edge,
    [0, H - 0.015, 0],
    [width, 0.026, length],
    undefined,
    'table-frame',
    true,
  )
  // The backing laminate sits inside the apron. Keep the venue colour on
  // the exposed edge band, including the lip outside the rails.
  p.box(
    'powder',
    0x28303d,
    [0, H - 0.029, 0],
    [width - 0.15, 0.002, length - 0.15],
    undefined,
    'table-frame',
    true,
  )
  // Adjacent inlays finish at exactly the physics height. No coplanar decals.
  p.registerPaint(inlaidPaint(paint, white, TABLE))
  const field = W - border - centre / 2
  for (const s of [-1, 1]) {
    p.box(
      'paint',
      paint,
      [(s * (field + centre)) / 2, H - 0.001, 0],
      [field, 0.002, length - 2 * border],
      undefined,
      'table-fields',
    )
    p.box(
      'paint',
      white,
      [s * (W - border / 2), H - 0.001, 0],
      [border, 0.002, length],
      undefined,
      'table-lines',
    )
    p.box(
      'paint',
      white,
      [0, H - 0.001, s * (L - border / 2)],
      [width - 2 * border, 0.002, border],
      undefined,
      'table-lines',
    )
  }
  p.box(
    'paint',
    white,
    [0, H - 0.001, 0],
    [centre, 0.002, length - 2 * border],
    undefined,
    'table-lines',
  )
  makeUndercarriage(p, venue)
  makeApron(p, jade)
  makeNet(p)
}
