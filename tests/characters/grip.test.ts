import { Triangle, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete, type Athlete } from '../../src/characters'
import { wristFlexion } from '../../src/characters/retarget'
import { cutsPaddle, wristClearance } from './paddle-clearance'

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
    // A lone tangent vertex can leave a fingertip hovering on the far
    // side. Require contact on the front, edge and back of the shaft.
    const near = g.filter((p) => Math.abs(clearance(p)) < 0.9)
    expect.soft(near.filter((p) => p.z > 8).length).toBeGreaterThan(2)
    expect.soft(near.some((p) => p.x > 14 && Math.abs(p.z) < 3)).toBe(true)
    expect.soft(near.filter((p) => p.z < -6).length).toBeGreaterThan(1)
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

it.each(['match', 'compact'] as const)(
  'seats a broad %s pad on each rubber face',
  (detail) => {
    const player = createAthlete(1, detail)
    const hand = player.skeleton.bones.indexOf(player.bones.rightHand)
    const geometry = player.meshes.skin.geometry
    const { position, skinIndex, normal } = geometry.attributes
    const ids = geometry.index!.array
    const origin = new Vector3(-0.305, 0.887, 0.02)
    const points = new Map<number, Vector3>()
    const pads = new Map<number, Vector3>()
    const n = new Vector3()
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== hand) continue
      expect(n.fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 5)
      const p = new Vector3()
        .fromBufferAttribute(position, i)
        .sub(origin)
        .multiplyScalar(1000)
      points.set(i, p)
      // Inscribe the test ellipse inside the actual 48-sided rubber.
      if ((p.x / 74.8) ** 2 + ((p.y - 130) / 78.8) ** 2 > 0.995) continue
      expect(Math.abs(p.z)).toBeGreaterThanOrEqual(6)
      if (Math.abs(p.z) < 6.35) pads.set(i, p)
    }
    // Only count complete triangles in the 0.35 mm band. Project onto
    // the face so extra folds or tessellation cannot inflate the result.
    const area = [0, 0]
    let triangles = 0,
      cuts = 0
    for (let i = 0; i < ids.length; i += 3) {
      const face = [
        points.get(ids[i]),
        points.get(ids[i + 1]),
        points.get(ids[i + 2]),
      ]
      if (face.every((p) => p !== undefined)) {
        triangles++
        if (cutsPaddle(face)) cuts++
      }
      const a = pads.get(ids[i]),
        b = pads.get(ids[i + 1]),
        c = pads.get(ids[i + 2])
      if (!a || !b || !c) continue
      expect(Math.sign(b.z)).toBe(Math.sign(a.z))
      expect(Math.sign(c.z)).toBe(Math.sign(a.z))
      area[Number(a.z > 0)] +=
        Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
    }
    console.info(detail, 'projected pad area in mm²', area, { triangles, cuts })
    expect(triangles).toBeGreaterThan(1200)
    expect(cuts).toBe(0)
    expect(Math.min(...area)).toBeGreaterThan(45)
    player.dispose()
  },
)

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

// Release poses sampled at 240 Hz. Preserve the local forearm and hand
// rotations independently of any later changes to the serve trajectories.
const returns = [
  [
    'centre 436',
    [-0.7371352, -0.043655, -0.2260859, 0.6353039],
    [0.3615025, -0.0648511, 0.38722, 0.8456778],
  ],
  [
    'centre 659',
    [0.1977688, -0.0716807, 0.1591723, 0.9645795],
    [0.0143761, -0.0060606, -0.1388264, 0.9901938],
  ],
  [
    'wide 564',
    [0.2663389, -0.197487, 0.0703868, 0.9408019],
    [-0.2108185, -0.0806069, -0.6545823, 0.7215124],
  ],
  [
    'deep 720',
    [-0.6471267, -0.0967579, -0.1937479, 0.7309765],
    [0.2037694, 0.0265019, 0.4215749, 0.8832046],
  ],
] as const

it.each(['match', 'compact'] as const)(
  'clears the handle and rubber between %s wrist and cuff rings',
  (detail) => {
    const player = createAthlete(0, detail)
    const { rightHand: hand, rightLowerArm: elbow } = player.bones
    const clearanceFailure = wristClearance(player)
    const flex = wristFlexion(player.bones)
    hand.position.set(-0.05056286, -0.33531162, 0.04524046)
    for (const [pose, lower, grip] of returns) {
      elbow.quaternion.fromArray(lower).normalize()
      hand.quaternion.fromArray(grip).normalize()
      flex()
      player.root.updateMatrixWorld(true)
      expect(clearanceFailure(), pose).toBeUndefined()
    }
    // Keep the grip bone aligned and deliberately drive the wrist into
    // the shaft. A joint-only check would still pass in this pose.
    elbow.getObjectByName('rightWrist')!.position.copy(hand.position)
    player.root.updateMatrixWorld(true)
    expect(clearanceFailure()).toContain('handle')
    player.dispose()
  },
)
