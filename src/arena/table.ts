import type { Venue } from './venue'
import { inlaidPaint } from './inlay'
import { lacePost, NET } from './net'
import { nameplate } from './marks'
import { TABLE as SPEC } from '../contracts'
import type { Parts } from './batches'

// ITTF Statutes 2026 §§2.1–2.2. Post offset is measured to the outside edge.
export const TABLE = Object.freeze({
  ...SPEC,
  border: 0.02,
  centre: 0.003,
  overhang: NET.overhang,
})

const black = 0x151b25,
  silver = 0x9eacb3,
  jade = 0x31a0bc,
  white = 0xf6f7f3
const W = TABLE.width / 2,
  L = TABLE.length / 2,
  H = TABLE.height
const top = H + TABLE.netHeight

function makeNet(p: Parts, accent: number) {
  const outer = W + TABLE.overhang
  const capHeight = 0.009
  const {
    postRadius: radius,
    bindingWidth: binding,
    tapeHeight: tape,
    meshHalfWidth: half,
    sleeve,
    stayHeights,
    meshBottom,
    meshHeight,
    columns,
    rows,
    diameter,
  } = NET
  p.solid('tape', 'binding', white, [0, top - tape / 2, 0], [2 * sleeve, 1, 1], undefined, 'net-tape')
  p.box('fabric', black, [0, H + 0.0015, 0], [2 * sleeve, 0.003, 0.0018])
  for (let i = 1; i < columns; i++) {
    const x = half * ((2 * i) / columns - 1)
    p.span(
      'yarn',
      black,
      [x, meshBottom, 0],
      [x, top - tape, 0],
      diameter,
      diameter,
      'wire',
      false,
      'net-threads',
    )
  }
  for (let i = 1; i < rows; i++) {
    const y = meshBottom + (meshHeight * i) / rows
    p.span(
      'yarn',
      black,
      [-half, y, 0],
      [half, y, 0],
      diameter,
      diameter,
      'wire',
      false,
      'net-threads',
    )
  }
  for (const s of [-1, 1]) {
    const x = s * (outer - radius)
    p.box(
      'fabric',
      0x263956,
      [s * (sleeve - binding / 2), H + (TABLE.netHeight - tape + 0.001) / 2, 0],
      [binding, TABLE.netHeight - tape + 0.001, 0.0018],
    )
    p.solid(
      'post',
      'post',
      silver,
      [x, H + (TABLE.netHeight - capHeight + 0.001) / 2, 0],
      [0.0176, TABLE.netHeight - capHeight + 0.001, 0.0176],
      undefined,
      'net-posts',
    )
    p.solid(
      'post',
      'post',
      black,
      [x, top - capHeight / 2, 0],
      [0.018, capHeight, 0.018],
      undefined,
      'net-posts',
    )
    // The straight suspension cord continues through the end cap. Keep the
    // open gap below so the side stays are visible from either end of the table.
    p.span(
      'vinyl',
      0xd6dad5,
      [s * (sleeve - 0.001), top - 0.0016, 0],
      [x, top - 0.0016, 0],
      0.0026,
      0.0026,
      'wire',
      false,
      'net-cords',
    )
    for (const offset of stayHeights) lacePost(p, x, H + offset)
    for (const edge of [0.001, binding - 0.001]) {
      p.box(
        'fabric',
        0x415068,
        [s * (sleeve - edge), H + (TABLE.netHeight - tape) / 2, 0],
        [0.0009, TABLE.netHeight - tape, 0.0022],
      )
    }
    p.solid('round', 'lacquer', accent, [x, top - capHeight - 0.0013, 0], [0.018, 0.0024, 0.018])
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
    p.solid('round', 'lacquer', accent, [axis, knob - 0.008, 0], [0.013, 0.002, 0.013])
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
      'post',
      'post',
      silver,
      [s * (outer - 0.0135), H - 0.012, 0],
      [0.027, 0.026, 0.027],
      undefined,
      'net-posts',
    )
  }
}

