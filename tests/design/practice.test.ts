import { expect, test } from 'vitest'
import { TABLE, type CreateModule, type Side, type StudioContext, type StudioEvent } from '../../src/contracts'
import { createModule, designFor, drills, practiceTarget, type Drill } from '../../src/design'

function session(drill: Drill = 'depth') {
  const ctx = { root: {} } as StudioContext
  const start: CreateModule = createModule
  const adapter = start(ctx)
  const api = designFor(ctx.root)!
  api.configure({ guidance: 'practice' }, drill)
  let tick = 0
  function send(kind: StudioEvent['kind'], side: Side = 0, z = 0, x = 0) {
    const position = Object.freeze({ x, z, y: TABLE.height + TABLE.ballRadius })
    api.event(Object.freeze({ kind, side, tick: ++tick, speed: 7, position }))
  }
  function returnBall(z: number, x: number) {
    send('paddle', 1)
    send('table', 1, 0.9)
    send('paddle')
    send('table', 0, z, x)
  }
  return { ctx, api, adapter, send, returnBall, read: () => api.read().practice! }
}

test('studio factory isolates arenas and leaves match scoring alone', () => {
  const a = session()
  const b = session()
  a.returnBall(-1, 0)
  expect(a.read().hits).toBe(1)
  expect(b.read().results).toEqual([])
  a.api.configure({ guidance: 'practice' })
  expect(a.api.read().practice).toBeNull()
  expect(a.api.read().settings.guidance).toBe('between-points')
  a.adapter.dispose?.()
  expect(designFor(a.ctx.root)).toBeUndefined()
  expect(designFor(b.ctx.root)).toBe(b.api)
})

test('own serve, let, unplayable feed, repeated floor and point do not award attempts', () => {
  const { send, read } = session()
  send('serve', 0)
  send('table', 0, 1)
  send('table', 0, -1)
  send('point', 0)
  send('serve', 1)
  send('table', 1, -1)
  send('net', 1)
  send('table', 1, 1)
  send('let', 1)
  send('paddle', 1)
  send('floor', 1)
  send('point', 0)
  expect(read().results).toEqual([])
  send('paddle', 1)
  send('table', 1, 0.3)
  send('table', 1, 0.8)
  send('floor', 1)
  send('point', 1)
  expect(read().results).toEqual(['miss'])
})

test('net cords are live and each first return bounce is resolved once', () => {
  const { send, read, returnBall } = session()
  send('serve', 1)
  send('table', 1, -1)
  send('table', 1, 1)
  send('paddle')
  send('net')
  send('table', 0, -0.4)
  send('table', 0, -1.2)
  returnBall(0.21, 0)
  returnBall(-1.1, 0)
  expect(read().results).toEqual(['outside', 'fault', 'target'])
})

test.each(drills)('%s requires a full ten playable feeds and freezes at completion', drill => {
  for (const offset of [0, -1]) {
    const { returnBall, read } = session(drill)
    const { goal, blockSize } = read()
    for (let i = 0; i < blockSize; i++) {
      expect(read().passed).toBe(false)
      const target = read().target!
      const z = (target.minZ + target.maxZ) / 2
      const x = (target.minX + target.maxX) / 2
      returnBall(i < goal + offset ? z : 0.03, x)
    }
    const before = read()
    expect(before.passed).toBe(offset === 0)
    expect(before.target).toBeNull()
    returnBall(-1.2, 0)
    expect(read()).toEqual(before)
  }
})

test('switch alternates after misses and mirrors for left-handed players', () => {
  const { api, send, read } = session('switch')
  api.configure({ handedness: 'left' }, 'switch')
  expect(read().target).toEqual(practiceTarget('switch', 1, 'right'))
  send('paddle', 1)
  send('table', 1, 1)
  send('point', 1)
  expect(read().target).toEqual(practiceTarget('switch', 0, 'right'))
})
