import { Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'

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
