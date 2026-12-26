import type { Parts } from './batches'

// A bespoke stroke alphabet cut into physical LED bars. Coordinates are
// normalized to cap height. No raster or third-party type asset.
type Path = [number, number][]
export const letters: Record<string, Path[]> = {
  R: [
    [
      [0, 0],
      [0, 1],
      [0.53, 1],
      [0.68, 0.87],
      [0.68, 0.633],
      [0.53, 0.5],
      [0, 0.5],
    ],
    [
      [0.34, 0.5],
      [0.73, 0],
    ],
  ],
  T: [
    [
      [0, 1],
      [0.7, 1],
    ],
    [
      [0.35, 1],
      [0.35, 0],
    ],
  ],
  U: [
    [
      [0, 1],
      [0, 0.175],
      [0.17, 0],
      [0.53, 0],
      [0.7, 0.175],
      [0.7, 1],
    ],
  ],
  Y: [
    [
      [0, 1],
      [0.35, 0.51],
      [0.7, 1],
    ],
    [
      [0.35, 0.51],
      [0.35, 0],
    ],
  ],
  E: [
    [
      [0.7, 1],
      [0, 1],
      [0, 0],
      [0.7, 0],
    ],
    [
      [0, 0.5],
      [0.55, 0.5],
    ],
  ],
  M: [
    [
      [0, 0],
      [0, 1],
      [0.35, 0.49],
      [0.7, 1],
      [0.7, 0],
    ],
  ],
  I: [
    [
      [0.35, 1],
      [0.35, 0],
    ],
  ],
  Z: [
    [
      [0, 1],
      [0.7, 1],
      [0, 0],
      [0.7, 0],
    ],
  ],
}
export function nameplate(
  p: Parts,
  text: string,
  x: number,
  y: number,
  z: number,
  h: number,
  trim = false,
) {
  if (!trim && (text === 'MIZ' || text === 'RUYE')) {
    const widthScale = text === 'MIZ' ? 1.23 : 1.07
    p.solid(text, 'channel', 0x9dbacb, [x, y, z], [h * widthScale, h, 0.016], undefined, 'board-' + text)
    return
  }
  const step = 1.05
  for (let i = 0; i < text.length; i++) {
    const start = x + h * ((i - text.length / 2) * step + 0.17)
    for (const path of letters[text[i]!] ?? []) {
      for (let j = 1; j < path.length; j++) {
        const [ax, ay] = path[j - 1]!,
          [bx, by] = path[j]!
        p.span(
          trim ? 'lacquer' : 'diode',
          trim ? 0xa2b3bc : 0x9dbacb,
          [start + h * ax, y + h * (ay - 0.5), z],
          [start + h * bx, y + h * (by - 0.5), z],
          h * 0.166,
          h * 0.034,
        )
      }
    }
  }
}

// Section plates attach to the first upright, not the glazing. All strokes
// are physical, in the same local coordinates as the risers.
const digits: Path[][] = [
  [
    [
      [0.09, 0.76],
      [0.36, 1],
      [0.36, 0],
    ],
    [
      [0.06, 0],
      [0.65, 0],
    ],
  ],
  [
    [
      [0, 0.82],
      [0.17, 1],
      [0.57, 1],
      [0.7, 0.85],
      [0.7, 0.67],
      [0, 0],
      [0.72, 0],
    ],
  ],
  [
    [
      [0, 1],
      [0.68, 1],
      [0.3, 0.56],
      [0.61, 0.5],
      [0.7, 0.37],
      [0.7, 0.16],
      [0.55, 0],
      [0, 0],
    ],
  ],
  [
    [
      [0.56, 0],
      [0.56, 1],
      [0, 0.31],
      [0.77, 0.31],
    ],
  ],
  [
    [
      [0.69, 1],
      [0.07, 1],
      [0.04, 0.55],
      [0.55, 0.55],
      [0.68, 0.4],
      [0.68, 0.12],
      [0.55, 0],
      [0, 0],
    ],
  ],
  [
    [
      [0.63, 1],
      [0.24, 0.92],
      [0.04, 0.54],
      [0.04, 0.14],
      [0.17, 0],
      [0.56, 0],
      [0.7, 0.14],
      [0.7, 0.41],
      [0.56, 0.54],
      [0.04, 0.54],
    ],
  ],
  [
    [
      [0, 1],
      [0.7, 1],
      [0.17, 0],
    ],
  ],
  [
    [
      [0.15, 0.51],
      [0, 0.64],
      [0, 0.86],
      [0.15, 1],
      [0.55, 1],
      [0.7, 0.86],
      [0.7, 0.64],
      [0.55, 0.51],
      [0.15, 0.51],
      [0, 0.36],
      [0, 0.14],
      [0.15, 0],
      [0.55, 0],
      [0.7, 0.14],
      [0.7, 0.36],
      [0.55, 0.51],
    ],
  ],
]
export function sectionPlate(p: Parts, section: number, x: number, z: number, accent: number) {
  const y = 1.022
  p.box('lacquer', 0x263144, [x, y, z], [0.237, 0.28, 0.038], undefined, 'section-plates')
  p.box('diode', accent, [x, y + 0.122, z + 0.021], [0.228, 0.019, 0.005])
  const h = 0.152
  for (const path of digits[section]!) {
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!,
        [bx, by] = path[i]!
      p.span(
        'diode',
        0xb6c5cd,
        [x + h * (ax - 0.35), y + h * (ay - 0.58), z + 0.023],
        [x + h * (bx - 0.35), y + h * (by - 0.58), z + 0.023],
        0.021,
        0.006,
      )
    }
  }
}
