import { Matrix3, Matrix4, SkinnedMesh, Vector3, type Mesh } from 'three'

/** Three transforms each normal with the same weighted matrix as its
 * vertex. Where skin weights vary sharply, this misses the gradient of
 * the weights. Recover the geometric normal and undo the pending shader
 * transform before uploading it to the existing mesh. */
export function posedNormals(mesh: Mesh | undefined, panel: Int8Array | undefined,
  triangles: ArrayLike<number>, particle: Uint32Array, scale: Vector3) {
  if (!(mesh instanceof SkinnedMesh) || !panel) return
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const indices = new Uint32Array(panel.length)
  for (let v = 0; v < particle.length; v++) indices[particle[v]] = v
  // A rigid region rotates its surface normal exactly. Only a face
  // spanning different transforms contributes a weight-gradient term.
  const rigid = new Int32Array(panel.length).fill(-1)
  for (let j = 0; j < rigid.length; j++) {
    const v = indices[j]
    for (let c = 0; c < 4; c++) {
      if (skinWeight.getComponent(v,c) === 1) rigid[j] = skinIndex.getComponent(v,c)
    }
  }
  const affected = new Uint8Array(panel.length)
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t], b = triangles[t+1], c = triangles[t+2]
    if (!panel[a] && !panel[b] && !panel[c]) continue
    if (rigid[a] >= 0 && rigid[a] === rigid[b] && rigid[a] === rigid[c]) continue
    affected[a] = affected[b] = affected[c] = 1
  }
  // Include adjacent rigid faces in the area-weighted sum.
  const list: number[] = []
  const needed = new Uint8Array(panel.length)
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t], b = triangles[t+1], c = triangles[t+2]
    if (!affected[a] && !affected[b] && !affected[c]) continue
    list.push(a,b,c)
    needed[a] = needed[b] = needed[c] = 1
  }
  const vertices = new Map<number,Vector3>()
  const inverse = new Map<number,Matrix3>()
  for (let j = 0; j < needed.length; j++) {
    if (!needed[j]) continue
    vertices.set(j,new Vector3())
    if (affected[j]) inverse.set(j,new Matrix3())
  }
  const skeleton = mesh.skeleton
  const m = new Matrix4(), bone = new Matrix4()
  const normal = new Vector3(), edge = new Vector3()
  const sum = new Float32Array(3*panel.length)
  return function correct(surface: Float32Array, out: Float32Array) {
    sum.fill(0)
    for (const [j,p] of vertices) {
      const id = indices[j]
      m.elements.fill(0)
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(id,k)
        if (!weight) continue
        const b = skinIndex.getComponent(id,k)
        bone.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b])
        for (let c = 0; c < 16; c++) m.elements[c] += weight*bone.elements[c]
      }
      m.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix)
      p.fromArray(surface,3*j).divide(scale).applyMatrix4(m)
      inverse.get(j)?.setFromMatrix4(m).invert()
    }
    for (let t = 0; t < list.length; t += 3) {
      const a = vertices.get(list[t])!, b = vertices.get(list[t+1])!, c = vertices.get(list[t+2])!
      normal.subVectors(b,a).cross(edge.subVectors(c,a))
      for (let k = t; k < t+3; k++) {
        const p = 3*list[k]
        sum[p] += normal.x
        sum[p+1] += normal.y
        sum[p+2] += normal.z
      }
    }
    for (const [j,mat] of inverse) {
      normal.fromArray(sum,3*j).applyMatrix3(mat).divide(scale)
      if (normal.lengthSq() > 1e-18) normal.toArray(out,3*j)
    }
  }
}
