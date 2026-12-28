import { initialScore } from '../../src/broadcast/score'
import { PerspectiveCamera, Vector3, Scene, Group } from 'three'
import { describe, expect, it } from 'vitest'
import { HZ, type Snapshot, type StudioContext, type StudioEvent } from '../../src/contracts'
import { BroadcastRig, createModule, createPointReplay, createReplay, createReviewReplay, ReplayBuffer, planReplay, replayPose } from '../../src/broadcast'

const zero = { x: 0, y: 0, z: 0 }
function state(tick: number, phase: Snapshot['phase'] = 'rally'): Snapshot {
  const player = (z: number) => ({
    position: { ...zero, z }, paddle: zero, rotation: { ...zero, w: 1 },
  })
  return {
    tick, phase, players: [player(1.9), player(-1.9)], server: 0, score: [0, 0], games: [0, 0],
    ball: { position: { ...zero, y: 1, z: tick / HZ - 2 }, velocity: zero, spin: zero },
  }
}
const event: StudioEvent = { tick: HZ, kind: 'point', position: { ...zero, y: 1, z: -1 }, side: 1, speed: 8 }

describe('studio entry', () => {
  it('holds on the landing, cuts to the winner, and clears on the first ready frame', () => {
    const camera = new PerspectiveCamera()
    const live = createModule({ camera } as StudioContext)
    live.resize(1280, 720)
    live.frame(state(0))
    const initial = camera.matrixWorld.clone()
    live.event(event)
    live.frame(state(HZ + 47, 'point'))
    expect(camera.matrixWorld.equals(initial)).toBe(true)
    live.frame(state(HZ + 48, 'point'))
    expect(live.shot).toBe('reaction')
    const winner = new Vector3(0, 1.44, -1.9).project(camera)
    expect(winner.x).toBeGreaterThan(0.1)
    expect(winner.x).toBeLessThan(0.25)
    expect(Math.abs(winner.y)).toBeLessThan(0.05)
    live.frame(state(2 * HZ, 'ready'))
    expect(camera.matrixWorld.equals(initial)).toBe(true)
    live.setView('player')
    live.resize(0, 0)
    live.frame(state(3 * HZ))
    expect(live.shot).toBe('player')
    expect(camera.aspect).toBeCloseTo(16 / 9)
  })
  it.each([9/19.5, 9/16, 1, 4/3, 16/9, 21/9, 32/9])('keeps both ends safe at aspect %f', aspect => {
    for (const side of [1, -1] as const) {
      const camera = new BroadcastRig(side).frame({ shot: 'wide' }, aspect)
      for (const x of [-1.8, 1.8]) for (const z of [-2.65, 2.65]) for (const y of [0, 2.05]) {
        const p = new Vector3(x, y, z).project(camera)
        expect(Math.abs(p.x)).toBeLessThanOrEqual(0.90001)
        expect(p.y).toBeGreaterThanOrEqual(-0.88001)
        expect(p.y).toBeLessThanOrEqual(0.84001)
        expect(Math.abs(p.z)).toBeLessThan(1)
      }
    }
  })
})

describe('time-shifted coverage', () => {
  it('copies reused memory, wraps, replaces duplicates and resets after a rewind', () => {
    const history = new ReplayBuffer(3, (s: { x: number }) => ({ ...s }))
    const data = { x: 0 }
    for (let i = 0; i < 6; i++) history.record(i, Object.assign(data, { x: i }))
    history.record(5, { x: 8 })
    expect(history.size).toBe(3)
    expect(history.sample(4.125)).toEqual({ before: { x: 4 }, after: { x: 8 }, mix: 0.125, sourceTime: 4.125 })
    expect(history.sample(-1)?.sourceTime).toBe(3)
    history.record(0, data)
    expect(history.size).toBe(1)
    expect(history.sample(8)?.mix).toBe(0)
    history.clear()
    expect(history.sample(0)).toBeUndefined()
  })
  it('samples a complete edit with a centred impact and no time regression', () => {
    const history = new ReplayBuffer<Snapshot>(600, structuredClone)
    for (let i = 0; i <= 2 * HZ; i++) history.record(i / HZ, state(i))
    const clip = createReplay(history, { ...event, kind: 'paddle' })!
    const rig = new BroadcastRig()
    const shots = new Set()
    let previous = 0
    for (let i = 0; i <= 500; i++) {
      const sample = clip.frame(clip.duration * i / 500)
      expect(sample.sourceTime).toBeGreaterThanOrEqual(previous)
      expect(sample.ball.z).toBeCloseTo(sample.sourceTime - 2)
      previous = sample.sourceTime
      shots.add(sample.cue.shot)
    }
    expect([...shots]).toEqual(['approach', 'contact', 'follow'])
    const hit = clip.frame(clip.impactTime)
    const screen = new Vector3().copy(hit.ball).project(rig.frame(hit.cue, 16 / 9))
    expect(screen.x).toBeCloseTo(0)
    expect(screen.y).toBeCloseTo(0)
    expect(clip.frame(99).done).toBe(true)
  })
  it('trims to available pre/post roll and rejects out-of-range impacts', () => {
    for (const impact of [1, 1.01, 1.05]) {
      const edit = planReplay(1, impact, 1.05)
      expect(edit.at(-1).sourceTime).toBe(1)
      expect(edit.at(edit.impactTime).sourceTime).toBeCloseTo(impact)
      expect(edit.at(edit.duration).sourceTime).toBe(1.05)
    }
    expect(() => planReplay(0, 3, 2)).toThrow()
  })

  it('absorbs slivers into the insert and gives short outer shots time to read', () => {
    for (const speed of [5.2, 17.33]) {
      const { halfSpan } = planReplay(0, 1, 2, speed)
      for (const extra of [1 / HZ, 0.06]) {
        const first = 1 - halfSpan - extra
        const last = 1 + halfSpan + extra
        const edit = planReplay(first, 1, last, speed)
        const frames = Array.from({ length: Math.ceil(edit.duration * 25) }, (_, i) => edit.at(i / 25))
        for (const angle of ['approach', 'follow']) {
          const count = frames.filter(f => f.shot === angle).length
          if (extra < 0.01) expect(count).toBe(0)
          else expect(count).toBeGreaterThanOrEqual(5)
        }
        expect(edit.at(0).sourceTime).toBe(first)
        expect(edit.at(edit.impactTime).sourceTime).toBe(1)
        expect(edit.at(edit.duration).sourceTime).toBe(last)
        expect(frames.every((f, i) => !i || f.sourceTime > frames[i - 1].sourceTime)).toBe(true)
      }
    }
  })

  it('uses the pinned contact lens on either side of impact, including after a resize or seek', () => {
    const history = new ReplayBuffer<Snapshot>(HZ + 1, s => s)
    const position = { x: 0.3, y: 1, z: -1.48 }
    for (let tick = 0; tick <= HZ; ++tick) {
      const pose = state(tick)
      const t = Math.abs(tick / HZ - 0.5)
      pose.ball.position = { x: position.x, y: position.y + t * 3, z: position.z + t * 8 }
      history.record(tick / HZ, pose)
    }
    const clip = createReplay(history, { ...event, kind: 'paddle', tick: HZ / 2, position })!
    history.clear()
    const rig = new BroadcastRig()
    const score = { top: 0.04, bottom: 0.14, right: 0.6 }
    for (const aspect of [390 / 844, 568 / 320, 390 / 844]) {
      const fields = []
      for (const step of [0, 41, -41, 24, -15, 0]) {
        const { cue, ball } = clip.frame(clip.impactTime + step / 60)
        expect(cue.shot).toBe('contact')
        const camera = rig.frame({ ...cue, score }, aspect)
        fields.push(camera.fov)
        const projected = new Vector3().copy(ball).project(camera)
        expect(Math.abs(projected.x)).toBeLessThan(0.9)
        expect(Math.abs(projected.y)).toBeLessThan(0.88)
      }
      expect(Math.max(...fields) - Math.min(...fields)).toBeLessThan(0.1)
    }
  })

  it.each([24, 25, 30, 60, 120])('shows the exact landing before returning to live at %i Hz', fps => {
    const point = planReplay(0, 561 / HZ, 898 / HZ, 10, 'point', true)
    const last = (Math.ceil(point.duration * fps) - 1) / fps
    expect(point.at(last)).toEqual({ sourceTime: point.end, shot: 'follow', rate: 0, done: false })
    expect(point.at(last - 1 / fps).sourceTime).toBe(point.end)
    expect(point.at(point.duration).done).toBe(true)
    const stroke = planReplay(0, 561 / HZ, 898 / HZ, 10)
    expect(stroke.at(stroke.duration - 1 / fps).sourceTime).toBeLessThan(stroke.end)
  })
})

it('leaves the projected net tape above the near head on both ends', () => {
  for (const side of [1, -1] as const) {
    const camera = new BroadcastRig(side).frame({ shot: 'wide' }, 16 / 9)
    const crown = new Vector3(0, 1.82, 1.86 * side).project(camera)
    const tape = new Vector3(0, 0.9125, 0).project(camera)
    expect(tape.y - crown.y).toBeGreaterThan(0.035)
    const centreLine = new Vector3(0, 0.76, 1.37 * side).project(camera)
    const edge = new Vector3(0.7625 * side, 0.76, 1.37 * side).project(camera)
    expect(edge.x - centreLine.x).toBeGreaterThan(0.16)
  }
})

