import { SkinnedMesh, type Mesh } from 'three'

/** Identify sleeve panels from the authored skin weights, independent of
 * vertex order, UV islands and the number of radial segments. */
export function sleeves(wearer: Mesh | undefined, particle: Uint32Array, count: number) {
  if (!(wearer instanceof SkinnedMesh)) return
  const bones = wearer.skeleton.bones
  const left = bones.findIndex(b => b.name === 'leftUpperArm')
  const right = bones.findIndex(b => b.name === 'rightUpperArm')
  if (left < 0 && right < 0) return
  const { skinIndex, skinWeight } = wearer.geometry.attributes
  const panel = new Int8Array(count)
  for (let v = 0; v < particle.length; v++) {
    for (let c = 0; c < 4; c++) {
      const id = skinIndex.getComponent(v, c)
      if ((id === left || id === right) && skinWeight.getComponent(v, c) > 0) {
        panel[particle[v]] = id === left ? 1 : -1
        break
      }
    }
  }
  return panel
}
