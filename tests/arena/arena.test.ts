import { overlap } from '../../src/arena/digit'
import { applyInk, sideMark } from '../../src/arena/floorPrint'
import { broadside } from './broadcast'
import { PerspectiveCamera, LOD, Line3, Frustum } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Box3, Color, InstancedMesh, Matrix4, Material, Scene, Vector3 } from 'three'
import { MeshStandardMaterial, type DataTexture } from 'three'
import { createModule, type ArenaOptions } from '../../src/arena'
import { TABLE, type StudioEvent, type Snapshot, type StudioContext } from '../../src/contracts'

function mount(clientWidth = 1280, options?: ArenaOptions, search = '') {
  const scene = new Scene()
  const arena = createModule(
    {
      scene,
      canvas: { clientWidth, ownerDocument: { defaultView: { location: { search } } } },
    } as StudioContext,
    options,
  )
  const root = scene.getObjectByName('Arena')!
  function batch(name: string) {
    return root.getObjectByName(name) as InstancedMesh
  }
  function bounds(name: string) {
    return new Box3().setFromObject(batch(name))
  }
  return { scene, arena, root, batch, bounds }
}

describe('tournament venue', () => {
  it('selects the graphite court at mount without altering hit geometry or other scenes', () => {
    const blue = mount()
    const alternate = mount(1280, undefined, '?camera=court&venue=graphite')
    const forced = mount(1280, { venue: 'blue' }, '?venue=graphite')
    const unknown = mount(1280, undefined, '?venue=constructor')
    expect(alternate.root.userData.venue).toBe('graphite')
    expect(forced.root.userData.venue).toBe('blue')
    expect(unknown.root.userData.venue).toBe('blue')
    const deck = (scene: ReturnType<typeof mount>) => {
      const frame = scene.batch('table-frame')
      const matrix = new Matrix4()
      frame.getMatrixAt(0, matrix)
      return matrix
    }
    expect(deck(blue)).toEqual(deck(alternate))
    expect(deck(blue)).toEqual(deck(forced))
    for (const part of ['table-fields', 'floor', 'table-lines']) {
      expect(alternate.bounds(part)).toEqual(blue.bounds(part))
      expect(alternate.batch(part).instanceColor!.array).not.toEqual(
        blue.batch(part).instanceColor!.array,
      )
      expect(forced.batch(part).instanceColor!.array).toEqual(blue.batch(part).instanceColor!.array)
    }
    for (const scene of [blue, alternate, forced, unknown]) scene.arena.dispose!()
  })
  it('carries both aprons and keeps the crossed blades clear of each other', () => {
    for (const venue of ['blue', 'graphite'] as const) {
      const { arena, batch } = mount(1280, { venue })
      const frame = batch('table-frame')
      expect(frame.castShadow).toBe(true)
      const parts = Array.from({ length: frame.count }, (_, i) => {
        const m = new Matrix4()
        frame.getMatrixAt(i, m)
        return {
          size: new Vector3().setFromMatrixScale(m),
          centre: new Vector3().setFromMatrixPosition(m),
        }
      })
      const beams = parts.filter((p) => Math.abs(p.size.x - 1.39) < 1e-5)
      expect(beams).toHaveLength(2)
      for (const { size, centre } of beams) {
        expect(centre.y + size.y / 2).toBeGreaterThan(TABLE.height - 0.092)
        expect(centre.x + size.x / 2).toBeGreaterThan(TABLE.width / 2 - 0.08)
      }
      if (venue === 'graphite') {
        const blades = parts.filter((p) => Math.abs(p.size.x - 0.102) < 1e-5)
        expect(blades).toHaveLength(4)
        const centres = blades
          .map(({ centre }) => {
            expect(centre.y).toBeCloseTo(0.376, 5)
            expect(centre.z).toBeCloseTo(0, 5)
            return centre.x
          })
          .sort((a, b) => a - b)
        for (let i = 1; i < 4; i++) expect(centres[i] - centres[i - 1]).toBeGreaterThan(0.102)
      }
      arena.dispose!()
    }
  })
  it('keeps red guide lights off the playing floor and inside the aisle widths', () => {
    const { arena, batch, bounds } = mount(1280, { venue: 'graphite' })
    expect(bounds('led-ribbon').getSize(new Vector3()).y).toBeCloseTo(0.015, 5)
    const guides = batch('aisle-guides')
    expect(guides.count).toBe(4 * 2 * 7 * 2)
    for (let i = 0; i < guides.count; i++) {
      const m = new Matrix4(),
        color = new Color()
      guides.getMatrixAt(i, m)
      guides.getColorAt(i, color)
      expect(color.r).toBeGreaterThan(5 * color.g)
      const { x, z } = new Vector3().setFromMatrixPosition(m)
      const end = Math.abs(m.elements[0]) > 0.1
      expect(Math.abs(end ? x : z)).toBeCloseTo((end ? 8.4 : 15.4) * 0.32, 5)
    }
    arena.dispose!()
  })
  it('closes both ends of the modelled sleeves and carries normals across the cap', () => {
    const { arena, batch } = mount()
    const geo = batch('fabric-limb').geometry
    geo.computeBoundingBox()
    expect(geo.boundingBox!.min.y).toBeLessThan(-0.5)
    expect(geo.boundingBox!.max.y).toBeGreaterThan(0.5)
    expect(geo.index!.count / 3).toBe(20)
    const edge = new Map<string, number>()
    for (let i = 0; i < geo.index!.count; i++) {
      const a = geo.index!.getX(i),
        b = geo.index!.getX(i % 3 === 2 ? i - 2 : i + 1)
      const key = [Math.min(a, b), Math.max(a, b)].join('-')
      edge.set(key, (edge.get(key) ?? 0) + 1)
    }
    expect([...edge.values()].every((n) => n === 2)).toBe(true)
    const normals = geo.getAttribute('normal')
    expect(normals.getY(0)).toBeLessThan(-0.99)
    expect(normals.getY(11)).toBeGreaterThan(0.99)
    arena.dispose!()
  })

  it('keeps both facial meshes lit with unit normals after relief is added', () => {
    const { arena, batch } = mount()
    for (const name of ['crowd-heads', 'gallery-heads', 'face-head']) {
      const geometry = batch(name).geometry
      if (name === 'crowd-heads') {
        expect(geometry.index!.count / 3).toBeLessThanOrEqual(172)
        const used = new Set(geometry.index!.array)
        expect(used.size).toBe(geometry.attributes.position.count)
      }
      const normal = geometry.getAttribute('normal')
      expect(normal.count).toBe(geometry.getAttribute('color').count)
      for (let i = 0; i < normal.count; i++) {
        expect(new Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 5)
      }
    }
    arena.dispose!()
  })
  it('closes the umpire lids deterministically without modifying the portrait buffer', () => {
    const { batch, arena } = mount()
    const mesh = batch('face-head')
    const shift = mesh.geometry.attributes.lidShift
    const skin = mesh.material as MeshStandardMaterial
    const seek = (tick: number) => {
      arena.frame!({ tick, score: [0, 0], phase: 'point' } as Snapshot, 1 / 60, 0)
      return skin.userData.lid.value
    }
    expect(shift.count).toBe(mesh.geometry.attributes.position.count)
    const source = shift.array.slice()
    expect(seek(470)).toBe(0)
    const closing = seek(487)
    expect(closing).toBeGreaterThan(0)
    expect(closing).toBeLessThan(1)
    expect(seek(498)).toBe(1)
    expect(seek(518)).toBeLessThan(0.5)
    expect(seek(530)).toBe(0)
    expect(seek(487)).toBe(closing)
    expect(shift.array).toEqual(source)
    arena.dispose!()
  })

  it('keeps both umpire irises facing outward from the socket', () => {
    const { batch, arena } = mount()
    const g = batch('face-head').geometry
    const p = g.attributes.position,
      c = g.attributes.color,
      n = g.attributes.normal
    let count = 0
    for (let i = 0; i < p.count; i++) {
      if (
        c.getX(i) > 0.22 ||
        Math.abs(p.getY(i) + 0.029) > 0.018 ||
        Math.abs(Math.abs(p.getX(i)) - 0.198) > 0.033 ||
        p.getZ(i) < 0.42
      )
        continue
      expect(n.getZ(i)).toBeGreaterThan(0.45)
      count++
    }
    expect(count).toBeGreaterThanOrEqual(98)
    arena.dispose!()
  })
  it('follows a rally around a stable official neck pivot even in the compact venue', () => {
    for (const width of [640, 1280]) {
      const { arena, batch } = mount(width)
      function watch(z: number) {
        arena.frame!(
          {
            tick: 117,
            phase: 'rally',
            score: [2, 1],
            ball: { position: { x: 0, y: 1, z } },
          } as Snapshot,
          1 / 60,
          0,
        )
        const mesh = batch('face-head')
        const m = new Matrix4()
        mesh.getMatrixAt(0, m)
        return new Vector3(0, 0, 1).transformDirection(m)
      }
      const left = watch(1.7)
      expect(left.z).toBeGreaterThan(0.28)
      const right = watch(-1.7)
      expect(right.z).toBeCloseTo(-left.z, 5)
      expect(watch(1.7)).toEqual(left)
      const version = batch('face-head').instanceMatrix.version
      watch(1.7)
      expect(batch('face-head').instanceMatrix.version).toBe(version)
      arena.dispose!()
    }
  })
  it('synchronizes games and service lamps across end-of-match and replay seeks', () => {
    const { arena, batch } = mount()
    const digits = batch('score-digits')
    expect(digits.count).toBe(74)
    function display(server: 0 | 1, phase: 'ready' | 'game' | 'match', games: [number, number]) {
      arena.frame!({ tick: 42, phase, score: [10, 8], games, server } as Snapshot, 1 / 60, 0)
      const tint = new Color()
      const on = (i: number) => {
        digits.getColorAt(i, tint)
        return tint.r > 0.1
      }
      const segments = (first: number) =>
        Array.from({ length: 7 }, (_, i) => on(first + i)).filter(Boolean).length
      for (let i = 0; i < 28; i++) expect(on(44 + i)).toBe(on(i))
      for (let i = 0; i < 2; i++) expect(on(72 + i)).toBe(on(42 + i))
      return [segments(28), segments(35), on(42), on(43)]
    }
    expect(display(0, 'ready', [2, 1])).toEqual([5, 2, true, false])
    const original = digits.instanceColor!.array.slice()
    expect(display(1, 'ready', [2, 1])).toEqual([5, 2, false, true])
    expect(display(0, 'game', [2, 1])).toEqual([5, 2, false, false])
    expect(display(1, 'match', [3, 1])).toEqual([5, 2, false, false])
    expect(display(0, 'ready', [2, 1])).toEqual([5, 2, true, false])
    expect(digits.instanceColor!.array).toEqual(original)
    const version = digits.instanceColor!.version
    display(0, 'ready', [2, 1])
    expect(digits.instanceColor!.version).toBe(version)
    arena.dispose!()
  })

  it('follows the point signal toward either winner and recentres after the gesture', () => {
    const { arena, batch } = mount()
    const mesh = batch('face-head')
    const pose = (side: 0 | 1, phase: 'ready' | 'point', tick: number) => {
      const state = { tick, phase, score: [4, 3], server: side } as Snapshot
      if (phase === 'point') arena.event!({ kind: 'point', side, tick: 120 } as StudioEvent, state)
      arena.frame!(state, 1 / 60, 0)
      return mesh.instanceMatrix.array.slice(-16)
    }
    const left = pose(0, 'point', 240)
    const right = pose(1, 'point', 240)
    expect(left).not.toEqual(right)
    expect(left).toEqual(pose(0, 'ready', 240))
    expect(right).toEqual(pose(1, 'ready', 240))
    expect(pose(0, 'point', 362)).toEqual(pose(1, 'point', 362))
    arena.dispose!()
  })

  it('fits the tablet between the hands and keeps the microphone outside the playing area', () => {
    const { bounds, arena } = mount()
    const panel = bounds('console-frame'),
      mic = bounds('desk-mic')
    expect(panel.min.y).toBeGreaterThanOrEqual(1.082)
    expect(panel.min.z).toBeGreaterThan(-0.081)
    expect(panel.max.z).toBeLessThan(0.081)
    expect(mic.max.x).toBeLessThan(-3.5)
    expect(mic.max.y).toBeLessThan(1.5)
    expect(mic.min.y).toBeGreaterThan(1.36)
    arena.dispose!()
  })
  it('rounds the wrist and fingertip towards their outward poles', () => {
    const { arena, batch } = mount()
    const hand = batch('hand-digit')
    expect(hand.count).toBe(30)
    expect(hand.geometry.index!.count / 3).toBe(48)
    const normals = hand.geometry.attributes.normal
    expect(normals.getZ(0)).toBeLessThan(-0.99)
    expect(normals.getZ(normals.count - 1)).toBeGreaterThan(0.99)
    arena.dispose!()
  })
  it('holds the finger joint centres together during lift and return', () => {
    const { batch, arena } = mount()
    const hands = batch('hand-digit')
    const state = { phase: 'point', score: [1, 0] } as Snapshot
    const m = new Matrix4(),
      a = new Vector3(),
      b = new Vector3()
    let gap = 0
    for (const side of [0, 1] as const) {
      arena.event!({ kind: 'point', side, tick: 0 } as StudioEvent, state)
      for (let tick = 0; tick <= 240; tick++) {
        arena.frame!({ ...state, tick }, 1 / 240, 0)
        for (let j = 0; j < 5; j++) {
          const first = side * 15 + 1 + 3 * j
          for (let k = first; k < first + (j === 4 ? 1 : 2); k++) {
            hands.getMatrixAt(k, m)
            a.set(0, 0, 0.5 / overlap).applyMatrix4(m)
            hands.getMatrixAt(k + 1, m)
            b.set(0, 0, -0.5 / overlap).applyMatrix4(m)
            gap = Math.max(gap, a.distanceTo(b))
          }
        }
      }
    }
    expect(gap).toBeLessThan(0.00001)
    arena.dispose!()
  })
  it('keeps both hands clear of the tablet and prevents desk penetration', () => {
    const { arena, batch, bounds } = mount()
    const hands = batch('hand-digit')
    const pad = bounds('console-frame').max.z
    const state = { phase: 'point', score: [0, 1] } as Snapshot
    const m = new Matrix4(),
      v = new Vector3(),
      pos = hands.geometry.attributes.position
    let deskGap = Infinity,
      tabletGap = Infinity
    for (const side of [0, 1] as const) {
      arena.event!({ kind: 'point', side, tick: 0 } as StudioEvent, state)
      for (let tick = 0; tick <= 240; tick++) {
        arena.frame!({ ...state, tick }, 1 / 240, 0)
        for (let i = 0; i < hands.count; i++) {
          hands.getMatrixAt(i, m)
          for (let j = 0; j < pos.count; j++) {
            v.fromBufferAttribute(pos, j).applyMatrix4(m)
            deskGap = Math.min(deskGap, v.y - 1.082)
            tabletGap = Math.min(tabletGap, Math.abs(v.z) - pad)
          }
        }
      }
    }
    expect(deskGap).toBeGreaterThanOrEqual(0)
    expect(deskGap).toBeLessThan(0.001)
    expect(tabletGap).toBeGreaterThan(0.001)
    arena.dispose!()
  })
  it('signals the correct side, keeps elbow joints closed and clears the microphone', () => {
    const { arena, batch, bounds } = mount(640)
    const limbs = batch('fabric-limb')
    const capsule = bounds('desk-mic').getCenter(new Vector3())
    const stalk = batch('lacquer-wire')
    const samples = [capsule]
    expect(stalk.count).toBe(3)
    for (let i = 0; i < 3; i++) {
      const m = new Matrix4()
      stalk.getMatrixAt(i, m)
      for (let j = 0; j <= 24; j++) samples.push(new Vector3(0, j / 24 - 0.5, 0).applyMatrix4(m))
    }
    const closest = new Vector3()
    const rest = limbs.instanceMatrix.array.slice()
    const state = { tick: 0, score: [4, 3], phase: 'point' } as Snapshot
    function point(index: number, y: number) {
      const m = new Matrix4()
      limbs.getMatrixAt(index, m)
      return new Vector3(0, y, 0).applyMatrix4(m)
    }
    for (const side of [0, 1] as const) {
      const upper = 1 + side * 2,
        lower = upper + 1
      const shoulder = point(upper, -0.5)
      const initialLength = point(lower, 0.5).distanceTo(point(lower, -0.5))
      arena.event!({ tick: 0, kind: 'point', side } as StudioEvent, state)
      let clearance = Infinity,
        maxError = 0
      for (let tick = 0; tick <= 240; tick++) {
        arena.frame!({ ...state, tick }, 1 / 240, 0)
        const elbow = point(upper, 0.5),
          wrist = point(lower, 0.5)
        const near = (a: Vector3, b: Vector3) => {
          const segment = new Line3(a, b)
          let gap = Infinity
          for (const sample of samples)
            gap = Math.min(gap, segment.closestPointToPoint(sample, true, closest).distanceTo(sample))
          return gap
        }
        clearance = Math.min(clearance, near(shoulder, elbow), near(elbow, wrist))
        maxError = Math.max(
          maxError,
          shoulder.distanceTo(point(upper, -0.5)),
          elbow.distanceTo(point(lower, -0.5)),
          Math.abs(initialLength - elbow.distanceTo(wrist)),
        )
        if (tick === 120) {
          expect(elbow.y).toBeCloseTo(shoulder.y, 6)
          expect(wrist.x).toBeCloseTo(elbow.x, 6)
          expect(wrist.z).toBeCloseTo(elbow.z, 6)
          expect(wrist.y).toBeGreaterThan(1.5)
          expect((side === 0 ? 1 : -1) * wrist.z).toBeGreaterThan(0.4)
        }
      }
      expect(maxError).toBeLessThan(1e-6)
      expect(clearance).toBeGreaterThan(0.14)
      expect(limbs.instanceMatrix.array).toEqual(rest)
    }
    arena.dispose!()
  })
  it('aligns all seven inlays with the authoritative collision plane', () => {
    const { batch, bounds } = mount()
    const lines = bounds('table-lines')
    expect(lines.max.y).toBeCloseTo(TABLE.height, 6)
    expect(lines.getSize(new Vector3()).x).toBeCloseTo(TABLE.width, 6)
    expect(lines.getSize(new Vector3()).z).toBeCloseTo(TABLE.length, 6)
    const widths: number[] = []
    let area = 0
    for (const name of ['table-fields', 'table-lines']) {
      const g = batch(name)
      for (let i = 0; i < g.count; i++) {
        const matrix = new Matrix4()
        g.getMatrixAt(i, matrix)
        const size = new Vector3().setFromMatrixScale(matrix)
        expect(matrix.elements[13] + size.y / 2).toBeCloseTo(TABLE.height, 6)
        area += size.x * size.z
        if (name === 'table-lines') widths.push(Math.round(1000 * Math.min(size.x, size.z)))
      }
    }
    expect(widths).toEqual([20, 20, 20, 20, 3])
    expect(area).toBeCloseTo(TABLE.width * TABLE.length, 6)
  })

  it('anchors the tape and outside post limits to the table', () => {
    const { bounds, batch } = mount()
    for (const name of ['net-posts', 'net-tape']) {
      expect(bounds(name).max.y).toBeCloseTo(TABLE.height + TABLE.netHeight, 6)
      expect(bounds(name).getCenter(new Vector3()).z).toBeCloseTo(0, 6)
    }
    const tape = bounds('net-tape')
    expect(tape.getSize(new Vector3()).y).toBeCloseTo(0.015, 6)
    expect(tape.getSize(new Vector3()).z).toBeCloseTo(0.00318, 6)
    const posts = bounds('net-posts')
    expect(posts.max.x).toBeCloseTo(TABLE.width / 2 + 0.1525, 6)
    expect(posts.min.x).toBeCloseTo(-posts.max.x, 6)
    // The arms and collars share instanced batches with other fittings.
    function members(name: string, width: number) {
      const group = batch(name)
      group.geometry.computeBoundingBox()
      const box = new Box3()
      const m = new Matrix4()
      let n = 0
      for (let i = 0; i < group.count; i++) {
        group.getMatrixAt(i, m)
        if (Math.abs(new Vector3().setFromMatrixScale(m).x - width) < 1e-5) {
          n++
          box.union(group.geometry.boundingBox!.clone().applyMatrix4(m))
        }
      }
      expect(n).toBe(2)
      return box
    }
    expect(batch('net-posts').count).toBe(6)
    const collar = members('net-posts', 0.027),
      arm = members('lacquer-block', 0.1775)
    expect(collar.max.y - arm.min.y).toBeCloseTo(0.001, 6)
    for (const box of [arm, collar]) {
      expect(box.max.x).toBeCloseTo(posts.max.x, 6)
      expect(box.min.x).toBeCloseTo(posts.min.x, 6)
    }
    expect(batch('net-threads').count).toBe(205)
  })

  it('fits the helical tooth roots inside both adjusters and the exposed lower shaft', () => {
    const { batch, bounds, arena } = mount()
    const thread = batch('alloy-screw')
    expect(thread.count).toBe(2)
    expect(thread.geometry.index?.count).toBe(14 * 10 * 4 * 3)
    const box = bounds('alloy-screw')
    expect(box.min.y).toBeGreaterThan(TABLE.height - 0.092 + 0.0065)
    expect(box.max.y).toBeLessThan(TABLE.height - 0.061)
    const v = thread.geometry.attributes.position
    for (let i = 0; i < v.count; i += 4) {
      expect(Math.hypot(v.getX(i), v.getZ(i))).toBeLessThan(0.004)
      expect(Math.hypot(v.getX(i + 1), v.getZ(i + 1))).toBeGreaterThan(0.0045)
    }
    arena.dispose!()
  })

  it('leaves international floor clearance inside dark boards', () => {
    const { bounds, batch } = mount()
    expect(bounds('floor').max.y).toBeCloseTo(0, 6)
    const boards = batch('surrounds')
    boards.geometry.computeBoundingBox()
    for (let i = 0; i < boards.count; i++) {
      const matrix = new Matrix4()
      boards.getMatrixAt(i, matrix)
      const b = boards.geometry.boundingBox!.clone().applyMatrix4(matrix)
      expect(b.max.y).toBeGreaterThanOrEqual(0.5)
      expect(b.max.y).toBeLessThanOrEqual(1)
      expect(b.intersectsBox(new Box3(new Vector3(-3.5, 0, -7), new Vector3(3.5, 5, 7)))).toBe(false)
    }
  })

  it('opens only the recessed side of each metal channel', () => {
    const { batch, arena } = mount()
    for (const name of ['apron-badge', 'board-MIZ', 'board-RUYE']) {
      const { position, normal } = batch(name).geometry.attributes
      let front = 0,
        walls = 0
      expect(position.count % 3).toBe(0)
      for (let i = 0; i < normal.count; i += 3) {
        const z = normal.getZ(i)
        const depth = [0, 1, 2].map((j) => position.getZ(i + j))
        if (z > 0.99) {
          expect(Math.min(...depth)).toBeCloseTo(0.5)
          front++
        } else {
          expect(z).toBeCloseTo(0)
          expect(Math.max(...depth) - Math.min(...depth)).toBeCloseTo(1)
          walls++
        }
      }
      expect(front).toBeGreaterThan(0)
      expect(walls).toBeGreaterThan(front)
    }
    arena.dispose!()
  })

  it('insets each of six raised wordmarks 0.1 mm into the apron', () => {
    const { batch, arena } = mount()
    const labels = batch('apron-badge')
    labels.geometry.computeBoundingBox()
    const m = new Matrix4()
    expect(labels.count).toBe(6)
    for (let i = 0; i < labels.count; i++) {
      labels.getMatrixAt(i, m)
      const b = labels.geometry.boundingBox!.clone().applyMatrix4(m)
      const { x, z } = b.getSize(new Vector3())
      const c = b.getCenter(new Vector3())
      const support = x < z ? TABLE.width / 2 - 0.0475 : TABLE.length / 2 - 0.0495
      const depth = Math.abs(x < z ? c.x : c.z) - support
      expect(depth - Math.min(x, z) / 2).toBeCloseTo(-0.0001, 6)
      expect(depth + Math.min(x, z) / 2).toBeCloseTo(0.0011, 6)
      expect(b.max.y).toBeLessThan(TABLE.height - 0.028)
    }
    arena.dispose!()
  })

  it('drops apron badges behind an official portrait and restores the six at broadcast distance', () => {
    const { arena, root, batch } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    camera.position.set(-1.2, 1.4, 0.04)
    camera.lookAt(-3.68, 1.3, 0)
    camera.updateMatrixWorld()
    const lod = root as LOD
    lod.update(camera)
    expect(batch('apron-badge').count).toBe(0)
    broadside(camera)
    lod.update(camera)
    expect(batch('apron-badge').count).toBe(6)
    arena.dispose!()
  })
  it('seats all 22 solid channel signs inside their panel face and clears the desk', () => {
    const { arena, batch } = mount()
    const m = new Matrix4()
    for (const name of ['board-MIZ', 'board-RUYE']) {
      const words = batch(name)
      expect(words.count).toBe(11)
      expect((words.material as Material).name).toBe('arena/channel')
      words.geometry.computeBoundingBox()
      for (let i = 0; i < words.count; i++) {
        words.getMatrixAt(i, m)
        const box = words.geometry.boundingBox!.clone().applyMatrix4(m)
        const size = box.getSize(new Vector3())
        const back = box.getCenter(new Vector3())
        expect(Math.min(size.x, size.z)).toBeCloseTo(0.016, 5)
        expect(box.min.y).toBeGreaterThan(0.24)
        expect(box.max.y).toBeLessThan(0.52)
        if (size.x < size.z) {
          expect(Math.abs(back.x)).toBeCloseTo(4.191, 5)
          if (back.x < 0) expect(Math.abs(back.z) - size.z / 2).toBeGreaterThan(1.8)
        } else expect(Math.abs(back.z)).toBeCloseTo(7.691, 5)
      }
    }
    arena.dispose!()
  })

  it('keeps the aisle runs and court clear of seating and glass', () => {
    const { batch } = mount()
    const seats = batch('seat-pans')
    expect(seats.count).toBe(880)
    expect(seats.geometry.attributes.position.count / 3).toBe(26)
    seats.geometry.computeBoundingBox()
    expect(seats.geometry.boundingBox!.max.y).toBeCloseTo(0.887, 5)
    expect(seats.geometry.boundingBox!.min.y).toBeLessThan(0)
    for (const name of ['seat-pans', 'glass-block']) {
      const mesh = batch(name)
      mesh.geometry.computeBoundingBox()
      const span = mesh.geometry.boundingBox!.getSize(new Vector3()).x
      for (let i = 0; i < mesh.count; i++) {
        const m = new Matrix4()
        mesh.getMatrixAt(i, m)
        const [x, , z] = new Vector3().setFromMatrixPosition(m).toArray().map(Math.abs)
        const end = Math.abs(m.elements[0]) > 0.1
        const width = new Vector3().setFromMatrixScale(m).x * span
        expect(end ? z : x).toBeGreaterThan(end ? 9.7 : 6.2)
        // Door vision panels are behind the top landing at 9.64 m.
        if (name === 'glass-block' && (end ? z - 7.7 : x - 4.2) > 9.6) continue
        expect(Math.abs((end ? x : z) - (end ? 8.4 : 15.4) * 0.32) - width / 2).toBeGreaterThan(0.51)
      }
    }
  })

  it('lines up the eight stairways with paired, full-height exit doors', () => {
    const { batch, arena } = mount()
    const signs = batch('section-plates')
    expect(signs.count).toBe(8)
    const doors = batch('concourse-doors')
    expect(doors.count).toBe(16)
    for (let i = 0; i < doors.count; i += 2) {
      const leaves = [i, i + 1].map((j) => {
        const m = new Matrix4()
        doors.getMatrixAt(j, m)
        expect(new Vector3().setFromMatrixScale(m).y).toBeGreaterThan(2.08)
        return new Vector3().setFromMatrixPosition(m)
      })
      const c = leaves[0].clone().lerp(leaves[1], 0.5)
      const end = Math.abs(c.z) > 15
      expect(Math.abs(end ? c.x : c.z)).toBeCloseTo((end ? 8.4 : 15.4) * 0.32, 4)
      const m = new Matrix4()
      signs.getMatrixAt(i / 2, m)
      const sign = new Vector3().setFromMatrixPosition(m)
      expect(end ? sign.x : sign.z).toBeCloseTo(end ? c.x : c.z, 4)
      expect(end ? Math.abs(sign.z) : Math.abs(sign.x)).toBeCloseTo((end ? 7.7 : 4.2) + 2.212, 4)
      expect(c.y - 2.088 / 2).toBeCloseTo(7 * 0.365, 5)
    }
    arena.dispose!()
  })

  it('closes both ends of the bent legs with a smooth knee and a flat sole', () => {
    const { batch, arena } = mount()
    const mesh = batch('fabric-leg')
    const index = mesh.geometry.index!
    const edges = new Map<string, number>()
    expect(index.count / 3).toBeLessThanOrEqual(46)
    for (let i = 0; i < index.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = index.getX(i + j),
          b = index.getX(i + ((j + 1) % 3))
        const key = Math.min(a, b) + '/' + Math.max(a, b)
        edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1))
      }
    }
    expect([...edges.values()].every((n) => n === 0)).toBe(true)
    const p = mesh.geometry.attributes.position,
      n = mesh.geometry.attributes.normal
    for (let i = 0; i < 5; i++) expect(p.getY(i)).toBeCloseTo(0.003, 5)
    expect(n.getY(15)).toBeGreaterThan(0.3)
    expect(n.getZ(15)).toBeGreaterThan(0.3)
    arena.dispose!()
  })

  it('closes the hand and elbow on both compact spectator forearms', () => {
    const { batch, arena } = mount(640)
    const arms = batch('fabric-forearm')
    expect(arms.count).toBe(2 * batch('gallery-heads').count)
    expect(arms.geometry.index!.count / 3).toBeLessThanOrEqual(18)
    const n = arms.geometry.attributes.normal
    expect(n.getY(0)).toBeLessThan(0)
    expect(n.getY(9)).toBeGreaterThan(0.95)
    arena.dispose!()
  })
  it.each([640, 1280])('varies gallery rest poses within the forearm reach at %i', (width) => {
    const { batch, arena } = mount(width)
    const arms = batch('fabric-forearm')
    const tip = new Vector3(),
      m = new Matrix4()
    let left = 0,
      separated = 0
    for (let i = 0; i < arms.count; i++) {
      arms.getMatrixAt(i, m)
      const reach = tip.setFromMatrixScale(m).y
      expect(reach).toBeGreaterThan(0.225)
      expect(reach).toBeLessThan(0.335)
      tip.set(0, 0.5, 0).applyMatrix4(m)
      if (i % 2 === 0) left = tip.y
      else if (Math.abs(left - tip.y) > 0.04) separated++
    }
    expect(separated).toBeGreaterThan(arms.count / 8)
    arena.dispose!()
  })
  it.each([640, 1280])(
    'keeps both applause wrists aligned at the compact gallery cuffs at %i',
    (width) => {
      const { batch, arena } = mount(width)
      const hands = batch('fabric-forearm'),
        m = new Matrix4()
      const wrist = (i: number) => {
        hands.getMatrixAt(i, m)
        return new Vector3(0, 0.5, 0).applyMatrix4(m)
      }
      const closed = hands.instanceMatrix.array.slice()
      const position = hands.geometry.attributes.position
      const point = (instance: number, vertex: number) =>
        new Vector3()
          .fromBufferAttribute(position, vertex)
          .applyMatrix4(m.fromArray(closed, 16 * instance))
      const rest = Array.from({ length: hands.count }, (_, i) => wrist(i))
      const state = { score: [0, 1], tick: 123, phase: 'point' } as Snapshot
      arena.event!({ kind: 'point', tick: state.tick } as StudioEvent, state)
      // A single sample can fall on the closed pose. Count whole strokes
      // from release to impact, including the last return to rest.
      const open = new Set<number>(),
        participants = new Set<number>()
      let contacts = 0
      for (let tick = 130; tick <= 1010; tick += 10) {
        arena.frame!({ ...state, tick }, 1 / 60, 0)
        for (let i = 0; i < hands.count; i += 2) {
          if (wrist(i).distanceTo(rest[i]!) > 0.035) {
            open.add(i)
            participants.add(i)
          }
          if (open.has(i) && wrist(i).distanceTo(rest[i]!) < 0.000001) {
            open.delete(i)
            contacts++
          }
        }
      }
      expect(open.size).toBe(0)
      expect(contacts).toBe(width === 640 ? 1118 : 768)
      for (const i of participants) {
        expect(rest[i]!.distanceTo(rest[i + 1]!)).toBeCloseTo(0.054, 5)
        // Opposite edge order because the palm frames face each other.
        expect(point(i, 6).distanceTo(point(i + 1, 7))).toBeLessThan(0.000005)
        expect(point(i, 7).distanceTo(point(i + 1, 6))).toBeLessThan(0.000005)
        const plane = rest[i + 1]!.clone().sub(rest[i]!).normalize()
        const centre = rest[i + 1]!.clone().lerp(rest[i]!, 0.5)
        let overlap = 0
        for (let v = 0; v < position.count; v++) {
          overlap = Math.max(
            overlap,
            point(i, v).sub(centre).dot(plane),
            -point(i + 1, v)
              .sub(centre)
              .dot(plane),
          )
        }
        expect(overlap).toBeLessThan(0.000005)
        expect(Math.abs(rest[i]!.y - rest[i + 1]!.y)).toBeLessThan(0.006)
      }
      expect(participants.size).toBe(width === 640 ? 249 : 168)
      arena.dispose!()
    },
  )

  it('builds one continuous gallery shirt panel above each seated lap', () => {
    const { batch, arena } = mount(640)
    const geometry = batch('wardrobe-jacket').geometry
    const p = geometry.attributes.position
    expect(geometry.index!.count / 3).toBe(40)
    for (const ring of [0, 6, 12]) {
      expect(p.getZ(ring)).toBeCloseTo(p.getZ(ring + 5), 6)
      expect(p.getX(ring)).toBeCloseTo(-p.getX(ring + 5), 6)
    }
    expect(p.getX(6) - p.getX(11)).toBeGreaterThan(0.4)
    expect(p.getY(0)).toBeGreaterThan(p.getY(3) + 0.06)
    arena.dispose!()
  })
  it('seats all compact elbows at their own rotated sleeve centre', () => {
    const { batch, arena } = mount(640)
    const jackets = batch('wardrobe-jacket'),
      arms = batch('fabric-forearm')
    const joint = new Vector3(),
      m = new Matrix4(),
      elbow = new Vector3()
    const pos = jackets.geometry.attributes.position
    let maxGap = 0
    for (let i = 0; i < arms.count; i++) {
      jackets.getMatrixAt(Math.floor(i / 2), m)
      joint.set(0, 0, 0)
      for (let j = 0; j < 3; j++) joint.add(new Vector3().fromBufferAttribute(pos, 18 + 6 * (i % 2) + j))
      joint.multiplyScalar(1 / 3).applyMatrix4(m)
      arms.getMatrixAt(i, m)
      elbow.set(0, -0.5, 0).applyMatrix4(m)
      maxGap = Math.max(maxGap, joint.distanceTo(elbow))
    }
    expect(maxGap).toBeLessThan(0.00001)
    arena.dispose!()
  })
  it('keeps compact necks below the shirt opening and the brow under the scalp', () => {
    const { batch, arena } = mount(640)
    const heads = batch('gallery-heads'),
      jackets = batch('wardrobe-jacket'),
      caps = batch('fabric-hair')
    const m = new Matrix4(),
      relative = new Matrix4(),
      pos = new Vector3()
    const skull = heads.geometry.attributes.position
    let gap = -Infinity,
      overlap = Infinity
    for (let i = 0; i < heads.count; i++) {
      heads.getMatrixAt(i, m)
      jackets.getMatrixAt(i, relative)
      relative.invert().multiply(m)
      for (let j = 0; j < 4; j++) {
        pos.fromBufferAttribute(skull, j).applyMatrix4(relative)
        gap = Math.max(gap, pos.y - 0.45)
      }
      caps.getMatrixAt(i, relative)
      relative.invert().multiply(m)
      pos.fromBufferAttribute(skull, 16).applyMatrix4(relative)
      overlap = Math.min(overlap, pos.y)
    }
    expect(gap).toBeLessThan(0)
    expect(overlap).toBeGreaterThan(0)
    arena.dispose!()
  })
  it('preserves occupancy and cuts the triangle count on small screens', () => {
    const desktop = mount(),
      phone = mount(400)
    const total = desktop.batch('crowd-heads').count + desktop.batch('gallery-heads').count
    expect(total).toBeGreaterThan(700)
    expect(total).toBeLessThan(880)
    expect(phone.batch('gallery-heads').count).toBe(total)
    function cost({ root }: ReturnType<typeof mount>) {
      return root.children.reduce((sum, child) => {
        const mesh = child as InstancedMesh
        return (
          sum +
          (mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)) / 3
        )
      }, 0)
    }
    expect(cost(desktop)).toBeLessThan(250000)
    expect(cost(phone)).toBeLessThan(cost(desktop) * 0.71)
  })

  it('updates the real score indicators once per change and supports rollback', () => {
    const { arena, batch, bounds } = mount()
    const digits = batch('score-digits')
    expect(bounds('score-digits').max.x).toBeLessThan(-3.5)
    expect(batch('camera-platforms').count).toBe(2)
    function lit() {
      const color = new Color()
      return Array.from({ length: 4 }, (_, i) => {
        let sum = 0
        for (let j = 0; j < 7; j++) {
          digits.getColorAt(7 * i + j, color)
          if (color.r > 0.1) sum++
        }
        return sum
      })
    }
    const set = (a: number, b: number) => arena.frame!({ score: [a, b] } as Snapshot, 1 / 60, 0)
    expect(lit()).toEqual([0, 6, 0, 6])
    set(10, 8)
    expect(lit()).toEqual([2, 6, 0, 7])
    const version = digits.instanceColor!.version
    set(10, 8)
    expect(digits.instanceColor!.version).toBe(version)
    set(100, 99)
    expect(lit()).toEqual([0, 0, 6, 6])
    set(0, 0)
    expect(lit()).toEqual([0, 6, 0, 6])
  })

  it('keeps the single matte side print contained and clear of the table', () => {
    expect(sideMark.width * sideMark.height).toBeLessThan(2.5)
    expect(sideMark.x - sideMark.height / 2).toBeGreaterThan(TABLE.width / 2)
    const mat = new MeshStandardMaterial()
    const { width, height, data } = applyInk(mat, 8.55, 15.55).image
    const at = (u: number, v: number) =>
      data[Math.floor(width * (u / 1.84 + 0.5)) + width * Math.floor(height * (v / 0.69 + 0.5))]
    expect(at(-0.753, 0)).toBe(138)
    for (const sign of [-1, 1]) {
      expect(at(0.89 * sign, 0)).toBe(255)
      expect(at(0, 0.28 * sign)).toBe(255)
    }
    mat.dispose()
  })
  it('keeps ink coverage local, monochrome and disposable', () => {
    const mat = new MeshStandardMaterial()
    const ink = applyInk(mat, 8.55, 15.55)
    const { width, height, data } = ink.image
    expect(data.byteLength).toBe(24576)
    for (let y = 0; y < height; y++) {
      expect(data[y * width]).toBe(255)
      expect(data[(y + 1) * width - 1]).toBe(255)
    }
    const release = vi.spyOn(ink, 'dispose')
    mat.dispose()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('wears the two footwork zones symmetrically and keeps a matte response', () => {
    const { arena, batch } = mount()
    const mat = batch('floor').material as MeshStandardMaterial
    const map = mat.map as DataTexture
    const { width, height, data } = map.image
    const at = (x: number, z: number) =>
      data[
        1 + 2 * (Math.floor((x / 8.55 + 0.5) * width) + width * Math.floor((z / 15.55 + 0.5) * height))
      ]
    expect(data.byteLength).toBe(1024 * 1024)
    expect(mat.transparent).toBe(false)
    let duplicates = 0
    for (let i = 1; i < 150 * width * 2; i += 2) if (data[i] === data[i + 128 * width * 2]) duplicates++
    expect(duplicates).toBeLessThan(150 * width * 0.04)
    for (const side of [-1, 1]) {
      expect(at(0, side * 2.25)).toBeLessThan(at(0, side * 4) - 40)
      expect(at(2.5, side * 2.25)).toBeGreaterThan(110)
    }
    let lo = 255,
      hi = 0
    for (let i = 1; i < data.length; i += 2) {
      lo = Math.min(lo, data[i])
      hi = Math.max(hi, data[i])
    }
    expect(mat.roughness + (lo / 255 - 0.6) * 0.166).toBeGreaterThan(0.55)
    expect(mat.roughness + (hi / 255 - 0.6) * 0.166).toBeLessThan(0.67)
    arena.dispose!()
  })

  it('grounds the feet and releases the procedural map on teardown', () => {
    const { arena, batch } = mount()
    const mat = batch('floor').material as MeshStandardMaterial
    const map = mat.map as DataTexture
    const { width, height, data } = map.image
    const at = (x: number, z: number) =>
      data[2 * (Math.floor((x / 8.55 + 0.5) * width) + width * Math.floor((z / 15.55 + 0.5) * height))]
    for (const x of [-0.522, 0.522]) for (const z of [-0.745, 0.745]) expect(at(x, z)).toBeLessThan(80)
    expect(at(2, 3)).toBeGreaterThan(210)
    // Screen-side desk and player towel stations must remain asymmetric.
    for (const s of [-1, 1]) {
      expect(at(-3.514, s * 0.431)).toBeLessThan(110)
      expect(at(3.643, s * 1.069)).toBeLessThan(135)
      expect(at(-3.643, s * 1.069)).toBeGreaterThan(180)
    }
    expect(at(-3.5, 0)).toBeLessThan(at(3.5, 0) - 45)
    // Average a length away from the table and the boundary.
    const column = (x: number) => {
      let sum = 0
      for (let i = 0; i < 80; i++) sum += at(x, 4 + i * 0.02)
      return sum / 80
    }
    for (const x of [-2.52, -0.84, 0.84, 2.52]) {
      expect(column(x)).toBeLessThan(Math.min(column(x - 0.055), column(x + 0.055)) - 10)
    }
    expect(column(0)).toBeGreaterThan(238)
    // Quantising highlights must never wrap to black at the weld shoulders.
    let minimum = 255
    for (let i = 0; i < width; i++)
      for (let j = Math.floor(height * 0.7); j < Math.floor(height * 0.85); j++)
        minimum = Math.min(minimum, data[2 * (j * width + i)]!)
    expect(minimum).toBeGreaterThan(120)
    const release = vi.spyOn(map, 'dispose')
    arena.dispose!()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('seeks spectator gaze without re-uploading paused frames', () => {
    const { arena, batch } = mount()
    const heads = batch('crowd-heads').instanceMatrix
    const hair = batch('fabric-hair').instanceMatrix
    const rest = hair.array.slice()
    expect(hair.count).toBe(heads.count + batch('gallery-heads').count)
    const set = (tick: number, z: number) =>
      arena.frame!(
        { tick, phase: 'rally', score: [0, 0], ball: { position: { x: 0.06, y: 1, z } } } as Snapshot,
        1 / 120,
        0,
      )
    set(100, 1.5)
    const version = heads.version
    const first = heads.array.slice()
    set(100, 1.5)
    expect(heads.version).toBe(version)
    set(140, -1.5)
    expect(heads.array.slice(0, 16)).not.toEqual(first.slice(0, 16))
    set(100, 1.5)
    expect(heads.array.every((v, i) => v === first[i])).toBe(true)
    let moved = 0
    for (let i = 0; i < hair.count; i++) {
      if (hair.array[i * 16 + 12] !== rest[i * 16 + 12] || hair.array[i * 16 + 14] !== rest[i * 16 + 14])
        moved++
    }
    expect(moved).toBe(heads.count)
    expect(hair.array.slice(-16)).toEqual(rest.slice(-16))
  })

  it.each([640, 1280])('refreshes gaze on corrected targets and in-step rewind at %i', (width) => {
    const { arena, batch } = mount(width)
    const heads = batch(width === 640 ? 'gallery-heads' : 'crowd-heads').instanceMatrix
    const seek = (tick: number, z: number) =>
      arena.frame!(
        { tick, phase: 'rally', score: [0, 0], ball: { position: { x: 0, y: 1, z } } } as Snapshot,
        1 / 60,
        0,
      )
    seek(324, 1.7)
    const first = heads.array.slice(),
      version = heads.version
    seek(325, 1.5)
    seek(325, 1.5)
    expect(heads.version).toBe(version)
    seek(324, -1.7)
    expect(heads.version).toBe(version + 1)
    expect(heads.array.slice(0, 16)).not.toEqual(first.slice(0, 16))
    seek(324, 1.7)
    expect(heads.array).toEqual(first)
    seek(324, 1.7)
    expect(heads.version).toBe(version + 2)
    arena.dispose!()
  })

  it('moves compact heads and their matching scalps together only in the lower tiers', () => {
    const { arena, batch } = mount(640)
    const heads = batch('gallery-heads'),
      caps = batch('fabric-hair')
    const base = heads.instanceMatrix.array.slice(),
      hair = caps.instanceMatrix.array.slice()
    const seek = (tick: number) =>
      arena.frame!(
        {
          tick,
          phase: 'rally',
          score: [0, 0],
          ball: { position: { x: 0.4, y: 1, z: 1.7 } },
        } as Snapshot,
        1 / 60,
        0,
      )
    seek(120)
    const m = new Matrix4(),
      a = new Matrix4(),
      b = new Matrix4()
    let moved = 0
    for (let i = 0; i < heads.count; i++) {
      heads.getMatrixAt(i, m)
      if (!m.equals(a.fromArray(base, 16 * i))) moved++
      a.invert().multiply(b.fromArray(hair, 16 * i))
      caps.getMatrixAt(i, b)
      m.invert().multiply(b)
      expect(Math.max(...m.elements.map((v, k) => Math.abs(v - a.elements[k]!)))).toBeLessThan(0.00001)
    }
    expect(moved).toBeGreaterThan(120)
    expect(moved).toBeLessThan(200)
    const version = heads.instanceMatrix.version,
      pose = heads.instanceMatrix.array.slice()
    seek(120)
    expect(heads.instanceMatrix.version).toBe(version)
    seek(300)
    seek(120)
    expect(heads.instanceMatrix.array).toEqual(pose)
    arena.dispose!()
  })
  it('rotates joined gallery hands at fixed elbows and cancels them on rewind', () => {
    const { arena, batch } = mount(640)
    const arms = batch('fabric-forearm')
    const state = { score: [0, 1], tick: 324, phase: 'point' } as Snapshot
    const frame = (tick: number) => arena.frame!({ ...state, tick }, 1 / 60, 0)
    const rest = arms.instanceMatrix.array.slice()
    arena.event!({ kind: 'point', tick: 120 } as StudioEvent, state)
    frame(324)
    const pose = arms.instanceMatrix.array.slice(),
      version = arms.instanceMatrix.version
    frame(325)
    expect(arms.instanceMatrix.version).toBe(version)
    const m = new Matrix4(),
      a = new Vector3(),
      b = new Vector3()
    let drift = 0,
      moving = 0
    for (let i = 0; i < arms.count; i++) {
      arms.getMatrixAt(i, m)
      a.set(0, -0.5, 0).applyMatrix4(m)
      b.set(0, -0.5, 0).applyMatrix4(m.fromArray(rest, i * 16))
      drift = Math.max(drift, a.distanceTo(b))
      if (Math.abs(rest[i * 16 + 13]! - pose[i * 16 + 13]!) > 0.0001) moving++
    }
    expect(drift).toBeLessThan(0.00001)
    expect(moving).toBeGreaterThan(250)
    frame(110)
    expect(arms.instanceMatrix.array.every((n, i) => n === rest[i])).toBe(true)
    arena.event!({ kind: 'point', tick: 120 } as StudioEvent, state)
    frame(324)
    expect(arms.instanceMatrix.array.every((n, i) => n === pose[i])).toBe(true)
    arena.dispose!()
  })

  it('rotates applause at fixed elbows and returns to rest on the next rally', () => {
    const { arena, batch } = mount()
    const mesh = batch('fabric-limb')
    const state = { score: [4, 3], tick: 324, phase: 'point' } as Snapshot
    const rest = mesh.instanceMatrix.array.slice()
    arena.event!({ kind: 'point', tick: 120 } as StudioEvent, state)
    arena.frame!(state, 1 / 60, 0)
    let moved = 0
    const hinge = new Vector3(0, -0.5, 0)
    for (let i = 0; i < mesh.count; i++) {
      const a = new Matrix4().fromArray(rest, i * 16)
      const b = new Matrix4()
      mesh.getMatrixAt(i, b)
      if (a.equals(b)) continue
      moved++
      expect(hinge.clone().applyMatrix4(a).distanceTo(hinge.clone().applyMatrix4(b))).toBeLessThan(
        0.00001,
      )
    }
    expect(moved).toBeGreaterThan(80)
    arena.frame!(
      {
        ...state,
        tick: 340,
        phase: 'rally',
        ball: {
          position: { x: 0, y: 1, z: 0 },
          velocity: { x: 0, y: 0, z: 0 },
          spin: { x: 0, y: 0, z: 0 },
        },
      },
      1 / 60,
      0,
    )
    expect(mesh.instanceMatrix.array.every((v, i) => v === rest[i])).toBe(true)
  })

  it('frames the table and official inside the measured broadside envelope', () => {
    const { bounds, batch } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    broadside(camera)
    const lines = bounds('table-lines')
    const near = lines.max.project(camera)
    const far = lines.min.project(camera)
    expect(Math.abs(near.x)).toBeGreaterThan(0.31)
    expect(Math.abs(near.x)).toBeLessThan(0.32)
    expect((1 - near.y) * 0.5).toBeLessThan(0.67)
    expect((1 - far.y) * 0.5).toBeGreaterThan(0.52)
    expect(bounds('umpire-desk').getCenter(new Vector3()).project(camera).x).toBeCloseTo(0, 6)
    expect(batch('led-ribbon').count).toBe(4)
  })

  it('rejects banks of hidden seats before testing their individual spheres', () => {
    const { root, arena } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    broadside(camera)
    const total = root.children.reduce((sum, mesh) => {
      const m = mesh as InstancedMesh
      return sum + (m.count >= 128 && !m.castShadow && m.name !== 'net-threads' ? m.count : 0)
    }, 0)
    const tests = vi.spyOn(Frustum.prototype, 'intersectsSphere')
    try {
      ;(root as LOD).update(camera)
      const calls = tests.mock.calls.length
      expect(calls).toBeLessThan(total * 0.75)
      ;(root as LOD).update(camera)
      expect(tests).toHaveBeenCalledTimes(calls)
    } finally {
      tests.mockRestore()
      arena.dispose!()
    }
  })
  it('limits a gaze-only upload to the two visible ears between spectator steps', () => {
    const { root, arena, batch } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    broadside(camera)
    const update = (tick: number) => {
      arena.frame!({ phase: 'ready', score: [0, 0], tick } as Snapshot, 1 / 60, 0)
      ;(root as LOD).update(camera)
    }
    update(0)
    const oval = batch('fabric-oval').instanceMatrix
    oval.clearUpdateRanges()
    const version = oval.version
    update(8)
    expect(oval.version).toBe(version + 1)
    expect(oval.updateRanges).toHaveLength(1)
    expect(oval.updateRanges[0]!.count).toBe(32)
    const end = oval.updateRanges[0]!.start + 32
    // Simulate an update before a previous range has reached WebGL.
    update(10)
    expect(oval.updateRanges[0]!.start + oval.updateRanges[0]!.count).toBeGreaterThanOrEqual(end)
    arena.dispose!()
  })
  it('reuses compact draw buffers and repacks after a camera cut and animated frame', () => {
    const { root, arena, batch } = mount()
    const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
    broadside(camera)
    const model = batch('crowd-heads')
    const release = vi.spyOn(model, 'dispose')
    const lod = root as LOD
    lod.update(camera)
    const visible = batch('crowd-heads')
    expect(visible.count).toBeLessThan(model.count / 2)
    expect(visible.count).toBeGreaterThan(8)
    const matrices = visible.instanceMatrix.array.slice(0, 16 * visible.count)
    const version = visible.instanceMatrix.version
    lod.update(camera)
    expect(visible.instanceMatrix.version).toBe(version)
    camera.position.set(0, 2, 6)
    camera.lookAt(0, 0.7, 0)
    camera.updateMatrixWorld()
    lod.update(camera)
    expect(visible.instanceMatrix.version).toBeGreaterThan(version)
    broadside(camera)
    lod.update(camera)
    expect(visible.instanceMatrix.array.slice(0, 16 * visible.count)).toEqual(matrices)
    arena.frame!({ score: [0, 0], phase: 'ready', tick: 420 } as Snapshot, 1 / 60, 0)
    lod.update(camera)
    expect(visible.instanceMatrix.array.slice(0, 16)).not.toEqual(matrices.slice(0, 16))
    expect(visible.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 * visible.count }])
    const free = vi.spyOn(visible, 'dispose')
    arena.dispose!()
    expect(free).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('releases shared resources once, preserving the host scene', () => {
    const { scene, arena, batch, root } = mount()
    const sibling = new Scene()
    scene.add(sibling)
    const spy = vi.spyOn(batch('floor').geometry, 'dispose')
    const material = vi.spyOn(batch('floor').material as Material, 'dispose')
    const instances = root.children.map((child) => vi.spyOn(child as InstancedMesh, 'dispose'))
    arena.dispose!()
    arena.dispose!()
    expect(scene.children).toEqual([sibling])
    for (const release of [...instances, spy, material]) expect(release).toHaveBeenCalledTimes(1)
  })
})