it('protects deep recoveries then eases back without breathing on normal returns', () => {
  const camera = new PerspectiveCamera()
  const live = createModule({ camera } as StudioContext)
  live.resize(768, 432)
  live.setView('court')
  live.frame(state(0))
  const normal = camera.fov
  const deep = state(48)
  deep.players[0].position = { x: -2.35, y: 0, z: 3.9 }
  live.frame(deep)
  const expanded = camera.fov
  expect(expanded).toBeGreaterThan(normal)
  const foot = new Vector3(-2.81, 0, 4.12).project(camera)
  expect(foot.y).toBeGreaterThanOrEqual(-0.88001)
  expect(foot.x).toBeGreaterThanOrEqual(-0.90001)
  live.frame(state(52))
  expect(camera.fov).toBeLessThan(expanded)
  expect(camera.fov).toBeGreaterThan(expanded - 0.5)
  live.frame(state(8 * HZ))
  expect(camera.fov).toBeCloseTo(normal, 3)
  live.frame(state(0))
  expect(camera.fov).toBe(normal)
  for (let i = 1; i < 200; i++) {
    const rally = state(i)
    rally.ball.position.x = Math.sin(i / 30)
    live.frame(rally)
    expect(camera.fov).toBe(normal)
  }
})

it('smooths shoulder following in simulation time and reserves the strike zone', () => {
  function track(hz: number) {
    const rig = new BroadcastRig()
    rig.frame({ shot: 'player', player: { ...zero, z: 2 } }, 16 / 9)
    for (let i = 0; i < hz / 2; ++i) {
      rig.frame({ shot: 'player', player: { x: 1, y: 0, z: 2 }, dt: 1 / hz }, 16 / 9)
    }
    return rig.camera.position.x
  }
  expect(track(30)).toBeCloseTo(track(120), 9)
  for (const aspect of [0.5, 16 / 9]) for (const x of [-2.35, 0, 2.35]) {
    const player = { x, y: 0, z: 3.9 }
    const camera = new BroadcastRig().frame({ shot: 'player', player }, aspect)
    for (const offset of [-0.56, 0.56]) {
      const strike = new Vector3(x + offset, 0.86, 4.1).project(camera)
      expect(Math.abs(strike.x)).toBeLessThanOrEqual(0.90001)
      expect(strike.y).toBeGreaterThanOrEqual(-0.88001)
    }
  }
})

it('keeps the ball and impact in a scrub-stable contact shot during fast returns', () => {
  for (const aspect of [0.5, 16 / 9, 21 / 9]) {
    const rig = new BroadcastRig()
    const impact = { x: 0.41, y: 1.02, z: 1.83 }
    for (const step of [-15, 18, 0, -9, 5, -2, 0]) {
      const relativeTime = step / 100
      const ball = { x: 0.41 + relativeTime, y: 1.02, z: 1.83 - Math.abs(relativeTime) * 14 }
      const camera = rig.frame({ shot: 'contact', impact, relativeTime, ball }, aspect)
      for (const point of [impact, ball]) {
        const ndc = new Vector3().copy(point).project(camera)
        expect(Math.abs(ndc.x)).toBeLessThan(0.9)
        expect(Math.abs(ndc.y)).toBeLessThan(0.84)
        if (!step) expect(Math.hypot(ndc.x, ndc.y)).toBeLessThan(1e-6)
      }
    }
  }
})

it('provides inward look room and grows the winner in frame while preserving headroom', () => {
  const rig = new BroadcastRig()
  for (const z of [-2, 2]) {
    const player = { x: 0, y: 0, z }
    const heights = [0, 2.5].map(elapsed => {
      const camera = rig.frame({ shot: 'reaction', player, elapsed }, 16 / 9)
      const crown = new Vector3(0, 1.88, z).project(camera)
      const waist = new Vector3(0, 1, z).project(camera)
      expect(crown.y).toBeLessThan(0.84)
      expect(crown.x * Math.sign(z)).toBeLessThan(-0.1)
      return crown.y - waist.y
    })
    expect(heights[1] / heights[0]).toBeGreaterThan(1.07)
  }
})

it('cancels a pending cut if play restarts before the hold ends', () => {
  const live = createModule({ camera: new PerspectiveCamera() } as StudioContext)
  live.event(event)
  live.frame(state(HZ + 40, 'point'))
  live.frame(state(HZ + 41, 'ready'))
  live.frame(state(2 * HZ))
  expect(live.shot).toBe('wide')
})

it('frames the serving lane without an angle change on release', () => {
  const camera = new PerspectiveCamera()
  const module = createModule({ camera } as StudioContext)
  module.resize(960, 540)
  module.setView('court')
  const ready = state(0, 'ready')
  ready.players[0].position.z = 1.92
  ready.players[1].position.z = -1.92
  ready.ball.position = { x: -0.16, y: 1.02, z: 1.54 }
  module.frame(ready)
  const eye = camera.matrixWorld.clone()
  const lens = camera.projectionMatrix.clone()
  const a = new Vector3(-0.7625, 0.76, 1.37).project(camera)
  const b = new Vector3(0.7625, 0.76, 1.37).project(camera)
  expect((b.x - a.x) / 2).toBeGreaterThan(0.16)
  const crown = new Vector3(0, 1.82, 1.86).project(camera)
  const net = new Vector3(0, 0.9125, 0).project(camera)
  expect(net.y - crown.y).toBeGreaterThan(0.035)
  for (const tick of [1, 24, 48, 96]) {
    module.frame({ ...ready, tick, phase: 'rally' })
    expect(camera.matrixWorld.equals(eye)).toBe(true)
    expect(camera.projectionMatrix.equals(lens)).toBe(true)
  }
})

describe('integrated TV composition', () => {
  it('matches the measured sideline composition at widescreen aspect', () => {
    const camera = new PerspectiveCamera()
    const live = createModule({ camera } as StudioContext)
    live.resize(640, 360)
    live.frame(state(1, 'ready'))
    expect(live.shot).toBe('sideline')
    const top = new Vector3(-0.7625, 0.76, 0).project(camera)
    const bottom = new Vector3(0.7625, 0.76, 0).project(camera)
    const left = new Vector3(0.7625, 0.76, 1.37).project(camera)
    const right = new Vector3(0.7625, 0.76, -1.37).project(camera)
    expect((right.x - left.x) / 2).toBeCloseTo(0.315, 3)
    expect(Math.abs(right.y - left.y) * 180).toBeLessThan(4.1)
    expect((1 - top.y) / 2).toBeCloseTo(0.53)
    expect((1 - bottom.y) / 2).toBeCloseTo(0.67)
    const head = new Vector3(0, 1.65, 1.92).project(camera)
    const foot = new Vector3(0, 0, 1.92).project(camera)
    const height = (head.y - foot.y) / 2
    expect(height).toBeGreaterThan(0.25)
    expect(height).toBeLessThan(0.30)
    live.resize(390, 844)
    live.frame(state(2))
    expect(live.shot).toBe('wide')
  })
  it.each(['broadcast', 'player', 'court', 'unknown'])('chooses %s from the host canvas location', camera => {
    const canvas = { ownerDocument: { defaultView: { location: { search: '?camera=' + camera } } } }
    const module = createModule({ camera: new PerspectiveCamera(), canvas } as StudioContext)
    module.resize(1280, 720)
    module.frame(state(0))
    expect(module.shot).toBe(camera === 'player' ? 'player' : camera === 'court' ? 'wide' : 'sideline')
  })
})

it('keeps the left shoe above the score strip during a diagonal sideline retreat', () => {
  const liveState = state(0)
  const rig = new BroadcastRig()
  for (let i = 0; i <= 60; i++) {
    const foot = liveState.players[0].position
    foot.x = 2.55 * i / 60
    foot.z = 1.92 + 1.48 * i / 60
    const camera = rig.frame({ shot: 'sideline', subjects: liveState.players, dt: 1 / 60 }, 16 / 9)
    const shoe = new Vector3(foot.x + 0.46, 0, foot.z + 0.18).project(camera)
    expect((1 - shoe.y) / 2).toBeLessThan(0.77001)
    expect(Math.abs(shoe.x)).toBeLessThan(0.901)
    const crown = new Vector3(0, 1.95, -1.92).project(camera)
    expect(crown.y).toBeLessThan(0.84)
  }
})

it('gives the receiving end headroom and separates the near toss and paddle in player view', () => {
  const camera = new BroadcastRig().frame({
    shot: 'player', player: { x: 0, y: 0, z: 1.92 },
  }, 16 / 9)
  const centre = new Vector3(-0.16, 1.02, 1.54).project(camera)
  const paddle = new Vector3(0.31, 1, 1.57).project(camera)
  const opponent = new Vector3(0, 1.75, -1.92).project(camera)
  expect(paddle.x - centre.x).toBeGreaterThan(0.15)
  expect(opponent.y).toBeLessThan(0.84)
  expect(Math.abs(centre.x)).toBeLessThan(0.05)
})

it.each(['game', 'match'] as const)('preserves a longer hold at the end of a %s', phase => {
  const live = createModule({ camera: new PerspectiveCamera() } as StudioContext)
  live.resize(960, 540)
  live.event(event)
  live.event({ ...event, kind: phase })
  live.frame(state(HZ + 131, phase))
  expect(live.shot).toBe('sideline')
  live.frame(state(HZ + 132, phase))
  expect(live.shot).toBe('reaction')
})

it('holds an independent replay after ring wrap, replacement and match restart', () => {
  const history = new ReplayBuffer<Snapshot>(9, structuredClone)
  for (let tick = HZ - 10; tick <= HZ + 4; tick++) history.record(tick / HZ, state(tick))
  const clip = createReplay(history, { ...event, kind: 'paddle' })!
  const times = [0, clip.impactTime / 2, clip.impactTime, clip.duration]
  const expected = times.map(clip.frame)
  history.record((HZ + 4) / HZ, state(1234))
  for (let tick = HZ + 5; tick <= HZ + 28; tick++) history.record(tick / HZ, state(tick))
  expect(times.map(clip.frame)).toEqual(expected)
  history.clear()
  expect(times.map(clip.frame)).toEqual(expected)
})

