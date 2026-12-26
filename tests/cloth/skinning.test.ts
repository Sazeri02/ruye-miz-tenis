import { expect, it } from 'vitest'
import {
  Bone, CylinderGeometry, Float32BufferAttribute, Scene, Skeleton, SkinnedMesh,
  Uint16BufferAttribute,
} from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/cloth'

it('discovers the athlete kit and isolates bone-driven forces on a stationary player', () => {
  const g = new CylinderGeometry(0.13, 0.15, 0.5, 24, 12, true)
  const pos = g.getAttribute('position')
  const ids = [], weights = []
  for (let v = 0; v < pos.count; v++) {
    const t = Math.min(1, Math.max(0, 0.5 + pos.getX(v)*6))
    ids.push(0, 1, 0, 0)
    weights.push(1-t, t, 0, 0)
  }
  g.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4))
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(g)
  mesh.name = 'jersey'
  const scene = new Scene()
  const root = new Bone(), arm = new Bone()
  root.add(arm)
  scene.add(mesh, root)
  mesh.bind(new Skeleton([root, arm]))
  const studio = createModule({ scene } as StudioContext)
  const frame = () => studio.frame!({} as Snapshot, 1/60, 0)
  frame()
  expect(mesh.geometry).not.toBe(g)
  const live = mesh.geometry.getAttribute('position').array
  const fit = live.slice()
  arm.rotation.z = 0.04
  frame()
  let moving = 0, stationary = 0
  for (let v = 0; v < pos.count; v++) {
    const i = 3*v
    const d = Math.hypot(live[i]-fit[i], live[i+1]-fit[i+1], live[i+2]-fit[i+2])
    if (pos.getX(v) > 0.1) moving = Math.max(moving, d)
    if (pos.getX(v) < -0.1) stationary = Math.max(stationary, d)
  }
  expect(moving).toBeGreaterThan(0.001)
  expect(stationary).toBeLessThan(moving / 3)
  expect(mesh.geometry.getAttribute('skinWeight').array).toEqual(g.getAttribute('skinWeight').array)
  expect(arm.rotation.z).toBe(0.04)
  studio.dispose!()
  expect(mesh.geometry).toBe(g)
})
