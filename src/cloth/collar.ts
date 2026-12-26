import { MeshStandardMaterial, SkinnedMesh, type BufferGeometry, type Mesh } from 'three'

/** Locate the studio jersey's turned neck by its closed loft, chest
 * weights and depressed front seam. Leave other garment cuts alone. */
export function fitCollar(mesh: Mesh, geometry: BufferGeometry) {
  if (!(mesh instanceof SkinnedMesh) || mesh.name !== 'jersey' || !geometry.index) return
  const material = mesh.material
  if (!(material instanceof MeshStandardMaterial) || !material.vertexColors ||
      (material.map && material.map.name !== 'textile/albedo') ||
      geometry.morphAttributes.position?.length) return
  const { uv, position: p, skinIndex, skinWeight } = geometry.attributes
  const chest = mesh.skeleton.bones.findIndex(b => b.name === 'chest')
  if (chest < 0 || !uv || !skinIndex || !skinWeight || uv.count !== p.count ||
      uv.getX(0) !== 0 || uv.getY(0) !== 0) return
  let stride = 1
  while (stride < uv.count && uv.getY(stride) === 0) stride++
  const n = stride - 1
  if (n < 12 || n > 48 || n % 2 || uv.getX(n) !== 1) return
  let end = stride
  while (end + n < uv.count && uv.getY(end) > uv.getY(end-stride) && uv.getY(end) < 1) end += stride
  if (end + n >= uv.count || uv.getY(end) !== 1 || end < 9*stride) return

  // The inner neck return is narrower than the visible trim. Check
  // that the final rows follow a common seam profile before shaping.
  const start = end - 6*stride
  const drop = p.getY(start + n/2) - p.getY(start)
  const width = p.getZ(start) - p.getZ(start + n/2)
  if (drop < 0.015 || drop > 0.06 || width < 0.12 || width > 0.2 ||
      p.getZ(end) - p.getZ(end + n/2) > width*0.6) return
  // The two yoke rows below the binding must also be chest-weighted.
  const yoke = start - 2*stride
  // The inner two folds on the connected-neck kit rise 1.5 mm
  // towards the V. The rest of the profile is shared. Validate
  // either cut against the same 0.1 mm manufacturing tolerance.
  const raised = start + 3*stride
  const rise = drop - (p.getY(raised+n/2)-p.getY(raised))
  const lift = Math.abs(rise) < 0.0001 ? 0 : 0.0015
  // Comparing only the shape within a ring cannot catch a whole
  // row slipping over its neighbour. Check the rear stack too.
  const heights = [0, 0.001, 0.003, 0.004, 0.008, 0.009, 0.003]
  for (let row = 0; row < heights.length; row++) {
    const back = start + n/2
    if (Math.abs(p.getY(back+row*stride)-p.getY(back)-heights[row]) > 0.0001) return
  }
  for (let v = yoke; v <= end; v += stride) {
    if (Math.abs(uv.getY(v)-v/end) > 1e-6 ||
        p.getX(v) !== p.getX(v+n) || p.getY(v) !== p.getY(v+n) || p.getZ(v) !== p.getZ(v+n)) return
    for (let c = 0; c <= n; c++) {
      const i = v+c
      if (Math.abs(uv.getX(i)-c/n) > 1e-6 || uv.getY(i) !== uv.getY(v)) return
      if (v >= start) {
        const fold = v === raised || v === raised+stride
        const profile = (p.getY(start+c)-p.getY(start)) * (fold ? 1-lift/drop : 1)
        if (Math.abs(p.getY(i)-p.getY(v)-profile) > 0.0001) return
      }
      const anchored = skinIndex.getX(i) === chest && skinWeight.getX(i) === 1 ||
        skinIndex.getY(i) === chest && skinWeight.getY(i) === 1
      if (!anchored) return
    }
  }
  function span(i: number) {
    return Math.hypot(p.getX(i)-p.getX(i-stride), p.getY(i)-p.getY(i-stride), p.getZ(i)-p.getZ(i-stride))
  }
  // The tight binding resists the short radial ripples of the free
  // shirt. Recover the mean ellipse of the trim from its first harmonic.
  const trim = start + 2*stride
  const step = 2*Math.PI/n
  let rx = 0, rz = 0
  for (let c = 0; c < n; c++) {
    rx += p.getX(trim+c) * Math.sin(step*c)
    rz += p.getZ(trim+c) * Math.cos(step*c)
  }
  rx *= 2/n
  rz *= 2/n
  if (Math.min(rx, rz) < 0.05) return
  // Preserve asymmetric cuts. Validate the whole ring before the
  // first write so a mismatched late column cannot leave a partial fit.
  for (let c = 0; c < n; c++) {
    const dx = rx*Math.sin(c*step) - p.getX(trim+c)
    const dz = rz*Math.cos(c*step) - p.getZ(trim+c)
    if (dx*dx + dz*dz > 0.001**2) return
  }
  // Round the shoulder of the V as well as the lowest stitch. Each
  // vertical column moves together so the cut width of every layer
  // survives the press. Fade out at the sides of the neck.
  const high = p.getY(start+n/2)
  const press = Math.min(0.0021, Math.max(0, (p.getY(start+1)-p.getY(start))*0.22))
  for (let c = 0; c < n; c++) {
    const h = Math.min(1, Math.max(0, (high-p.getY(start+c))/drop))
    const dy = drop*h - (drop-press) * h**0.56
    const angle = c * step
    const dx = 0.85 * (rx*Math.sin(angle) - p.getX(trim+c))
    const dz = 0.85 * (rz*Math.cos(angle) - p.getZ(trim+c))
    // Distribute the offset over the three spans, with less give
    // at the chest stripe where the fabric is pulled lengthwise.
    const a = 0.75*span(yoke+c), b = span(yoke+stride+c)
    const length = a+b+span(start+c)
    if (length > 0) for (let i = yoke+c; i < start+c; i += stride) {
      const w = (i === yoke+c ? a : a+b)/length
      p.setXYZ(i, p.getX(i)+w*dx, p.getY(i)+w*dy, p.getZ(i)+w*dz)
    }
    for (let v = start+c; v <= end+c; v += stride) {
      p.setXYZ(v, p.getX(v)+dx, p.getY(v)+dy, p.getZ(v)+dz)
    }
  }
  for (let v = yoke; v <= end; v += stride) {
    p.setXYZ(v+n, p.getX(v), p.getY(v), p.getZ(v))
  }
}
