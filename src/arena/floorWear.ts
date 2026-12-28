import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGFormat } from 'three'
import { MAT } from './court'

// Keep the state local to each pass. Constructing another venue or
// regenerating a different map must not advance the foot traffic sequence.
export function nextSeed(seed: number) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0
}

// The full-court map has a 15–17 mm pitch. Use a small seamless slope
// field for the finer pressed grain, sampled at 2 mm only in close shots.
export const grainPeriod = 0.256
export function embossedGrain() {
  const size = 128
  const height = new Uint8Array(size * size)
  let seed = 301
  for (let i = 0; i < height.length; i++) {
    seed = nextSeed(seed)
    height[i] = seed >>> 24
  }
  const at = (x: number, y: number) => height[(y & (size - 1)) * size + (x & (size - 1))]!
  const slopes = new Uint8Array(size * size * 2)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 2
      slopes[i] = (255 + at(x - 1, y) - at(x + 1, y)) / 2
      slopes[i + 1] = (255 + at(x, y - 1) - at(x, y + 1)) / 2
    }
  }
  const grain = new DataTexture(slopes, size, size, RGFormat)
  grain.name = 'arena/vinyl-grip'
  grain.wrapS = grain.wrapT = RepeatWrapping
  grain.magFilter = LinearFilter
  grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  return grain
}

// Static foot traffic, independent of match RNG and replay time. Draw in the
// existing linear dye/roughness map. UV +V goes toward the far player (-Z).
export function applyScuffs(pixels: Uint8Array, width: number, height: number) {
  const dx = MAT.width / width
  const dz = MAT.length / height
  let seed = 17431
  function random() {
    seed = nextSeed(seed)
    return seed / 4294967296
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 118; i++) {
      // Most plants are close to the 1.92 m ready stance. Leave a few
      // isolated traces on the retreat, without mirroring the other end.
      const x = (random() + random() - 1) * 1.95
      const retreat = random()
      const z = side * (1.62 + 0.46 * random() + (i % 6 ? 0.52 : 1.27) * retreat * retreat)
      const angle = (random() - 0.5) * (i % 3 ? 1.5 : Math.PI)
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const half = 0.036 + 0.118 * random()
      const bend = (random() - 0.5) * half * (i % 3 ? 0.38 : 1.05)
      const radius = 0.014 + 0.012 * random()
      const pressure = 0.28 + 0.72 * random()
      const buff = random() < 0.3
      // Bound each curved pass in metres, including both tapered ends.
      const across = radius + Math.abs(bend)
      const rx = half * Math.abs(cos) + across * Math.abs(sin)
      const rz = half * Math.abs(sin) + across * Math.abs(cos)
      const left = Math.floor(width / 2 + (x - rx) / dx)
      const right = Math.ceil(width / 2 + (x + rx) / dx)
      const top = Math.floor(height / 2 - (z + rz) / dz)
      const bottom = Math.ceil(height / 2 - (z - rz) / dz)
      for (let row = top; row < bottom; row++) {
        const b = (height / 2 - row - 0.5) * dz - z
        for (let col = left; col < right; col++) {
          const a = (col + 0.5 - width / 2) * dx - x
          const t = (a * cos + b * sin) / half
          const d = (b * cos - a * sin - bend * t * t) / radius
          const coverage = 1 - t * t - d * d
          if (coverage <= 0) continue
          const k = 2 * (row * width + col)
          // Load the leading edge, then taper into a broken lighter tail.
          const weight = coverage * pressure * (0.84 - 0.48 * t) * (0.65 + 0.35 * random())
          // Distinguish a pale abraded patch from darker polished transfer.
          const tint = pixels[k]! * (1 + weight * (buff ? 0.085 : -0.15))
          pixels[k] = Math.min(255, Math.round(tint))
          const grain = pixels[k + 1]!
          pixels[k + 1] = Math.round(grain + weight * ((buff ? 172 : 28) - grain))
        }
      }
    }
  }
}
