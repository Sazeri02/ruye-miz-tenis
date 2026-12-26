import { Color, InstancedMesh, Mesh, type Scene } from 'three'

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
  return { table, floor, bounce }
}

export type VenuePalette = ReturnType<typeof venuePalette>
