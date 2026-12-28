import {
  Float32BufferAttribute, LatheGeometry, Vector2, BoxGeometry, Color, DataTexture, DataUtils, EquirectangularReflectionMapping, Group,
  HalfFloatType, InstancedMesh, LinearFilter, LinearSRGBColorSpace, Matrix4,
  MeshBasicMaterial, MeshStandardMaterial, RGBAFormat, Vector3,
} from 'three'
import type { VenuePalette } from './palette'
import { TABLE } from '../contracts'

// The probe, spotlights and physical housings share the same hanging grid (metres).
export const height = 7
// Preserve the roof pick points while spreading the rails for facial modelling.
const suspensionX = 1.65
export const railX = 2.25
// The same split drives direct illumination and finite-bank contacts.
// Moving the rails outwards preserves the old 0.495 m weighted centre.
export const keyShare = 0.61
// The projected ball shadow supplies the portion missing from the key map.
export const keyShadow = 0.34
export const tilt = Math.atan2(railX, height - TABLE.height)
export const sampleHeight = TABLE.height + 0.32
const pitch = 1.9
const stations = [-2, -1, 0, 1, 2].map(i => i * pitch)
export const keyColor = 0xfff4e6
export const fillColor = 0xf3f8ff
export const warmWash = 0xffefda
const bankColors = [fillColor, keyColor]
const width = 0.62
const length = 1.54
// Filter the deck shadow over one diffuser width across the rail and
// from the midpoint to the last panel edge along the rail.
export const bankSpread = { x: width, z: stations[stations.length - 1] + length / 2 }
const stripPitch = width / 4
const stripWidth = stripPitch - 0.018
const louvreWidth = 0.012
const opening = 4 * stripWidth / width * (1 - 5 * louvreWidth / length)

// Four outward-facing floods share the existing truss and diffuser batches.
// Lens position and pitch also define the direction used on the seating.
const pitchDown = Math.atan2(2.4, 7.35)
const arm = 0.54
const pivot = height + 0.29
const face = 0.109
export const washLens = {
  x: railX + arm + face * Math.cos(pitchDown),
  y: pivot - face * Math.sin(pitchDown),
  z: 5 + arm + face * Math.cos(pitchDown),
  pitch: pitchDown,
}

// Revolve one stepped reflector, convex lens and retaining ring. Group
// the eight cells per flood so off-camera lamps are culled independently.
function mountOptics(parent: Group, cells: Matrix4[], color: number) {
  const curve = [
    [0.061, -0.006, 0.024], [0.061, 0.02, 0.04], [0.059, 0.022, 0.23],
    [0.057, 0.022, 0.095], [0.055, 0.02, 0.038], [0.055, 0.019, 0.48],
    [0.049, 0.013, 0.85], [0.044, 0.009, 0.47], [0.042, 0.008, 1.8],
    [0.032, 0.011, 2.3], [0.02, 0.014, 3.4], [0, 0.015, 4.8],
  ]
  const surface = new LatheGeometry(curve.map(([r, depth]) => new Vector2(r, depth)), 24)
  const colors: number[] = []
  const tint = new Color(color)
  for (let i = 0; i < surface.attributes.position.count; i++) {
    const gain = curve[i % curve.length][2]
    colors.push(tint.r * gain, tint.g * gain, tint.b * gain)
  }
  surface.setAttribute('color', new Float32BufferAttribute(colors, 3))
  surface.rotateX(Math.PI / 2)
  const emitter = new MeshBasicMaterial({ vertexColors: true })
  const groups = Array.from({ length: 4 }, (_, side) => {
    const batch = new InstancedMesh(surface, emitter, 8)
    batch.name = 'Gallery lamp ' + side
    for (let i = 0; i < 8; i++) batch.setMatrixAt(i, cells[8 * side + i])
    parent.add(batch)
    return batch
  })
  return () => {
    for (const group of groups) group.dispose()
    surface.dispose()
    emitter.dispose()
  }
}

