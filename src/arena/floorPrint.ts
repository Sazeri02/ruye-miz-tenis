import { letters } from './marks'

// The floor is a single continuous material. Integrate coverage of the ink
// paths into its original colour channels before generating the mip chain.
// No decal surface, raised edge, opaque background or extra submission.
export const sideMark = { x: 1.6, width: 1.76, height: 0.54 }

type Stroke = [number, number, number, number, number]
function paths() {
  const strokes: Stroke[] = []
  for (let i = 0; i < 3; i++) {
    const x = -0.83 + i * 0.175
    strokes.push([x, -0.22, 0.153, 0.44, 0.049])
  }
  for (const [i, key] of [...'RMT'].entries()) {
    const x = -0.187 + i * 0.39
    for (const path of letters[key]!) {
      for (let j = 1; j < path.length; j++) {
        const [ax, ay] = path[j - 1]!,
          [bx, by] = path[j]!
        strokes.push([x + 0.36 * ax, 0.437 * (ay - 0.5), 0.36 * (bx - ax), 0.437 * (by - ay), 0.031])
      }
    }
  }
  return strokes
}
const strokes = paths()
export function floorInk(x: number, z: number) {
  const u = -z,
    v = sideMark.x - x
  if (Math.abs(u) > sideMark.width / 2 || Math.abs(v) > sideMark.height / 2) return 1
  let ink = 0
  for (const [left, bottom, dx, dy, r] of strokes) {
    const a = u - left,
      b = v - bottom
    const t = Math.max(0, Math.min(1, (a * dx + b * dy) / (dx * dx + dy * dy)))
    const du = a - t * dx,
      dv = b - t * dy
    ink = Math.max(ink, Math.min(1, 0.5 + (r - Math.sqrt(du * du + dv * dv)) / 0.017))
    if (ink === 1) break
  }
  return 1 - 0.46 * ink
}
