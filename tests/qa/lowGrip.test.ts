import { Quaternion, Scene, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { HZ, type CreateModule, type Snapshot, type StudioContext } from '../../src/contracts'
import { gripLimit } from './grip'

// Production V1 packet at tick 581 from the cycle 4 deep return, after
// seed 2 and the controls in contact.cjs. Retain the exact input to the
// scene even if a later return ends the rally before this frame.
const packet = [
  1, 240, 581, 1, 0, 0, 0, 0, 0,
  .1867708914872568, .05212925847038052, 1.074615664737392,
  1.393593836852816, -3.606026768179041, 6.770171350847449,
  79.48409827483677, 26.673622012736967, -20.094701289709064,
  0, 0, 1.92, .11444701075268059, .36295901153866794, 1.3754433922405034,
  0, .9981464445267704, .006994737781232527, -.060454519450068446,
  -.059126015763567456, 0, -1.9483235644604517, -.36912601576356746, 1, -1.5983235644604519,
  -2.730595193531221e-11, 1.996175859740543e-9, 0, 1, 0,
]

function swapEnds(state: Snapshot) {
  // A half turn around vertical preserves handedness and rotates spin too.
  state.players.reverse()
  state.server = state.server === 0 ? 1 : 0
  const vectors = Object.values(state.ball)
  const half = new Quaternion(0, 1, 0, 0)
  for (const p of state.players) {
    vectors.push(p.position, p.paddle)
    const { x, y, z, w } = new Quaternion().copy(p.rotation).premultiply(half)
    p.rotation = { x, y, z, w }
  }
  for (const v of vectors) {
    v.x *= -1
    v.z *= -1
  }
}

const parts = import.meta.glob<{ createModule: CreateModule }>(
  ['../../src/animation/index.ts', '../../src/characters/index.ts'])
const ready = Object.keys(parts).length === 2

test.skipIf(!ready && process.env.QA_RELEASE !== '1').each([0, 1])(
  'retains the low grip across character detail levels · side %i', async side => {
    const { decode } = await import('../../src/app/engine')
    const { paddles } = await import('../../src/app/paddles')
    const { state } = decode(new Float64Array(packet))
    if (side) swapEnds(state)
    const original = structuredClone(state)
    const scene = new Scene()
    const ctx = { scene } as StudioContext
    const modules = await Promise.all(['animation', 'characters'].map(name =>
      parts['../../src/' + name + '/index.ts']()))
    const active = modules.map(m => m.createModule(ctx))
    active.push(paddles(ctx))
    try {
      // No cue history here. This is a static low pose after a seek.
      for (const width of [1280, 640, 1280]) {
        for (const m of active) m.resize?.(width, width * 9 / 16, 1)
        for (const m of active) m.frame?.(state, 1 / HZ, 0)
        scene.updateMatrixWorld(true)
        const blade = scene.getObjectByName('Match paddle ' + side)!
        const palm = scene.getObjectByName('athlete-' + side)!.getObjectByName('rightHand')!
        const target = new Vector3(0, -.13, 0)
          .applyQuaternion(state.players[side].rotation).add(state.players[side].paddle)
        const visible = blade.localToWorld(new Vector3(0, -.13, 0))
        expect(visible.distanceTo(target)).toBeLessThan(1e-8)
        expect(palm.getWorldPosition(new Vector3()).distanceTo(visible)).toBeLessThan(gripLimit)
        expect(state).toEqual(original)
      }
    } finally {
      for (const m of active.reverse()) m.dispose?.()
    }
  })
