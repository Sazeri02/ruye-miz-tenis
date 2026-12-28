import { expect, it } from 'vitest'
import { Object3D, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three'
import { HZ, type Snapshot, type StudioContext, type StudioEvent } from '../../src/contracts'
import { createModule as createAnimation } from '../../src/animation'
import { createHighlights, planReplay } from '../../src/broadcast'

it.each([0, 5.2, 17.33, 30])('reports the local source rate and round trips seeks at %f m/s', speed => {
  for (const [first, impact, last] of [[0, 2, 4], [1, 1, 2], [1, 2, 2], [1, 1.01, 1.02]]) {
    const plan = planReplay(first, impact, last, speed, 'point')
    expect(plan.timeAt(impact)).toBe(plan.impactTime)
    expect(plan.timeAt(first - 1)).toBe(0)
    expect(plan.timeAt(last + 1)).toBe(plan.duration)
    for (let i = 0; i <= 100; i++) {
      const time = plan.duration * i / 100
      const edit = plan.at(time)
      expect(plan.timeAt(edit.sourceTime)).toBeCloseTo(time, 10)
      const next = plan.at(time + 0.00001)
      if (!next.done && next.shot === edit.shot) {
        expect((next.sourceTime - edit.sourceTime) / 0.00001).toBeCloseTo(edit.rate, 8)
      }
    }
    expect(() => plan.timeAt(NaN)).toThrow(RangeError)
  }
})

const zero = { x: 0, y: 0, z: 0 }
const player = { position: zero, paddle: zero, rotation: { ...zero, w: 1 } }
function pose(tick: number, phase: Snapshot['phase'] = 'rally'): Snapshot {
  return {
    tick, phase, players: [player, player], server: 0, score: [0, 0], games: [0, 0],
    ball: { position: { ...zero, y: 1 }, velocity: zero, spin: zero },
  }
}
function event(tick: number, kind: StudioEvent['kind'], side: 0 | 1 = 0): StudioEvent {
  return { tick, kind, side, position: zero, speed: 12 }
}

function record(skip = -1) {
  const review = createHighlights({ camera: new PerspectiveCamera() } as StudioContext)
  for (let tick = 1; tick < HZ; ++tick) {
    if (tick !== skip) review.input(pose(tick))
    if (tick === 40 || tick === 140) review.event(event(tick, 'paddle'), pose(tick))
    if (tick === 200) review.event(event(tick, 'table'), pose(tick))
  }
  review.event(event(HZ, 'point', 1), pose(HZ, 'point'))
  return review
}

it('retains the last stroke and separate point winner through a long wait for serve', () => {
  const review = record()
  review.observe(pose(5000, 'ready'))
  const clip = review.prepare()!
  expect(clip.winner).toBe(1)
  expect(clip.striker).toBe(0)
  expect(clip.impactTick).toBe(140)
  expect(clip.bounceTick).toBe(200)
  expect(clip.end * HZ).toBe(HZ - 1)
  expect(record(153).prepare()).toBeUndefined()
})

it('retires a saved point on restart, next service or a let', () => {
  for (const reset of ['restart', 'serve', 'let'] as const) {
    const review = record()
    expect(review.prepare()).toBeDefined()
    if (reset === 'restart') review.observe(pose(0, 'ready'))
    else review.event(event(500, reset), pose(500))
    expect(review.prepare()).toBeUndefined()
  }
})

it('uses the presentation clock through stalls, a freeze, a seek and hidden-tab suspension', () => {
  const review = record()
  const clip = review.prepare()!
  const shown: number[] = []
  review.start(sample => shown.push(sample.offsetMs))
  const first = review.draw(1000)!
  expect(first.state.tick).toBe(1)
  expect(review.draw(1300)!.sourceTime - first.sourceTime).toBeCloseTo(0.3 * 0.8)
  review.suspend()
  const resumed = review.draw(30000)!
  expect(resumed.sourceTime - first.sourceTime).toBeCloseTo(0.3 * 0.8)
  review.seek(clip.impactTick)
  expect(review.draw(30200)!.state.tick).toBe(clip.impactTick)
  expect(shown.at(-1)).toBe(0)
  review.step(-1)
  expect(review.draw(50000)!.state.tick).toBe(clip.impactTick - 1)
  review.step(1)
  expect(review.draw(50100)!.state.tick).toBe(clip.impactTick)
  review.toggle()
  review.draw(60000)
  expect(review.draw(70000)!.state.tick).toBe(HZ - 1)
  expect(review.playing).toBe(false)
  review.toggle()
  expect(review.draw(70500)!.state.tick).toBe(1)
  review.stop()
  expect(review.draw(70700)).toBeUndefined()
  expect(review.active).toBe(false)
})

it('keeps the live rigs intact and restores the same animated pose on a shuffled seek', () => {
  const ctx = { camera: new PerspectiveCamera(), scene: new Scene() } as StudioContext
  const live = createAnimation(ctx)
  let solves = 0
  const review = createHighlights(ctx, context => {
    const stage = createAnimation(context)
    return {
      ...stage,
      frame(state, dt, alpha) { ++solves; stage.frame!(state, dt, alpha) },
    }
  })
  const snapshot = () => live.rigs.flatMap(rig => rig.skeleton.bones.flatMap(bone => [
    ...bone.position.toArray(), ...bone.quaternion.toArray(),
  ]))
  const state = (tick: number, phase: Snapshot['phase'] = 'rally') => {
    const base = pose(tick, phase)
    base.players = [1, -1].map(sign => ({
      position: { x: 0, y: 0, z: sign * 2 },
      paddle: { x: 0.35 * sign, y: 1, z: sign * 1.6 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    })) as Snapshot['players']
    return base
  }
  for (let tick = 1; tick < 150; tick++) {
    const s = state(tick)
    if (tick === 1 || tick === 96) review.event(event(tick, tick === 1 ? 'serve' : 'paddle'), s)
    review.input(s)
  }
  const held = state(150, 'point')
  review.event(event(150, 'point'), held)
  live.event!(event(150, 'point'), held)
  live.frame!(held, 0, 0)
  const before = snapshot()
  review.start(() => {})
  expect(solves).toBe(0)
  review.seek(96)
  review.draw(0)
  expect(solves).toBe(96)
  const atHit = snapshot()
  expect(atHit).not.toEqual(before)
  review.seek(32)
  review.draw(17)
  expect(snapshot()).not.toEqual(atHit)
  review.seek(96)
  review.draw(34)
  expect(snapshot()).toEqual(atHit)
  expect(solves).toBe(96)
  review.stop()
  expect(snapshot()).toEqual(before)
  live.dispose!()
})

it('turns the printed ball with recorded spin, including fractional ticks above a half turn', () => {
  const scene = new Scene()
  const ball = new Object3D()
  ball.name = 'Match ball'
  scene.add(ball)
  const review = createHighlights({ camera: new PerspectiveCamera(), scene } as StudioContext)
  const spin = { x: 0, y: 1.5 * Math.PI * HZ, z: 0 }
  for (let tick = 1; tick <= 40; ++tick) {
    const state = pose(tick)
    state.ball.spin = spin
    review.input(state)
    if (tick === 10) review.event(event(10, 'paddle'), state)
  }
  review.event(event(41, 'point'), pose(41, 'point'))
  review.observe(pose(60, 'ready'))
  review.start(() => {})
  for (const tick of [4, 9.5, 1, 10, 9.5]) {
    review.seek(tick)
    review.draw(0)
    const expected = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (tick - 1) * spin.y / HZ)
    expect(ball.quaternion.angleTo(expected)).toBeLessThan(1e-6)
  }
  review.stop()
  expect(ball.quaternion.equals(new Quaternion())).toBe(true)
})

it('keeps the awarded score across game transitions and skips unsupported replay marks', () => {
  const review = createHighlights({ camera: new PerspectiveCamera() } as StudioContext)
  for (let tick = 1; tick <= 80; ++tick) {
    const sample = pose(tick)
    if (tick === 30) review.event(event(tick, 'paddle'), sample)
    if (tick === 45) review.event(event(tick, 'table'), sample)
    if (tick === 60) review.event(event(tick, 'paddle', 1), sample)
    review.input(sample)
  }
  const game = pose(81, 'game')
  game.games = [2, 1]
  review.event(event(81, 'point', 0), game)
  review.observe(pose(1000, 'ready'))
  const clip = review.prepare()!
  expect(clip.outcome).toBe('game')
  expect(clip.score).toEqual([2, 1])
  expect(clip.winner).toBe(0)
  expect(clip.striker).toBe(1)
  expect(clip.bounceTick).toBeUndefined()
})

it('cuts at the retention boundary and never substitutes a hit evicted by a long rally', () => {
  const decision = 6 * HZ
  const first = decision - 4 * HZ
  for (const impact of [first - 1, first]) {
    const review = createHighlights({ camera: new PerspectiveCamera() } as StudioContext)
    for (let tick = 1; tick < decision; ++tick) {
      const sample = pose(tick)
      if (tick === impact) review.event(event(tick, 'paddle'), sample)
      review.input(sample)
    }
    const final = pose(decision, 'match')
    final.games = [1, 3]
    review.event(event(decision, 'table'), final)
    review.event(event(decision, 'point', 1), final)
    review.event(event(decision, 'match', 1), final)
    const clip = review.prepare()
    if (impact < first) {
      expect(clip).toBeUndefined()
      continue
    }
    expect(clip!.outcome).toBe('match')
    expect(clip!.score).toEqual([1, 3])
    expect(clip!.bounceTick).toBeUndefined()
    review.start(() => {})
    review.step(-1)
    expect(review.draw(0)!.state.tick).toBe(first)
    review.seek(decision)
    expect(review.draw(1)!.state.tick).toBe(decision - 1)
    review.stop()
  }
})
