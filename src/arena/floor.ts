import { applyScuffs, nextSeed } from './floorWear'
import { applyInk } from './floorPrint'
import {
  BufferGeometry, Float32BufferAttribute,
  RGFormat,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
} from 'three'
import { COURT, MAT } from './court'

// A closed slab with a shallow welded valley between each pair of rolls.
// The 0.24 mm recess is an art choice. All shoulders stay on the Y=0 datum.
export function weldedMat() {
  const { width, length, thickness, roll } = MAT
  // Feather each shoulder across the dyed heat zone. Narrower 3 mm
  // facets lost MSAA coverage on the grazing follow camera.
  const halfWidth = 0.012
  const depth = 0.00024
  const profile = [{ x: -width / 2, drop: 0, slope: 0 }]
  for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
    const centre = offset * roll
    // Rounded transitions, with the same normal at both ends of each weld.
    for (const t of [-1, -0.5, 0, 0.5, 1]) {
      const q = 1 - t * t
      profile.push({
        x: centre + halfWidth * t,
        drop: depth * q * q,
        slope: (4 * depth * t * q) / halfWidth,
      })
    }
  }
  profile.push({ x: width / 2, drop: 0, slope: 0 })
  // Only the play surface needs weld subdivisions. Keep the slab closed
  // while triangulating each vertical end against the two bottom corners
  // and leaving the hidden underside as one quad.
  const vertices: number[] = [], normals: number[] = [], coordinates: number[] = [], triangles: number[] = []
  function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const i = vertices.length / 3
    vertices.push(x, y, z); normals.push(nx, ny, nz)
    coordinates.push(x / width + 0.5, 0.5 - z / length)
    return i
  }
  const top = thickness / 2, bottom = -top, left = -width / 2, right = width / 2
  const near = length / 2, far = -near
  const front: number[] = [], back: number[] = []
  for (const { x, drop, slope } of profile) {
    const scale = 1 / Math.hypot(slope, 1)
    front.push(vertex(x, top - drop, near, -slope * scale, scale, 0))
    back.push(vertex(x, top - drop, far, -slope * scale, scale, 0))
  }
  for (let i = 0; i < profile.length - 1; ++i)
    triangles.push(front[i], front[i + 1], back[i + 1], front[i], back[i + 1], back[i])
  function end(z: number, sign: number) {
    const a = vertex(left, bottom, z, 0, 0, sign)
    const b = vertex(right, bottom, z, 0, 0, sign)
    const row = profile.map(({ x, drop }) => vertex(x, top - drop, z, 0, 0, sign))
    const tri = (x: number, y: number, k: number) => sign > 0 ? triangles.push(x, y, k) : triangles.push(x, k, y)
    tri(a, b, row.at(-1)!)
    for (let i = row.length - 1; i > 0; --i) tri(a, row[i], row[i - 1])
  }
  end(near, 1); end(far, -1)
  const quad = (points: [number, number, number][], n: [number, number, number]) => {
    const row = points.map(([x,y,z]) => vertex(x,y,z,...n))
    triangles.push(row[0],row[1],row[2],row[0],row[2],row[3])
  }
  quad([[left,bottom,far],[right,bottom,far],[right,bottom,near],[left,bottom,near]], [0,-1,0])
  quad([[left,bottom,near],[left,top,near],[left,top,far],[left,bottom,far]], [-1,0,0])
  quad([[right,bottom,far],[right,top,far],[right,top,near],[right,bottom,near]], [1,0,0])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(coordinates,2))
  geometry.setIndex(triangles)
  return geometry
}

// Original, metre-space roll flooring. Bake only static material variations
// and local contact darkening. The lighting department supplies all lights,
// dynamic shadows and tone mapping. No DOM, URL or asynchronous texture load.
export function sportsFloor() {
  const width = 512,
    height = 1024
  const pixels = new Uint8Array(width * height * 2)
  const sq = (n: number) => n * n
  // Rounded falloff outside the rectangular footprints of the cabinets.
  const fall = (delta: number, half: number, blur: number) =>
    Math.exp(-sq(Math.max(Math.abs(delta) - half, 0) / blur))
  const { width: w, length: h } = MAT
  // Fine streaks along the direction of pressing. Filter seeded variations
  // across columns instead of repeating a regular dark stripe every 134 mm.
  let streakSeed = 11
  let streak = 0
  // Evaluate separable Gaussian contacts per axis. Keep transcendentals
  // out of the 524,288 sample loop so startup stays responsive.
  const column = Array.from({ length: width }, (_, i) => {
    const worldX = ((i + 0.5) / width - 0.5) * w
    const x = Math.abs(worldX)
    // Centre one of five equal rolls on the net axis. Weld and dye
    // change must share a boundary, even when it falls between texels.
    const pitch = MAT.roll
    const strip = Math.min(2, Math.round(x / pitch))
    const weld = Math.abs(x - strip * pitch) - pitch / 2
    const groove = 0.129 * Math.exp(-sq(weld / 0.011))
    const shoulder = 0.018 * Math.exp(-sq((Math.abs(weld) - 0.019) / 0.012))
    streakSeed = nextSeed(streakSeed)
    streak = 0.62 * streak + 0.018 * (streakSeed / 4294967296 - 0.5)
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
      dye: 0.964 + streak,
      // The heat-finished joint is slightly smoother than the roll.
      smooth: 0.35 * groove,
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
      seed = nextSeed(seed)
      const dye = c.dye + 0.047 * (seed / 4294967296 - 0.5)
      const i = 2 * (row * width + col)
      // Uint8Array truncates. Bias nonnegative values by half a step to
      // round both channels without two Math.round calls per texel.
      pixels[i] = 255 * Math.min(1, dye * c.strip * contact * border) + 0.5
      // R holds neutral dye and contact, G holds local
      // roughness, with less texture in the two worn footwork zones.
      const grain = ((seed ^ (seed >>> 16)) & 65535) / 65535 - 0.5
      const wear = polish * c.footwork + c.smooth
      pixels[i + 1] = 255 * (0.6 - wear + (0.28 - 0.3 * wear) * grain) + 0.5
    }
  }
  applyScuffs(pixels, width, height)
  const map = new DataTexture(pixels, width, height, RGFormat)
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
