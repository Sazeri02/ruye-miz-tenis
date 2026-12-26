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
