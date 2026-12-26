import { SkinnedMesh, type BufferGeometry, type Mesh } from 'three'

/** Locate the studio jersey's turned neck by its closed loft, chest
 * weights and depressed front seam. Leave other garment cuts alone. */
export function fitCollar(mesh: Mesh, geometry: BufferGeometry) {
  if (!(mesh instanceof SkinnedMesh) || mesh.name !== 'jersey' || !geometry.index) return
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
  if (end + n >= uv.count || uv.getY(end) !== 1 || end < 8*stride) return

  // The inner neck return is narrower than the visible trim. Check
  // that the final rows follow a common seam profile before shaping.
  const start = end - 6*stride
  const drop = p.getY(start + n/2) - p.getY(start)
  const width = p.getZ(start) - p.getZ(start + n/2)
  if (drop < 0.015 || drop > 0.06 || width < 0.12 || width > 0.2 ||
      p.getZ(end) - p.getZ(end + n/2) > width*0.6) return
  for (let v = start; v <= end; v += stride) {
    if (p.getX(v) !== p.getX(v+n) || p.getY(v) !== p.getY(v+n) || p.getZ(v) !== p.getZ(v+n)) return
    for (let c = 0; c <= n; c++) {
      const i = v+c
      if (Math.abs(uv.getX(i)-c/n) > 1e-6 || uv.getY(i) !== uv.getY(v) ||
          Math.abs(p.getY(i)-p.getY(v)-p.getY(start+c)+p.getY(start)) > 0.0001) return
      const anchored = skinIndex.getX(i) === chest && skinWeight.getX(i) === 1 ||
        skinIndex.getY(i) === chest && skinWeight.getY(i) === 1
      if (!anchored) return
    }
  }
  // Distribute the front bend over the next two stitches. Apply the
  // identical shift to every layer to preserve piping thickness and
  // keep the two halves of the longitudinal UV seam coincident.
  const rise = p.getY(start+1) - p.getY(start)
  const press = Math.min(0.0021, Math.max(0, rise * 0.22))
  for (let v = start; v <= end; v += stride) {
    for (const c of [0,n]) p.setY(v+c,p.getY(v+c)+press)
    for (const c of [1,n-1]) p.setY(v+c,p.getY(v+c)-press*0.5)
  }
}