it('pins both neighbours when the chosen time falls between captured frames', () => {
  const history = new ReplayBuffer<number>(10, n => n)
  for (const time of [0, 0.1, 0.6, 0.7]) history.record(time, time)
  const clip = history.pin(0.3, 0.5)
  history.clear()
  expect(clip.sample(0.4)?.before).toBe(0.1)
  expect(clip.sample(0.4)?.after).toBe(0.6)
  expect(clip.sample(0.4)?.mix).toBeCloseTo(0.6)
})

it('does not bind the buffer as the receiver of a browser snapshot function', () => {
  const history = new ReplayBuffer(2, function (this: void, value: number) {
    expect(this).toBeUndefined()
    return value
  })
  history.record(0, 1)
  expect(history.sample(0)?.before).toBe(1)
})

it('holds both athlete volumes through replay approach and follow', () => {
  const sample = state(HZ)
  const rig = new BroadcastRig()
  sample.players[0].position.z = 3.3
  sample.players[1].position.z = -2.15
  for (const shot of ['approach', 'follow'] as const) {
    for (const aspect of [0.52, 16/9]) {
      const camera = rig.frame({
        shot, athletes: sample.players, ball: sample.ball.position, impact: event.position, relativeTime: 0.2,
      }, aspect)
      for (const player of sample.players) {
        for (const corner of [new Vector3(0.46, 0, 0.22), new Vector3(-0.46, 2, -0.22)]) {
          const screen = corner.add(player.position).project(camera)
          expect(Math.abs(screen.x)).toBeLessThanOrEqual(0.90001)
          expect(screen.y).toBeGreaterThanOrEqual(-0.88001)
          expect(screen.y).toBeLessThanOrEqual(0.84001)
        }
      }
    }
  }
})

it('uses a tight insert with a readable 40 mm ball at contact', () => {
  const camera = new BroadcastRig().frame({
    shot: 'contact', impact: event.position, ball: event.position, relativeTime: 0,
  }, 16/9)
  const top = new Vector3().copy(event.position).add(new Vector3(0, .02, 0)).project(camera)
  const bottom = new Vector3().copy(event.position).add(new Vector3(0, -.02, 0)).project(camera)
  expect((top.y - bottom.y) / 2).toBeGreaterThan(0.065)
})

it.each([5.2, 6.25, 12, 17.33])('avoids a replay zoom surge at %f m/s', speed => {
  const plan = planReplay(0, 1, 2, speed)
  const impact = { x: 0.4, y: 1.02, z: 1.72 }
  const rig = new BroadcastRig()
  const angles = []
  for (let i = -41; i <= 41; ++i) {
    const edit = plan.at(plan.impactTime + i / 60)
    expect(edit.shot).toBe('contact')
    const relativeTime = edit.sourceTime - 1
    const ball = { ...impact, z: impact.z - Math.abs(relativeTime) * speed }
    const cue = { shot: edit.shot, ball, impact, relativeTime, halfSpan: plan.halfSpan }
    const camera = rig.frame(cue, 16/9)
    angles.push(camera.fov)
    expect(Math.abs(new Vector3().copy(ball).project(camera).x)).toBeLessThan(0.9)
  }
  expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(0.3)
})

describe('display-only replay poses', () => {
  it('interpolates the blade and body together and preserves shortest-path unit rotations', () => {
    const before = state(34)
    const after = state(35)
    after.players[0].rotation = { x: 0, y: -Math.SQRT1_2, z: 0, w: -Math.SQRT1_2 }
    after.players[0].position.x = 0.04
    after.players[0].paddle = { x: 0.06, y: 0, z: 0 }
    const pose = replayPose({ before, after, mix: 0.5, sourceTime: 34.5 / HZ })
    expect(pose.players[0].position.x).toBeCloseTo(0.02)
    expect(pose.players[0].paddle.x).toBeCloseTo(0.03)
    expect(pose.players[0].rotation.y).toBeCloseTo(Math.sin(Math.PI / 8))
    expect(pose.players[0].rotation.w).toBeCloseTo(Math.cos(Math.PI / 8))
    pose.players[0].paddle.x = 1000
    pose.score[0] = 20
    expect(before.players[0].paddle.x).toBe(0)
    expect(before.score[0]).toBe(0)
  })
  it('does not glide across a serve reset, packet gap or change of score', () => {
    const before = state(34)
    const scored = state(35)
    scored.score[0] = 1
    for (const after of [state(35, 'ready'), scored, state(80)]) {
      after.ball.position.z = 50
      expect(replayPose({ before, after, mix: 0.99, sourceTime: 0 })).toEqual(before)
      expect(replayPose({ before, after, mix: 1, sourceTime: 0 })).toEqual(after)
    }
  })
})

it('resolves one distinct blade position per display frame in a fast slow-motion edit', () => {
  const history = new ReplayBuffer<Snapshot>(2 * HZ, structuredClone)
  for (let tick = 1; tick <= 2 * HZ; tick++) {
    const snapshot = state(tick)
    snapshot.players[0].paddle = { ...zero, z: (tick - HZ) * 0.01 }
    history.record(tick / HZ, snapshot)
  }
  const clip = createReplay(history, { ...event, kind: 'paddle', speed: 17.33 })!
  const poses = Array.from({ length: 83 }, (_, i) => clip.frame(clip.impactTime + (i - 41) / 60))
  expect(new Set(poses.map(p => p.before.players[0].paddle.z)).size).toBe(14)
  expect(new Set(poses.map(p => p.state.players[0].paddle.z)).size).toBe(83)
})

it('trims the clip to one rally and rejects missing hit ticks', () => {
  const history = new ReplayBuffer<Snapshot>(300, structuredClone)
  for (let tick = HZ - 120; tick <= HZ + 120; ++tick) {
    if (tick === HZ + 50) continue
    const phase = tick === HZ - 30 ? 'ready' : 'rally'
    const recorded = state(tick, phase)
    if (tick > HZ + 36) recorded.score[1] = 1
    history.record(tick / HZ, recorded)
  }
  const clip = createReplay(history, { ...event, kind: 'paddle' })!
  expect(clip.start).toBe((HZ - 29) / HZ)
  expect(clip.end).toBe((HZ + 36) / HZ)
  expect(clip.frame(clip.duration).state.score).toEqual([0, 0])
  for (const tick of [HZ + 50, HZ - 30, HZ + 200]) {
    expect(createReplay(history, { ...event, tick, kind: 'paddle' })).toBeUndefined()
  }
})

it('pins exact contact on both sides of clock rounding, including the last recorded hit', () => {
  const history = new ReplayBuffer<Snapshot>(10, structuredClone)
  let accumulated = 0
  for (let i = 0; i < 600 * HZ; i++) accumulated += 1 / HZ
  expect(accumulated).toBeGreaterThan(600)
  for (const offset of [accumulated - 600, -1e-9, 0]) {
    history.clear()
    for (const tick of [600 * HZ - 1, 600 * HZ, 600 * HZ + 1]) {
      history.record(tick / HZ + offset, state(tick))
      if (tick < 600 * HZ) continue
      const clip = createReplay(history, { ...event, tick: 600 * HZ, kind: 'paddle' })!
      const impact = clip.frame(clip.impactTime)
      expect(impact.sourceTime).toBe(600 + offset)
      expect(impact.mix).toBe(0)
      expect(impact.state.tick).toBe(600 * HZ)
      expect(impact.cue.shot).toBe('contact')
    }
  }
})

it.each([1, -1] as const)('separates the posts without moving the centre of play at end %i', end => {
  const camera = new BroadcastRig(end).frame({ shot: 'sideline' }, 16 / 9)
  const front = new Vector3(0.915, 0.9125, 0).project(camera)
  const back = new Vector3(-0.915, 0.9125, 0).project(camera)
  expect(Math.abs(front.x - back.x) * 320).toBeGreaterThan(4.8)
  expect(Math.abs(front.x + back.x) * 160).toBeLessThan(0.25)
})

it('protects the left shoe during a retreat with larger broadcast graphics', () => {
  const live = state(0)
  const rig = new BroadcastRig()
  const score = { top: 318 / 440, bottom: 0.96, right: 281 / 740 }
  for (let i = 0; i <= 60; ++i) {
    const foot = live.players[0].position
    foot.x = i / 24
    foot.z = 1.92 + i / 40
    const camera = rig.frame({ shot: 'sideline', subjects: live.players, score, dt: 1 / 60 }, 740 / 440)
    const shoe = new Vector3(foot.x + 0.46, 0, foot.z - 0.22).project(camera)
    expect((1 - shoe.y) / 2).toBeLessThan(score.top - 0.0179)
  }
})

it('starts the enlarged sideline shot within a pixel of the first measured layout', () => {
  const rig = new BroadcastRig()
  const subjects = state(0).players
  const project = (score: ReturnType<typeof initialScore>) => {
    const camera = rig.frame({ shot: 'sideline', subjects, score }, 740 / 440)
    return new Vector3(0, 0.76, 0).project(camera).y * 220
  }
  const initial = project(initialScore(740, 440, 17, true))
  const measured = project({ top: 318 / 440, bottom: 422 / 440, right: 281 / 740 })
  expect(Math.abs(initial - measured)).toBeLessThan(1)
  expect(project(initialScore(740, 440, 17, false))).toBe(project(undefined))
  expect(initialScore(740, 0, 17, true)).toBeUndefined()
})

it('preserves calibrated TV height under the compact 640×360 score', () => {
  const score = initialScore(640, 360, 12, true)
  const camera = new BroadcastRig().frame({ shot: 'sideline', subjects: state(1).players, score }, 640 / 360)
  expect((1 - new Vector3(0.7625, 0.76, 0).project(camera).y) * 180).toBeCloseTo(241, 0)
})

