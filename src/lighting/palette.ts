import { Color, InstancedMesh, Matrix4, Mesh, type Scene, Vector3 } from 'three'

/** Sample the installed venue once at attachment. No scene textures or readbacks. */
export function venuePalette(scene: Scene) {
  function sample(name: string, fallback: number) {
    const object = scene.getObjectByName(name)
    if (!(object instanceof Mesh) || !(object.material.color instanceof Color)) {
      return new Color(fallback)
    }
    const tint = object.material.color.clone() as Color
    if (object instanceof InstancedMesh && object.instanceColor && object.count > 0) {
      const instance = new Color()
      object.getColorAt(0, instance)
      tint.multiply(instance)
    }
    return tint
  }
  const table = sample('table-fields', 0x175178)
  const floor = sample('floor', 0x932c43)
  // Reduce floor chroma in indirect diffuse light. The wide bank nearest a
  // player still dominates the key, even with deeply dyed rubber flooring.
  const bounce = floor.clone().multiplyScalar(1 / Math.max(0.15, floor.r, floor.g, floor.b))
  bounce.lerp(new Color(0xeceef0), 0.64)
  return { table, floor, bounce, ribbon: perimeter(scene, sample('led-ribbon', 0)) }
}

export type VenuePalette = ReturnType<typeof venuePalette>

// The arena installs four axis-aligned unit boxes, batched as one display.
// Derive their spans from the installed instance transforms, not camera framing.
// An incomplete or differently laid-out rig keeps the generic horizon instead.
function perimeter(scene: Scene, color: Color) {
  const object = scene.getObjectByName('led-ribbon')
  if (!(object instanceof InstancedMesh) || object.count !== 4 || !object.visible) return
  object.updateWorldMatrix(true, false)
  const matrix = new Matrix4()
  const centres = new Vector3()
  let halfX = 0, halfZ = 0, thickness = 0
  for (let i = 0; i < 4; i++) {
    object.getMatrixAt(i, matrix)
    const e = matrix.premultiply(object.matrixWorld).elements
    if (Math.abs(e[12] * e[14]) > 0.001 || Math.abs(e[1]) + Math.abs(e[9]) > 0.001) return
    centres.x += e[12]
    centres.y += e[13]
    centres.z += e[14]
    halfX = Math.max(halfX, Math.abs(e[12]))
    halfZ = Math.max(halfZ, Math.abs(e[14]))
    thickness += Math.abs(e[5])
  }
  if (Math.abs(centres.x) + Math.abs(centres.z) > 0.001 || halfX <= 1 || halfZ <= 2) return
  return { halfX, halfZ, elevation: centres.y / 4, thickness: thickness / 4, color }
}
