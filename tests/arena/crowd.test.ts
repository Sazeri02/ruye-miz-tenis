import { type InstancedMesh, Matrix4, Ray, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { bindApplause } from '../../src/arena/applause'
import type { Snapshot, StudioEvent } from '../../src/contracts'
import { bindAudience } from '../../src/arena/audience'
import { Parts } from '../../src/arena/batches'
import { makeCrowd } from '../../src/arena/crowd'
import { makeStands } from '../../src/arena/stands'
import { venueFor } from '../../src/arena/venue'

function stand(compact: boolean) {
  const parts = new Parts()
  const venue = venueFor({} as HTMLCanvasElement, { venue: 'blue' })
  makeStands(parts, venue)
  const actors = makeCrowd(parts, compact, venue)
  const root = parts.build()
  const mesh = (name: string) => root.getObjectByName(name) as InstancedMesh
  const pans = mesh('seat-pans')
  const seats = Array.from({ length: pans.count }, (_, i) => matrix(pans, i))
  return { ...actors, mesh, seats, root }
}

function matrix(mesh: InstancedMesh, index: number) {
  const transform = new Matrix4()
  mesh.getMatrixAt(index, transform)
  return transform
}

const origin = (matrix: Matrix4) => new Vector3().setFromMatrixPosition(matrix)

it('keeps each seated torso and its orientation when switching detail levels', () => {
  const full = stand(false),
    compact = stand(true)
  function occupants({ mesh, seats }: ReturnType<typeof stand>) {
    const actors = new Map<number, Matrix4>()
    const centres = seats.map(origin)
    for (const name of ['wardrobe-shirt', 'wardrobe-jacket']) {
      const tops = mesh(name)
      if (!tops) continue
      for (let i = 0; i < tops.count; i++) {
        const torso = matrix(tops, i)
        const hem = new Vector3(0, -0.5, 0).applyMatrix4(torso)
        hem.y -= 0.44
        const seat = centres.findIndex((p) => p.distanceToSquared(hem) < 0.08 ** 2)
        expect(seat).toBeGreaterThanOrEqual(0)
        expect(actors.has(seat)).toBe(false)
        actors.set(seat, torso)
      }
    }
    return actors
  }
  const people = occupants(full),
    simplified = occupants(compact)
  expect(people.size).toBe(728)
  expect(simplified.size).toBe(people.size)
  for (const [seat, a] of people) {
    const b = simplified.get(seat)!
    expect(origin(a)).toEqual(origin(b))
    const forward = (m: Matrix4) => new Vector3(0, 0, 1).transformDirection(m)
    expect(forward(a).distanceTo(forward(b))).toBeLessThan(1e-6)
  }
})

it.each([false, true])('covers the upper skull inside the hair mesh, compact=%s', (compact) => {
  const { mesh, scalps } = stand(compact)
  const skull = mesh(compact ? 'gallery-heads' : 'crowd-heads')
  const caps = mesh('fabric-hair')
  const surface = caps.geometry.getAttribute('position')
  const triangles = Array.from(caps.geometry.index!.array, (i) =>
    new Vector3().fromBufferAttribute(surface, i),
  )
  const head = skull.geometry.getAttribute('position')
  const upper = Array.from({ length: head.count }, (_, i) =>
    new Vector3().fromBufferAttribute(head, i),
  ).filter((v) => v.y > 0.2)
  expect(upper.length).toBeGreaterThanOrEqual(5)
  // The ray starts inside the cap. Its first exit must be beyond the
  // open rim of the head model, including the fringe and nape.
  const ray = new Ray(new Vector3(0, 0.09, 0))
  const hit = new Vector3()
  let minimum = Infinity
  for (let i = 0; i < skull.count; i++) {
    const relative = matrix(caps, compact ? i : scalps[i]!)
      .invert()
      .multiply(matrix(skull, i))
    for (const point of upper) {
      const vertex = point.clone().applyMatrix4(relative)
      ray.direction.subVectors(vertex, ray.origin).normalize()
      let exit = Infinity
      for (let j = 0; j < triangles.length; j += 3) {
        if (ray.intersectTriangle(triangles[j], triangles[j + 1], triangles[j + 2], false, hit))
          exit = Math.min(exit, hit.distanceTo(ray.origin))
      }
      if (!Number.isFinite(exit)) throw new Error('Open hair silhouette')
      minimum = Math.min(minimum, exit - vertex.distanceTo(ray.origin))
    }
  }
  expect(minimum).toBeGreaterThan(0)
})

it.each([false, true])(
  'keeps feet inside their seat and clear of the step, compact=%s',
  (compact) => {
    const { mesh, seats } = stand(compact)
    const legs = mesh(compact ? 'fabric-lap' : 'fabric-leg')
    const points = legs.geometry.getAttribute('position')
    const centres = seats.map(origin)
    const depths: number[] = []
    let halfWidth = 0
    for (let i = 0; i < legs.count; i++) {
      const foot = matrix(legs, i)
      const base = origin(foot)
      const seat = centres.findIndex((p) => p.distanceToSquared(base) < 0.15 ** 2)
      const local = seats[seat].clone().invert().multiply(foot)
      let toe = 0,
        sole = Infinity
      for (let j = 0; j < points.count; j++) {
        const p = new Vector3().fromBufferAttribute(points, j).applyMatrix4(local)
        toe = Math.max(toe, p.z)
        halfWidth = Math.max(halfWidth, Math.abs(p.x))
        sole = Math.min(sole, p.y)
      }
      expect(Math.abs(sole)).toBeLessThan(0.004)
      depths.push(toe)
    }
    expect(halfWidth).toBeLessThan(0.55 / 2)
    expect(Math.max(...depths)).toBeLessThan(0.88 * 0.61)
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(compact ? 0.02 : 0.08)
  },
)

it('varies hand height, respects reach and mates the front-row palms in their own plane', () => {
  const { mesh, arms } = stand(false)
  const limbs = mesh('fabric-limb'),
    hands = mesh('fabric-oval'),
    legs = mesh('fabric-leg')
  const wrist = (i: number) => new Vector3(0, 0.5, 0).applyMatrix4(matrix(limbs, i))
  const heights: number[] = []
  // Each detailed figure has a neck and two upper/lower arm pairs.
  for (let i = 0; i < legs.count / 2; i++) {
    const floor = origin(matrix(legs, i * 2)).y
    for (const arm of [i * 5 + 2, i * 5 + 4]) {
      const reach = new Vector3().setFromMatrixScale(matrix(limbs, arm)).y
      expect(reach).toBeGreaterThan(0.225)
      expect(reach).toBeLessThan(0.335)
      heights.push(wrist(arm).y - floor)
    }
  }
  expect(Math.min(...heights)).toBeGreaterThan(0.565)
  expect(heights.filter((y) => y < 0.63).length).toBeGreaterThan(100)
  expect(heights.filter((y) => y > 0.9).length).toBeGreaterThan(10)
  const position = hands.geometry.getAttribute('position')
  for (let i = 0; i < arms.length; i += 2) {
    const a = arms[i],
      b = arms[i + 1]
    const axis = wrist(b.forearm).sub(wrist(a.forearm)).normalize()
    const support = (hand: number, sign: number) => {
      const m = matrix(hands, hand)
      let furthest = -Infinity
      for (let j = 0; j < position.count; j++) {
        const p = new Vector3().fromBufferAttribute(position, j).applyMatrix4(m)
        furthest = Math.max(furthest, sign * axis.dot(p))
      }
      return furthest
    }
    expect(Math.abs(support(a.palm!, 1) + support(b.palm!, -1))).toBeLessThan(0.000005)
  }
})

it.each([false, true])(
  'follows lob height on seek without moving the neck, compact=%s',
  (compact) => {
    const { root, mesh, gaze, scalps, locks } = stand(compact)
    const follow = bindAudience(root, locks, scalps, gaze)
    const heads = mesh(compact ? 'gallery-heads' : 'crowd-heads')
    const seek = (y: number) =>
      follow({
        tick: 211,
        phase: 'rally',
        ball: { position: { x: 0, y, z: 0 } },
      } as Snapshot)
    const neck = (m: Matrix4) => origin(m).add(new Vector3(0, -0.087, 0))
    const rest = gaze.map((i) => matrix(heads, i))
    seek(0.76)
    const low = gaze.map((i) => matrix(heads, i))
    seek(2.2)
    const high = heads.instanceMatrix.array.slice()
    const version = heads.instanceMatrix.version
    seek(2.2)
    expect(heads.instanceMatrix.version).toBe(version)
    for (const [j, i] of gaze.entries()) {
      const pose = matrix(heads, i)
      const bind = rest[j]
      const pivot = neck(bind)
      const local = pivot.clone().applyMatrix4(bind.invert())
      const sight = (m: Matrix4) => new Vector3(0, 0, 1).transformDirection(m).y
      expect(sight(pose)).toBeGreaterThan(sight(low[j]))
      expect(local.applyMatrix4(pose).distanceTo(pivot)).toBeLessThan(0.00001)
    }
    seek(0.76)
    seek(2.2)
    expect(heads.instanceMatrix.array).toEqual(high)
  },
)

it.each([false, true])(
  'keeps spectators inside the seat pitch at rest, tracking and applauding, compact=%s',
  (compact) => {
    const { root, mesh, seats, arms, gallery, locks, scalps, gaze } = stand(compact)
    const participants = compact ? gallery : arms
    const clap = bindApplause(root, participants, compact)!
    const sleeves = mesh(compact ? 'fabric-forearm' : 'fabric-limb')
    const tops = mesh(compact ? 'wardrobe-jacket' : 'wardrobe-shirt')
    const centres = seats.map(origin)
    const local = Array.from({ length: tops.count }, (_, i) => {
      const hem = new Vector3(0, -0.5, 0).applyMatrix4(matrix(tops, i))
      hem.y -= 0.44
      const seat = centres.findIndex((p) => p.distanceToSquared(hem) < 0.08 ** 2)
      return seats[seat].clone().invert()
    })
    let widest = 0
    const pose = new Matrix4(),
      v = new Vector3()
    function inspect(batch: InstancedMesh, index: number, person: number) {
      const p = batch.geometry.getAttribute('position')
      batch.getMatrixAt(index, pose)
      pose.premultiply(local[person])
      for (let j = 0; j < p.count; j++) {
        v.fromBufferAttribute(p, j).applyMatrix4(pose)
        widest = Math.max(widest, Math.abs(v.x))
      }
    }
    for (let i = 0; i < tops.count; i++) inspect(tops, i, i)
    const stride = compact ? 2 : 5
    for (let i = 0; i < sleeves.count; i++) inspect(sleeves, i, Math.floor(i / stride))
    const palms = mesh('fabric-oval')
    if (!compact) {
      // The same batch carries long hair and beards. The remaining
      // instances are the two hands of each spectator in seat order.
      const attached = new Set(locks.values())
      let hands = 0
      for (let i = 0; i < palms.count; i++) {
        if (!attached.has(i)) inspect(palms, i, Math.floor(hands++ / 2))
      }
      expect(hands).toBe(2 * tops.count)
    }
    const track = bindAudience(root, locks, scalps, gaze)
    const head = mesh(compact ? 'gallery-heads' : 'crowd-heads')
    const hair = mesh('fabric-hair')
    // Cycle through the tracking limits as the different idle phases advance.
    for (let step = 0; step < 180; step++) {
      const position = { x: step & 1 ? 2 : -2, y: step & 2 ? 0 : 4, z: step & 4 ? 2 : -2 }
      track({ tick: step * 10, phase: 'rally', ball: { position } } as Snapshot)
      for (const actor of gaze) {
        inspect(head, actor, actor)
        inspect(hair, scalps[actor], actor)
        const extra = locks.get(actor)
        if (extra !== undefined) inspect(palms, extra, actor)
      }
    }
    clap.event({ kind: 'point', tick: 123 } as StudioEvent)
    for (let tick = 130; tick <= 1010; tick += 10) {
      clap.frame({ phase: 'point', tick } as Snapshot)
      for (const { actor, forearm, palm } of participants) {
        inspect(sleeves, forearm, actor)
        if (palm !== undefined) inspect(palms, palm, actor)
      }
    }
    expect(widest).toBeLessThan(0.55 / 2)
  },
)
