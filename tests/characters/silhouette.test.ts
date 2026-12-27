import { Quaternion, Triangle, Vector3, type SkinnedMesh } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'
import { fingerMotion } from '../../src/characters/rig'
import { surfaceCrossings } from './flexion'

// Largest change of direction between consecutive edges along a loft.
// Measure the posed triangles, including the compressed side of a bend.
function peakTurn(mesh: SkinnedMesh, rows: number[][]) {
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  let peak = 0
  for (let i = 1; i < rows.length - 1; i++) {
    for (let col = 0; col < rows[i].length; col++) {
      mesh.getVertexPosition(rows[i - 1][col], a)
      mesh.getVertexPosition(rows[i][col], b)
      mesh.getVertexPosition(rows[i + 1][col], c)
      c.sub(b)
      peak = Math.max(peak, b.sub(a).angleTo(c))
    }
  }
  return (peak * 180) / Math.PI
}

for (const detail of ['match', 'compact'] as const) {
  const n = detail === 'match' ? 24 : 16

  it(`tapers the ${detail} rib cage into the waist above a relaxed hem`, () => {
    const player = createAthlete(1, detail)
    const p = player.meshes.jersey.geometry.attributes.position
    const breadth = (row: number) => {
      const start = row * (n + 1)
      return p.getX(start + n / 4) - p.getX(start + (3 * n) / 4)
    }
    // A broad upper chest, lower ribs wider than the hem, and a
    // shallow waist. These are design proportions in the bind pose.
    const hem = breadth(1),
      waist = breadth(7),
      ribs = breadth(10),
      chest = breadth(12)
    expect(chest).toBeGreaterThan(ribs)
    expect(ribs).toBeGreaterThan(hem)
    expect(hem).toBeGreaterThan(waist)
    expect(waist / chest).toBeGreaterThan(0.78)
    expect(waist / chest).toBeLessThan(0.86)
    player.dispose()
  })

  it(`keeps the ${detail} shoulder cap rounded during the cross-body swing`, () => {
    const player = createAthlete(0, detail)
    const arm = player.bones.rightUpperArm
    // Opening tick 408 at 60 Hz and wide tick 499 at 240 Hz, relative to the chest.
    arm.position.x = -0.192
    const sleeve = (27 + 14) * (n + 1) + n
    const rows = [8, 9, 10, 11].map((row) =>
      Array.from(
        { length: n / 2 + 1 },
        (_, i) => sleeve + row * (n + 1) + n / 2 + i,
      ),
    )
    for (const q of [
      [-0.75483465, 0.18717544, 0.05177011, 0.62650607],
      [0.66985349, 0.09522833, -0.65816909, -0.33021405],
    ]) {
      arm.quaternion.fromArray(q).normalize()
      player.root.updateMatrixWorld(true)
      expect(peakTurn(player.meshes.jersey, rows)).toBeLessThan(65)
    }
    player.dispose()
  })

  it(`retains ${detail} knee depth without folding the calf into the thigh`, () => {
    const player = createAthlete(0, detail)
    const skin = player.meshes.skin
    const { position, skinIndex } = skin.geometry.attributes
    for (const side of ['left', 'right'] as const) {
      const shin = player.bones[`${side}LowerLeg`]
      const id = player.skeleton.bones.indexOf(shin)
      const sections = new Map<number, number[]>()
      for (let i = 0; i < position.count; i++) {
        const y = Math.round(position.getY(i) * 1000)
        if (skinIndex.getX(i) !== id || y < 373 || y > 691) continue
        if (!sections.has(y)) sections.set(y, [])
        sections.get(y)!.push(i)
      }
      const rows = [...sections.values()]
      expect(rows.length).toBeGreaterThan(6)
      for (const row of rows) expect(row).toHaveLength(n)
      const knee = sections.get(516)!
      const crossings = surfaceCrossings(
        skin,
        rows.flat(),
        2 * n * (rows.length - 1),
      )
      // Deep pickup at centre tick 637 at 240 Hz. Mirror the measured left shin
      // rotation and sweep both knees from neutral into that pose.
      const s = side === 'left' ? 1 : -1
      const target = new Quaternion(
        0.64686834,
        -0.01348717 * s,
        -0.14892006 * s,
        0.74779828,
      ).normalize()
      for (let step = 0; step <= 12; step++) {
        shin.quaternion.identity().slerp(target, step / 12)
        player.root.updateMatrixWorld(true)
        const front = skin.getVertexPosition(knee[0], new Vector3())
        const back = skin.getVertexPosition(knee[n / 2], new Vector3())
        expect(front.distanceTo(back)).toBeGreaterThan(0.09)
        expect(peakTurn(skin, rows)).toBeLessThan(55)
        expect(crossings()).toBe(0)
      }
    }
    player.dispose()
  })

  it(`joins the ${detail} free fingers and thumb into one closed skin through curl`, () => {
    const player = createAthlete(0, detail)
    const { skin } = player.meshes
    const hand = player.bones.leftHand
    const move = fingerMotion(hand)
    const { skinIndex } = skin.geometry.attributes
    const idx = skin.geometry.index!.array
    const bones = new Set(
      player.skeleton.bones.flatMap((bone, i) =>
        hand.getObjectById(bone.id) ? [i] : [],
      ),
    )
    const points = new Map<number, Vector3>()
    for (let i = 0; i < skinIndex.count; i++) {
      if (bones.has(skinIndex.getX(i))) points.set(i, new Vector3())
    }
    const faces: Triangle[] = []
    const edges = new Map<number, number>()
    const pairs: [number, number][] = []
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2]
      if (!points.has(a) || !points.has(b) || !points.has(c)) continue
      const face = faces.length
      faces.push(new Triangle(points.get(a)!, points.get(b)!, points.get(c)!))
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = u * skinIndex.count + v
        if (edges.has(key)) throw Error('Repeated directed hand edge')
        edges.set(key, face)
        const other = edges.get(v * skinIndex.count + u)
        if (other !== undefined) pairs.push([face, other])
      }
    }
    // Every edge must have two opposite windings. A closed hand with
    // no holes has Euler characteristic 2, including the finger webs.
    expect(pairs.length * 2).toBe(edges.size)
    expect(points.size - pairs.length + faces.length).toBe(2)
    const crossings = surfaceCrossings(skin, points.keys(), faces.length)
    const normals = faces.map(() => new Vector3())
    for (let step = 0; step <= 10; step++) {
      hand.rotation.z = (-Math.PI * step) / 20
      player.root.updateMatrixWorld(true)
      move()
      player.root.updateMatrixWorld(true)
      expect(crossings()).toBe(0)
      for (const [i, p] of points) skin.getVertexPosition(i, p)
      faces.forEach((face, i) => face.getNormal(normals[i]))
      let worst = 0
      for (const [a, b] of pairs)
        worst = Math.max(worst, normals[a].angleTo(normals[b]))
      expect((worst * 180) / Math.PI).toBeLessThan(145)
    }
    player.dispose()
  })
}