// The transoms lap the long apron rails. Feet land on the same contact
// shadows for either frame, on four independently adjustable stems.
function makeSupport(p: Parts, venue: Venue, s: number) {
  p.box('lacquer', black, [0, 0.082, s * 0.745], [1.19, 0.088, 0.134], undefined, 'table-frame', true)
  p.box('lacquer', silver, [0, 0.635, s * 0.85], [1.39, 0.074, 0.092], undefined, 'table-frame', true)
  for (const r of [-1, 1]) {
    p.solid('round', 'alloy', silver, [r * 0.522, 0.033, s * 0.745], [0.039, 0.04, 0.039])
    p.solid('round', 'vinyl', black, [r * 0.522, 0.011, s * 0.745], [0.092, 0.022, 0.092])
  }
  if (venue.name === 'graphite') {
    // Paired scissor legs, offset across the axle so the blades can pass.
    const mid = 0.376
    const rotation: [number, number, number] = [0, 0, Math.PI / 2]
    p.solid('round', 'alloy', silver, [s * 0.51, mid, 0], [0.125, 0.256, 0.125], rotation)
    p.solid('round', 'lacquer', venue.accent, [s * 0.642, mid, 0], [0.092, 0.012, 0.092], rotation)
    for (const r of [-1, 1]) {
      const x = s * (0.506 + r * 0.054)
      p.span(
        'lacquer',
        r === 1 ? 0x32383f : 0x222831,
        [x, 0.12, r * 0.76],
        [x, 0.632, -r * 0.76],
        0.102,
        0.112,
        'block',
        true,
        'table-frame',
      )
      const outer = x + s * 0.052
      p.span(
        'lacquer',
        venue.accent,
        [outer, 0.154, r * 0.659],
        [outer, 0.598, -r * 0.659],
        0.004,
        0.014,
      )
      p.box(
        'lacquer',
        black,
        [x, 0.616, -r * 0.792],
        [0.112, 0.103, 0.161],
        undefined,
        'table-frame',
        true,
      )
    }
    return
  }
  // Paired V supports, inset anodized blades and levelling feet.
  for (const r of [-1, 1]) {
    p.span(
      'lacquer',
      0x253143,
      [r * 0.19, 0.105, s * 0.745],
      [r * 0.539, 0.669, s * 0.85],
      0.137,
      0.116,
      'block',
      true,
      'table-frame',
    )
    p.span('lacquer', jade, [r * 0.19, 0.122, s * 0.806], [r * 0.486, 0.596, s * 0.899], 0.018, 0.006)
    p.solid(
      'round',
      'alloy',
      silver,
      [r * 0.49, 0.61, s * 0.91],
      [0.029, 0.015, 0.029],
      [Math.PI / 2, 0, 0],
    )
  }
}

export function makeTable(p: Parts, venue: Venue) {
  const { line: white, accent: jade, table: paint } = venue
  const { border, centre, length, width } = TABLE
  // Keep the deck first. All powder-coated members share a single instance
  // buffer for colour and depth. The apron alone needs polygon offset.
  p.box('lacquer', venue.edge, [0, H - 0.015, 0], [width, 0.026, length], undefined, 'table-frame', true)
  // Adjacent inlays finish at exactly the physics height. No coplanar decals.
  p.registerPaint(inlaidPaint(paint, white, centre, length - 2 * border))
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
    p.box(
      'apron',
      black,
      [s * (W - 0.064), H - 0.06, 0],
      [0.033, 0.064, length - 0.1],
      undefined,
      '',
      true,
    )
    p.box(
      'apron',
      black,
      [0, H - 0.06, s * (L - 0.066)],
      [width - 0.16, 0.064, 0.033],
      undefined,
      '',
      true,
    )
    p.box('lacquer', jade, [s * (W - 0.046), H - 0.083, 0], [0.003, 0.004, length - 0.105])
    p.box('lacquer', jade, [0, H - 0.083, s * (L - 0.048)], [width - 0.16, 0.004, 0.003])

    makeSupport(p, venue, s)
  }
  p.box(
    'paint',
    white,
    [0, H - 0.001, 0],
    [centre, 0.002, length - 2 * border],
    undefined,
    'table-lines',
  )
  if (venue.name === 'blue')
    p.box('lacquer', black, [0, 0.198, 0], [0.47, 0.16, 1.48], undefined, 'table-frame', true)
  for (const side of [-1, 1]) {
    p.at(side * (W - 0.0475), 0, (side * Math.PI) / 2)
    for (const end of [-1, 1]) nameplate(p, 'RUYE MIZ', end * 0.818, H - 0.055, 0.0005, 0.032)
    p.at(0, side * (L - 0.0495), side === 1 ? 0 : Math.PI)
    nameplate(p, 'RUYE MIZ', 0, H - 0.055, 0.0005, 0.032)
  }
  p.at(0, 0)
  makeNet(p, jade)
}
