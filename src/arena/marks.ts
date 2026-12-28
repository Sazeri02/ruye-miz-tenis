import type { Parts, Point } from './batches'

// Stroke centre lines for the floor insignia. Coordinates are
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
  text: 'MIZ' | 'RUYE' | 'RUYE MIZ',
  x: number,
  y: number,
  z: number,
  h: number,
) {
  if (text === 'RUYE MIZ') {
    p.solid(text, 'lacquer', 0xc1ced6, [x, y, z], [h * 1.127, h, 0.0012], undefined, 'apron-badge')
    return
  }
  const widthScale = text === 'MIZ' ? 1.23 : 1.07
  p.solid(text, 'channel', 0x9dbacb, [x, y, z], [h * widthScale, h, 0.016], undefined, 'board-' + text)
}

// Section numbers repeat on the entry riser and the front guard upright.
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
export function sectionPlate(
  p: Parts,
  section: number,
  [x, y, z]: Point,
  accent: number,
  mounting: 'riser' | 'post',
) {
  const onRiser = mounting === 'riser'
  const scale = onRiser ? 0.56 : 1
  p.box(
    'lacquer',
    0x263144,
    [x, y, z],
    [0.237, 0.265 * scale, 0.03],
    undefined,
    onRiser ? 'section-plates' : '',
  )
  p.box('diode', accent, [x, y + 0.115 * scale, z + 0.017], [0.228, 0.018 * scale, 0.005])
  const h = 0.16 * scale
  for (const path of digits[section]!) {
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!,
        [bx, by] = path[i]!
      p.span(
        'diode',
        0xb6c5cd,
        [x + h * (ax - 0.35), y + h * (ay - 0.58), z + 0.018],
        [x + h * (bx - 0.35), y + h * (by - 0.58), z + 0.018],
        0.021 * scale,
        0.007,
      )
    }
  }
}
