import { expect, test } from 'vitest'
import { decode, supportsCompetition } from '../../src/app/engine'
import { restartSeed } from '../../src/app/tournamentHost'
import { createLoop } from '../../src/app/loop'

function packet() {
  const p = new Float64Array(46)
  p.set([1, 240, 0, 1, 1, 11, 9, 2, 1])
  p.set([1, 0, 5, 1, 0, .9, 1.2, 7], 38)
  return p
}

test('ABI validates version, cardinality, enum, finite values and payload length', () => {
  expect(decode(packet()).events[0]).toEqual({
    tick: 0, kind: 'point', side: 1, position: { x: 0, y: .9, z: 1.2 }, speed: 7
  })
  for (const [i, bad] of [[0, 2], [1, 60], [3, -1], [10, NaN], [38, 17], [40, 9]]) {
    const p = packet()
    p[i] = bad
    expect(() => decode(p)).toThrow()
  }
  expect(() => decode(packet().subarray(0, 45))).toThrow()
})

test('each tick samples input before events, frames run once and pauses never accumulate', () => {
  let n = 0
  const trace: string[] = []
  const loop = createLoop({
    reset: () => decode(packet()).state,
    step(c) {
      const p = packet()
      p[2] = p[39] = ++n
      trace.push('step' + Number(c.serve))
      return decode(p)
    }
  }, [{
    input(c, s) { c.serve = s.tick === 0 },
    event(e, s) { trace.push(e.kind + s.tick) },
    frame(s) { trace.push('frame' + s.tick) }
  }], 1)
  loop.advance(0)
  loop.advance(10)
  expect(trace).toEqual(['frame0', 'step1', 'point1', 'step0', 'point2', 'frame2'])
  expect(loop.advance(1010)).toEqual({ tick: 18, dropped: 224 })
  loop.pause()
  expect(loop.advance(3010)).toEqual({ tick: 18, dropped: 0 })
})

test('menu remains responsive without ticks and rematch resets between frames', () => {
  const frames: number[] = []
  let calls = 0
  const loop = createLoop({
    reset: () => { calls = 0; return decode(packet()).state },
    step() {
      const p = packet()
      p[2] = p[39] = ++calls
      return decode(p)
    }
  }, [{ frame: s => { if (s.tick === 8) loop.restart() } },
    { frame: s => frames.push(s.tick) }], 0)
  loop.advance(0)
  loop.advance(20)
  loop.setPaused(true)
  loop.advance(12000)
  loop.advance(22000)
  loop.setPaused(false)
  loop.advance(23000)
  loop.advance(23015)
  loop.advance(24000)
  expect(frames).toEqual([0, 4, 4, 4, 4, 8, 0])
  expect(calls).toBe(0)
})

test('fixture seed is applied once at the frame boundary and never leaks to exhibition', () => {
  const resets: number[] = []
  const loop = createLoop({
    reset(seed) {
      resets.push(seed)
      return decode(packet()).state
    },
    step() { throw new Error('Should remain paused') },
  }, [], 7)
  loop.setPaused(true)
  loop.restart(0xffffffff)
  expect(resets).toEqual([7])
  loop.advance(0)
  loop.advance(100)
  loop.restart(0)
  loop.advance(200)
  loop.restart()
  loop.advance(300)
  expect(resets).toEqual([7, 0xffffffff, 0, 7])
})

test('competition requires all five native features and accepts future capability bits', () => {
  for (let mask = 0; mask < 32; mask++) expect(supportsCompetition(mask)).toBe(mask === 31)
  expect(supportsCompetition(0x8000001f)).toBe(true)
  for (const mask of [undefined, NaN, -1, 31.5, 2 ** 32 + 31]) {
    expect(supportsCompetition(mask)).toBe(false)
  }
})

test('a malformed seed cannot replace a pending fixture with an aliased reset', () => {
  const resets: number[] = []
  const loop = createLoop({
    reset(seed) { resets.push(seed); return decode(packet()).state },
    step() { throw new Error('Unexpected step') },
  }, [], 0)
  loop.restart(0xfeed1234)
  for (const seed of [-1, 2 ** 32, 3.5, NaN, Infinity]) {
    expect(() => loop.restart(seed)).toThrow(RangeError)
  }
  loop.advance(0)
  expect(resets).toEqual([0, 0xfeed1234])
})

test('in-fixture restart uses the bound seed and leave restores exhibition', () => {
  const root = {} as HTMLElement
  const observer: { activeMatchId: string | null } = { activeMatchId: 'opener' }
  const api = {
    tournamentModule: (element: HTMLElement) => element === root ? observer : undefined,
    fixtureSeed: (id: string) => id === 'opener' ? 0xfedcba98 : 0,
  }
  expect(restartSeed(api, root)).toBe(0xfedcba98)
  expect(restartSeed(api, root, 0)).toBe(0)
  observer.activeMatchId = null
  expect(restartSeed(api, root)).toBeUndefined()
  expect(restartSeed(undefined, root)).toBeUndefined()
})

test('only a settled pause may skip scene work, leaving controller navigation live', () => {
  const trace: string[] = []
  const menu = { frame() { trace.push('menu') } }
  const scene = { frame() { trace.push('solve') } }
  const loop = createLoop({
    reset: () => decode(packet()).state,
    step() { throw Error('pause accumulated simulation time') }
  }, [scene, menu], 0)
  loop.advance(0, [menu])
  loop.setPaused(true)
  loop.advance(100)
  loop.advance(200, [menu])
  loop.restart(42)
  loop.advance(300, [menu])
  loop.setPaused(false)
  loop.advance(400, [menu])
  expect(trace).toEqual(['solve', 'menu', 'solve', 'menu', 'menu', 'solve', 'menu', 'solve', 'menu'])
})
