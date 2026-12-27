import {
  BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute, Group,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGFormat, SRGBColorSpace,
} from 'three'
import type { StudioContext, StudioModule } from '../contracts'

// Generated once per pair. Use mipmaps to average subpixel grain in the
// sideline shot. Independent integer noise never consumes the match RNG.
function grain(x: number, y: number) {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1)
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
  return ((h ^ h >>> 16) & 255) / 255 - .5
}

function colourMap(data: Uint8Array, width: number, height: number) {
  const map = new DataTexture(data, width, height)
  map.colorSpace = SRGBColorSpace
  return texture(map)
}

function texture(map: DataTexture) {
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// A small pressed version of the venue's three strokes, in millimetres.
function impression(x: number, y: number) {
  const d = Math.abs(x - y * .36)
  return Math.abs(y) < 3 && (d < 1.3 || Math.abs(d - 4.4) < 1.3)
}

function rubberFinish() {
  // Inverted rubber has a continuous skin. The sweet spot takes a light
  // polish from repeated strikes while the margin retains the mould finish.
  const size = 192
  const color = new Uint8Array(size * size * 4)
  const relief = new Uint8Array(size * size * 2)
  for (let j = 0; j < size; j++) {
    const y = ((j + .5) / size - .5) * 157.6
    for (let i = 0; i < size; i++) {
      const x = ((i + .5) / size - .5) * 149.6
      const dust = grain(i, j)
      const haze = (grain(i >> 1, j >> 1) + grain((i + 1) >> 1, (j + 1) >> 1)) / 2
      const radius = ((x + 2) / 57) ** 2 + ((y - 5) / 60) ** 2
      const polish = Math.max(0, 1 - radius) ** 2
      const mark = impression(x, y + 56)
      const k = j * size + i
      const grip = Math.max(0, Math.abs(x) - 10, y + 66)
      const shade = 32 * Math.max(0, 1 - grip / 4) ** 2
      const fiber = y < -68 ? 22 * grain(i, 0) - 10 : 0
      const seam = 60 * Math.max(0, 1 - Math.abs(y + 68.3) / 1.25)
      const value = 244 + 10 * dust + 4 * haze - 5 * polish - shade + fiber - seam - (mark ? 28 : 0)
      color[4 * k] = color[4 * k + 1] = color[4 * k + 2] = value
      color[4 * k + 3] = 255
      relief[2 * k] = 135 + 46 * dust + 16 * haze - (mark ? 85 : 0)
      relief[2 * k + 1] = 226 + 15 * dust + 7 * haze - 58 * polish - (mark ? 24 : 0)
    }
  }
  const map = colourMap(color, size, size)
  const surface = texture(new DataTexture(relief, size, size, RGFormat))
  const material = new MeshStandardMaterial({
    vertexColors: true, map, roughness: .72, roughnessMap: surface,
    bumpMap: surface, bumpScale: .07,
  })
  return { map, surface, material }
}

const maple = [231, 193, 141], walnut = [119, 71, 47], ash = [209, 153, 102]
const indigo = [42, 65, 83], cherry = [169, 64, 41]

function handleLayer(x: number, z: number, cap: boolean) {
  if (cap) {
    // Inset maker's seal on the end grain.
    const r = x * x + z * z
    if (r < 7.5 ** 2) return impression(x, z) ? maple : indigo
    if (r < 8.2 ** 2) return maple
    if (r < 8.9 ** 2) return walnut
  }
  if (Math.abs(z) < 3) return plyAt(z)
  const width = Math.abs(x)
  if (width < .75) return cherry
  if (width < 3.9) return indigo
  if (width < 4.8) return maple
  if (width < 6) return walnut
  return ash
}

function plyAt(z: number) {
  const d = Math.abs(z)
  return d < 1.5 ? ash : d < 2.25 ? walnut : maple
}

// Preserve all 12 facets, both radii and the .73 squeeze used in native
// closestHandle. Only the UVs change. Reserve the lower half of the
// texture for the end grain, and unwrap the remainder along the taper.
function handleGrain(grip: CylinderGeometry) {
  const { position, normal, uv } = grip.attributes
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < -.9) {
      uv.setXY(i, .5 + position.getX(i) / .056, .25 + position.getZ(i) / .064)
    } else if (normal.getY(i) > .9) {
      uv.setXY(i, .5 + position.getX(i) / .08, .99)
    } else {
      uv.setY(i, .5 + .5 * uv.getY(i))
    }
  }

  const width = 192, height = 192
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < width; i++) {
    const u = (i + .5) / width
    // Interpolate along each flat facet. A circular mapping bends the
    // lamination seams where they pass from the side to the end grain.
    const facet = u * 12
    const a = Math.floor(facet) * Math.PI / 6, t = facet % 1
    const dx = Math.sin(a) * (1 - t) + Math.sin(a + Math.PI / 6) * t
    const dz = Math.cos(a) * (1 - t) + Math.cos(a + Math.PI / 6) * t
    for (let j = 0; j < height; j++) {
      const v = (j + .5) / height
      const cap = v < .5
      const h = v * 2 - 1
      const r = 18 - 5 * h
      const x = cap ? (u - .5) * 56 : r * dx
      const z = cap ? (v - .25) * 64 : r * .73 * dz
      // Integrate the narrow veneer stripes across roughly one texel to
      // keep the seams smooth where the grip flares towards the heel.
      const strip = handleLayer(x, z, cap)
      const dzSample = .12
      const left = handleLayer(x - .14, z - dzSample, cap)
      const right = handleLayer(x + .14, z + dzSample, cap)
      const phase = cap ? x + .08 * z : x + .18 * Math.sin(h * 7 + x / 3) + .08 * Math.sin(12 * h)
      const ring = Math.sin(4 * phase + .8 * Math.sin(2 * phase))
      const fiber = 17 * grain(i, j) + 18 * grain(Math.floor(phase * 7), 0) + 9 * ring
      const k = 4 * (j * width + i)
      for (let c = 0; c < 3; c++) {
        const dye = (left[c] + strip[c] + right[c]) / 3
        data[k + c] = Math.min(255, dye + fiber)
      }
      data[k + 3] = 255
    }
  }
  return colourMap(data, width, height)
}

