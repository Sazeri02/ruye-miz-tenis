import { Triangle, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete, type Athlete } from '../../src/characters'

// Distances in millimetres in the same frame as the live paddle grip.
// The handle is a tapered 12-sided section squashed along its Z axis.
function clearance({ x, y, z }: Vector3) {
  if (y < -56 || y > 64) return Infinity
  const r = 18 - (5 * (y + 56)) / 120
  let plane = -Infinity
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) * Math.PI) / 6
    plane = Math.max(plane, x * Math.sin(a) + (z / 0.73) * Math.cos(a))
  }
  return plane - r * Math.cos(Math.PI / 12)
}

function patches({ meshes: { skin }, bones, skeleton }: Athlete) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const ids = skin.geometry.index!.array
  const hand = skeleton.bones.indexOf(bones.rightHand)
  const vertices = new Map<number, Vector3>()
  const parent = new Map<number, number>()
  const root = (i: number) => {
    while (parent.get(i) !== i) i = parent.get(i)!
    return i
  }
  const origin = new Vector3(-0.305, 0.887, 0.02)
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== hand || skinWeight.getX(i) !== 1) continue
    parent.set(i, i)
    vertices.set(
      i,
      new Vector3()
        .fromBufferAttribute(position, i)
        .sub(origin)
        .multiplyScalar(1000),
    )
  }
  for (let i = 0; i < ids.length; i += 3) {
    if (
      !vertices.has(ids[i]) ||
      !vertices.has(ids[i + 1]) ||
      !vertices.has(ids[i + 2])
    )
      continue
    parent.set(root(ids[i + 1]), root(ids[i]))
    parent.set(root(ids[i + 2]), root(ids[i]))
  }
  const groups = new Map<number, Vector3[]>()
  for (const [id, p] of vertices) {
    const r = root(id)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r)!.push(p)
  }
  return [...groups.values()].sort((a, b) => b.length - a.length)
}
it('shapes a continuous grip palm around the tapered handle', () => {
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(0, detail)
    const [palm, ...others] = patches(player)
    const inside = palm.map(clearance)
    const lowest = Math.min(...inside)
    const near = inside.filter((x) => x < 1).length
    console.info(
      'grip',
      detail,
      palm.length,
      others.map((x) => x.length),
      { lowest, near },
    )
    expect.soft(lowest).toBeGreaterThan(-0.35)
    expect.soft(near).toBeGreaterThan(5)
    // Palm skin on the wrist side of the knuckles should not be
    // split into two disconnected pads.
    const pads = [palm, ...others].filter((g) => g.every((p) => p.x < -2))
    expect.soft(pads).toHaveLength(1)
    player.dispose()
  }
})

it('wraps three graduated fingers around the handle without burying fingertips', () => {
  const player = createAthlete(0)
  const digits = patches(player)
    .filter(
      (g) => g.some((p) => p.x > 18 && p.y < 32) && g.some((p) => p.x < 0),
    )
    .sort((a, b) => b[0].y - a[0].y)
  expect(digits).toHaveLength(3)
  let previous = Infinity
  for (const g of digits) {
    const minimum = Math.min(...g.map(clearance))
    const tip = g.filter((p) => p.x > 15)
    const spread =
      Math.max(...tip.map((p) => p.y)) - Math.min(...tip.map((p) => p.y))
    console.info('digit', g.length, minimum, spread)
    expect.soft(minimum).toBeGreaterThan(-0.5)
    expect.soft(minimum).toBeLessThan(0.9)
    expect.soft(spread).toBeLessThan(previous - 0.6)
    previous = spread
  }
  player.dispose()
})