it('holds the master through footwork when the top or distant score is clear', () => {
  for (const score of [{ top: 0.04, bottom: 0.28, right: 0.38 }, { top: 0.78, bottom: 0.96, right: 0.19 }]) {
    const subjects = state(0).players
    const rig = new BroadcastRig()
    const aspect = score.top > 0.5 ? 2.4 : 16 / 9
    const start = rig.frame({ shot: 'sideline', score, subjects }, aspect).matrixWorld.clone()
    for (let i = 1; i <= 20; i++) {
      subjects[0].position.x = i * 0.035
      expect(rig.frame({ shot: 'sideline', score, subjects, dt: 1 / 60 }, aspect).matrixWorld.equals(start)).toBe(true)
    }
  }
})

it.each([[568, 320, 90, 215], [740, 320, 111, 287]])(
  'retains headroom below the upper score on a %i by %i retreat', (width, height, bottom, right) => {
    const score = { top: 12 / height, bottom: bottom / height, right: right / width }
    const rig = new BroadcastRig()
    const subjects = state(1).players
    for (let i = 0; i <= 100; ++i) {
      const part = Math.sin(Math.PI * i / 100)
      const player = subjects[0].position
      player.x = -2.4 * part
      player.z = 1.9 + 2 * part
      const camera = rig.frame({ shot: 'sideline', score, subjects, dt: 1 / 60 }, width / height)
      const head = new Vector3(player.x - 0.46, 1.9, player.z + 0.22).project(camera)
      expect((1 - head.y) / 2).toBeGreaterThan(score.bottom + 0.0119)
      expect(Math.abs(head.x)).toBeLessThan(0.901)
    }
  })

it.each([[640, 540], [1024, 768], [1280, 1024]])('preserves a broadcast axis at %i×%i', (width, height) => {
  const camera = new PerspectiveCamera()
  const live = createModule({ camera } as StudioContext)
  live.resize(width, height)
  live.frame(state(0))
  expect(live.shot).toBe('sideline')
  const left = new Vector3(0.7625, 0.76, 1.37).project(camera)
  const right = new Vector3(0.7625, 0.76, -1.37).project(camera)
  expect((right.x - left.x) / 2).toBeGreaterThan(0.35)
  const ball = new Vector3(-0.16, 1.02, 1.54).project(camera)
  const shoulder = new Vector3(0, 1.35, 1.92).project(camera)
  expect(ball.x - shoulder.x).toBeGreaterThan(0.08)
  live.setView('court')
  live.frame(state(1))
  expect(live.shot).toBe('wide')
})

it('balances the down-table view above the large score and clears its lens shift on a cut', () => {
  const score = { top: 414 / 540, bottom: 518 / 540, right: 277 / 640 }
  const rig = new BroadcastRig()
  const subjects = state(0).players
  for (let i = 0; i <= 60; ++i) {
    const near = subjects[0].position
    near.x = -i / 30
    near.z = 1.9 + i / 30
    const camera = rig.frame({ shot: 'wide', subjects, score }, 640 / 540)
    for (const dx of [-0.46, 0.46]) {
      const shoe = new Vector3(near.x + dx, 0, near.z + 0.22).project(camera)
      expect((1 - shoe.y) / 2).toBeLessThan(score.top - 0.0179)
    }
    const crown = new Vector3(0, 1.95, -1.92).project(camera)
    expect(crown.y).toBeLessThan(0.84)
  }
  const cue = { shot: 'sideline' as const, subjects }
  const restored = rig.frame(cue, 16 / 9)
  expect(restored.projectionMatrix.equals(new BroadcastRig().frame(cue, 16 / 9).projectionMatrix)).toBe(true)
})

it.each([[568, 320, 102], [390, 844, 135], [540, 550, 123]])(
  'holds the far athlete clear of a high score at %i×%i', (width, height, bottom) => {
    const score = { top: 0.04, bottom: bottom / height, right: 0.45 }
    const subjects = state(0).players
    const rig = new BroadcastRig()
    for (let i = 0; i <= 50; ++i) {
      const far = subjects[1].position
      far.x = -i / 25
      far.z = -1.9 - i / 25
      const camera = rig.frame({ shot: 'wide', subjects, score, dt: 1 / 60 }, width / height)
      const head = new Vector3(far.x - 0.46, 2, far.z - 0.22).project(camera)
      expect((1 - head.y) / 2).toBeGreaterThan(score.bottom + 0.0179)
      const shoe = new Vector3(0.46, 0, 2.12).project(camera)
      expect(shoe.y).toBeGreaterThan(-0.8801)
    }
  })

it.each([[568, 320, 13, 102, 44], [640, 540, 414, 518, 83], [390, 844, 34, 137, 130]])(
  'preserves down-table scale after a 1.6 m diagonal recovery at %i×%i', (w, h, top, bottom, minimum) => {
    const score = { top: top / h, bottom: bottom / h, right: 0.42 }
    const subjects = state(0).players
    subjects[0].position = { x: -1.6, y: 0, z: 3.5 }
    const camera = new BroadcastRig().frame({ shot: 'wide', subjects, score }, w / h)
    const edge = (x: number) => new Vector3(x, 0.76, 1.37).project(camera).x * w / 2
    expect(edge(0.7625) - edge(-0.7625)).toBeGreaterThan(minimum)
  })

it('restores the shared lens when a different director takes over for replay', () => {
  const camera = new PerspectiveCamera()
  const live = new BroadcastRig(1, camera)
  const replay = new BroadcastRig(1, camera)
  const score = { top: 0.77, bottom: 0.95, right: 0.39 }
  live.frame({ shot: 'wide', score, subjects: state(0).players }, 16 / 9)
  expect(camera.view?.enabled).toBe(true)
  const cue = { shot: 'contact' as const, impact: event.position, ball: event.position, relativeTime: 0 }
  replay.frame(cue, 16 / 9)
  expect(camera.view?.enabled).toBe(false)
  expect(new Vector3().copy(event.position).project(camera).y).toBeCloseTo(0, 10)
})

it('avoids rapid camera cuts near the tablet threshold without delaying a true rotation', () => {
  const module = createModule({ camera: new PerspectiveCamera() } as StudioContext)
  const shots = [550, 557, 554, 590, 560, 550].map((height, i) => {
    module.resize(640, height)
    module.frame(state(i))
    return module.shot
  })
  expect(shots).toEqual(['sideline', 'sideline', 'sideline', 'wide', 'wide', 'sideline'])
})

it('does not carry a deep down-table zoom across an explicit view cut', () => {
  const camera = new PerspectiveCamera()
  const live = createModule({ camera } as StudioContext)
  live.resize(1280, 720)
  live.frame(state(0))
  const fov = camera.fov
  live.setView('court')
  const deep = state(4)
  deep.players[0].position.z = 3.9
  live.frame(deep)
  expect(camera.fov).toBeGreaterThan(fov)
  live.setView('broadcast')
  live.frame(state(5))
  expect(camera.fov).toBeCloseTo(fov, 8)
})

it.each([0, 1] as const)('keeps the animated head of winner %i near the upper third', winner => {
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  const rig = new Group()
  const head = new Group()
  rig.name = 'studio.animation.' + winner
  head.name = 'Head'
  rig.add(head)
  scene.add(rig)
  const live = createModule({ camera, scene } as StudioContext)
  live.resize(960, 540)
  const point = state(HZ, 'point')
  rig.position.copy(point.players[winner].position)
  live.event({ ...event, side: winner })
  for (let i = 0; i < 45; i++) {
    head.position.set(0, 1.58 - 0.06 * i / 44, 0)
    point.tick = HZ + 48 + 4 * i
    live.frame(point)
    const mark = head.getWorldPosition(new Vector3()).project(camera)
    expect((1 - mark.y) / 2).toBeGreaterThan(0.32)
    expect((1 - mark.y) / 2).toBeLessThan(0.38)
    expect((winner === 0 ? -1 : 1) * mark.x).toBeGreaterThan(0.14)
  }
})

it.each([[390, 844, 182], [390, 480, 172], [568, 320, 102]])(
  'keeps a readable face clear of upper graphics at %i×%i', (w, h, panel) => {
    const rig = new BroadcastRig()
    const player = { ...zero, z: 1.9 }
    const head = { ...player, y: 1.59 }
    const camera = rig.frame({ shot: 'reaction', player, head, elapsed: 0.2, titleBottom: panel / h }, w / h)
    const crown = new Vector3(0, 1.77, 1.9).project(camera)
    const chin = new Vector3(0, 1.47, 1.9).project(camera)
    expect((1 - crown.y) * h / 2).toBeGreaterThan(panel + 0.021 * h)
    expect((crown.y - chin.y) / 2).toBeGreaterThan(0.19)
    expect(Math.abs(crown.x)).toBeLessThan(0.4)
  })

it.each([[390, 844], [630, 844], [800, 450]])('keeps the recovering blade and face in the reaction at %i×%i', (w, h) => {
  for (const sign of [1, -1]) {
    const player = { x: 0, y: 0, z: sign * 1.92 }
    const head = { x: 0, y: 1.56, z: sign * 1.87 }
    const rig = new BroadcastRig()
    for (const elapsed of [0, 0.4, 0.79]) {
      const camera = rig.frame({ shot: 'reaction', player, head, elapsed, titleBottom: w < h ? 0.216 : 0.13 }, w / h)
      const face = new Vector3().copy(head).project(camera)
      expect(face.x * sign).toBeLessThan(-0.1)
      expect(Math.abs(face.x)).toBeLessThan(0.4)
      // Native recovery ends with a vertical blade at this offset from the feet.
      for (const edge of [-0.075, 0.075]) {
        const blade = new Vector3(sign * 0.31 + edge, 0.921, sign * 1.57).project(camera)
        expect(Math.abs(blade.x)).toBeLessThan(0.99)
        expect(blade.y).toBeGreaterThan(-0.92)
      }
    }
  }
})

