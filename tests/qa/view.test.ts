import { execFileSync } from 'node:child_process'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { gripLimit, recordMiss, type Windows } from './grip'
import { HZ, TABLE, type CreateModule, type Snapshot, type StudioContext, type StudioEvent } from '../../src/contracts'

// The baseline may not contain these departments. Requesting QA_RELEASE
// requires every dependency and never substitutes a stand-in skeleton.
const modules = import.meta.glob<{ createModule: CreateModule }>(
  ['../../src/characters/index.ts', '../../src/animation/index.ts', '../../src/broadcast/index.ts'],
)
const paddleModule = import.meta.glob<{ paddles: CreateModule }>('../../src/app/paddles.ts')
const bridge = import.meta.glob<{
  decode: (data: Float64Array) => { state: Snapshot; events: StudioEvent[] }
}>('../../src/app/engine.ts')

// The opening rally alone can end before an attempted return on a ball
// already leaving the court. Keep reproducing late swings as depth, AI
// and shot trajectories evolve.
const scenarios = [
  { name: 'opening', seed: 0, aimX: 0, aimZ: -.5, power: .7, offset: 0 },
  { name: 'late centre swing', seed: 0, aimX: 0, aimZ: 0, power: .4, offset: 0 },
  { name: 'late wide swing', seed: 2, aimX: .55, aimZ: 0, power: .4, offset: 0 },
  { name: 'deep return', seed: 2, aimX: -.55, aimZ: .5, power: .85, offset: 10 },
]

function trace({ seed, aimX, aimZ, power, offset }: typeof scenarios[number]) {
  const inputs = Array.from({ length: 720 }, (_, i) =>
    [0, 0, aimX, aimZ, power, .1, Number(i % 80 === 66 + offset), Number(i === 0)])
  const data = execFileSync(process.execPath, ['tests/qa/packets.mjs'], {
    input: JSON.stringify([{ seed, inputs }]), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  })
  return { rows: (JSON.parse(data) as number[][][])[0], inputs }
}

