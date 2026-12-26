import { Quaternion, Vector3 } from 'three'
import { elbowCrossings } from './flexion'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'

const deepFolds = [
  // Deep balance-arm folds on the revised service sequence.
  [
    280,
    [0.958049693, 0.094083316, -0.151877525, -0.224103397],
    [0.054975623, -0.350963158, 0.047375172],
  ],
  [
    344,
    [0.975225296, 0.077041575, 0.007626931, -0.20722463],
    [0.054799286, -0.350926987, 0.047926189],
  ],
  [
    624,
    [0.904816934, 0.099518804, 0.333317067, -0.245564773],
    [0.054762733, -0.350557131, 0.049591963],
  ],
  [
    628,
    [0.942867483, 0.102985722, 0.219004784, -0.228979813],
    [0.054771633, -0.350639948, 0.04928134],
  ],
] as const

// Worst measured elbow diameters in the first 720 ticks of the seed-zero
// service, sampled every fourth tick. Preserve these transforms as stress
// cases even as the match engine revises the course of the rally.
const poses = [
  [0, 'left', 440, [-0.830328165, 0.065906416, -0.171466852, 0.526127933]],
  [0, 'right', 44, [-0.372412671, 0.181968671, 0.712685241, 0.565929282]],
  [1, 'left', 304, [-0.710022571, 0.020618967, -0.47766342, 0.516991745]],
  [1, 'right', 264, [-0.64614138, 0.029194833, 0.237028925, 0.724890521]],
] as const

it('preserves at least four fifths of the folded elbow diameter through service and recovery', () => {
  for (const detail of ['match', 'compact'] as const) {
    const models = [createAthlete(0, detail), createAthlete(1, detail)]
    const a = new Vector3(),
      b = new Vector3()
    let smallest = Infinity
    for (const [side, arm, tick, pose] of poses) {
      const player = models[side]
      const mesh = player.meshes.skin
      const p = mesh.geometry.attributes.position
      const joint = player.bones[`${arm}LowerArm`]
      joint.quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      let min = Infinity
      for (const height of [1.116, 1.137, 1.161]) {
        const row: number[] = []
        for (let i = 0; i < p.count; i++)
          if (
            Math.abs(p.getY(i) - height) < 0.00001 &&
            p.getX(i) * (arm === 'left' ? 1 : -1) > 0.14 &&
            p.getZ(i) < 0.07
          )
            row.push(i)
        expect(row.length).toBe(detail === 'match' ? 24 : 16)
        const n = row.length / 2
        for (let j = 0; j < n; j++) {
          const i = row[j],
            opposite = row[j + n]
          const rest = a
            .fromBufferAttribute(p, i)
            .distanceTo(b.fromBufferAttribute(p, opposite))
          const posed = mesh
            .getVertexPosition(i, a)
            .distanceTo(mesh.getVertexPosition(opposite, b))
          min = Math.min(min, posed / rest)
        }
      }
      console.info('elbow', detail, side, arm, tick, min)
      smallest = Math.min(smallest, min)
    }
    for (const player of models) player.dispose()
    expect.soft(smallest).toBeGreaterThan(0.8)
  }
})

it.each([
  [1.08, 1.204, 0.135],
  [1.04, 1.251, 0.225],
])('rounds the stretched outer arm starting at %s m', (startY, endY, span) => {
  for (const detail of ['match', 'compact'] as const) {
    const models = [createAthlete(0, detail), createAthlete(1, detail)]
    const count = detail === 'match' ? 24 : 16
    let maximum = 0
    const recovery = deepFolds.map(([tick, q]) => [0, 'left', tick, q] as const)
    for (const [side, arm, tick, pose] of [...poses, ...recovery]) {
      const player = models[side]
      const mesh = player.meshes.skin
      const p = mesh.geometry.attributes.position
      player.bones[`${arm}LowerArm`].quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      const start = Array.from({ length: p.count }, (_, i) => i).find(
        (i) =>
          Math.abs(p.getY(i) - startY) < 0.00001 &&
          p.getX(i) * (arm === 'left' ? 1 : -1) > 0.14,
      )!
      const radii: number[] = []
      let stretched = 0
      for (let j = 0; j < count; j++) {
        const points: Vector3[] = []
        let distance = 0
        for (let i = start + j; p.getY(i) < endY; i += count) {
          const point = mesh.getVertexPosition(i, new Vector3())
          if (points.length) distance += point.distanceTo(points.at(-1)!)
          points.push(point)
        }
        if (distance < span) continue
        stretched++
        for (let k = 1; k < points.length - 1; k++) {
          const prev = points[k].clone().sub(points[k - 1])
          const next = points[k + 1].clone().sub(points[k])
          radii[k - 1] = Math.max(
            radii[k - 1] ?? 0,
            (prev.angleTo(next) * 180) / Math.PI,
          )
        }
      }
      console.info(
        'turns',
        detail,
        tick,
        stretched,
        radii.map((v) => v.toFixed(2)).join(','),
      )
      expect(stretched).toBeGreaterThan(3)
      maximum = Math.max(maximum, ...radii)
    }
    for (const player of models) player.dispose()
    expect.soft(maximum).toBeLessThan(32)
  }
})

