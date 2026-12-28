import { Box3, InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { broadside } from './broadcast'
import { ArenaLOD } from '../../src/arena/visibility'
import { Parts } from '../../src/arena/batches'
import { makeStands } from '../../src/arena/stands'
import { grabRail } from '../../src/arena/terrace'
import { venueFor } from '../../src/arena/venue'
import { bucketSeat } from '../../src/arena/seat'

function buildStands() {
  const parts = new Parts()
  makeStands(parts, venueFor({} as HTMLCanvasElement, { venue: 'blue' }))
  return parts.build()
}

function stands() {
  const root = buildStands()
  return (name: string) => {
    const mesh = root.getObjectByName(name) as InstancedMesh
    mesh.geometry.computeBoundingBox()
    return Array.from({ length: mesh.count }, (_, i) => {
      const pose = new Matrix4()
      mesh.getMatrixAt(i, pose)
      const bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(pose)
      return { pose, bounds, geometry: mesh.geometry }
    })
  }
}

describe('grandstand construction', () => {
  it('closes the bucket shell with outward sides, retaining the open ends of the buried post', () => {
    const seat = bucketSeat()
    const position = seat.getAttribute('position')
    const edges = new Map<string, number[]>()
    let volume = 0
    // Test the shell independently. The last six triangles form the post.
    for (let i = 0; i < position.count - 18; i += 3) {
      const tri = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position, i + j))
      volume += tri[0].dot(new Vector3().crossVectors(tri[1], tri[2])) / 6
      for (let j = 0; j < 3; j++) {
        const a = tri[j].toArray().join(',')
        const b = tri[(j + 1) % 3].toArray().join(',')
        const key = [a, b].sort().join('/')
        const pair = edges.get(key) ?? []
        pair.push(a < b ? 1 : -1)
        edges.set(key, pair)
      }
    }
    expect(edges.size).toBe(30)
    for (const pair of edges.values()) expect(pair.sort()).toEqual([-1, 1])
    expect(volume).toBeGreaterThan(0)
    seat.dispose()
  })

  it('supports each pan on its row and covers every front-row position with glazing or a post', () => {
    const instances = stands()
    const decks = instances('seating-terrace').filter(
      ({ pose }) => Math.abs(pose.elements[5] - 0.365) < 0.015,
    )
    const guards = instances('glass-block')
      .filter(({ bounds }) => bounds.max.y < 1.4)
      .map(({ bounds }) => bounds.expandByScalar(0.0171)) // 34 mm mullions
    expect(decks).toHaveLength(4 * 3 * 7)
    for (const { pose } of instances('seat-pans')) {
      const foot = new Vector3(0, -0.004, -0.09).applyMatrix4(pose)
      const deck = decks.find(({ bounds }) => bounds.containsPoint(foot))
      expect(deck?.bounds.max.y).toBeCloseTo(foot.y + 0.004, 5)
      if (foot.y > 0.365) continue
      const guard = new Vector3(0, 0.5, 0.88 * 0.61 + 0.055).applyMatrix4(pose)
      expect(guards.some((bounds) => bounds.containsPoint(guard))).toBe(true)
    }
  })

  it('keeps each guide on one stair and both rail feet seated outside the clear walk', () => {
    const instances = stands()
    const stairs = instances('seating-terrace')
      .filter(({ pose }) => pose.elements[5] < 0.2)
      .map(({ bounds }) => bounds)
    expect(stairs).toHaveLength(8 * 14)
    const lit = new Set<Box3>()
    for (const { bounds } of instances('aisle-guides')) {
      const centre = bounds.getCenter(new Vector3())
      const step = stairs.find((box) => box.containsPoint(centre))!
      expect(bounds.max.y - step.max.y).toBeCloseTo(0.001, 5)
      lit.add(step)
    }
    expect(lit.size).toBe(stairs.length)

    const rails = instances('aisle-rails')
    expect(rails).toHaveLength(8 * 6)
    for (const { pose, geometry, bounds } of rails) {
      const p = geometry.getAttribute('position')
      const supports = new Set<Box3>()
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0.2) continue
        const foot = new Vector3().fromBufferAttribute(p, i).applyMatrix4(pose)
        const step = stairs.find((box) => box.containsPoint(foot))!
        expect(step.max.y - foot.y).toBeCloseTo(0.006, 5)
        const across = step.getSize(new Vector3()).x > 1 ? 'x' : 'z'
        const centre = step.getCenter(new Vector3())[across]
        // The entire rail must stay to one side of the 920 mm passage.
        expect(bounds.min[across] > centre + 0.46 || bounds.max[across] < centre - 0.46).toBe(true)
        supports.add(step)
      }
      expect(supports.size).toBe(2)
    }
  })

  it('keeps the lighting normals on the outside of both handrail bends', () => {
    const rail = grabRail()
    const index = rail.getIndex()!
    const p = rail.getAttribute('position')
    const n = rail.getAttribute('normal')
    for (let i = 0; i < index.count; i += 3) {
      const vertices = [0, 1, 2].map((j) => index.getX(i + j))
      const [a, b, c] = vertices.map((j) => new Vector3().fromBufferAttribute(p, j))
      const face = b.sub(a).cross(c.sub(a)).normalize()
      for (const j of vertices) {
        const normal = new Vector3().fromBufferAttribute(n, j)
        expect(normal.length()).toBeCloseTo(1, 5)
        expect(normal.dot(face)).toBeGreaterThan(0)
      }
    }
    rail.dispose()
  })

  it('drops the doors above the match framing and restores both leaves on an aisle cut', () => {
    const arena = new ArenaLOD(buildStands())
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    broadside(camera)
    arena.update(camera)
    const doors = arena.getObjectByName('concourse-doors') as InstancedMesh
    expect(doors.count).toBe(0)
    camera.fov = 34
    camera.updateProjectionMatrix()
    camera.position.set(-3.25, 1.53, -4.5)
    camera.lookAt(-8.2, 1.83, -4.97)
    camera.updateMatrixWorld()
    arena.update(camera)
    expect(doors.count).toBeGreaterThanOrEqual(2)
    const version = doors.instanceMatrix.version
    arena.update(camera)
    expect(doors.instanceMatrix.version).toBe(version)
    broadside(camera)
    arena.update(camera)
    expect(doors.count).toBe(0)
    arena.disposeBuffers()
  })
})
