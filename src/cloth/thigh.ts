import { Box3, SkinnedMesh, Vector3, type Mesh } from 'three'

/**
 * Recover cross sections from the character's upper limb lofts once. Use only
 * vertices predominantly influenced by the target bone. Sparse or differently
 * constructed meshes fall back to the normal clearance in the fabric solver.
 */
function sections(skin: SkinnedMesh, joints: number[], scale: Vector3) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const groups = new Map<number, Map<number, { box: Box3, count: number }>>()
  for (const id of joints) groups.set(id, new Map())
  const p = new Vector3()
  for (let i = 0; i < position.count; i++) {
    for (let c = 0; c < 4; c++) {
      if (skinWeight.getComponent(i,c) < 0.65) continue
      // Skin weights sum to one, so at most one bone can dominate.
      const rows = groups.get(skinIndex.getComponent(i,c))
      if (!rows) break
      p.fromBufferAttribute(position, i).multiply(scale)
      const key = Math.round(p.y*10000)
      let row = rows.get(key)
      if (!row) rows.set(key, row = { box: new Box3(), count: 0 })
      row.box.expandByPoint(p)
      row.count++
      break
    }
  }
  return [...groups].map(([id, rows]) => ({
    id,
    rows: [...rows.values()].filter(r => r.count >= 8)
      .map(({ box }) => ({
        center: box.getCenter(new Vector3()),
        radii: box.getSize(new Vector3()).multiplyScalar(0.5),
      }))
      .filter(r => Math.min(r.radii.x,r.radii.z) > 0.01)
      .sort((a,b) => a.center.y - b.center.y),
  }))
}

// Held only during a scene discovery, so a later change of costume,
// skeleton or scale cannot inherit obsolete collision sections.
export type SectionCache = Map<SkinnedMesh, {
  scale: Vector3
  profiles: ReturnType<typeof sections>
}>

export function fitLimbs(mesh: Mesh, arm: boolean, scale: Vector3, particle: Uint32Array,
  fit: Float32Array, normals: Float32Array, clearance: Float32Array, cache?: SectionCache, rim?: Float32Array) {
  if (!(mesh instanceof SkinnedMesh)) return
  const skin = mesh.parent?.children.find(m => m instanceof SkinnedMesh && m.name === 'skin'
    && m.skeleton === mesh.skeleton && m.bindMatrix.equals(mesh.bindMatrix))
  if (!(skin instanceof SkinnedMesh)) return
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const center = new Vector3(), radius = new Vector3(), normal = new Vector3()
  const seen = new Uint8Array(clearance.length)
  let shared = cache?.get(skin)
  if (!shared?.scale.equals(scale)) {
    const joints = ['leftUpperArm', 'rightUpperArm', 'leftUpperLeg', 'rightUpperLeg']
      .map(name => mesh.skeleton.bones.findIndex(b => b.name === name))
      .filter(id => id >= 0)
    if (!joints.length) return
    shared = { scale: scale.clone(), profiles: sections(skin, joints, scale) }
    cache?.set(skin, shared)
  }
  for (const { id, rows } of shared.profiles) {
    if (rows.length < 2 || mesh.skeleton.bones[id].name.endsWith('Arm') !== arm) continue
    for (let v = 0; v < particle.length; v++) {
      const j = particle[v], i = j*3
      if (seen[j]) continue
      let weighted = false
      for (let c = 0; c < 4; c++) {
        if (skinIndex.getComponent(v,c) === id && skinWeight.getComponent(v,c) >= 0.65) weighted = true
      }
      if (!weighted) continue
      seen[j] = 1
      // Thigh clearance includes a 10 mm allowance for upward migration.
      // Sleeve cross-sections are tilted, so account for axial travel below.
      const y = Math.min(fit[i+1] + (arm ? 0 : 0.01), rows[rows.length-1].center.y)
      if (y < rows[0].center.y - 0.02 || y < fit[i+1]-0.02) continue
      // The inward return can cross the lowest row by a few millimetres.
      // Continue its local slope instead of abandoning contact at the edge.
      const hi = Math.max(1, rows.findIndex(r => r.center.y >= y))
      const a = rows[hi-1], b = rows[hi]
      const f = (y-a.center.y)/(b.center.y-a.center.y)
      center.lerpVectors(a.center,b.center,f)
      radius.lerpVectors(a.radii,b.radii,f)
      const x = fit[i]-center.x, z = fit[i+2]-center.z
      normal.set(x/(radius.x**2), 0, z/(radius.z**2)).normalize()
      const support = Math.hypot(radius.x*normal.x, radius.z*normal.z)
      const gap = x*normal.x + z*normal.z - support
      let allowance = 0.005
      if (arm) {
        // Project the sleeve plane along the slope of the upper arm. A
        // horizontal plane alone lets cloth slide into the slanted biceps.
        const dh = b.center.y - a.center.y
        const centerSlope = normal.x*(b.center.x-a.center.x) + normal.z*(b.center.z-a.center.z)
        const radiusSlope = Math.hypot(b.radii.x*normal.x, b.radii.z*normal.z)
          - Math.hypot(a.radii.x*normal.x, a.radii.z*normal.z)
        normal.y = -(centerSlope + radiusSlope) / dh
        // Preserve the cuff's inward return instead of inflating it into
        // the adjacent rows of piping.
        allowance = gap < -0.002 ? 0.0015 : 0.004
      }
      // A straight cuff edge cuts inside an arm section even if both
      // endpoints clear it. Add the approximate chord sagitta L²/(8R)
      // to the inward lip only. Keep the existing sliding allowance.
      // Scale the cut edge by the radial expansion during fitting.
      const chord = (rim?.[j] ?? 0) * (support + allowance) / Math.max(1e-6, support + gap)
      const margin = arm && gap < -0.002
        ? Math.min(0.0016, chord*chord / (8 * Math.min(radius.x,radius.z))) : 0
      const push = Math.max(0, allowance + margin - gap)
      fit[i] += normal.x*push
      fit[i+2] += normal.z*push
      normal.normalize().toArray(normals,i)
      clearance[j] = Math.min(0.002, allowance * 0.4)
    }
  }
}
