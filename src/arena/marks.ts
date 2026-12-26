import type { Parts } from './batches'

// A bespoke stroke alphabet cut into physical LED bars. Coordinates are
// normalized to cap height. No raster or third-party type asset.
type Path = [number, number][]
const letters: Record<string, Path[]> = {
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
