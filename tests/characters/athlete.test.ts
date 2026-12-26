import { describe, it, expect } from 'vitest'
import { Box3, Scene, Vector3 } from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import {
  createAthlete,
  createModule,
  readyPose,
  type Athlete,
} from '../../src/characters'

function bounds(athlete: Athlete) {
  athlete.root.updateMatrixWorld(true)
  const box = new Box3()
  for (const mesh of Object.values(athlete.meshes)) {
    mesh.computeBoundingBox()
    box.union(mesh.boundingBox!)
  }
  return box
}
describe('athlete kit', () => {
  for (const level of ['match', 'compact'] as const)
    it(level + ' rig has normalized finite skinning and bounded cost', () => {
      const athlete = createAthlete(0, level)
      let tris = 0,
        blended = 0
      for (const mesh of Object.values(athlete.meshes)) {
        expect(mesh.skeleton).toBe(athlete.skeleton)
        const g = mesh.geometry
        tris += g.index!.count / 3
        for (const key of [
          'position',
          'normal',
          'color',
          'skinWeight',
          'skinIndex',
        ]) {
          expect(g.attributes[key].array.every(Number.isFinite), key).toBe(true)
        }
        const weights = g.attributes.skinWeight
        for (let i = 0; i < weights.count; i++) {
          const total =
            weights.getX(i) +
            weights.getY(i) +
            weights.getZ(i) +
            weights.getW(i)
          if (Math.abs(total - 1) > 1e-5) throw new Error('Invalid weights')
          if (weights.getX(i) * weights.getY(i) > 0) blended++
        }
        expect(Math.max(...g.attributes.skinIndex.array)).toBeLessThan(
          athlete.skeleton.bones.length,
        )
      }
      expect(tris).toBeLessThan(level === 'match' ? 32000 : 20000)
      expect(blended).toBeGreaterThan(500)
      expect(bounds(athlete).max.y).toBeCloseTo(1.78, 1)
      readyPose(athlete)
      const box = bounds(athlete)
      console.info(level, { tris, blended, sole: box.min.y, crown: box.max.y })
      expect(Math.abs(box.min.y)).toBeLessThan(0.04)
      expect(box.max.y).toBeLessThan(1.75)
      athlete.dispose()
    })
  it('attaches both players without taking over shared animation or leaking resources', () => {
    const scene = new Scene()
    const mod = createModule({ scene } as StudioContext)
    const players = [
      { position: { x: 1, y: 0, z: 2 } },
      { position: { x: -1, y: 0, z: -2 } },
    ]
    const [near, far] = mod.athletes
    near.bones.head.rotation.y = 0.41
    mod.frame!({ players } as Snapshot, 1 / 60, 0.3)
    expect(near.bones.head.rotation.y).toBe(0.41)
    expect(near.root.position.toArray()).toEqual([1, 0, 2])
    expect(far.root.position.toArray()).toEqual([-1, 0, -2])
    expect(near.root.getWorldDirection(new Vector3()).z).toBeCloseTo(-1)
    expect(far.root.getWorldDirection(new Vector3()).z).toBeCloseTo(1)
    let disposed = 0
    for (const a of mod.athletes)
      for (const m of Object.values(a.meshes)) {
        m.geometry.addEventListener('dispose', () => disposed++)
        m.material.addEventListener('dispose', () => disposed++)
      }
    mod.dispose!()
    mod.dispose!()
    expect(scene.children).toHaveLength(0)
    expect(disposed).toBe(24)
  })
})
