import { Box3, InstancedMesh, Matrix4, Raycaster, Triangle, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { Snapshot, StudioEvent } from '../../src/contracts'
import { Parts } from '../../src/arena/batches'
import { bindSignal } from '../../src/arena/official'
import { makeProduction } from '../../src/arena/production'
import { umpireChair } from '../../src/arena/umpireChair'

function station() {
  const parts = new Parts()
  const { arms } = makeProduction(parts)
  const root = parts.build()
  const batch = (name: string) => root.getObjectByName(name) as InstancedMesh
  function bounds(name: string) {
    const mesh = batch(name)
    const matrix = new Matrix4()
    mesh.geometry.computeBoundingBox()
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix)
      return mesh.geometry.boundingBox!.clone().applyMatrix4(matrix)
    })
  }
  return { arms, batch, bounds, root }
}

describe('umpire station', () => {
  it('closes the upholstery with outward caps, including the concave lumbar section', () => {
    const mesh = umpireChair()
    const index = mesh.index!
    const points = mesh.attributes.position
    const edges = new Set<string>()
    const tri = new Triangle()
    const normal = new Vector3()
    const caps = new Map<number, number[]>()
    for (let i = 0; i < index.count; i += 3) {
      const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const
      tri.setFromAttributeAndIndices(points, ...face)
      expect(tri.getArea()).toBeGreaterThan(1e-7)
      for (let j = 0; j < 3; j++) {
        const a = face[j],
          b = face[(j + 1) % 3]
        if (!edges.delete(b + '/' + a)) edges.add(a + '/' + b)
      }
      if (tri.a.y !== tri.b.y || tri.a.y !== tri.c.y) continue
      if (!caps.has(tri.a.y)) caps.set(tri.a.y, [])
      caps.get(tri.a.y)!.push(tri.getNormal(normal).y)
    }
    expect(caps.size).toBe(4)
    const heights = [...caps.keys()].sort((a, b) => a - b)
    heights.forEach((y, i) => {
      for (const ny of caps.get(y)!) expect(ny).toBeCloseTo(i % 2 ? 1 : -1, 6)
    })
    expect(edges.size).toBe(0)
    mesh.dispose()
  })

  it('supports both full soles on the tread, clear of the score cabinet', () => {
    const { batch, bounds } = station()
    const front = bounds('umpire-desk')[0]
    const body = batch('official-coat')
    const pose = new Matrix4()
    body.getMatrixAt(0, pose)
    const feet = [new Box3(), new Box3()]
    const p = body.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(pose)
      if (v.y < 0.5) feet[Number(v.z > 0)].expandByPoint(v)
    }
    const pads = bounds('vinyl-block')
    for (const foot of feet) {
      expect(foot.max.x - foot.min.x).toBeGreaterThan(0.22)
      expect(front.min.x - foot.max.x).toBeGreaterThan(0.01)
      const pad = pads.find((box) => Math.abs(box.max.y - foot.min.y) < 1e-5)!
      expect(pad.min.x).toBeLessThan(foot.min.x)
      expect(pad.max.x).toBeGreaterThan(foot.max.x)
      expect(pad.max.x).toBeLessThan(front.min.x)
      expect(pad.min.z).toBeLessThan(foot.min.z)
      expect(pad.max.z).toBeGreaterThan(foot.max.z)
    }
  })

  it('rests the hips on the seat and keeps both knees under the subframe', () => {
    const { batch } = station()
    const local = new Matrix4()
    batch('umpire-chair').getMatrixAt(0, local)
    const ray = new Raycaster()
    // Probe the actual surfaces on the centreline of each trouser leg.
    // A bounding box would count the lumbar roll as part of the seat.
    function height(name: string, lateral: number, y: number, depth: number, direction: 1 | -1) {
      ray.ray.origin.set(lateral, y, depth).applyMatrix4(local)
      ray.ray.direction.set(0, direction, 0)
      return ray.intersectObject(batch(name), false)[0]!.point.y
    }
    for (const x of [-0.105, 0.105]) {
      const seat = height('umpire-chair', x, 1.1, 0.18, -1)
      const thigh = height('official-coat', x, 0.75, 0.18, 1)
      expect(seat - thigh).toBeGreaterThanOrEqual(0)
      expect(seat - thigh).toBeLessThan(0.006)
      const knee = height('official-coat', x, 1.1, 0.376, -1)
      const frame = height('lacquer-block', x, 0.95, 0.376, 1)
      expect(frame - knee).toBeGreaterThan(0.01)
    }
  })

  it('keeps cuffs aligned with the wrists and sleeves above the desk through either call', () => {
    const { root, arms, batch, bounds } = station()
    const signal = bindSignal(root, arms)
    const limbs = batch('fabric-limb')
    const hands = batch('hand-digit')
    const top = bounds('lacquer-block').find((b) => b.containsPoint(new Vector3(-3.72, 1.07, 0)))!
    const supports = bounds('vinyl-block').filter((b) => b.min.y > 1)
    expect(supports).toHaveLength(2)
    const pose = new Matrix4()
    const face = new Triangle()
    const pos = limbs.geometry.attributes.position
    const indices = limbs.geometry.index!
    for (const side of [0, 1] as const) {
      const arm = arms[side]
      const wrist = new Vector3()
      const offset = () => {
        hands.getMatrixAt(arm.fingers[0], pose)
        wrist.setFromMatrixPosition(pose)
        limbs.getMatrixAt(arm.cuff, pose)
        return wrist.applyMatrix4(pose.invert())
      }
      const bind = offset().clone()
      signal.event({ tick: 0, kind: 'point', side } as StudioEvent)
      let clearance = Infinity,
        drift = 0,
        intersections = 0
      for (let tick = 0; tick <= 240; tick++) {
        signal.frame({ tick, phase: 'point' } as Snapshot)
        drift = Math.max(drift, offset().distanceTo(bind))
        for (const index of [arm.upper, arm.lower, arm.cuff]) {
          limbs.getMatrixAt(index, pose)
          // The leading edge of the pad can pass through a sleeve face
          // even when every one of its vertices is outside the pad.
          for (let i = 0; i < indices.count; i += 3) {
            face.a.fromBufferAttribute(pos, indices.getX(i)).applyMatrix4(pose)
            face.b.fromBufferAttribute(pos, indices.getX(i + 1)).applyMatrix4(pose)
            face.c.fromBufferAttribute(pos, indices.getX(i + 2)).applyMatrix4(pose)
            clearance = Math.min(clearance, face.a.y, face.b.y, face.c.y)
            if (supports.some((b) => b.intersectsTriangle(face))) intersections++
          }
        }
      }
      expect(clearance - top.max.y).toBeGreaterThan(0)
      expect(intersections).toBe(0)
      expect(drift).toBeLessThan(0.00002)
    }
  })
})
