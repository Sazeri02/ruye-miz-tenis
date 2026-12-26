import { BufferGeometry, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3 } from 'three'

/** Look only at kit layers sharing a bind space and skeleton. */
export function innerLayer(mesh: Mesh) {
  if (!(mesh instanceof SkinnedMesh)) return
  const inner = mesh.parent?.children.find(other =>
    other instanceof SkinnedMesh && other.skeleton === mesh.skeleton &&
    other.bindMatrix.equals(mesh.bindMatrix) && (other.userData.cloth ?? other.name) === 'shorts')
  if (inner instanceof SkinnedMesh) return inner.geometry
}

/**
 * Build tangent half-spaces around the top 50 mm of the shorts. Use the
 * waistband's own asymmetry in bind space. The top band is pinned to hips.
 */
export function fitHem(inner: BufferGeometry, scale: Vector3, fit: Float32Array,
  normals: Float32Array, clearance: Float32Array) {
  const position = inner.getAttribute('position')
  let top = -Infinity
  const band: Vector3[] = []
  for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i)*scale.y)
  let rx = 0, rz = 0
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i).multiply(scale)
    if (p.y < top - 0.05) continue
    band.push(p)
    rx = Math.max(rx, Math.abs(p.x))
    rz = Math.max(rz, Math.abs(p.z))
  }
  if (!rx || !rz) return
  for (let i = 0; i < fit.length; i += 3) {
    const y = fit[i+1]
    if (y > top + 0.035 || y < top - 0.065) continue
    const axis = new Vector3(fit[i]/(rx*rx), 0, fit[i+2]/(rz*rz)).normalize()
    const extent = axis.x*fit[i] + axis.z*fit[i+2]
    let support = -Infinity
    for (const p of band) support = Math.max(support, axis.dot(p))
    // Fade at the upper edge of the overlap to avoid a sharp flare.
    const influence = Math.min(1, (top + 0.035 - y) / 0.035)
    const push = Math.max(0, support + 0.005 - extent) * influence
    fit[i] += push * axis.x
    fit[i+2] += push * axis.z
    if (y <= top) {
      axis.toArray(normals, i)
      clearance[i/3] = 0.002
    }
  }
}

/** Keep the overlapping shirt and waistband on the same hip frame.
 * Ease back to torso skinning above the band. Only the runtime clone
 * changes. The free hem can still move during every solver step. */
export function seatHem(mesh: Mesh, upper: BufferGeometry, lower: BufferGeometry) {
  if (!(mesh instanceof SkinnedMesh)) return
  const hip = mesh.skeleton.bones.findIndex(b => b.name === 'hips')
  const spine = mesh.skeleton.bones.findIndex(b => b.name === 'spine')
  if (hip < 0 || spine < 0) return
  const band = lower.attributes
  const { position, skinIndex, skinWeight, uv } = upper.attributes
  const material = mesh.material
  if (!(material instanceof MeshStandardMaterial) || !material.vertexColors ||
      (material.map && material.map.name !== 'textile/albedo') ||
      upper.morphAttributes.position?.length || lower.morphAttributes.position?.length ||
      !uv || !skinIndex || !skinWeight || !band.skinIndex || !band.skinWeight) return
  // The authored waist is a regular loft with constant skin weights
  // around each row. Validate all rows before modifying any of them.
  let stride = 0
  while (stride < uv.count && uv.getY(stride) === 0) stride++
  if ((stride !== 17 && stride !== 25) || uv.count < 9*stride) return
  for (let row = 0; row < 9; row++) {
    const start = row*stride
    if (Math.abs(uv.getY(start) - row/26) > 1e-6) return
    for (let col = 0; col < stride; col++) {
      const i = start+col
      if (skinIndex.getX(i) !== hip || skinIndex.getY(i) !== spine ||
          skinWeight.getX(i) !== skinWeight.getX(start) || skinWeight.getY(i) !== skinWeight.getY(start) ||
          Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1) > 1e-6 ||
          skinWeight.getZ(i) !== 0 || skinWeight.getW(i) !== 0 ||
          Math.abs(uv.getX(i)-col/(stride-1)) > 1e-6 || uv.getY(i) !== uv.getY(start)) return
    }
  }
  let top = -Infinity
  for (let i = 0; i < band.position.count; i++) top = Math.max(top, band.position.getY(i))
  for (let i = 0; i < band.position.count; i++) {
    if (band.position.getY(i) < top - 0.04) continue
    if (band.skinIndex.getX(i) !== hip || band.skinWeight.getX(i) !== 1) return
  }
  // Limit the change of weight per metre, distributing the load over
  // the trunk. Use the centre height of each ring to avoid introducing
  // extra strain where the edge was sculpted higher or lower.
  const start = top + 0.002
  for (let row = 0; row < 9; row++) {
    const offset = row*stride
    let height = 0
    for (let col = 0; col < stride-1; col++) height += position.getY(offset+col)
    height /= stride-1
    const w = Math.min(skinWeight.getY(offset), Math.max(0, (height-start)/0.188))
    for (let i = offset; i < offset+stride; i++) skinWeight.setXY(i,1-w,w)
  }
}
