import { Box3, Matrix4, PerspectiveCamera, Scene, Vector2, Vector3, Vector4 } from 'three'
import type { InstancedMesh, LOD } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createModule } from '../../src/arena'
import { bindTension, type netYarn } from '../../src/arena/thread'
import { TABLE, type StudioContext, type StudioEvent } from '../../src/contracts'
import { broadside } from './broadcast'

function mount() {
  const scene = new Scene()
  const viewport = new Vector4(0, 0, 1280, 720)
  const renderer = { getCurrentViewport: (v: Vector4) => v.copy(viewport) }
  const arena = createModule({ scene, renderer } as StudioContext)
  const batch = (name: string) => scene.getObjectByName(name) as InstancedMesh
  const root = scene.getObjectByName('Arena') as LOD
  return { arena, root, batch, viewport }
}

describe('net assembly', () => {
  it('keeps the sleeve hardware inside both post limits and the tension cable under the crest', () => {
    const { arena, batch } = mount()
    const outer = TABLE.width / 2 + 0.1525
    const tape = new Box3().setFromObject(batch('net-tape'))
    const posts = new Box3().setFromObject(batch('net-posts'))
    const loops = new Box3().setFromObject(batch('alloy-eyelet'))
    const cords = new Box3().setFromObject(batch('net-cords'))
    expect(posts.max.x).toBeCloseTo(outer, 6)
    expect(posts.min.x).toBeCloseTo(-outer, 6)
    expect(posts.max.y).toBeCloseTo(TABLE.height + TABLE.netHeight, 6)
    expect(loops.min.y).toBeGreaterThan(TABLE.height)
    expect(loops.max.y).toBeLessThan(tape.min.y)
    expect(cords.min.x).toBeGreaterThan(-outer)
    expect(cords.max.x).toBeLessThan(outer)
    expect(cords.max.y).toBeLessThanOrEqual(tape.max.y)
    expect(cords.max.x).toBeGreaterThan(tape.max.x)
    expect(cords.min.x).toBeLessThan(tape.min.x)
    expect(batch('alloy-eyelet').count).toBe(4)
    const normal = batch('alloy-eyelet').geometry.attributes.normal
    for (let i = 0; i < normal.count; i++) {
      expect(new Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 5)
    }
    arena.dispose!()
  })

  it('lands each horizontal pick on a warp ring and covers the opening between hems', () => {
    const { arena, batch } = mount()
    const net = batch('net-threads')
    const pose = new Matrix4()
    net.getMatrixAt(0, pose)
    const bottom = new Vector3(0, -0.5, 0).applyMatrix4(pose).y
    const top = new Vector3(0, 0.5, 0).applyMatrix4(pose).y
    expect(top).toBeCloseTo(TABLE.height + TABLE.netHeight - 0.015, 6)
    expect(bottom).toBeCloseTo(TABLE.height + 0.002, 6)
    for (let i = 1; i <= 14; i++) {
      net.getMatrixAt(190 + i, pose)
      expect(pose.elements[13]).toBeCloseTo(bottom + ((top - bottom) * i) / 15, 6)
      expect(new Vector3().setFromMatrixScale(pose).x).toBeCloseTo(0.00088, 6)
    }
    arena.dispose!()
  })

  it('reuses close geometry on a camera cut and releases both resolutions exactly once', () => {
    const { arena, batch, root, viewport } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    camera.position.set(1.024, 0.806, 0.428)
    camera.lookAt(0.825, 0.793, 0)
    camera.updateMatrixWorld()
    const straight = batch('net-threads').geometry
    const freeLow = vi.spyOn(straight, 'dispose')
    root.update(camera)
    const draw = batch('net-threads')
    const detail = draw.geometry
    const freeHigh = vi.spyOn(detail, 'dispose')
    expect(detail).not.toBe(straight)
    expect(draw.count).toBeGreaterThan(0)
    expect(draw.count).toBeLessThan(205)
    const version = draw.instanceMatrix.version
    viewport.set(0, 0, 320, 180)
    root.update(camera)
    expect(draw.geometry).toBe(straight)
    viewport.set(0, 0, 1280, 720)
    root.update(camera)
    expect(draw.geometry).toBe(detail)
    expect(draw.instanceMatrix.version).toBe(version)
    broadside(camera)
    root.update(camera)
    expect(draw.geometry).toBe(straight)
    expect(draw.count).toBe(205)
    arena.dispose!()
    arena.dispose!()
    expect(freeLow).toHaveBeenCalledTimes(1)
    expect(freeHigh).toHaveBeenCalledTimes(1)
  })

  it('resolves motion at intermediate distance only during a visible deflection', () => {
    const { arena, batch, root } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    camera.position.set(0, 0.85, 1.5)
    camera.lookAt(0, 0.85, 0)
    camera.updateMatrixWorld()
    const tension = bindTension(batch('net-threads'))
    root.update(camera)
    const draw = batch('net-threads')
    const straight = draw.geometry
    const version = draw.instanceMatrix.version
    tension.event({
      kind: 'net',
      tick: 120,
      side: 0,
      speed: 6,
      position: { x: 0, y: 0.83, z: 0.02 },
    })
    tension.frame(126)
    root.update(camera)
    expect(draw.geometry).not.toBe(straight)
    expect((draw.material as ReturnType<typeof netYarn>).depthWrite).toBe(false)
    tension.frame(240)
    root.update(camera)
    expect(draw.geometry).toBe(straight)
    expect(draw.instanceMatrix.version).toBe(version)
    broadside(camera)
    tension.event({
      kind: 'net',
      tick: 250,
      side: 1,
      speed: 6,
      position: { x: 0, y: 0.83, z: -0.02 },
    })
    tension.frame(256)
    root.update(camera)
    expect(draw.geometry).toBe(straight)
    arena.dispose!()
  })

  it('responds from the incident side, damps on ticks, and clears on rewind or expiry', () => {
    const { arena, batch } = mount()
    const mesh = batch('net-threads')
    const { bend } = mesh.material as ReturnType<typeof netYarn>
    const tension = bindTension(mesh)
    const event: StudioEvent = {
      kind: 'net',
      tick: 120,
      side: 0,
      speed: 12,
      position: { x: 0.3, y: 0.83, z: 0.02 },
    }
    tension.event({ ...event, kind: 'table' })
    tension.event({ ...event, position: { ...event.position, x: 0.91 } })
    tension.frame(126)
    expect(bend).toEqual(new Vector2())
    tension.event(event)
    tension.frame(126)
    const held = bend.clone()
    expect(held.x).toBe(0.3)
    expect(held.y).toBeLessThan(-0.004)
    tension.frame(126)
    expect(bend).toEqual(held)
    tension.frame(139)
    expect(bend.y).toBeGreaterThan(0)
    expect(bend.y).toBeLessThan(-held.y)
    tension.frame(0)
    expect(bend).toEqual(new Vector2())
    tension.event({ ...event, side: 1 })
    tension.frame(126)
    expect(bend.y).toBeCloseTo(-held.y, 8)
    tension.frame(216)
    expect(bend).toEqual(new Vector2())
    expect(mesh.instanceMatrix.version).toBe(0)
    arena.dispose!()
  })
})