it('protects the face beside a compact score and leaves the grip above the lower title', () => {
  const score = { top: 13 / 320, bottom: 102 / 320, right: 245 / 568 }
  const rig = new BroadcastRig()
  for (const sign of [-1, 1]) {
    const player = { x: 0, y: 0, z: sign * 1.92 }
    const head = { x: 0, y: 1.56, z: sign * 1.87 }
    const camera = rig.frame({ shot: 'reaction', player, head, score, elapsed: 0.25 }, 568 / 320)
    const face = new Vector3().copy(head).project(camera)
    const grip = new Vector3(sign * 0.31, 0.79, sign * 1.57).project(camera)
    expect((1 + face.x) * 284).toBeGreaterThan(245 + 28)
    expect((1 - grip.y) * 160).toBeLessThan(274 - 8)
  }
})

it('holds the net in normal play and follows a retreat with a limited pan and zoom', () => {
  const follow = (fps: number) => {
    const rig = new BroadcastRig()
    const subjects = state(0).players
    const cue = { shot: 'sideline' as const, subjects, dt: 1 / fps }
    const camera = rig.frame(cue, 16 / 9)
    const base = camera.matrixWorld.clone()
    const lens = camera.fov
    for (let i = 0; i < fps; i++) {
      subjects[0].position.z = 1.9 + 0.25 * Math.sin(12 * i / fps)
      rig.frame(cue, 16 / 9)
      expect(camera.matrixWorld.equals(base)).toBe(true)
    }
    subjects[0].position.z = 3.5
    for (let i = 0; i < fps; i++) rig.frame(cue, 16 / 9)
    const centre = new Vector3(0, 0.76, 0).project(camera).x
    expect(centre).toBeGreaterThan(0.05)
    expect(centre).toBeLessThan(0.09)
    expect(camera.fov - lens).toBeGreaterThan(0.8)
    expect(camera.fov - lens).toBeLessThan(1.5)
    return centre
  }
  expect(follow(30)).toBeCloseTo(follow(120), 8)
})

it('pairs a held-point replay with its camera and restores live priority on release', () => {
  const camera = new PerspectiveCamera()
  const director = createModule({ camera } as StudioContext)
  director.resize(960, 540)
  const history = new ReplayBuffer<Snapshot>(2 * HZ, structuredClone)
  for (let i = 1; i <= 2 * HZ; ++i) history.record(i / HZ, state(i))
  const clip = createReplay(history, { ...event, kind: 'paddle' })!
  const held = state(3 * HZ, 'point')
  const before = structuredClone(held)
  director.event({ ...event, tick: held.tick - 50 })
  director.frame(held)
  expect(director.shot).toBe('reaction')
  const playback = { clip, heldTick: held.tick, elapsed: clip.impactTime }
  for (const [elapsed, shot] of [[0, 'approach'], [clip.impactTime, 'contact'],
    [clip.duration - 0.01, 'follow'], [clip.duration, 'sideline']] as const) {
    const frame = director.selectFrame(held, { ...playback, elapsed })
    director.frame(frame)
    expect(director.shot).toBe(shot)
    if (elapsed === clip.duration) expect(frame).toBe(held)
  }
  expect(held).toEqual(before)
  for (const current of [state(held.tick), state(held.tick, 'ready'), state(held.tick + 1, 'point')]) {
    expect(director.selectFrame(current, playback)).toBe(current)
  }
  director.selectFrame(held, playback)
  director.frame(state(held.tick + 1))
  expect(director.shot).toBe('sideline')
})

it.each([[390, 844], [740, 440]])('holds the landing before a cut and on replay exit at %i×%i', (w, h) => {
  const history = new ReplayBuffer<Snapshot>(HZ + 1, s => s)
  for (let i = 0; i <= HZ; ++i) history.record(i / HZ, state(i))
  const clip = createReplay(history, { ...event, kind: 'paddle', tick: HZ / 2 })!
  const camera = new PerspectiveCamera()
  const director = createModule({ camera } as StudioContext)
  director.resize(w, h)
  director.event(event)
  const held = state(HZ + 47, 'point')
  held.ball.position = { x: 0.59, y: 0.02, z: 4.36 }
  const ball = new Vector3().copy(held.ball.position)
  director.frame(held)
  const first = ball.clone().project(camera)
  expect(Math.abs(first.x)).toBeLessThan(0.901)
  expect(Math.abs(first.y)).toBeLessThan(0.881)
  for (const exit of [undefined, clip.duration]) {
    const playback = { clip, heldTick: held.tick, elapsed: clip.impactTime }
    director.frame(director.selectFrame(held, playback))
    expect(director.shot).toBe('contact')
    director.frame(director.selectFrame(held, exit === undefined ? undefined : { ...playback, elapsed: exit }))
    expect(ball.clone().project(camera).distanceTo(first)).toBeLessThan(1e-8)
    director.frame(held)
    expect(ball.clone().project(camera).distanceTo(first)).toBeLessThan(1e-8)
  }
  director.frame(state(held.tick + 1, 'point'))
  expect(director.shot).toBe(w < h ? 'wide' : 'sideline')
  const released = ball.clone().project(camera)
  expect(released.distanceTo(first)).toBeLessThan(0.01)
})

describe('point highlights', () => {
  const paddle = (tick: number): StudioEvent => ({ ...event, tick, kind: 'paddle' })
  function rally(skip = -1) {
    const history = new ReplayBuffer<Snapshot>(HZ, frame => frame)
    for (let i = 1; i <= HZ; ++i) {
      if (i !== skip) history.record(i / HZ, state(i, i === HZ ? 'point' : i === 10 ? 'ready' : 'rally'))
    }
    return history
  }
  it('finds the last stroke before the result independent of delivery order or winner', () => {
    const hit = { ...paddle(180), side: 0 } as const
    const clip = createPointReplay(rally(), [paddle(HZ + 1), hit, paddle(45)], event)!
    expect(clip.impactTick).toBe(180)
    expect(clip.frame(clip.impactTime).state.tick).toBe(180)
    expect(clip.frame(clip.duration).state.tick).toBe(HZ - 1)
  })
  it('skips missing results, lets, dropped frames and strokes from previous points', () => {
    expect(createPointReplay(rally(HZ), [paddle(180)], event)).toBeUndefined()
    expect(createPointReplay(rally(), [paddle(180)], { ...event, kind: 'let' })).toBeUndefined()
    expect(createPointReplay(rally(190), [paddle(180)], event)).toBeUndefined()
    expect(createPointReplay(rally(), [paddle(9)], event)).toBeUndefined()
  })
})

it.each(['follow', 'approach'] as const)('protects replay %s from the held scoreboard', shot => {
  const rig = new BroadcastRig()
  for (const score of [{ top: 0.72, bottom: 0.96, right: 0.37 }, { top: 0.04, bottom: 0.29, right: 0.48 }]) {
    for (const aspect of [390 / 844, 740 / 440, 16 / 9]) {
      for (const ball of [{ x: 0.1, y: 0.03, z: 3.25 }, { x: -0.6, y: 2.5, z: 1.95 }]) {
        const cue = { shot, ball, score, impact: event.position, relativeTime: 0.7, athletes: state(1).players }
        const camera = rig.frame(cue, aspect)
        const y = (1 - new Vector3().copy(ball).project(camera).y) / 2
        if (score.top > 0.5) expect(y).toBeLessThan(score.top - 0.018)
        else expect(y).toBeGreaterThan(score.bottom + 0.018)
      }
    }
  }
})

it('frames an off-centre landing before the cut without a late zoom', () => {
  const history = new ReplayBuffer<Snapshot>(HZ + 1, s => s)
  for (let i = 0; i <= HZ; i++) {
    const sample = state(i)
    const t = i / (HZ * 0.95)
    sample.ball.position = { x: t, y: 1 - 0.97 * t * t, z: -1.5 + 4.7 * t }
    history.record(i / HZ, sample)
  }
  const clip = createReplay(history, { ...event, tick: 0, kind: 'paddle' })!
  const rig = new BroadcastRig()
  const score = { top: 0.774, bottom: 0.96, right: 0.3 }
  const fields: number[] = []
  for (let i = 0; i / 60 < clip.duration; i++) {
    const { cue, ball } = clip.frame(i / 60)
    if (cue.shot !== 'follow') continue
    const camera = rig.frame({ ...cue, score }, 740 / 440)
    fields.push(camera.fov)
    const p = new Vector3().copy(ball).project(camera)
    expect(Math.abs(p.x)).toBeLessThan(0.9)
    expect((1 - p.y) / 2).toBeLessThan(score.top - 0.018)
  }
  expect(fields.length).toBeGreaterThan(70)
  expect(Math.max(...fields) - Math.min(...fields)).toBeLessThan(0.01)
})

describe('native review cursor', () => {
  const point = { ...event, tick: 1200 }
  const hit: StudioEvent = { ...event, tick: 1100, kind: 'paddle' }
  function read(tick: number) {
    return {
      state: state(tick, tick === point.tick ? 'point' : 'rally'),
      events: tick === point.tick ? [point] : tick === hit.tick ? [hit] : [],
    }
  }
  it('pulls exact chronological ticks once and detaches the edit for seeking', () => {
    let next = point.tick - HZ * 4
    const clip = createReviewReplay((tick, alpha) => {
      expect(alpha).toBe(1)
      expect(tick).toBe(next++)
      return read(tick)
    }, 0, point)!
    expect(clip.frame(clip.impactTime).state.tick).toBe(hit.tick)
    expect(clip.frame(0).state.tick).toBe(hit.tick - 300)
    expect(next).toBe(point.tick + 1)
  })
  it('rejects an expired return, a stale cursor, missing packets or the wrong result', () => {
    expect(createReviewReplay(read, hit.tick + 1, point)).toBeUndefined()
    expect(createReviewReplay(tick => read(tick + 1), hit.tick, point)).toBeUndefined()
    expect(createReviewReplay(t => t === 1138 ? null : read(t), 1070, point)).toBeUndefined()
    expect(createReviewReplay(read, 1040, { ...point, side: 0 })).toBeUndefined()
  })
})

