import { SkinnedMesh, type Mesh, type Vector3 } from 'three'

export type Arms = { left: Vector3, right: Vector3 }

/** Identify sleeve panels from the authored skin weights, independent of
 * vertex order, UV islands and the number of radial segments. */
export function sleeves(wearer: Mesh | undefined, particle: Uint32Array, rest: Float32Array) {
  if (!(wearer instanceof SkinnedMesh)) return
  const bones = wearer.skeleton.bones
  const left = bones.findIndex(b => b.name === 'leftUpperArm')
  const right = bones.findIndex(b => b.name === 'rightUpperArm')
  const leftCap = bones.findIndex(b => b.name === 'leftDeltoid')
  const rightCap = bones.findIndex(b => b.name === 'rightDeltoid')
  if (left < 0 && right < 0) return
  const { skinIndex, skinWeight } = wearer.geometry.attributes
  const panel = new Int8Array(rest.length / 3)
  const influence = new Float32Array(panel.length).fill(1)
  const low = [Infinity, Infinity], high = [-Infinity, -Infinity]
  for (let v = 0; v < particle.length; v++) {
    for (let c = 0; c < 4; c++) {
      const id = skinIndex.getComponent(v, c)
      if ((id === left || id === right || id === leftCap || id === rightCap) && skinWeight.getComponent(v, c) > 0) {
        const j = particle[v]
        // Shoulder vertices already compress as the chest and arm skin
        // transforms converge. The least mobile split governs the seam.
        // The support joint participates in the posed face gradient.
        // It follows the yoke, so it does not carry a free sleeve fold.
        influence[j] = Math.min(influence[j], id === leftCap || id === rightCap ? 0 : skinWeight.getComponent(v,c))
        const side = id === left || id === leftCap ? 0 : 1
        panel[j] = side === 0 ? 1 : -1
        low[side] = Math.min(low[side],rest[3*j+1])
        high[side] = Math.max(high[side],rest[3*j+1])
        break
      }
    }
  }
  function lengthwise(j: number) {
    const side = panel[j] > 0 ? 0 : 1
    return (rest[3*j+1]-low[side]) / (high[side]-low[side] || 1)
  }
  return { panel, lengthwise, influence }
}
