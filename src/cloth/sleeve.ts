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
    let side = -1
    let free = 0
    for (let c = 0; c < 4; c++) {
      const w = skinWeight.getComponent(v,c)
      if (!w) continue
      const id = skinIndex.getComponent(v,c)
      if (id === left || id === right) {
        // The free arm takes precedence over its helper, regardless
        // of which weight occupies the first attribute channel.
        side = id === left ? 0 : 1
        free = w
        break
      }
      if (id === leftCap || id === rightCap) side = id === leftCap ? 0 : 1
    }
    if (side < 0) continue
    const j = particle[v]
    // A helper-only vertex contributes to the posed face gradient
    // without receiving a free sleeve crease. For a split use the
    // least mobile side of the seam.
    influence[j] = Math.min(influence[j],free)
    panel[j] = side === 0 ? 1 : -1
    low[side] = Math.min(low[side],rest[3*j+1])
    high[side] = Math.max(high[side],rest[3*j+1])
  }
  function lengthwise(j: number) {
    const side = panel[j] > 0 ? 0 : 1
    return (rest[3*j+1]-low[side]) / (high[side]-low[side] || 1)
  }
  return { panel, lengthwise, influence }
}
