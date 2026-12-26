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
  },
  graphite: { ...courtPalettes.graphite, accent: 0xf85a2a },
}

export function venueFor(canvas: HTMLCanvasElement, options: ArenaOptions) {
  const search = canvas?.ownerDocument?.defaultView?.location.search
  const id = options.venue ?? new URLSearchParams(search).get('venue')
  const name = id === 'graphite' ? 'graphite' : 'blue'
  return { name, ...venues[name] } as const
}

export type Venue = ReturnType<typeof venueFor>