it.each([[0, 200], [-1.6, 150], [1.6, 110]])('retains a readable phone table at x=%i m', (dx, min) => {
  const subjects = state(1).players
  subjects[0].position = { x: dx, y: 0, z: 1.92 + Math.abs(dx) }
  const camera = new BroadcastRig().frame({
    shot: 'wide', subjects, score: { top: 0.04, bottom: 0.15, right: 0.57 },
  }, 390 / 844)
  const edge = (x: number) => new Vector3(x, 0.76, 1.37).project(camera).x * 195
  expect(edge(0.7625) - edge(-0.7625)).toBeGreaterThan(min)
  for (const { position } of subjects) {
    for (const x of [-0.46, 0.46]) for (const y of [0, 2]) for (const z of [-0.22, 0.22]) {
      const corner = new Vector3(x, y, z)
      const p = corner.add(position).project(camera)
      expect(Math.abs(p.x)).toBeLessThan(0.901)
    }
  }
})

it('centres a phone service lane and holds the lens through the toss', () => {
  const rig = new BroadcastRig()
  const subjects = state(0).players
  const score = { top: 0.04, bottom: 0.14, right: 0.57 }
  let first: number | undefined
  for (let i = 0; i <= 24; ++i) {
    const ball = { x: -0.16, y: 1.02 + 0.27 * Math.sin(Math.PI * i / 24), z: 1.54 }
    const camera = rig.frame({ shot: 'wide', subjects, ball, score, dt: 1 / 60 }, 390 / 844)
    const centre = new Vector3(0, 0.76, 0).project(camera)
    expect(Math.abs(centre.x) * 195).toBeLessThan(4)
    first ??= camera.fov
    expect(camera.fov).toBe(first)
    expect(camera.fov).toBeLessThan(41)
  }
})

it('avoids a lens jump on a one-pixel resize across square during recovery', () => {
  const subjects = state(0).players
  subjects[0].position = { x: 2.1, y: 0, z: 3.9 }
  const score = { top: 0.04, bottom: 0.22, right: 0.46 }
  const rig = new BroadcastRig()
  let last: number | undefined
  for (let h = 670; h >= 440; h--) {
    const camera = rig.frame({ shot: 'wide', subjects, score }, 520 / h)
    const x = new Vector3(0, 0.76, 0).project(camera).x * 260
    if (last !== undefined) expect(Math.abs(x - last)).toBeLessThan(1.75)
    last = x
  }
})

it('shares a fast sidestep between pan and zoom on a tall phone', () => {
  const rig = new BroadcastRig()
  const score = { top: 0.04, bottom: 0.14, right: 0.57 }
  const subjects = state(0).players
  let last: number | undefined
  for (let frame = 0; frame <= 32; frame++) {
    const x = 0.045 * frame
    subjects[0].position = { x, y: 0, z: 1.92 + x * 0.63 }
    const camera = rig.frame({ shot: 'wide', subjects, score, dt: 1 / 60 }, 390 / 844)
    const netX = new Vector3(0, 0.76, 0).project(camera).x * 195
    if (last !== undefined) expect(Math.abs(netX - last)).toBeLessThan(4.9)
    last = netX
  }
})

it('keeps the overhead banks out of a deep phone retreat while protecting the far player', () => {
  const rig = new BroadcastRig()
  const score = { top: 0.04, bottom: 0.15, right: 0.57 }
  for (const aspect of [0.39, 390 / 844, 0.58, 0.7]) for (const dx of [-2.6, 2.6]) {
    const subjects = state(0).players
    subjects[0].position = { x: dx, y: 0, z: 3.9 }
    const camera = rig.frame({ shot: 'wide', subjects, score }, aspect)
    const rail = new Vector3(-1.65, 6.93, 4.61).project(camera)
    expect(rail.y).toBeGreaterThan(1)
    const head = new Vector3(-0.46, 2, -2.12).project(camera)
    expect((1 - head.y) / 2).toBeGreaterThan(score.bottom + 0.0179)
  }
})

it('keeps the net in the middle third during a long diagonal mobile recovery', () => {
  const subjects = state(1).players
  subjects[0].position = { x: 2.55, y: 0, z: 3.75 }
  const camera = new BroadcastRig().frame({
    shot: 'wide', subjects, score: { top: 0.04, bottom: 0.14, right: 0.57 },
  }, 390 / 844)
  expect(Math.abs(new Vector3(0, 0.76, 0).project(camera).y)).toBeLessThan(1 / 3)
})

it.each([['sideline', 800 / 450], ['wide', 390 / 844]] as const)(
  'tracks the descent to a wide floor call from the %s mount', (shot, aspect) => {
    const rig = new BroadcastRig()
    const subjects = state(0).players
    const score = { top: 0.04, bottom: 0.15, right: 0.54 }
    for (let i = 0; i <= 170; ++i) {
      const t = i / 170
      const ball = { x: 1.78 + 1.56 * t, y: 2.01 - 1.99 * t * t, z: -0.38 - 1.6 * t }
      const camera = rig.frame({ shot, subjects, score, dt: 1 / HZ, ball }, aspect)
      const p = new Vector3().copy(ball).project(camera)
      expect(Math.abs(p.x)).toBeLessThan(0.901)
      expect(Math.abs(p.y)).toBeLessThan(0.881)
    }
  })

it('keeps an off-axis return visible without a lens snap after a point in player view', () => {
  const camera = new PerspectiveCamera()
  const director = createModule({ camera } as StudioContext)
  director.setView('player')
  director.resize(390, 844)
  for (let tick = 1; tick <= 171; ++tick) {
    const t = (tick - 1) / 170
    const pose = state(tick)
    pose.ball.position = { x: 1.78 + 1.56 * t, y: 2.01 - 1.99 * t * t, z: -0.38 - 1.6 * t }
    director.frame(pose)
    const p = new Vector3().copy(pose.ball.position).project(camera)
    expect(Math.abs(p.x)).toBeLessThan(0.901)
    expect(Math.abs(p.y)).toBeLessThan(0.881)
  }
  const lens = camera.fov
  director.frame(state(172, 'point'))
  expect(lens - camera.fov).toBeLessThanOrEqual(24 / HZ + 1e-6)
})

it.each(['player', 'wide'] as const)('leaves the receiver below the portrait point banner on %s', shot => {
  const subjects = state(0).players
  const cue = { shot, subjects, titleBottom: 0.22, score: { top: 0.04, bottom: 0.14, right: 0.55 },
    player: subjects[0].position, opponent: subjects[1].position }
  const camera = new BroadcastRig().frame(cue, 390 / 844)
  const head = new Vector3(0, 1.9, -1.9).project(camera)
  const toe = new Vector3(0, 0, 2.12).project(camera)
  expect((1 - head.y) / 2).toBeGreaterThan(0.238)
  expect((1 - toe.y) / 2).toBeLessThan(0.94)
})

it('clears the near board with the full ball on the final native frame before the floor call', () => {
  const ball = { x: 3.33, y: 0.032, z: -2.08 }
  const camera = new BroadcastRig().frame({ shot: 'sideline', subjects: state(0).players, ball }, 16 / 9)
  const eye = camera.position
  const fraction = (4.2 - ball.x) / (eye.x - ball.x)
  const lowRay = ball.y - 0.02 + fraction * (eye.y - ball.y + 0.02)
  expect(lowRay).toBeGreaterThan(0.82)
})

it('opens the lens gradually on a wide native descent without moving for routine exchanges', () => {
  const rig = new BroadcastRig()
  let last = 0
  let peak = 0
  for (let tick = 0; tick <= 180; tick++) {
    const t = tick / 180
    const ball = { x: 1.68 + 1.65 * t, y: 2.01 - 1.98 * t * t, z: -0.31 - 1.77 * t }
    const camera = rig.frame({ shot: 'sideline', subjects: state(0).players, ball, dt: 1 / HZ }, 16 / 9)
    if (last) peak = Math.max(peak, Math.abs(last - camera.fov) * HZ)
    last = camera.fov
  }
  expect(peak).toBeLessThan(15)
  const edge = (z: number) => new Vector3(0.7625, 0.76, z).project(rig.camera).x
  expect((edge(-1.37) - edge(1.37)) / 2).toBeGreaterThan(0.247)
})

it('keeps a short landing above the lower score without moving on a playable return', () => {
  const score = { top: 350 / 450, bottom: 432 / 450, right: 223 / 800 }
  for (const side of [1, -1] as const) {
    const rig = new BroadcastRig(side)
    const cue = { shot: 'sideline', subjects: state(0).players, score, dt: 1 / HZ } as const
    const net = new Vector3(0, 0.76, 0)
    let previous = net.clone().project(rig.frame(cue, 16 / 9)).y
    for (let i = 0; i <= 60; ++i) {
      const t = i / 60
      const ball = { x: side * (0.8 + 0.16 * t), y: 0.82 - 0.52 * t - 0.28 * t * t, z: side * (2.23 + 0.95 * t) }
      const camera = rig.frame({ ...cue, ball }, 16 / 9)
      const current = net.clone().project(camera).y
      if (ball.y >= 0.76) expect(current).toBe(previous)
      expect(Math.abs(current - previous) * 225).toBeLessThan(1.5)
      const rim = new Vector3(ball.x, ball.y - 0.02, ball.z).project(camera)
      expect((1 - rim.y) / 2).toBeLessThan(score.top - 0.015)
      previous = current
    }
  }
})

