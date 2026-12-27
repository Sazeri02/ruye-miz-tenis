import { Box3, Mesh, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import {
  createAthlete,
  createModule,
  type CharacterModule,
} from '../../src/characters'
import { fixture } from '../animation/fixture'

it('places tread under both lighting samples and lifts the arch at either detail', () => {
  const player = createAthlete(0)
  const { shoes } = player.meshes
  const ray = new Raycaster(new Vector3(), new Vector3(0, 1, 0), 0, 0.04)
  try {
    for (const level of ['match', 'compact', 'match'] as const) {
      player.setDetail(level)
      const bind = new Mesh(shoes.geometry, shoes.material)
      const { position, shoeFinish } = shoes.geometry.attributes
      expect(shoeFinish.count).toBe(position.count)
      expect(shoeFinish.normalized).toBe(true)
      const finish = new Set<number>()
      const left = new Box3()
      const point = new Vector3()
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i)
        if (point.y >= 0.05 || point.x < 0) continue
        finish.add(shoeFinish.getX(i))
        left.expandByPoint(point)
      }
      expect(finish.size).toBeGreaterThanOrEqual(4)
      // Keep the outsole inside the animation rig's heel/toe clearance envelope.
      expect(left.min.z).toBeGreaterThanOrEqual(-0.085)
      expect(left.max.z).toBeLessThanOrEqual(0.2)
      const size = left.getSize(point)
      expect(size.z).toBeCloseTo(0.272, 2)
      expect(size.x).toBeCloseTo(0.112, 2)
      for (const sign of [-1, 1]) {
        const y = (z: number) => {
          ray.ray.origin.set(0.143 * sign, -0.01, z)
          const [hit] = ray.intersectObject(bind, false)
          if (!hit) throw Error('Missing outward facing sole at ' + z)
          return hit.point.y
        }
        // Heel and ball are the lighting rig's +/-105 mm offsets about 58 mm.
        expect.soft(Math.abs(y(-0.047))).toBeLessThan(1e-6)
        expect.soft(Math.abs(y(0.163))).toBeLessThan(1e-6)
        expect(y(0.054)).toBeGreaterThan(0.004)
        expect(y(0.18)).toBeGreaterThan(0.003)
        // Count flex grooves from the actual surface between the contact pads.
        const tread = Array.from({ length: 61 }, (_, i) => y(0.104 + i / 1000))
        let gaps = 0
        for (let i = 1; i < tread.length; i++)
          if (tread[i - 1] <= 0.002 && tread[i] > 0.002) gaps++
        expect(gaps).toBeGreaterThanOrEqual(2)
      }
    }
  } finally {
    player.dispose()
  }
})

it('keeps skinned soles level when planted and clear in a diagonal shuffle', () => {
  let players!: CharacterModule
  const { scene, state, animation, frame } = fixture(
    (ctx) => (players = createModule(ctx)),
  )
  // Exercise both live geometry buffers in the same pose sequence.
  players.athletes[1].setDetail('compact')
  const feet = players.athletes.flatMap((player) => {
    const mesh = player.meshes.shoes
    const { position, skinIndex } = mesh.geometry.attributes
    return [player.bones.leftFoot, player.bones.rightFoot].map((bone) => {
      const joint = player.skeleton.bones.indexOf(bone)
      const tread = []
      for (let i = 0; i < position.count; i++) {
        if (skinIndex.getX(i) !== joint || position.getY(i) >= 0.012) continue
        const contact = position.getY(i) === 0
        tread.push({ i, previous: contact ? new Vector3() : undefined })
      }
      expect(tread.filter((p) => p.previous).length).toBeGreaterThan(15)
      return { mesh, bone, tread, planted: false }
    })
  })
  const point = new Vector3()
  let lowest = Infinity,
    slip = 0,
    lifted = 0,
    supported = 0,
    gap = 0
  try {
    for (let tick = 0; tick <= 360; tick += 4) {
      for (const [i, player] of state.players.entries()) {
        const dir = i ? -1 : 1
        player.position.x = dir * 0.62 * Math.sin(tick / 45)
        player.position.z = dir * (2.2 + 0.34 * Math.sin(tick / 33))
        player.paddle.x = player.position.x + dir * 0.35
        player.paddle.z = player.position.z - dir * 0.4
      }
      frame(tick)
      scene.updateMatrixWorld(true)
      for (const foot of feet) {
        const { mesh, bone, tread } = foot
        const planted = bone.getWorldPosition(point).y <= 0.092001
        let clearance = Infinity
        for (const { i, previous } of tread) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
          clearance = Math.min(clearance, point.y)
          if (planted && previous) {
            gap = Math.max(gap, point.y)
            if (foot.planted) slip = Math.max(slip, point.distanceTo(previous))
            previous.copy(point)
          }
        }
        lowest = Math.min(lowest, clearance)
        if (clearance > 0.015) lifted++
        if (planted && foot.planted) supported++
        foot.planted = planted
      }
    }
    console.info('shoe shuffle', { lowest, gap, lifted, slip, supported })
    expect(lifted).toBeGreaterThan(20)
    expect(supported).toBeGreaterThan(50)
    expect(lowest).toBeGreaterThan(-1e-6)
    expect(gap).toBeLessThan(1e-6)
    expect(slip).toBeLessThan(1e-6)
  } finally {
    players.dispose?.()
    animation.dispose?.()
  }
})