it('fits three curved nail plates within a millimetre of the finger skin', () => {
  const player = createAthlete(1)
  const parts = patches(player)
  const nails = parts.filter((g) => g.every((v) => v.x > 0 && v.y < 30))
  expect(nails).toHaveLength(3)
  const skin = player.meshes.skin.geometry
  const p = skin.attributes.position
  const ids = skin.index!.array
  const local = (i: number) =>
    new Vector3()
      .fromBufferAttribute(p, i)
      .sub(new Vector3(-0.305, 0.887, 0.02))
      .multiplyScalar(1000)
  const triangles: Triangle[] = []
  for (let i = 0; i < ids.length; i += 3) {
    if (
      skin.attributes.skinIndex.getX(ids[i]) !==
      player.skeleton.bones.indexOf(player.bones.rightHand)
    )
      continue
    const a = local(ids[i])
    if (a.x < 5 || a.x > 38 || Math.abs(a.y) > 38 || Math.abs(a.z) > 34)
      continue
    const tri = new Triangle(a, local(ids[i + 1]), local(ids[i + 2]))
    if (nails.some((n) => n.some((v) => v.distanceToSquared(a) < 1e-8)))
      continue
    triangles.push(tri)
  }
  let min = Infinity,
    max = 0
  const target = new Vector3()
  for (const v of nails.flat()) {
    let nearest = Infinity
    for (const t of triangles)
      nearest = Math.min(
        nearest,
        v.distanceTo(t.closestPointToPoint(v, target)),
      )
    min = Math.min(min, nearest)
    max = Math.max(max, nearest)
  }
  console.info('nails', nails.flat().length, min, max)
  expect(min).toBeGreaterThan(0.05)
  expect(max).toBeLessThan(1)
  player.dispose()
})

it('rests the thumb and index pads on opposite sides of the blade', () => {
  const player = createAthlete(0)
  const parts = patches(player)
  for (const sign of [-1, 1]) {
    const digit = parts.find(
      (g) =>
        g.some((v) => v.y > 54 && sign * v.z > 8) && g.some((v) => v.x < -12),
    )!
    expect(digit).toBeDefined()
    const face = digit.filter(
      (v) => (v.x / 74.8) ** 2 + ((v.y - 130) / 78.8) ** 2 <= 1,
    )
    const gap = Math.min(...face.map((v) => sign * v.z - 6))
    const contact = Math.min(...digit.map(clearance))
    console.info('rubber', sign, face.length, gap, contact)
    expect.soft(face.length).toBeGreaterThan(5)
    expect.soft(gap).toBeGreaterThan(-0.2)
    expect.soft(gap).toBeLessThan(1)
    expect.soft(contact).toBeGreaterThan(-0.5)
  }
  player.dispose()
})

it('keeps the grip surface from sinking into the handle between vertices', () => {
  const player = createAthlete(0)
  const hand = player.skeleton.bones.indexOf(player.bones.rightHand)
  const g = player.meshes.skin.geometry
  const idx = g.index!.array
  const { skinIndex, position } = g.attributes
  const origin = new Vector3(-0.305, 0.887, 0.02)
  const local = (i: number) =>
    new Vector3()
      .fromBufferAttribute(position, i)
      .sub(origin)
      .multiplyScalar(1000)
  let sampled = 0,
    worst = Infinity
  const where = new Vector3(),
    point = new Vector3()
  for (let i = 0; i < idx.length; i += 3) {
    if (skinIndex.getX(idx[i]) !== hand) continue
    const a = local(idx[i]),
      b = local(idx[i + 1]),
      c = local(idx[i + 2])
    for (let u = 0; u <= 6; u++)
      for (let v = 0; v <= 6 - u; v++) {
        point
          .copy(a)
          .multiplyScalar(u / 6)
          .addScaledVector(b, v / 6)
          .addScaledVector(c, (6 - u - v) / 6)
        const d = clearance(point)
        if (d < worst) {
          worst = d
          where.copy(point)
        }
        sampled++
      }
  }
  console.info('penetration', sampled, worst, where.toArray())
  expect(sampled).toBeGreaterThan(30000)
  expect(worst).toBeGreaterThan(-0.75)
  player.dispose()
})