function edgeGrain() {
  const width = 128, height = 32
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    // Five plies through the 6 mm blade. Each crossband is four texels
    // deep so it survives filtering down to a few pixels across the edge.
    const ply = plyAt((y + .5) * 6 / height - 3)
    for (let x = 0; x < width; x++) {
      const fiber = 15 * grain(x, y) + 12 * grain(x, y >> 2)
      const i = 4 * (y * width + x)
      for (let c = 0; c < 3; c++) data[i + c] = ply[c] + fiber
      data[i + 3] = 255
    }
  }
  return colourMap(data, width, height)
}

// Cross sections in millimetres. A row follows the ellipse around the blade,
// with an inset from the full outline and a normal tilted toward +Z.
type Row = [z: number, inset: number, tilt: number, tint: number]

function laminate(rows: Row[], cap: boolean) {
  // Twice the angular resolution of the contact-shadow receiver, so all
  // 48 of its boundary samples still land on the rubber.
  const steps = 96
  const left = steps * 2 / 3, right = steps * 5 / 6
  const shoulder = new Color(0xe6b97e)
  const position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = []
  const index: number[] = []
  const dye = new Color()
  for (const [row, [z, inset, tilt, tint]] of rows.entries()) {
    const rx = 75 - inset, ry = 79 - inset
    const start = position.length / 3
    // A repeated row splits two materials at a common ring.
    const join = row > 0 && (z !== rows[row - 1][0] || inset !== rows[row - 1][1])
    dye.setHex(tint)
    for (let i = 0; i <= steps; i++) {
      const theta = i * 2 * Math.PI / steps
      const x = Math.cos(theta), y = Math.sin(theta)
      const scale = Math.cos(tilt) / Math.hypot(x / rx, y / ry)
      position.push(rx * x / 1000, ry * y / 1000, z / 1000)
      normal.push(scale * x / rx, scale * y / ry, Math.sin(tilt))
      const c = cap && i > left && i < right ? shoulder : dye
      if (cap) {
        color.push(c.r, c.g, c.b)
        uv.push(.5 + .5 * x, .5 + .5 * y)
      } else {
        uv.push(i / steps, .5 + z / 6)
      }
      if (join && i) {
        const a = start + i - 1, b = a - steps - 1
        index.push(b, b + 1, a, a, b + 1, a + 1)
      }
    }
  }
  // The inner surfaces are bonded together. Only close the playing face.
  if (cap) {
    const center = position.length / 3
    position.push(0, 0, rows[rows.length - 1][0] / 1000)
    normal.push(0, 0, 1)
    color.push(dye.r, dye.g, dye.b)
    uv.push(.5, .5)
    // Cut the sheet straight across at the throat. An exposed wood
    // shoulder fills the chord, flush with the contact plane at ±6 mm.
    const rim = center - steps - 1
    for (let i = 0; i < steps; i++) {
      if (i < left || i >= right) index.push(center, rim + i, rim + i + 1)
    }
    index.push(center, rim + left, rim + right)
    const first = center + 1
    for (let i = left; i <= right; i++) {
      const p = rim + i
      position.push(position[3 * p], position[3 * p + 1], position[3 * p + 2])
      normal.push(0, 0, 1)
      color.push(shoulder.r, shoulder.g, shoulder.b)
      uv.push(uv[2 * p], uv[2 * p + 1])
      if (i > left + 1) index.push(first, first + i - left - 1, first + i - left)
    }
  }
  const shape = new BufferGeometry()
  shape.setIndex(index)
  shape.setAttribute('position', new Float32BufferAttribute(position, 3))
  shape.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  if (cap) shape.setAttribute('color', new Float32BufferAttribute(color, 3))
  shape.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return shape
}

