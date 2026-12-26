import { applyInk } from './floorPrint'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial } from 'three'
import { COURT } from './court'

// Original, metre-space roll flooring. Bake only static material variations
// and local contact darkening. The lighting department supplies all lights,
// dynamic shadows and tone mapping. No DOM, URL or asynchronous texture load.
export function sportsFloor() {
  const width = 512,
    height = 1024
  const pixels = new Uint8Array(width * height * 4)
  const sq = (n: number) => n * n
  // Rounded falloff outside the rectangular footprints of the cabinets.
  const fall = (delta: number, half: number, blur: number) =>
    Math.exp(-sq(Math.max(Math.abs(delta) - half, 0) / blur))
  const w = COURT.width + 0.15,
    h = COURT.length + 0.15
  // Evaluate separable Gaussian contacts per axis. Keep transcendentals
  // out of the 524,288 sample loop so startup stays responsive.
  const column = Array.from({ length: width }, (_, i) => {
    const worldX = ((i + 0.5) / width - 0.5) * w
    const x = Math.abs(worldX)
    // Centre one of five equal rolls on the net axis. Weld and dye
    // change must share a boundary, even when it falls between texels.
    const pitch = COURT.width / 5
    const strip = Math.min(2, Math.round(x / pitch))
    const weld = Math.abs(x - strip * pitch) - pitch / 2
    const groove = 0.106 * Math.exp(-sq(weld / 0.014))
    const shoulder = 0.024 * Math.exp(-sq((Math.abs(weld) - 0.026) / 0.013))
    return {
      // The official and towel stations are on opposite court edges.
      desk: 0.52 * fall(worldX + COURT.width / 2 - 0.616, 0.036, 0.072),
      toe: 0.63 * fall(worldX + COURT.width / 2 - 0.479, 0.193, 0.046),
      towel: 0.68 * fall(worldX - COURT.width / 2 + 0.315, 0.215, 0.07),
      footwork: Math.exp(-sq(x / 1.35)),
      foot: 0.59 * Math.exp(-sq((x - 0.522) / 0.065)),
      base: 0.44 * Math.exp(-sq(Math.max(x - 0.524, 0) / 0.094)),
      table: 0.326 * Math.exp(-sq(x / 0.91)),
      border: 1 - 0.39 * Math.exp(-(w / 2 - x) * 3.7),
      strip: 1 - groove + shoulder - 0.019 * (strip & 1),
      dye: 0.964 + 0.012 * Math.sin(worldX * 47),
    }
  })
  let seed = 11
  for (let row = 0; row < height; row++) {
    const worldZ = (0.5 - (row + 0.5) / height) * h
    const z = Math.abs(worldZ)
    const polish = 0.416 * Math.exp(-sq((z - 2.25) / 0.55))
    const foot = Math.exp(-sq((z - 0.745) / 0.065))
    const bar = Math.exp(-sq((z - 0.745) / 0.123))
    const table = Math.exp(-sq(z / 1.33))
    const desk = fall(z, 0.449, 0.087)
    const toe = fall(z - 0.431, 0.038, 0.056)
    const towel = fall(z - 1.069, 0.209, 0.071)
    const edge = 1 - 0.39 * Math.exp(-(h / 2 - z) * 3.7)
    for (let col = 0; col < width; col++) {
      const c = column[col]!
      const border = Math.min(c.border, edge)
      const props = (1 - c.desk * desk) * (1 - c.toe * toe) * (1 - c.towel * towel)
      const contact = props * (1 - c.foot * foot) * (1 - c.base * bar) * (1 - c.table * table)
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const dye = c.dye + 0.047 * (seed / 4294967296 - 0.5)
      const i = 4 * (row * width + col)
      pixels[i] =
        pixels[i + 1] =
        pixels[i + 2] =
          Math.round(255 * Math.min(1, dye * c.strip * contact * border))
      // This is a fully opaque mesh. The fourth channel holds local
      // roughness, with less texture in the two worn footwork zones.
      const grain = ((seed ^ (seed >>> 16)) & 65535) / 65535 - 0.5
      const wear = polish * c.footwork
      pixels[i + 3] = Math.round(255 * (0.6 - wear + (0.28 - 0.3 * wear) * grain))
    }
  }
  const map = new DataTexture(pixels, width, height)
  map.name = 'arena/roll-grain'
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  const material = new MeshStandardMaterial({ map, roughness: 0.638 })
  applyInk(material, w, h)
  material.name = 'arena/sports-floor'
  material.addEventListener('dispose', () => map.dispose())
  return material
}