it('compensates a limited tilt when the compact landscape score sits above the near player', () => {
  const rig = new BroadcastRig()
  const subjects = state(0).players
  const score = { top: 0.04, bottom: 0.31, right: 0.41 }
  let last = 0
  for (let tick = 0; tick <= 180; tick++) {
    const t = tick / 180
    const ball = { x: 1.68 + 1.65 * t, y: 2.01 - 1.98 * t * t, z: -0.31 - 1.77 * t }
    const camera = rig.frame({ shot: 'sideline', subjects, score, ball, dt: 1 / HZ }, 568 / 320)
    const head = new Vector3(-0.46, 1.9, 2.12).project(camera)
    expect((1 - head.y) / 2).toBeGreaterThan(score.bottom + 0.0119)
    if (last) expect(Math.abs(last - camera.fov) * HZ).toBeLessThan(28)
    last = camera.fov
  }
})

it.each(['player', 'wide'] as const)('releases the %s pan smoothly on a wide floor decision', shot => {
  const subjects = state(0).players
  const cue = { shot, subjects, dt: 1 / HZ, score: { top: 0.04, bottom: 0.14, right: 0.55 },
    player: subjects[0].position, opponent: subjects[1].position }
  const rig = new BroadcastRig()
  let net = 0
  let fov = 0
  for (let tick = 0; tick <= 180; tick++) {
    const t = tick / 180
    const ball = { x: 1.68 + 1.65 * t, y: 2.01 - 1.98 * t * t, z: -0.31 - 1.77 * t }
    const camera = rig.frame({ ...cue, ball }, 390 / 844)
    if (fov) expect(Math.abs(fov - camera.fov) * HZ).toBeLessThan(49)
    fov = camera.fov
    net = new Vector3(0, 0.76, 0).project(camera).x
  }
  const camera = rig.frame(cue, 390 / 844)
  const x = new Vector3(0, 0.76, 0).project(camera).x
  expect(Math.abs(x - net) * 195).toBeLessThan(1)
})

it('includes the final pre-decision pose on a high return without lengthening individual stroke edits', () => {
  const history = new ReplayBuffer<Snapshot>(500, x => x)
  const hit = { ...event, tick: 399, kind: 'paddle' } as const
  const point = { ...event, tick: 685 }
  for (let tick = 290; tick <= point.tick; ++tick) {
    history.record(tick / HZ, state(tick, tick === point.tick ? 'point' : 'rally'))
  }
  const stroke = createReplay(history, hit)!
  const full = createPointReplay(history, [hit], point)!
  expect(stroke.frame(stroke.duration).state.tick).toBe(627)
  expect(full.frame(full.duration).state.tick).toBe(684)
  expect(full.frame(full.duration).state.phase).toBe('rally')
  expect(full.impactTime).toBe(stroke.impactTime)
  expect(full.at(full.duration - 0.01).shot).toBe('follow')
})

it('uses the same inside corner throughout a replay if the low sideline camera would lose the floor', () => {
  for (const side of [-1, 1] as const) for (const z of [-2.08, 2.08]) {
    const finish = { x: side * 3.33, y: 0.032, z }
    const rig = new BroadcastRig(side)
    const cue = { shot: 'follow', finish, impact: event.position, relativeTime: 0.35,
      athletes: state(0).players, score: { top: 0.774, bottom: 0.96, right: 0.3 } } as const
    const first = rig.frame({ ...cue, ball: event.position }, 740 / 440).position.clone()
    const camera = rig.frame({ ...cue, ball: finish }, 740 / 440)
    expect(camera.position.equals(first)).toBe(true)
    expect(side * first.x).toBeGreaterThan(0)
    expect(side * first.x).toBeLessThan(4.2)
    expect(first.z * z).toBeLessThan(0)
    const end = new Vector3().copy(finish).project(camera)
    expect(Math.abs(end.x)).toBeLessThan(0.9)
    expect((1 - end.y) / 2).toBeLessThan(0.756)
  }
})

it('uses the long axis of the phone for the pre-contact replay', () => {
  const players = state(0).players
  for (const side of [-1, 1] as const) {
    const camera = new BroadcastRig(side).frame({
      shot: 'approach', ball: event.position, impact: event.position, relativeTime: -0.35,
      athletes: players, score: { top: 0.04, bottom: 0.14, right: 0.57 },
    }, 390 / 844)
    expect(camera.fov).toBeLessThan(62)
    for (const { position } of players) {
      const crown = new Vector3(position.x, 1.9, position.z).project(camera)
      const foot = new Vector3().copy(position).project(camera)
      expect((crown.y - foot.y) * 422).toBeGreaterThan(140)
      expect((1 - crown.y) / 2).toBeGreaterThan(0.16)
    }
  }
})

it('looks into the opening service on a phone and keeps the approach continuous through square', () => {
  const rig = new BroadcastRig()
  const previous = new Vector3()
  for (let i = 0; i <= 60; ++i) {
    const camera = rig.frame({
      shot: 'approach', ball: event.position, impact: event.position, relativeTime: -1,
    }, 0.48 + i * 0.01)
    if (i === 0) expect(camera.position.z).toBeLessThan(-6)
    else expect(camera.position.distanceTo(previous)).toBeLessThan(0.35)
    previous.copy(camera.position)
  }
})

it('keeps the landing in shot without an extreme portrait follow lens', () => {
  for (const x of [-3.33, 3.33]) for (const z of [-2.08, 2.08]) {
    const finish = { x, y: 0.032, z }
    const players = state(0).players
    const camera = new BroadcastRig().frame({
      shot: 'follow', impact: event.position, relativeTime: 1.19, ball: finish, finish,
      athletes: players, score: { top: 0.04, bottom: 0.14, right: 0.57 },
    }, 390 / 844)
    expect(camera.fov).toBeLessThan(84)
    const p = new Vector3().copy(finish).project(camera)
    expect(Math.abs(p.x)).toBeLessThan(0.9)
    for (const { position } of players) {
      const crown = new Vector3(position.x, 1.9, position.z).project(camera)
      const foot = new Vector3().copy(position).project(camera)
      expect((crown.y - foot.y) * 422).toBeGreaterThan(96)
    }
  }
})

it('uses a steep portrait insert with a readable ball and room for the lower edge of the blade', () => {
  for (const z of [-1.65, 1.3]) {
    const impact = { x: 0.1, y: 0.95, z }
    const camera = new BroadcastRig().frame({
      shot: 'contact', relativeTime: 0, impact, ball: impact,
      score: { top: 0.04, bottom: 0.14, right: 0.57 },
    }, 390 / 844)
    expect(camera.position.y).toBeGreaterThan(4)
    const p = new Vector3().copy(impact).project(camera)
    expect(p.y).toBeGreaterThan(0.1)
    expect(p.y).toBeLessThan(0.19)
    const bottom = new Vector3(impact.x, impact.y - 0.25, z).project(camera)
    expect(bottom.y).toBeGreaterThan(-0.62)
  }
})

it('keeps a full throw through the tablet follow transition at both ends', () => {
  for (const side of [-1, 1] as const) for (const z of [-3.9, 3.9]) {
    const rig = new BroadcastRig(side)
    const finish = { x: 0.95, y: 0.03, z }
    for (let width = 390; width <= 930; width += 10) {
      const camera = rig.frame({ shot: 'follow', impact: event.position, relativeTime: 0.91,
        athletes: state(0).players, finish, ball: finish,
        score: { top: 0.04, bottom: 0.14, right: 0.57 } }, width / 844)
      expect(Math.hypot(camera.position.x, camera.position.z)).toBeGreaterThan(5.75)
      const p = new Vector3().copy(finish).project(camera)
      expect(Math.abs(p.x)).toBeLessThan(0.9)
      expect(p.y).toBeLessThan(0.69)
    }
  }
})

it.each(['wide', 'player'] as const)('settles the %s vertical crop after a return behind the near player', shot => {
  const rig = new BroadcastRig()
  const subjects = state(0).players
  const cue = { shot, subjects, dt: 1 / HZ, score: { top: 0.04, bottom: 0.137, right: 0.57 },
    player: subjects[0].position, opponent: subjects[1].position }
  const ball = { x: -0.65, y: 0.032, z: 4.48 }
  const before = rig.frame({ ...cue, ball }, 390 / 844)
  const net = new Vector3(0, 0.76, 0).project(before).y
  const after = rig.frame({ ...cue, titleBottom: 0.216 }, 390 / 844)
  expect(Math.abs(new Vector3(0, 0.76, 0).project(after).y - net) * 422).toBeLessThan(2)
  expect((1 - new Vector3(0, 1.9, -1.9).project(after).y) / 2).toBeGreaterThan(0.23)
})

it.each(['wide', 'player'] as const)('leads a high return toward the %s camera before the late descent', shot => {
  const rig = new BroadcastRig()
  const subjects = state(0).players
  const cue = { shot, subjects, dt: 1 / HZ, score: { top: 0.04, bottom: 0.137, right: 0.57 },
    player: subjects[0].position, opponent: subjects[1].position }
  let lens = 0
  for (let i = 0; i <= 204; ++i) {
    const t = i / 204
    const ball = { x: 0.34 - t, y: 2.746 - 2.714 * t * t, z: 1.73 + 3.3 * t - 0.55 * t * t }
    const camera = rig.frame({ ...cue, ball }, 390 / 844)
    if (lens) expect(Math.abs(camera.fov - lens) * HZ).toBeLessThan(52)
    const p = new Vector3().copy(ball).project(camera)
    expect(Math.abs(p.y)).toBeLessThan(0.881)
    lens = camera.fov
  }
  expect(lens).toBeLessThan(shot === 'player' ? 82 : 60)
})

