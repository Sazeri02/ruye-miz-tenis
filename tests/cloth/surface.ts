import { Mesh, SkinnedMesh, Vector3 } from 'three'

/**
 * Compare garment triangles against the same pose without simulation.
 * Apply the character's skin matrices to both sets of vertices. This
 * intentionally excludes primary skeleton folds from the comparison.
 */
export function auditSurface(mesh: Mesh) {
  const source = mesh.geometry.getAttribute('position').clone()
  const index = mesh.geometry.getIndex()
  const vertices = () => Array.from({ length: source.count }, () => new Vector3())
  const pose = vertices(), moved = vertices()
  const edge = new Vector3(), rest = new Vector3(), current = new Vector3()
  let reversed = 0, collapsed = 0, checked = 0, skipped = 0, worst = 1
  function sample() {
    const target = mesh.geometry.getAttribute('position')
    if (target.count !== source.count) throw new Error('Garment topology changed during audit')
    mesh.updateWorldMatrix(true, false)
    for (let i = 0; i < source.count; i++) {
      pose[i].fromBufferAttribute(source, i)
      moved[i].fromBufferAttribute(target, i)
      if (mesh instanceof SkinnedMesh) {
        mesh.applyBoneTransform(i, pose[i])
        mesh.applyBoneTransform(i, moved[i])
      }
    }
    const count = index?.count ?? source.count
    for (let i = 0; i < count; i += 3) {
      const a = index?.getX(i) ?? i
      const b = index?.getX(i+1) ?? i+1
      const c = index?.getX(i+2) ?? i+2
      rest.subVectors(pose[b],pose[a]).cross(edge.subVectors(pose[c],pose[a]))
      current.subVectors(moved[b],moved[a]).cross(edge.subVectors(moved[c],moved[a]))
      const area = rest.lengthSq()
      if (area < 1e-16) {
        skipped++
        continue
      }
      const ratio = current.lengthSq()/area
      if (!Number.isFinite(ratio)) throw new Error('Nonfinite garment surface')
      checked++
      if (current.dot(rest) < 0) reversed++
      if (ratio < 0.01) collapsed++
      worst = Math.min(worst, ratio)
    }
  }
  return { sample, report: () => ({ checked, skipped, reversed, collapsed, minAreaRatio: Math.sqrt(worst) }) }
}
