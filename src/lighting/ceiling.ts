import {
  BoxGeometry, Color, DataTexture, DataUtils, EquirectangularReflectionMapping, Group,
  HalfFloatType, InstancedMesh, LinearFilter, LinearSRGBColorSpace, Matrix4,
  MeshBasicMaterial, MeshStandardMaterial, RGBAFormat, Vector3,
} from 'three'

// The probe, spotlights and physical housings share the same hanging grid (metres).
export const height = 7
export const railX = 1.65
const stations = [-3.8, -1.9, 0, 1.9, 3.8]
const width = 0.62
const length = 1.54

export function hangCeiling(parent: Group) {
  const box = new BoxGeometry()
  const graphite = new MeshStandardMaterial({
    color: 0x8293a6, metalness: 0.42, roughness: 0.39, emissive: 0x222837,
  })
  const diffuser = new MeshBasicMaterial()
  diffuser.color.multiplyScalar(4.5)
  const bankColors = [new Color(0xe1f0ff), new Color(0xfff3e4)]
  const hardware: Matrix4[] = []
  const emitters: Matrix4[] = []
  const part = (instances: Matrix4[], x: number, y: number, z: number,
    w: number, h: number, d: number, angle = 0) => {
    instances.push(new Matrix4().makeRotationX(angle).scale(new Vector3(w, h, d))
      .setPosition(x, height + y, z))
  }
  for (const x of [-railX, railX]) {
    // Longitudinal truss with cross bracing and suspension drops.
    for (const offset of [-0.16, 0.16]) {
      part(hardware, x + offset, 0.23, 0, 0.044, 0.044, 10)
      for (let j = 0; j < 20; j++) {
        part(hardware, x + offset, 0.39, -4.75 + j * 0.5, 0.025, 0.025,
          Math.hypot(0.32, 0.5), (j % 2 ? 1 : -1) * Math.atan2(0.32, 0.5))
      }
      part(hardware, x + offset, 0.55, 0, 0.044, 0.044, 10)
    }
    for (const z of stations) {
      part(hardware, x, 0.09, z, width + 0.08, 0.16, length + 0.08)
      for (const sign of [-1, 1]) {
        // Side skirts cut spill at shallow viewing angles.
        part(hardware, x + sign * (width / 2 + 0.019), -0.025, z, 0.038, 0.08, length + 0.08)
        part(hardware, x, -0.025, z + sign * (length / 2 + 0.019), width, 0.08, 0.038)
        part(hardware, x, 0.205, z + sign * 0.57, 0.4, 0.08, 0.065)
        part(hardware, x, 0.55, z + sign * 0.57, 0.36, 0.028, 0.028)
      }
      // Recessed linear lenses, transverse louvres and the rear heat sink.
      for (let i = 0; i < 4; i++) {
        part(emitters, x + (i - 1.5) * width / 4, 0, z, width / 4 - 0.018, 0.024, length)
      }
      for (let i = -2; i <= 2; i++) {
        part(hardware, x, -0.034, z + i * length / 6, width, 0.042, 0.012)
        part(hardware, x + i * 0.115, 0.185, z, 0.016, 0.03, length)
      }
    }
  }
  for (const z of [-4.6, 0, 4.6]) {
    part(hardware, 0, 0.56, z, 2 * railX + 0.4, 0.07, 0.055)
    for (const x of [-railX, railX]) part(hardware, x, 1.28, z, 0.02, 1.44, 0.02)
  }
  const batches = [hardware, emitters].map((parts, i) => {
    const batch = new InstancedMesh(box, i ? diffuser : graphite, parts.length)
    batch.name = i ? 'Strip diffusers' : 'Lighting truss'
    parts.forEach((matrix, j) => {
      batch.setMatrixAt(j, matrix)
      if (i) batch.setColorAt(j, bankColors[matrix.elements[12] < 0 ? 0 : 1])
    })
    parent.add(batch)
    return batch
  })
  return () => {
    batches.forEach(batch => batch.dispose())
    box.dispose()
    graphite.dispose()
    diffuser.dispose()
  }
}

// Analytic radiance from the table centre. Three prefilters this once for rough
// materials. No background, external HDRI, cube cameras or per-frame captures.
export function ceilingProbe(size: number, tableHeight: number) {
  const pixels = new Uint16Array(2 * size * size * 4)
  let p = 0
  for (let row = 0; row < size; row++) {
    const latitude = Math.PI * ((row + 0.5) / size - 0.5)
    const radius = (height - tableHeight) / Math.tan(latitude)
    for (let col = 0; col < 2 * size; col++) {
      const longitude = Math.PI * ((col + 0.5) / size - 1)
      const x = Math.abs(radius * Math.cos(longitude))
      const z = radius * Math.sin(longitude)
      const panel = latitude > 0 && Math.abs(x - railX) < width / 2 &&
        stations.some(center => Math.abs(z - center) < length / 2)
      const light = panel ? 6 : 0.045 + Math.abs(Math.sin(latitude)) * 0.065
      pixels[p++] = DataUtils.toHalfFloat(light * (latitude < 0 ? 1.1 : 0.94))
      pixels[p++] = DataUtils.toHalfFloat(light * (latitude < 0 ? 0.77 : 0.98))
      pixels[p++] = DataUtils.toHalfFloat(light * (latitude < 0 ? 0.74 : 1.04))
      pixels[p++] = DataUtils.toHalfFloat(1)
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