it('keeps the top of a deep lob below the compact left score in broadcast', () => {
  const rig = new BroadcastRig()
  const score = { top: 0.04, bottom: 90 / 320, right: 215 / 568 }
  for (let i = -100; i < 160; ++i) {
    const t = i / HZ
    const ball = { x: 0.34 - 1.04 * t, y: 2.746 - 4.6 * t * t, z: 1.73 + 3.96 * t - t * t }
    const camera = rig.frame({ shot: 'sideline', subjects: state(0).players, score, ball, dt: 1 / HZ }, 568 / 320)
    const rim = new Vector3().copy(ball).add(new Vector3(0, 0.02, 0)).project(camera)
    if ((1 + rim.x) / 2 < score.right) expect((1 - rim.y) / 2).toBeGreaterThan(score.bottom + 0.024)
    const foot = new Vector3(0.46, 0, 2.12).project(camera)
    expect(foot.y).toBeGreaterThan(-0.88)
  }
})

it('frames the whole player shuffle before each replay cut even after a rewind', () => {
  const history = new ReplayBuffer<Snapshot>(420, x => x)
  for (let tick = 0; tick < 420; ++tick) {
    const pose = state(tick)
    pose.players[1].position.x = Math.sin(tick / 26) * 0.45
    pose.players[0].position.z += 0.42 * Math.sin(tick / 30)
    history.record(tick / HZ, pose)
  }
  const clip = createReplay(history, { ...event, kind: 'paddle', tick: 210 })!
  history.clear()
  const rig = new BroadcastRig()
  const byShot = new Map<string, number>()
  for (let frame = 0; frame / 60 < clip.duration; ++frame) {
    const { cue } = clip.frame(frame / 60)
    if (cue.shot !== 'approach' && cue.shot !== 'follow') continue
    const camera = rig.frame({ ...cue, score: { top: 0.04, bottom: 0.14, right: 0.57 } }, 390 / 844)
    const initial = byShot.get(cue.shot) ?? camera.fov
    expect(camera.fov).toBeCloseTo(initial, 8)
    byShot.set(cue.shot, initial)
  }
  expect(byShot.size).toBe(2)
})

it('looks back toward the net for a deep portrait landing at either end', () => {
  for (const z of [-4.48, 4.48]) {
    const finish = { x: -0.66, y: 0.03, z }
    const camera = new BroadcastRig().frame({
      shot: 'follow', ball: finish, finish, impact: event.position, relativeTime: 1,
      athletes: state(0).players, score: { top: 0.04, bottom: 0.14, right: 0.57 },
    }, 390 / 844)
    expect(Math.sign(z) * camera.position.z).toBeGreaterThan(6)
    expect(camera.position.y).toBeGreaterThan(5)
    const floor = new Vector3().copy(finish).project(camera)
    expect(Math.abs(floor.x)).toBeLessThan(0.9)
    expect(floor.y).toBeGreaterThan(-0.88)
  }
})

it('clears the near shoulder in the high portrait lead-in without changing the landscape mount', () => {
  const rig = new BroadcastRig()
  const cue = { shot: 'approach', impact: event.position, ball: event.position, relativeTime: -0.7 } as const
  const phone = rig.frame(cue, 390 / 844)
  expect(phone.position.y).toBeGreaterThan(6.68)
  const tablet = rig.frame(cue, 630 / 844)
  expect(tablet.position.y).toBeGreaterThan(4.6)
  expect(rig.frame(cue, 740 / 440).position.y).toBeCloseTo(2.88)
})

it('leads the full departing ball past compact replay scores at both UI scales', () => {
  const impact = { x: 0.75, y: 0.92, z: -1.42 }
  for (const score of [{ top: 0.04, bottom: 0.281, right: 0.379 }, { top: 0.04, bottom: 0.321, right: 0.432 }]) {
    const rig = new BroadcastRig()
    for (let step = 0; step <= 40; ++step) {
      const t = step / 40
      const ball = { x: 0.74, y: 0.96 + 0.285 * t, z: -1.37 + 0.327 * t }
      const camera = rig.frame({
        shot: 'contact', impact, ball, relativeTime: 0.045 * t, halfSpan: 0.045, score,
      }, 568 / 320)
      const p = new Vector3().copy(ball).project(camera)
      const fromBoard = ((1 + p.x) / 2 - score.right) * 568
      const belowBoard = ((1 - p.y) / 2 - score.bottom) * 320
      expect(Math.max(fromBoard, belowBoard)).toBeGreaterThan(11)
    }
  }
})

it('opens the high replay lens before the lob enters a compact upper scoreboard', () => {
  const history = new ReplayBuffer<Snapshot>(360, x => x)
  for (let tick = 0; tick <= 348; ++tick) {
    const pose = state(tick, tick === 348 ? 'point' : 'rally')
    const s = (tick - 143) / HZ
    pose.ball.position = { x: 0.34 - s, y: 2.75 - 3.73 * s * s, z: 1.73 + 3.95 * s - 0.84 * s * s }
    history.record(tick / HZ, pose)
  }
  const hit = { ...event, tick: 0, kind: 'paddle' } as const
  const clip = createPointReplay(history, [hit], { ...event, tick: 348 })!
  const rig = new BroadcastRig()
  const fields = []
  for (let i = 0; i / 30 < clip.duration; i++) {
    const { cue } = clip.frame(i / 30)
    if (cue.shot !== 'follow') continue
    const camera = rig.frame({ ...cue, score: { top: 0.04, bottom: 0.32, right: 0.43 } }, 568 / 320)
    fields.push(camera.fov)
    const p = new Vector3().copy(cue.ball).project(camera)
    expect((1 - p.y) / 2).toBeGreaterThan(0.338)
  }
  expect(fields.length).toBeGreaterThan(50)
  expect(Math.max(...fields) - Math.min(...fields)).toBeLessThan(0.1)
})

it('spends the empty side of a tablet replay on the recorded deep finish without moving the lens', () => {
  const players = state(0).players
  const finish = { x: -0.66, y: 0.032, z: 4.48 }
  const apex = { x: 0.34, y: 2.77, z: 1.73 }
  const coverage = { apex, ranges: players.map(({ position }) => ({ min: position, max: position })) }
  const cue = { shot: 'follow', score: { top: 0.04, bottom: 0.14, right: 0.37 }, athletes: players,
    impact: event.position, finish, relativeTime: 1.4 } as const
  const rig = new BroadcastRig()
  const original = rig.frame({ ...cue, ball: finish }, 630 / 844).fov
  const landing = rig.frame({ ...cue, ball: finish, coverage }, 630 / 844)
  expect(landing.fov).toBeLessThan(original - 4)
  expect(Math.abs(new Vector3().copy(finish).project(landing).x)).toBeLessThan(0.9)
  const matrix = landing.projectionMatrix.clone()
  const rewind = rig.frame({ ...cue, ball: apex, coverage }, 630 / 844)
  expect(rewind.projectionMatrix.equals(matrix)).toBe(true)
})

it('keeps the lower-score insert stable on a rising return past 1.25 m', () => {
  const impact = { x: 0.75, y: 0.92, z: -1.4 }
  const rig = new BroadcastRig()
  const fields = []
  for (let i = 0; i <= 40; ++i) {
    const t = i / 40
    const ball = { x: 0.75, y: 0.92 + 0.343 * t, z: -1.4 + 0.32 * t }
    const camera = rig.frame({ shot: 'contact', impact, ball, halfSpan: 0.045, relativeTime: 0.045 * t,
      score: { top: 0.774, bottom: 0.96, right: 0.3 } }, 740 / 440)
    fields.push(camera.fov)
    expect(new Vector3().copy(ball).project(camera).y).toBeLessThan(0.8)
  }
  expect(Math.max(...fields) - Math.min(...fields)).toBeLessThan(0.5)
})

it('prepares the phone point title on lateral misses before the ball crosses the baseline', () => {
  for (const x of [-2.11, 2.11]) {
    const rig = new BroadcastRig()
    const cue = { shot: 'wide', subjects: state(0).players, dt: 1 / HZ,
      score: { top: 0.04, bottom: 0.137, right: 0.57 } } as const
    const before = rig.frame({ ...cue, ball: { x, y: 0.04, z: 0.4 } }, 390 / 844)
    const net = new Vector3(0, 0.76, 0).project(before).y
    const call = rig.frame({ ...cue, titleBottom: 0.216 }, 390 / 844)
    expect(Math.abs(new Vector3(0, 0.76, 0).project(call).y - net) * 422).toBeLessThan(3)
  }
})

it.each([[360, 800], [630, 844]])('prepares the point title on a short floor miss at %i×%i', (width, height) => {
  const score = { top: 0.04, bottom: 0.04 + 81.66 / height, right: 0.04 + 208 / width }
  const cue = { shot: 'wide', dt: 1 / HZ, subjects: state(0).players, score } as const
  const rig = new BroadcastRig()
  const net = new Vector3(0, 0.76, 0)
  let previous = 0
  for (let i = 0; i <= 60; ++i) {
    const t = i / 60
    const ball = { x: 0.8 + 0.16 * t, y: 0.82 - 0.52 * t - 0.28 * t * t, z: 2.23 + 0.95 * t }
    const titleBottom = i === 60 ? 0.04 + 148.25 / height : 0
    const camera = rig.frame({ ...cue, ball, titleBottom }, width / height)
    const y = net.clone().project(camera).y * height / 2
    if (i) expect(Math.abs(y - previous)).toBeLessThan(3)
    previous = y
  }
})