function bladeEdge() {
  // Sanded corners meet the rubber exactly at its 0.2 mm setback.
  return laminate([
    [-3, .2, -Math.PI / 2, 0xffffff], [-2.8, 0, 0, 0xffffff],
    [2.8, 0, 0, 0xffffff], [3, .2, Math.PI / 2, 0xffffff],
  ], false)
}

function sheet(tint: number) {
  // The porous backing shows below a thin moulded lip. Both layers fit
  // inside the original 3 mm rubber with its 0.2 mm setback.
  return laminate([
    [-1.5, .2, 0, 0xcd793c], [.15, .2, 0, 0xdd8c4f],
    [.15, .2, 0, tint], [1.5, .2, Math.PI / 6, tint],
    [1.5, .52, Math.PI / 2, tint],
  ], true)
}

// Match native/paddle Equipment in metres. Blade lies in local XY with
// the forehand rubber facing +Z and the grip along -Y.
export function paddles({ scene }: StudioContext): StudioModule {
  const grip = new CylinderGeometry(.013, .018, .12, 12).scale(1, 1, .73)
  const inlay = handleGrain(grip)
  const wood = new MeshStandardMaterial({ map: inlay, roughness: .57 })
  const veneer = edgeGrain()
  const plies = new MeshStandardMaterial({ map: veneer, roughness: .65 })
  const rubber = rubberFinish()
  const edge = new MeshStandardMaterial({ color: 0x283b49, roughness: .49 })
  const blade = bladeEdge()
  const red = sheet(0xcc1e2a)
  const black = sheet(0x2e2e30).rotateY(Math.PI)
  const band = new CylinderGeometry(.0181, .0181, .006, 12).scale(1, 1, .73)

  const pairs = [0, 1].map(side => {
    const root = new Group()
    root.name = 'Match paddle ' + side
    function part(shape: BufferGeometry, material: MeshStandardMaterial, y: number, z = 0) {
      const mesh = new Mesh(shape, material)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.position.set(0, y, z)
      root.add(mesh)
    }
    part(blade, plies, 0)
    part(red, rubber.material, 0, .0045)
    part(black, rubber.material, 0, -.0045)
    part(grip, wood, -.126)
    part(band, edge, -.181)
    scene.add(root)
    return root
  })
  let disposed = false
  return {
    frame(state) {
      for (let side = 0; side < 2; ++side) {
        pairs[side].position.copy(state.players[side].paddle)
        pairs[side].quaternion.copy(state.players[side].rotation).normalize()
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(...pairs)
      for (const resource of [
        blade, red, black, grip, band, wood, plies, edge, veneer, inlay,
        rubber.material, rubber.map, rubber.surface,
      ]) resource.dispose()
    }
  }
}