// Count finite edge crossings of non-adjacent skin triangles, after
// deformation. A normal or lighting change cannot hide an intersection.
it('keeps the inner flexor crease free of skin crossings', () => {
  const player = createAthlete(1, 'compact')
  for (const detail of ['compact', 'match'] as const) {
    player.setDetail(detail)
    const mesh = player.meshes.skin
    for (const [, arm, tick, pose] of poses) {
      player.bones[`${arm}LowerArm`].quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      const intersections = elbowCrossings(mesh, arm)()
      expect.soft(intersections).toBe(0)
    }
  }
  player.dispose()
})

it('maintains separation with rapid forearm roll on the balance arm', () => {
  // Retain earlier centre and wide traces alongside the updated opening
  // and wide poses on either side of a half-turn in the lower-arm frame.
  const frames = [
    ...deepFolds,
    [
      564,
      [0.984758588, -0.102158273, -0.122458554, -0.069412628],
      [0.052136069, -0.351536697, 0.047049329],
    ],
    [
      604,
      [0.929236038, -0.342906958, 0.132730002, 0.036303585],
      [0.051612664, -0.351606978, 0.046776472],
    ],
    [
      416,
      [0.914616936, -0.222091734, -0.336965309, -0.024606975],
      [0.052032314, -0.351635163, 0.045859143],
    ],
    [
      496,
      [-0.523608235, 0.530425294, 0.66375531, 0.062548486],
      [0.049711758, -0.351578695, 0.047153042],
    ],
    [
      512,
      [0.882322498, -0.206508273, 0.355847337, -0.228547621],
      [0.054608447, -0.350928768, 0.048196474],
    ],
    [
      412,
      [0.964792554, -0.212104873, -0.043225669, -0.149393416],
      [0.052072486, -0.351568328, 0.0468027],
    ],
    [
      416,
      [0.942953963, -0.266408711, -0.151878538, -0.129603751],
      [0.052200349, -0.351537808, 0.046981024],
    ],
  ] as const
  const player = createAthlete(0)
  const { leftLowerArm: joint, leftHand: hand } = player.bones
  hand.position.set(0.050562864, -0.335311623, 0.045240457)
  for (const detail of ['match', 'compact'] as const) {
    player.setDetail(detail)
    const crossings = elbowCrossings(player.meshes.skin, 'left')
    for (const [tick, q, wrist] of frames) {
      joint.quaternion.fromArray(q).normalize()
      joint.getObjectByName('leftWrist')!.position.fromArray(wrist)
      player.root.updateMatrixWorld(true)
      expect(crossings(), 'tick ' + tick).toBe(0)
    }
  }
  player.dispose()
})

it('keeps the folded crease stationary when rolling about a fixed forearm', () => {
  for (const level of ['match', 'compact'] as const) {
    const player = createAthlete(0, level)
    const { leftLowerArm: elbow, leftHand: hand } = player.bones
    const swing = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -2.22)
    const axis = hand.position.clone().normalize()
    const mesh = player.meshes.skin,
      p = mesh.geometry.attributes.position
    const ring: number[] = []
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - 1.137) < 1e-5 && p.getX(i) > 0.14) ring.push(i)
    }
    expect(ring.length).toBe(level === 'match' ? 24 : 16)
    const rest = ring.map(() => new Vector3())
    const point = new Vector3()
    let drift = 0
    for (let n = 0; n <= 24; n++) {
      elbow.quaternion
        .setFromAxisAngle(axis, (n * Math.PI) / 12)
        .premultiply(swing)
      player.root.updateMatrixWorld(true)
      ring.forEach((id, i) => {
        mesh.getVertexPosition(id, point)
        if (!n) rest[i].copy(point)
        drift = Math.max(drift, point.distanceTo(rest[i]))
      })
    }
    console.info(level, 'crease drift', drift)
    expect.soft(drift).toBeLessThan(0.0001)
    player.dispose()
  }
})

it('brings soft tissue into a deep fold without snapping between adjacent poses', () => {
  const player = createAthlete(0)
  const { leftLowerArm: elbow, leftHand: hand } = player.bones
  const target = elbow.position.clone().normalize()
  const axis = new Vector3(0, 0, 1).cross(target).normalize()
  const rest = hand.position.clone().normalize()
  const support = player.root.getObjectByName('leftElbowUpper')!
  let last = 0,
    peak = 0
  // Sweep a degree at a time through the opening angles around the
  // tight recovery poses. Measure local skin support travel, in metres.
  for (let angle = 120; angle <= 161; angle++) {
    const direction = target
      .clone()
      .applyAxisAngle(axis, (angle * Math.PI) / 180)
    elbow.quaternion.setFromUnitVectors(rest, direction)
    player.root.updateMatrixWorld(true)
    const correction = support.position.distanceTo(elbow.position)
    if (angle > 120) peak = Math.max(peak, Math.abs(correction - last))
    last = correction
  }
  console.info('flexor step', peak)
  expect(peak).toBeLessThan(0.0015)
  player.dispose()
})