function mountFloods(hardware: Matrix4[], tints: Color[], emitters: Matrix4[]) {
  const black = new Color(0x263346)
  const steel = new Color(0x647286)
  for (let side = 0; side < 4; side++) {
    const mount = new Matrix4().makeRotationY(side * Math.PI / 2)
      .multiply(new Matrix4().makeTranslation(0, pivot, (side % 2 ? railX : 5) + arm))
    const housing = mount.clone().multiply(new Matrix4().makeRotationX(pitchDown))
    const add = (frame: Matrix4, tint: Color | null, x: number, y: number, z: number,
      width: number, h: number, d: number) => {
      const transform = frame.clone().multiply(new Matrix4().makeTranslation(x, y, z))
        .multiply(new Matrix4().makeScale(width, h, d))
      if (tint) {
        hardware.push(transform)
        tints.push(tint)
      } else emitters.push(transform)
    }
    add(mount, steel, 0, 0.27, -0.27, 0.073, 0.064, 0.62)
    add(mount, steel, 0, 0.228, 0, 0.753, 0.04, 0.066)
    add(housing, black, 0, 0, 0, 0.672, 0.304, 0.208)
    for (const sign of [-1, 1]) {
      add(mount, steel, 0.357 * sign, 0.095, 0, 0.03, 0.26, 0.068)
      add(mount, black, 0.36 * sign, 0, 0, 0.067, 0.055, 0.055)
      add(housing, steel, 0, sign * 0.147, 0.142, 0.671, 0.012, 0.097)
      add(housing, steel, sign * 0.33, 0, 0.142, 0.012, 0.282, 0.097)
      for (let col = 0; col < 4; col++) {
        add(housing, null, (col - 1.5) * 0.158, sign * 0.067, face, 1, 1, 1)
      }
    }
    for (let fin = -4; fin <= 4; fin++) add(housing, black, fin * 0.07, 0, -0.135, 0.015, 0.263, 0.082)
  }
}

export function hangCeiling(parent: Group, gallery = false, washColor = warmWash) {
  const box = new BoxGeometry()
  const graphite = new MeshStandardMaterial({
    color: 0x8293a6, metalness: 0.42, roughness: 0.39, emissive: 0x222837,
  })
  const diffuser = new MeshBasicMaterial()
  diffuser.color.multiplyScalar(4.5)
  const lenses = bankColors.map(value => new Color(value))
  const hardware: Matrix4[] = []
  const emitters: Matrix4[] = []
  const metal = new Color(0xffffff)
  const dark = new Color(0x475768)
  const motor = new Color(0xb8a47e)
  const tints: Color[] = []
  const inFrame = (frame: Matrix4) => (instances: Matrix4[], x: number, y: number, z: number,
    w: number, h: number, d: number, angle = 0, tint = metal) => {
    if (instances === hardware) tints.push(tint)
    instances.push(new Matrix4().makeRotationX(angle).scale(new Vector3(w, h, d))
      .setPosition(x, y, z).premultiply(frame))
  }
  const part = inFrame(new Matrix4().makeTranslation(0, height, 0))
  // Leave the lower chord clear of the high edge of a tilted panel.
  const lower = 0.345
  const upper = 0.55
  for (const x of [-railX, railX]) {
    for (const offset of [-0.16, 0.16]) {
      part(hardware, x + offset, lower, 0, 0.044, 0.044, 10)
      for (let j = 0; j < 20; j++) {
        part(hardware, x + offset, (lower + upper) / 2, -4.75 + j * 0.5, 0.025, 0.025,
          Math.hypot(upper - lower, 0.5), (j % 2 ? 1 : -1) * Math.atan2(upper - lower, 0.5))
      }
      part(hardware, x + offset, upper, 0, 0.044, 0.044, 10)
    }
    for (const z of stations) {
      // Aim each diffuser across the court at the centreline, at playing
      // height. The two aggregate spots represent the middle fixtures.
      const frame = new Matrix4().makeRotationZ(-Math.sign(x) * tilt).setPosition(x, height, z)
      const lamp = inFrame(frame)
      const hinge = new Vector3(0, 0.19, 0).applyMatrix4(frame)
      const rise = height + lower - hinge.y
      lamp(hardware, 0, 0.09, 0, width + 0.08, 0.16, length + 0.08)
      for (const sign of [-1, 1]) {
        lamp(hardware, sign * (width / 2 + 0.019), -0.025, 0, 0.038, 0.08, length + 0.08)
        lamp(hardware, 0, -0.025, sign * (length / 2 + 0.019), width, 0.08, 0.038)
        // Truss cross-tie, vertical support and pivot on the inclined back.
        const tie = z + sign * 0.57
        part(hardware, x, lower, tie, 0.4, 0.04, 0.065)
        part(hardware, x, upper, tie, 0.36, 0.028, 0.028)
        part(hardware, hinge.x, lower - rise / 2, tie, 0.058, rise, 0.048, 0, dark)
        lamp(hardware, 0, 0.19, sign * 0.57, 0.092, 0.066, 0.08)
      }
      // Recessed linear lenses, transverse louvres and the rear heat sink.
      for (let i = 0; i < 4; i++) {
        lamp(emitters, (i - 1.5) * stripPitch, 0, 0, stripWidth, 0.024, length)
      }
      for (let i = -2; i <= 2; i++) {
        lamp(hardware, 0, -0.034, i * length / 6, width, 0.042, louvreWidth)
        lamp(hardware, i * 0.115, 0.185, 0, 0.016, 0.03, length)
      }
    }
  }
  // The lower chords of the arena roof are at 9.55 m on 5 m centres.
  // At each pick point a beam clamp and motor support the lighting bridge.
  const chord = 9.55 - height
  for (const z of [-5, 0, 5]) {
    part(hardware, 0, 0.56, z, 2 * railX + 0.4, 0.07, 0.08)
    for (const x of [-suspensionX, suspensionX]) {
      part(hardware, x, chord, z, 0.21, 0.18, 0.18)
      part(hardware, x, chord - 0.13, z, 0.075, 0.11, 0.07, 0, dark)
      part(hardware, x, chord - 0.275, z, 0.22, 0.2, 0.16, 0, motor)
      part(hardware, x, chord - 0.275, z, 0.15, 0.15, 0.19, 0, dark)
      part(hardware, x, 0.61, z, 0.19, 0.105, 0.11)
      const top = chord - 0.37
      for (const side of [-1, 1]) {
        part(hardware, x + side * 0.06, (top + 0.65) / 2, z, 0.014, top - 0.65, 0.014, 0, dark)
      }
    }
  }
  const cells: Matrix4[] = []
  if (gallery) mountFloods(hardware, tints, cells)
  const releaseOptics = gallery ? mountOptics(parent, cells, washColor) : undefined
  const batches = [hardware, emitters].map((parts, i) => {
    const batch = new InstancedMesh(box, i ? diffuser : graphite, parts.length)
    batch.name = i ? 'Strip diffusers' : 'Lighting truss'
    parts.forEach((matrix, j) => {
      batch.setMatrixAt(j, matrix)
      batch.setColorAt(j, i ? lenses[matrix.elements[12] < 0 ? 0 : 1] : tints[j])
    })
    parent.add(batch)
    return batch
  })
  return () => {
    releaseOptics?.()
    batches.forEach(batch => batch.dispose())
    box.dispose()
    graphite.dispose()
    diffuser.dispose()
  }
}

