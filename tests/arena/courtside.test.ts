import {
  Box3,
  InstancedMesh,
  LOD,
  Matrix4,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Triangle,
  Vector3,
} from 'three'
import { expect, it, onTestFinished } from 'vitest'
import { createModule } from '../../src/arena'
import type { StudioContext } from '../../src/contracts'
import { broadside } from './broadcast'

function mount() {
  const scene = new Scene()
  const arena = createModule({ scene } as StudioContext, { venue: 'graphite' })
  onTestFinished(() => arena.dispose!())
  scene.updateMatrixWorld()
  const root = scene.getObjectByName('Arena') as LOD
  const batch = (name: string) => root.getObjectByName(name) as InstancedMesh
  return { batch, root }
}

function pose(mesh: InstancedMesh, i: number) {
  const matrix = new Matrix4()
  mesh.getMatrixAt(i, matrix)
  return matrix
}

it('seats the open backs of all 22 signs and the desk badge inside the sheet metal', () => {
  const { batch } = mount()
  const ray = new Raycaster()
  const boards = batch('surrounds')
  expect(boards.count).toBe(24)
  for (const name of ['board-RUYE', 'board-MIZ', 'cabinet-badge']) {
    const badge = name === 'cabinet-badge'
    const letters = batch(name)
    expect(letters.count).toBe(badge ? 1 : 11)
    const backing = badge ? batch('umpire-desk') : boards
    for (let i = 0; i < letters.count; i++) {
      const m = pose(letters, i)
      const normal = new Vector3(0, 0, 1).transformDirection(m)
      const rear = new Vector3(0, 0, -0.5).applyMatrix4(m)
      ray.set(rear.addScaledVector(normal, 0.02), normal.negate())
      const [hit] = ray.intersectObject(backing, false)
      expect(hit.distance).toBeCloseTo(0.0195, 5)
    }
  }
})

it('shows both words between the towel cabinets from either reverse angle', () => {
  const { batch } = mount()
  const towels = batch('folded-towels')
  expect(towels.count).toBe(6)
  const box = new Box3()
  const layer = new Box3()
  towels.geometry.computeBoundingBox()
  for (let i = 0; i < towels.count; i++) {
    layer.copy(towels.geometry.boundingBox!).applyMatrix4(pose(towels, i))
    expect(layer.min.y).toBeCloseTo(0.502 + (i % 3) * 0.038, 5)
    expect(layer.max.y - layer.min.y).toBeCloseTo(0.038, 5)
    expect(Math.abs(layer.getCenter(new Vector3()).z)).toBeCloseTo(1.069, 1)
  }
  // Trace the sign corners from the fixture camera and its reflected pose.
  // A hit on the cabinets, towels or a protruding joint fails the check.
  const obstacles = [towels, batch('lacquer-block'), batch('surrounds')]
  for (const name of ['board-RUYE', 'board-MIZ']) {
    const mesh = batch(name)
    mesh.geometry.computeBoundingBox()
    let found = 0
    for (let i = 0; i < mesh.count; i++) {
      box.copy(mesh.geometry.boundingBox!).applyMatrix4(pose(mesh, i))
      if (box.min.x < 4 || box.min.z < -0.85 || box.max.z > 0.85) continue
      found++
      for (const side of [-1, 1]) {
        const eye = new Vector3(1.64, 1.25, side * 0.92)
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            const delta = new Vector3(box.min.x, y, z).sub(eye)
            const distance = delta.length()
            const ray = new Raycaster(eye, delta.normalize(), 0, distance)
            expect(ray.intersectObjects(obstacles, false)).toHaveLength(0)
          }
        }
      }
    }
    expect(found).toBe(1)
  }
})

