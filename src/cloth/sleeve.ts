import { SkinnedMesh, type Mesh } from 'three'

/** Identify sleeve panels from the authored skin weights, independent of
 * vertex order, UV islands and the number of radial segments. */
export type Arms = { left: import('three').Vector3, right: import('three').Vector3 }

export function sleeves(wearer: Mesh | undefined, particle: Uint32Array, rest: Float32Array) {
  if (!(wearer instanceof SkinnedMesh)) return
  const bones = wearer.skeleton.bones
  const left = bones.findIndex(b => b.name === 'leftUpperArm')
  const right = bones.findIndex(b => b.name === 'rightUpperArm')
  if (left < 0 && right < 0) return
  const { skinIndex, skinWeight } = wearer.geometry.attributes
  const panel = new Int8Array(rest.length / 3)
  const low = [Infinity,Infinity], high = [-Infinity,-Infinity]
  for (let v = 0; v < particle.length; v++) {
    for (let c = 0; c < 4; c++) {
      const id = skinIndex.getComponent(v, c)
      if ((id === left || id === right) && skinWeight.getComponent(v, c) > 0) {
        const j = particle[v]
        const side = id === left ? 0 : 1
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
  return { panel, lengthwise }
}
