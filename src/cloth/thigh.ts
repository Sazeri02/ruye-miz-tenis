import { Box3, SkinnedMesh, Vector3, type Mesh } from 'three'

/**
 * Recover cross sections from the character's thigh lofts once. Use only
 * vertices predominantly influenced by the target leg. Sparse or differently
 * constructed meshes fall back to the normal clearance in the fabric solver.
 */
function sections(skin: SkinnedMesh, joint: number, scale: Vector3) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const rows = new Map<number, { box: Box3, count: number }>()
  const p = new Vector3()
  for (let i = 0; i < position.count; i++) {
    for (let c = 0; c < 4; c++) {
      if (skinIndex.getComponent(i,c) !== joint || skinWeight.getComponent(i,c) < 0.65) continue
      p.fromBufferAttribute(position, i).multiply(scale)
      const key = Math.round(p.y*10000)
      let row = rows.get(key)
      if (!row) rows.set(key, row = { box: new Box3(), count: 0 })
      row.box.expandByPoint(p)
      row.count++
      break
    }
  }
  return [...rows.values()].filter(r => r.count >= 8)
    .map(({ box }) => ({
      center: box.getCenter(new Vector3()),
      radii: box.getSize(new Vector3()).multiplyScalar(0.5),
    }))
    .filter(r => Math.min(r.radii.x,r.radii.z) > 0.01)
    .sort((a,b) => a.center.y - b.center.y)
}

export function fitThighs(mesh: Mesh, scale: Vector3, particle: Uint32Array,
  fit: Float32Array, normals: Float32Array, clearance: Float32Array) {
  if (!(mesh instanceof SkinnedMesh)) return
  const skin = mesh.parent?.children.find(m => m instanceof SkinnedMesh && m.name === 'skin'
    && m.skeleton === mesh.skeleton && m.bindMatrix.equals(mesh.bindMatrix))
  if (!(skin instanceof SkinnedMesh)) return
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const center = new Vector3(), radius = new Vector3(), normal = new Vector3()
  const seen = new Uint8Array(clearance.length)
  for (const name of ['leftUpperLeg', 'rightUpperLeg']) {
    const id = mesh.skeleton.bones.findIndex(b => b.name === name)
    if (id < 0) continue
    const rows = sections(skin, id, scale)
    if (rows.length < 2) continue
    for (let v = 0; v < particle.length; v++) {
      const j = particle[v], i = j*3
      if (seen[j]) continue
      let leg = false
      for (let c = 0; c < 4; c++) {
        if (skinIndex.getComponent(v,c) === id && skinWeight.getComponent(v,c) >= 0.65) leg = true
      }
      if (!leg) continue
      seen[j] = 1
      // Include allowance for cloth riding upward during a low plant.
      const y = Math.min(fit[i+1] + 0.01, rows[rows.length-1].center.y)
      const hi = rows.findIndex(r => r.center.y >= y)
      if (hi < 1 || y < fit[i+1]-0.02) continue
      const a = rows[hi-1], b = rows[hi]
      const f = (y-a.center.y)/(b.center.y-a.center.y)
      center.lerpVectors(a.center,b.center,f)
      radius.lerpVectors(a.radii,b.radii,f)
      const x = fit[i]-center.x, z = fit[i+2]-center.z
      normal.set(x/(radius.x**2), 0, z/(radius.z**2)).normalize()
      const support = Math.hypot(radius.x*normal.x, radius.z*normal.z)
      const push = Math.max(0, support + 0.005 - x*normal.x - z*normal.z)
      fit[i] += normal.x*push
      fit[i+2] += normal.z*push
      normal.toArray(normals,i)
      clearance[j] = 0.002
    }
  }
}
