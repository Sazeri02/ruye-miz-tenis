import { Bone, CylinderGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { bindGarment } from '../../src/cloth'

const n = 48, rows = 32
function torso(pinnedChest = false) {
  const geometry = new CylinderGeometry(0.15,0.15,0.55,n,rows,true)
  const ids = [], weights = []
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const blend = pinnedChest ? Number(i <= n) : 0.5+position.getY(i)/0.56
    ids.push(0,1,0,0)
    weights.push(1-blend,blend,0,0)
  }
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(ids,4))
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4))
  const shirt = new SkinnedMesh(geometry)
  const hips = new Bone(), chest = new Bone()
  hips.name = 'hips'
  chest.name = 'chest'
  hips.add(chest)
  shirt.add(hips)
  shirt.bind(new Skeleton([hips,chest]))
  const kit = bindGarment(shirt,'jersey')
  const p = shirt.geometry.attributes.position
  const rest = p.clone()
  function depth(row: number, column: number) {
    const v = row*(n+1)+(column+n)%n
    return Math.hypot(p.getX(v),p.getZ(v))-Math.hypot(rest.getX(v),rest.getZ(v))
  }
  return { chest, kit, depth }
}

it('changes the direction of diagonal jersey folds when the torso unwinds', () => {
  const { chest, kit, depth } = torso()
  // Compare central gradients around the circumference and down the shirt.
  // Swapping peaks with valleys would preserve their correlation.
  for (const direction of [1,-1]) {
    chest.rotation.y = direction*0.54
    kit.reset()
    let cross = 0, across = 0, down = 0
    for (let row = 16; row <= 25; row++) for (let c = 0; c < n; c++) {
      const x = depth(row,c+1)-depth(row,c-1)
      const y = depth(row+1,c)-depth(row-1,c)
      cross += x*y
      across += x*x
      down += y*y
    }
    expect(direction*cross/Math.sqrt(across*down)).toBeGreaterThan(0.65)
  }
  kit.dispose()
})

it('does not mistake an oblique lean for axial twist on the stretched side', () => {
  const { chest, kit, depth } = torso()
  chest.quaternion.setFromAxisAngle(new Vector3(1,0,1).normalize(),0.66)
  kit.reset()
  let stretched = 0
  for (let row = 14; row <= 27; row++) for (let c = 13; c < 24; c++) {
    stretched = Math.max(stretched,Math.abs(depth(row,c)))
  }
  expect(stretched).toBeLessThan(1e-6)
  kit.dispose()
})

it.each([60,120,240])('settles a sudden crease independently of root inertia at %i Hz', hz => {
  // Only the pinned neckline follows the chest, isolating the pose-driven
  // response from acceleration of the mobile vertices.
  const { kit, chest, depth } = torso(true)
  const sample = () => depth(16,0)
  chest.rotation.x = 0.47
  kit.reset()
  const fullyBent = sample()
  expect(fullyBent).toBeGreaterThan(0.005)
  chest.rotation.x = 0
  kit.reset()
  const dt = 1/hz
  const step = () => { for (let i = 0; i < hz/60; i++) kit.update(dt) }
  step()
  chest.rotation.x = 0.47
  step()
  const rising = sample()
  kit.update(0)
  expect(sample()).toBe(rising)
  for (let j = 0; j < 11; j++) step()
  const held = sample()
  chest.rotation.x = 0
  step()
  const released = sample()
  for (let j = 0; j < 11; j++) step()
  expect(rising/fullyBent).toBeGreaterThan(0.3)
  expect(rising/fullyBent).toBeLessThan(0.55)
  expect(held/fullyBent).toBeCloseTo(1,2)
  expect(released/fullyBent).toBeCloseTo(1-rising/fullyBent,2)
  expect(Math.abs(sample())).toBeLessThan(0.00002)
  kit.dispose()
})
