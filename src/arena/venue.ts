import { courtPalettes, type CourtPalette } from '../materials/court'

export interface ArenaOptions {
  venue?: CourtPalette
}

// The blue court retains the colours calibrated under the arena lighting.
// The graphite court uses the art department's alternate paint specification.
const venues = {
  blue: {
    table: 0x13588f,
    floor: 0x41454a,
    edge: 0x162333,
    line: 0xf6f7f3,
    accent: 0x31a0bc,
    ribbon: 0x308ce9,
    stair: 0x44719b,
    glass: 0x355b8c,
    riser: 0x151e30,
  },
  graphite: {
    ...courtPalettes.graphite,
    accent: 0xf85a2a,
    ribbon: 0xb62d23,
    stair: 0xdb3927,
    glass: 0x414752,
    riser: 0x111216,
  },
}

export function venueFor(canvas: HTMLCanvasElement, options: ArenaOptions) {
  const search = canvas?.ownerDocument?.defaultView?.location.search
  const id = options.venue ?? new URLSearchParams(search).get('venue')
  const name = id === 'graphite' ? 'graphite' : 'blue'
  return { name, ...venues[name] } as const
}

export type Venue = ReturnType<typeof venueFor>