it('keeps the board shells, camera optics, score lenses and towels free of collapsed faces', () => {
  const { batch } = mount()
  for (const name of ['surrounds', 'umpire-desk', 'camera-lenses', 'score-digits', 'folded-towels']) {
    const geometry = batch(name).geometry
    const { position, normal } = geometry.attributes
    const index = geometry.index!
    const triangle = new Triangle()
    let smallest = Infinity
    for (let i = 0; i < index.count; i += 3) {
      triangle.a.fromBufferAttribute(position, index.getX(i))
      triangle.b.fromBufferAttribute(position, index.getX(i + 1))
      triangle.c.fromBufferAttribute(position, index.getX(i + 2))
      smallest = Math.min(smallest, triangle.getArea())
    }
    expect(smallest, name).toBeGreaterThan(1e-8)
    const v = new Vector3()
    for (let i = 0; i < normal.count; i++)
      expect(v.fromBufferAttribute(normal, i).length(), name).toBeCloseTo(1, 5)
  }
})

it('drops both distant lenses at broadside and restores only the selected camera on a cut', () => {
  const { batch, root } = mount()
  const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
  expect(batch('camera-lenses').count).toBe(2)
  for (const side of [-1, 1]) {
    broadside(camera)
    root.update(camera)
    expect(batch('surrounds').count).toBeLessThan(24)
    expect(batch('camera-lenses').count).toBe(0)
    camera.position.set(-1.36, 1.97, side * 6.59)
    camera.lookAt(0, 1.73, side * 10)
    camera.updateMatrixWorld()
    root.update(camera)
    const lenses = batch('camera-lenses')
    expect(lenses.count).toBe(1)
    const lens = pose(lenses, 0)
    expect(new Vector3().setFromMatrixPosition(lens).z * side).toBeGreaterThan(9)
    expect(new Vector3(0, 1, 0).transformDirection(lens).z * side).toBeLessThan(-0.98)
  }
})

it('keeps a flat emitting face and seats all score segments inside their own backing', () => {
  const { batch } = mount()
  const lights = batch('score-digits')
  const { position } = lights.geometry.attributes
  const index = lights.geometry.index!
  // A ridge instead of the flat diffuser can lose a whole stroke to depth
  // testing at broadcast distance. Measure the planar, front-facing area.
  const t = new Triangle()
  let face = 0
  for (let i = 0; i < index.count; i += 3) {
    t.a.fromBufferAttribute(position, index.getX(i))
    t.b.fromBufferAttribute(position, index.getX(i + 1))
    t.c.fromBufferAttribute(position, index.getX(i + 2))
    if (t.a.z === 0.5 && t.b.z === 0.5 && t.c.z === 0.5 && t.getNormal(new Vector3()).z > 0)
      face += t.getArea()
  }
  expect(face).toBeGreaterThan(0.85)
  const ray = new Raycaster()
  expect(lights.count).toBe(74)
  for (let i = 0; i < lights.count; i++) {
    const m = pose(lights, i)
    const consoleLens = i >= 44
    const outward = new Vector3(0, 0, 1).transformDirection(m)
    expect(consoleLens ? outward.y : outward.x).toBeGreaterThan(0.96)
    const rear = new Vector3(0, 0, -0.5).applyMatrix4(m)
    ray.set(rear.addScaledVector(outward, 0.01), outward.negate())
    const [hit] = ray.intersectObject(batch(consoleLens ? 'display-block' : 'lacquer-block'), false)
    expect(hit.distance, 'segment ' + i).toBeCloseTo(consoleLens ? 0.0098 : 0.0095, 5)
  }
})

it('grounds each pair of rear braces on the slab and anchors the flange to the bay', () => {
  const { batch } = mount()
  const supports = batch('board-braces')
  const panels = batch('surrounds')
  expect(supports.count).toBe(panels.count * 2)
  supports.geometry.computeBoundingBox()
  for (let i = 0; i < supports.count; i++) {
    const m = pose(supports, i)
    expect(supports.geometry.boundingBox!.clone().applyMatrix4(m).min.y).toBeCloseTo(-0.012, 5)
    const from = new Vector3(0, 0.556, -0.143).applyMatrix4(m)
    const ray = new Raycaster(from, new Vector3(0, 0, 1).transformDirection(m))
    const [hit] = ray.intersectObject(panels, false)
    expect(hit.instanceId).toBe(Math.floor(i / 2))
    expect(hit.distance).toBeCloseTo(0.03, 5)
  }
})
