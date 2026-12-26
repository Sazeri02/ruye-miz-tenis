import { Bone, CylinderGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three'
import { expect, it } from 'vitest'
import { bindGarment } from '../../src/cloth'

// Three material regions on a continuous grid, each with independent
// weights, to detect any leakage between the arm and trunk drivers.
function pose(influence = 0.92, kind: 'jersey' | 'sleeve' = 'jersey') {
  const geometry = new CylinderGeometry(0.18, 0.18, 0.5, 32, 24, true)
  const position = geometry.getAttribute('position')
  const bones = ['hips','chest','leftUpperArm','rightUpperArm'].map(name => {
    const bone = new Bone()
    bone.name = name
    return bone
  })
  const [hips, chest, left, right] = bones
  hips.add(chest)
  chest.add(left, right)
  const region: number[] = [], ids = [], weights = []
  for (let v = 0; v < position.count; v++) {
    const x = position.getX(v)
    const side = x > 0.08 ? 2 : x < -0.08 ? 3 : 0
    region.push(side)
    ids.push(1, side, 0, 0)
    weights.push(1-influence, influence, 0, 0)
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(geometry)
  mesh.add(hips)
  mesh.bind(new Skeleton(bones))
  const garment = bindGarment(mesh, kind)
  const p = mesh.geometry.getAttribute('position').array
  const baseline = p.slice()
  function read() {
    garment.reset()
    const peak = [0,0,0,0]
    for (let v = 0; v < position.count; v++) {
      const i = 3*v
      const d = Math.hypot(p[i]-baseline[i], p[i+1]-baseline[i+1], p[i+2]-baseline[i+2])
      peak[region[v]] = Math.max(peak[region[v]],d)
    }
    return { torso: peak[0], left: peak[2], right: peak[3] }
  }
  return { garment, hips, chest, left, right, read, p, baseline }
}

it('keeps a relaxed sleeve free of waist and torso creases when the player leans', () => {
  const rig = pose()
  rig.chest.rotation.set(0.6, 0.3, 0)
  const { torso, left, right } = rig.read()
  expect(torso).toBeGreaterThan(0.002)
  expect(Math.max(left, right)).toBeLessThan(1e-6)
  rig.garment.dispose()
})

it('compresses only the lifted arm and cancels root heading and translation', () => {
  const rig = pose()
  rig.right.rotation.x = -1
  const baseline = rig.read()
  expect(baseline.right).toBeGreaterThan(0.002)
  expect(baseline.right).toBeLessThan(0.006)
  expect(Math.max(baseline.torso, baseline.left)).toBeLessThan(1e-6)
  rig.hips.rotation.y = 2
  rig.hips.position.set(0.3, 0, -1)
  expect(rig.read().right).toBeCloseTo(baseline.right,6)
  rig.right.rotation.x = 0
  rig.left.rotation.z = 0.7
  expect(rig.read().left).toBeGreaterThan(0.002)
  expect(rig.read().right).toBeLessThan(1e-6)
  rig.garment.dispose()
})

it('leaves the blended shoulder cap to the authored skin and eases into the free panel', () => {
  const peaks = [0.35, 0.65, 0.75, 0.85, 1].map(weight => {
    const rig = pose(weight)
    rig.right.rotation.x = -1
    const peak = rig.read().right
    rig.garment.dispose()
    return peak
  })
  expect(peaks.slice(0, 2)).toEqual([0, 0])
  expect(peaks[2]).toBeGreaterThan(0)
  expect(peaks[2]).toBeLessThan(peaks[3])
  expect(peaks[3]).toBeLessThan(peaks[4])
})

it('changes the diagonal tension with axial roll and restores the rest shape on release', () => {
  const rig = pose()
  rig.right.rotation.y = 0.7
  const poseA = rig.read()
  const first = rig.p.slice()
  expect(poseA.right).toBeGreaterThan(0.001)
  expect(Math.max(poseA.torso, poseA.left)).toBeLessThan(1e-6)
  rig.right.rotation.y = -0.7
  rig.read()
  let residual = 0
  for (let i = 0; i < first.length; i++) {
    residual = Math.max(residual, Math.abs(first[i]+rig.p[i]-2*rig.baseline[i]))
  }
  expect(residual).toBeLessThan(1e-6)
  rig.right.rotation.y = 0
  expect(rig.read().right).toBeLessThan(1e-6)
  rig.garment.dispose()
})

it.each([16,24])('keeps the midpoints of a turned %i-sided cuff outside the arm', segments => {
  const group = new Bone()
  const arm = new Bone()
  arm.name = 'rightUpperArm'
  group.add(arm)
  const skeleton = new Skeleton([arm])
  function tube(name: string, r: number) {
    const g = new CylinderGeometry(r, r, 0.16, segments, 6, true)
    const n = g.getAttribute('position').count
    const weights = new Float32Array(n*4)
    for (let i = 0; i < n; i++) weights[i*4] = 1
    g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(weights.length), 4))
    const mesh = new SkinnedMesh(g)
    mesh.name = name
    group.add(mesh)
    mesh.bind(skeleton)
    return mesh
  }
  tube('skin', 0.06)
  const sleeve = tube('jersey', 0.05)
  const garment = bindGarment(sleeve,'jersey')
  const p = sleeve.geometry.getAttribute('position')
  let gap = Infinity
  for (let i = 0; i < 60; i++) {
    arm.position.x = 0.18*Math.sin(0.23*i)
    garment.update(1/60)
    for (let j = 0; j < segments; j++) {
      const a = 6*(segments+1)+j
      const d = Math.hypot(p.getX(a)+p.getX(a+1),p.getZ(a)+p.getZ(a+1))/2
      gap = Math.min(gap, d-0.06)
    }
  }
  expect(gap).toBeGreaterThan(0.0001)
  garment.dispose()
})

it('supports a separate sleeve mesh when the chest has no skin weights', () => {
  const rig = pose(1, 'sleeve')
  rig.left.rotation.x = -0.9
  const held = rig.read()
  expect(held.left).toBeGreaterThan(0.002)
  expect(held.right).toBeLessThan(1e-6)
  rig.chest.rotation.set(0.5, -0.4, 0.1)
  expect(rig.read().left).toBeCloseTo(held.left,6)
  rig.garment.dispose()
})
