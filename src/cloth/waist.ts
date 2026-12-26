import { BufferGeometry, Mesh, SkinnedMesh, Vector3 } from 'three'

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