// Approximate screen-space box filtering over a texel footprint projected
// onto a horizontal plane. Keeps thin lines and panel boundaries continuous.
function coverage(inside: number, footprint: number) {
  return Math.max(0, Math.min(1, 0.5 + inside / footprint))
}

// Integrate both boundaries even when the feature fits inside one texel.
function band(offset: number, span: number, footprint: number) {
  return coverage(span / 2 - offset, footprint) - coverage(-span / 2 - offset, footprint)
}

function aperture(x: number, z: number, dx: number, dz: number) {
  if (Math.abs(x) >= (width + dx) / 2 || Math.abs(z) >= (length + dz) / 2) return 0
  let across = 0
  for (let i = 0; i < 4; i++) across += band(x - (i - 1.5) * stripPitch, stripWidth, dx)
  let along = band(z, length, dz)
  for (let i = -2; i <= 2; i++) along -= band(z - i * length / 6, louvreWidth, dz)
  return across * along
}

// Analytic radiance at a ball-height sample above the net. Static radiance
// captures the table and floor without a per-frame cube camera or background.
export function ceilingProbe(size: number, palette: VenuePalette) {
  const pixels = new Uint16Array(2 * size * size * 4)
  const lenses = bankColors.map(value => new Color(value).multiplyScalar(6.2 / opening))
  const slope = Math.tan(tilt)
  const cosTilt = Math.cos(tilt)
  const dimRoof = new Color(0x3a4350)
  const litRoof = new Color(0x59616c)
  const stands = new Color(0x262939)
  const floor = palette.floor.clone().multiplyScalar(0.52)
  const table = palette.table.clone().multiplyScalar(0.85)
  const chalk = new Color(0xafbfcb)
  const color = new Color()
  const stripe = new Color()
  // Both end courts have identical radiance. Compute one half-turn per
  // latitude and mirror it along Z, preserving the two different X banks.
  const { ribbon } = palette
  const boundary = ribbon && new Float64Array(size)
  const cos = new Float64Array(size)
  const sin = new Float64Array(size)
  for (let col = 0; col < size; col++) {
    const longitude = Math.PI * ((col + 0.5) / size - 1)
    cos[col] = Math.cos(longitude)
    sin[col] = Math.sin(longitude)
    if (boundary && ribbon) {
      boundary[col] = Math.min(ribbon.halfX / Math.abs(cos[col]), ribbon.halfZ / Math.abs(sin[col]))
    }
  }
  const base = new Color()
  const alpha = DataUtils.toHalfFloat(1)
  for (let row = 0; row < size; row++) {
    const latitude = Math.PI * ((row + 0.5) / size - 0.5)
    const cotangent = 1 / Math.tan(latitude)
    const rise = latitude > 0 ? height - sampleHeight : TABLE.height - sampleHeight
    const radius = rise * cotangent
    const radialStep = Math.abs(rise) * (1 + cotangent * cotangent) * Math.PI / size
    const angularStep = radius * Math.PI / size
    // Longitude converges at the pole, while a PMREM face still has
    // size / 2 texels over a span of two units at unit distance.
    const cubeStep = 4 * Math.sqrt(radius * radius + rise * rise) / size
    if (latitude > 0) base.copy(dimRoof).lerp(litRoof, Math.sin(latitude))
    else base.copy(-sampleHeight * cotangent < 5.5 ? floor : stands)
    let p = row * size * 8
    let mirror = p + size * 8 - 4
    for (let col = 0; col < size; col++, mirror -= 4) {
      const dx = cos[col]
      const dz = sin[col]
      const x = radius * dx
      const z = radius * dz
      // A PMREM cube face covers fewer pixels than the equirectangular source.
      const footprintX = 1.65 * (Math.abs(dx) * radialStep + Math.abs(dz) * angularStep)
      const footprintZ = 1.65 * (Math.abs(dz) * radialStep + Math.abs(dx) * angularStep)
      color.copy(base)
      if (latitude > 0) {
        if (radius < 6) {
          // Intersect the ray through (x, height, z) with the inclined
          // lens plane. Transform the texel footprint by the same projection
          // so shallow rays still filter both the end and side edges.
          const depth = rise + Math.abs(x) * slope
          const scale = (rise + railX * slope) / depth
          const u = (Math.abs(x) * scale - railX) / cosTilt
          const v = Math.abs(z) * scale
          const du = footprintX * scale * rise / (cosTilt * depth)
          const dv = footprintZ * scale + footprintX * v * slope / depth
          const station = Math.min(2, Math.round(v / pitch))
          const amount = aperture(u, v - station * pitch, du, dv)
          color.lerp(lenses[x < 0 ? 0 : 1], amount)
        }
      } else {
        if (boundary && ribbon && radius > 0.5) {
          // Intersect the outgoing ray with the nearest board. Filter both
          // strip edges separately to conserve sub-texel coverage.
          const distance = boundary[col]
          const y = sampleHeight + distance / cotangent
          const dy = 1.65 * distance * (1 + 1 / (cotangent * cotangent)) * Math.PI / size
          const edge = y - ribbon.elevation
          const amount = band(edge, ribbon.thickness, dy)
          color.copy(stands).lerp(floor, coverage(-y, dy)).lerp(ribbon.color, amount)
        }
        if (radius < 2.5) {
          const ex = TABLE.width / 2 - Math.abs(x)
          const ez = TABLE.length / 2 - Math.abs(z)
          const outer = coverage(ex, footprintX) * coverage(ez, footprintZ)
          const inner = coverage(ex - 0.02, footprintX) * coverage(ez - 0.02, footprintZ)
          if (outer > 0) {
            const centre = band(x, 0.003, Math.max(footprintX, cubeStep))
            color.lerp(stripe.copy(chalk).lerp(table, inner * (1 - centre) / outer), outer)
          }
        }
      }
      pixels[mirror] = pixels[p++] = DataUtils.toHalfFloat(color.r)
      pixels[mirror + 1] = pixels[p++] = DataUtils.toHalfFloat(color.g)
      pixels[mirror + 2] = pixels[p++] = DataUtils.toHalfFloat(color.b)
      pixels[mirror + 3] = pixels[p++] = alpha
    }
  }
  const map = new DataTexture(pixels, size * 2, size, RGBAFormat, HalfFloatType)
  map.name = 'Tournament ceiling radiance'
  map.mapping = EquirectangularReflectionMapping
  map.colorSpace = LinearSRGBColorSpace
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}
