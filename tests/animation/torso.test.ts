import { Vector3 } from 'three'
import { it, expect } from 'vitest'
import { HZ } from '../../src/contracts'
import { strokes, type Stroke } from '../../src/animation'
import { fixture } from './fixture'
import { swing } from './trajectory'

it.each(Object.keys(strokes) as Stroke[])(
  'winds the shoulder in the direction of the %s on both ends',
  (shot) => {
    const { state, frame, animation } = fixture()
    const [, peak, finish] = strokes[shot]
    const load = Math.round(HZ * (1 - peak))
    const release = Math.round(HZ * (1 + finish))
    for (const side of [0, 1] as const) animation.cue(side, shot, HZ, 0)
    for (let i = 0; i <= release; i++) {
      const [near, far] = state.players
      swing(near, shot, i)
      far.paddle = { x: -near.paddle.x, y: near.paddle.y, z: -near.paddle.z }
      const { x, y, z, w } = near.rotation
      far.rotation = { x: z, y: w, z: -x, w: -y }
      frame(i)
      if (i !== load && i !== release) continue
      for (const rig of animation.rigs) {
        const fore = rig.side ? 1 : -1
        const right = rig.rightArm.top.getWorldPosition(new Vector3())
        const left = rig.leftArm.top.getWorldPosition(new Vector3())
        const lead = (right.z - left.z) * fore * (shot === 'backhand' ? -1 : 1)
        if (i === load) expect(lead).toBeLessThan(-0.03)
        else expect(lead).toBeGreaterThan(0.02)
        expect(rig.gripError).toBeLessThan(1e-6)
      }
    }
  },
)

it.each(Object.keys(strokes) as Stroke[])(
  'starts the %s turn from the hips without leaving a residual twist',
  (shot) => {
    const { state, frame, animation } = fixture()
    const rig = animation.rigs[0]
    const direction = shot === 'backhand' ? -1 : 1
    const along = (right: typeof rig.rightArm, left: typeof rig.leftArm) =>
      direction *
      (left.top.getWorldPosition(new Vector3()).z - right.top.getWorldPosition(new Vector3()).z)
    let hips = 0,
      shoulders = 0
    animation.cue(0, shot, HZ, 0)
    for (let i = 0; i <= 2 * HZ; i++) {
      swing(state.players[0], shot, i)
      frame(i)
      if (i < HZ * (1 - strokes[shot][1])) continue
      if (!hips && along(rig.rightLeg, rig.leftLeg) > 0) hips = i
      if (!shoulders && along(rig.rightArm, rig.leftArm) > 0) shoulders = i
    }
    expect(hips).toBeGreaterThan(0)
    expect(shoulders - hips).toBeGreaterThanOrEqual(2)
    expect(shoulders - hips).toBeLessThanOrEqual(9)
    expect(rig.motion.pelvis).toBe(0)
  },
)

it.each(['forehand', 'backhand', 'smash'] as const)(
  'counterbalances the %s with a three-dimensional palm path',
  (shot) => {
    const { state, frame, animation } = fixture()
    const rig = animation.rigs[0]
    const load = Math.round(HZ * (1 - strokes[shot][1]))
    const release = Math.round(HZ * (1 + strokes[shot][2]))
    const palm = new Vector3(),
      other = new Vector3()
    let loaded = 0,
      clearance = Infinity,
      extension = 0
    animation.cue(0, shot, HZ, 0)
    for (let i = 0; i <= release; i++) {
      swing(state.players[0], shot, i)
      frame(i)
      rig.leftArm.end.getWorldPosition(palm)
      if (i === load) loaded = palm.z
      clearance = Math.min(clearance, palm.distanceTo(rig.rightArm.end.getWorldPosition(other)))
      extension = Math.max(extension, palm.distanceTo(rig.leftArm.top.getWorldPosition(other)))
    }
    expect((palm.z - loaded) * (shot === 'backhand' ? -1 : 1)).toBeGreaterThan(0.09)
    expect(clearance).toBeGreaterThan(0.2)
    expect(extension).toBeLessThan(0.6)
  },
)
