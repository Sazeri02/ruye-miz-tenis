import { Matrix3, Matrix4, SkinnedMesh, Vector3, type Mesh, type BufferGeometry } from 'three'

/** Three transforms each normal with the same weighted matrix as its
 * vertex. Where skin weights vary sharply, this misses the gradient of
 * the weights. Recover the geometric normal and undo the pending shader
 * transform before uploading it to the existing mesh. */
export function posedNormals(mesh: Mesh | undefined, geometry: BufferGeometry, count: number,
  triangles: ArrayLike<number>, particle: Uint32Array, scale: Vector3) {
  if (!(mesh instanceof SkinnedMesh)) return
  // The runtime clone can have different weights from the authored mesh.
  const { skinIndex, skinWeight } = geometry.attributes
  if (!skinIndex || !skinWeight) return
  const indices = new Uint32Array(count)
  for (let v = 0; v < particle.length; v++) indices[particle[v]] = v
  // A rigid region rotates its surface normal exactly. Only a face
  // spanning different transforms contributes a weight-gradient term.
  const rigid = new Int32Array(count).fill(-1)
  for (let j = 0; j < rigid.length; j++) {
    const v = indices[j]
    for (let c = 0; c < 4; c++) {
      if (skinWeight.getComponent(v,c) === 1) rigid[j] = skinIndex.getComponent(v,c)
    }
  }
  const affected = new Uint8Array(count)
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t], b = triangles[t+1], c = triangles[t+2]
    if (rigid[a] >= 0 && rigid[a] === rigid[b] && rigid[a] === rigid[c]) continue
    affected[a] = affected[b] = affected[c] = 1
  }
  // Include adjacent rigid faces in the area-weighted sum.
  const list: number[] = []
  const needed = new Uint8Array(count)
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t], b = triangles[t+1], c = triangles[t+2]
    if (!affected[a] && !affected[b] && !affected[c]) continue
    list.push(a,b,c)
    needed[a] = needed[b] = needed[c] = 1
  }
  if (!list.length) return
  // The loft uses one set of weights around each ring.
  // Share a single skin transform and normal inverse for every identical
  // set of influences. These are immutable for the life of the binding.
  const bones = new Map<number,Matrix4>()
  const transforms: { influences: { matrix: Matrix4, weight: number }[], matrix: Matrix4, inverse: Matrix3 }[] = []
  const vertices: Vector3[] = []
  const corrections: { j: number, mat: Matrix3 }[] = []
  const points: { j: number, p: Vector3, m: Matrix4 }[] = []
  const lookup = new Map<string,typeof transforms[number]>()
  for (let j = 0; j < needed.length; j++) {
    if (!needed[j]) continue
    const vertex = indices[j]
    let key = ''
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(vertex,k)
      if (w) key += skinIndex.getComponent(vertex,k) + ':' + w + '/'
    }
    let group = lookup.get(key)
    if (!group) {
      group = { influences: [], matrix: new Matrix4(), inverse: new Matrix3() }
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(vertex,k)
        if (!weight) continue
        const b = skinIndex.getComponent(vertex,k)
        let matrix = bones.get(b)
        if (!matrix) bones.set(b, matrix = new Matrix4())
        group.influences.push({ matrix, weight })
      }
      transforms.push(group)
      lookup.set(key,group)
    }
    const p = new Vector3()
    vertices[j] = p
    points.push({ j, p, m: group.matrix })
    if (affected[j]) corrections.push({ j, mat: group.inverse })
  }
  // Keep references to the posed corners in triangle order. No map
  // probes or ephemeral entry pairs are needed during surface updates.
  const corners = list.map(j => vertices[j])
  const skeleton = mesh.skeleton
  const palette = Array.from(bones, ([index, matrix]) => ({ index, matrix }))
  const normal = new Vector3(), edge = new Vector3()
  const sum = new Float32Array(3*count)
  return function correct(surface: Float32Array, out: Float32Array) {
    sum.fill(0)
    // Each bone contributes to many blends. Sample its pose once.
    for (const { index, matrix } of palette) {
      matrix.multiplyMatrices(skeleton.bones[index].matrixWorld, skeleton.boneInverses[index])
    }
    for (const { influences, matrix, inverse } of transforms) {
      matrix.elements.fill(0)
      for (const { matrix: bone, weight } of influences) {
        for (let c = 0; c < 16; c++) matrix.elements[c] += weight*bone.elements[c]
      }
      matrix.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix)
      inverse.setFromMatrix4(matrix).invert()
    }
    for (const { j, p, m } of points) p.fromArray(surface,3*j).divide(scale).applyMatrix4(m)
    for (let t = 0; t < list.length; t += 3) {
      const a = corners[t], b = corners[t+1], c = corners[t+2]
      normal.subVectors(b,a).cross(edge.subVectors(c,a))
      for (let k = t; k < t+3; k++) {
        const p = 3*list[k]
        sum[p] += normal.x
        sum[p+1] += normal.y
        sum[p+2] += normal.z
      }
    }
    for (const { j, mat } of corrections) {
      normal.fromArray(sum,3*j).applyMatrix3(mat).divide(scale)
      if (normal.lengthSq() > 1e-18) normal.toArray(out,3*j)
    }
  }
}