const verify = test.skipIf(process.env.QA_RELEASE !== '1')
verify.each(scenarios)('real release projects players, grips and table · $name', async scenario => {
  const { decode } = await bridge['../../src/app/engine.ts']()
  const { rows, inputs } = trace(scenario)
  const packets = rows.map(row => decode(new Float64Array(row)))
  expect(packets.length).toBe(721)
  const strikes = packets.flatMap(p => p.events.filter(e => e.kind === 'paddle'))
  const alternatingMs = strikes.slice(1).flatMap((hit, i) => hit.side === strikes[i].side ? [] :
    [(hit.tick - strikes[i].tick) * 1000 / HZ])
  console.log({ alternatingMs })
  const failures: string[] = []
  const views = [[1280, 720, 4], [1280, 720, 1]]
  if (scenario.name === 'opening') views.push([844, 390, 4], [390, 844, 4])
  for (const [width, height, stride] of views) {
    const scene = new Scene()
    const camera = new PerspectiveCamera(34, width / height, .04, 120)
    const context = { scene, camera } as StudioContext
    const parts = await Promise.all(['animation', 'characters', 'broadcast'].map(name =>
      modules['../../src/' + name + '/index.ts']()))
    const active = parts.map(part => part.createModule(context))
    const point = new Vector3()
    const { paddles } = await paddleModule['../../src/app/paddles.ts']()
    active.push(paddles(context))
    let samples = 0, maxGripError = 0, maxScreen = 0, minBallPixels = Infinity
    const misses: Windows[] = [[], []]
    let worst = ''
    let maxSourceError = 0, maxTransferError = 0
    let projectedBallFrames = 0
    let minTableWidth = Infinity, maxTableWidth = 0
    let minTableY = 1, maxTableY = 0
    function verifyProjection(p: Vector3) {
      p.project(camera)
      if (Math.abs(p.z) > 1) throw Error('subject outside camera depth range')
      maxScreen = Math.max(maxScreen, Math.abs(p.x), Math.abs(p.y))
    }
    try {
      for (const m of active) m.resize?.(width, height, 1)
      for (const { state, events } of packets) {
        if (state.tick > 0) {
          const [moveX, moveZ, aimX, aimZ, power, spin, swing, serve] = inputs[state.tick - 1]
          const command = { moveX, moveZ, aimX, aimZ, power, spin, swing: !!swing, serve: !!serve }
          for (const m of active) m.input?.(command, packets[state.tick - 1].state)
        }
        for (const event of events) for (const m of active) m.event?.(event, state)
        if (state.tick % stride !== 0) continue
        for (const m of active) m.frame?.(state, stride / HZ, 0)
        scene.updateMatrixWorld(true)
        camera.updateMatrixWorld()
        if (state.phase !== 'rally') continue
        samples++
        for (const [side, player] of state.players.entries()) {
          const root = scene.getObjectByName('athlete-' + side)!
          const paddle = scene.getObjectByName('Match paddle ' + side)!
          const desired = paddle.localToWorld(point.set(0, -.13, 0))
          const hand = root.getObjectByName('rightHand')!.getWorldPosition(new Vector3())
          const control = scene.getObjectByName('studio.animation.' + side)!
            .getObjectByName('RightHand')!.getWorldPosition(new Vector3())
          maxSourceError = Math.max(maxSourceError, control.distanceTo(desired))
          maxTransferError = Math.max(maxTransferError, control.distanceTo(hand))
          const error = desired.distanceTo(hand)
          recordMiss(misses[side], state.tick, stride, error)
          if (error > maxGripError) {
            worst = JSON.stringify({ tick: state.tick, side, hand, desired, root: player.position, ball: state.ball.position })
            maxGripError = error
          }
          for (const joint of ['head', 'leftFoot', 'rightFoot', 'rightHand']) {
            verifyProjection(root.getObjectByName(joint)!.getWorldPosition(point))
          }
        }
        let left = 1, right = -1
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
          verifyProjection(point.set(x * TABLE.width / 2, TABLE.height, z * TABLE.length / 2))
          left = Math.min(left, point.x)
          right = Math.max(right, point.x)
          minTableY = Math.min(minTableY, (1 - point.y) / 2)
          maxTableY = Math.max(maxTableY, (1 - point.y) / 2)
        }
        const span = (right - left) / 2
        minTableWidth = Math.min(minTableWidth, span)
        maxTableWidth = Math.max(maxTableWidth, span)
        const ball = state.ball.position
        if (Math.abs(ball.z) < TABLE.length / 2 && ball.y > TABLE.height) {
          verifyProjection(point.copy(ball))
          const depth = -point.copy(ball).applyMatrix4(camera.matrixWorldInverse).z
          minBallPixels = Math.min(minBallPixels,
            height * TABLE.ballRadius * camera.projectionMatrix.elements[5] / depth)
          projectedBallFrames++
        }
      }
      console.log(JSON.stringify({ name: scenario.name, hz: HZ / stride, misses }))
      console.log({ width, height, samples, projectedBallFrames, minBallPixels, maxScreen,
        maxGripError, maxSourceError, maxTransferError, worst, minTableWidth, maxTableWidth, minTableY, maxTableY })
      expect(samples).toBeGreaterThan(10)
      expect(projectedBallFrames).toBeGreaterThan(0)
      expect(minBallPixels).toBeGreaterThan(1)
      expect(maxScreen).toBeLessThan(1)
      expect(maxTransferError, 'source to character palm drift').toBeLessThan(gripLimit)
      expect(Number.isFinite(maxSourceError)).toBe(true)
      if (maxGripError >= gripLimit || maxSourceError >= gripLimit) {
        failures.push(width + 'px at ' + HZ / stride + ' Hz grip error ' + maxGripError + ' m ' + worst)
      }
    } finally {
      for (const m of active.reverse()) m.dispose?.()
    }
  }
  expect(failures).toEqual([])
})
