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

test('promotion needs consecutive passes, survives a setback and stays at the same difficulty', () => {
  const { api, returnBall, send } = session()
  function depth(hits: number) {
    api.configure({}, 'depth')
    for (let i = 0; i < 10; i++) returnBall(i < hits ? -1 : -0.2, 0)
    return api.read()
  }
  expect(depth(7).review?.recommendation).toBe('depth')
  expect(depth(6).progress[0].consecutivePasses).toBe(0)
  expect(depth(8).progress[0].mastered).toBe(false)
  const promoted = depth(7)
  expect(promoted.review).toMatchObject({ masteredNow: true, recommendation: 'touch' })
  send('point', 1)
  send('game', 1)
  expect(api.read().progress[0].blocks).toBe(4)
  expect(depth(3).progress[0]).toEqual({
    drill: 'depth', blocks: 5, best: 8, consecutivePasses: 0, mastered: true,
  })
  api.configure({ difficulty: 'elite' }, 'depth')
  expect(api.read().progress[0].blocks).toBe(0)
  api.configure({}, 'depth')
  expect(api.read().progress[0].mastered).toBe(true)
})

test('review addresses the most frequent error and never awards partial blocks', () => {
  const { api, send, returnBall } = session()
  for (let i = 0; i < 9; i++) returnBall(-1, 0)
  api.configure({}, 'depth')
  expect(api.read().progress[0].blocks).toBe(0)
  for (let i = 0; i < 5; i++) {
    send('paddle', 1)
    send('table', 1, 0.5)
    send('point', 1)
  }
  returnBall(1, 0)
  returnBall(-0.5, 0)
  for (let i = 0; i < 3; i++) returnBall(-1, 0)
  const { review, progress } = api.read()
  expect(review?.errors).toEqual({ miss: 5, fault: 1, outside: 1 })
  expect(review?.cue).toMatch(/recovery/)
  review!.errors.miss = 0
  progress[0].best = 100
  expect(api.read().review?.errors.miss).toBe(5)
  expect(api.read().progress[0].best).toBe(3)
})

test('six successful blocks lead to match recommendation without input or score effects', () => {
  const { api, read, returnBall } = session()
  for (const drill of drills) for (let block = 0; block < 2; block++) {
    api.configure({}, drill)
    for (let i = 0; i < 10; i++) {
      const { minX, maxX, minZ, maxZ } = read().target!
      returnBall((minZ + maxZ) / 2, (minX + maxX) / 2)
    }
  }
  expect(api.read().review?.recommendation).toBeNull()
  expect(api.read().review?.cue).toMatch(/match/)
  expect(api.read().progress.every(card => card.mastered)).toBe(true)
  api.configure({ guidance: 'off' }, 'depth')
  for (let i = 0; i < 10; i++) returnBall(-1, 0)
  expect(api.read().review).toBeNull()
  expect(api.read().progress[0].blocks).toBe(3)
})

test('repeating a single corner cannot pass switch even at the raw goal', () => {
  for (const handedness of ['left', 'right']) for (const x of [-0.38, 0.38]) {
    const { api, returnBall, read } = session()
    api.configure({ handedness }, 'switch')
    for (let i = 0; i < 10; i++) returnBall(-1.1, x)
    expect(read().hits).toBe(5)
    expect(read().passed).toBe(false)
    expect(api.read().review?.cue).toMatch(/corner/)
  }
})

test('all 1,024 hit patterns have symmetric results and require a linked pair', () => {
  let before = 0
  let after = 0
  for (let bits = 0; bits < 1024; bits++) {
    const { api, returnBall, read } = session()
    for (const handedness of ['right', 'left']) {
      api.configure({ handedness }, 'switch')
      for (let i = 0; i < 10; i++) {
        const side = i % 2 === 0 ? 1 : -1
        const x = side * (handedness === 'left' ? -0.4 : 0.4)
        returnBall(-1.1, bits & (1 << i) ? x : 0)
      }
      const { hits, goal, passed, corners } = read()
      const left = corners!.left
      const right = corners!.right
      expect(left + right).toBe(hits)
      expect(passed).toBe(hits >= goal && Math.min(left, right) >= 2 && (bits & (bits >> 1)) !== 0)
      if (handedness === 'right') {
        if (hits >= goal) before++
        if (passed) after++
      }
    }
  }
  console.info({ before, after })
  expect(before).toBe(638)
  expect(after).toBeGreaterThan(500)
  expect(after).toBeLessThan(before)
})

test.each([
  ['depth', 0, -0.61, 'short', 20, 9],
  ['depth', -0.62, -1.1, 'left', 10, 7],
  ['depth', 0.72, -1.1, 'right', 20, 7],
  ['touch', 0, -0.93, 'deep', 25, 8],
] as const)('diagnose repeated %s placement error at x=%d z=%d', (drill, x, z, direction, cm, count) => {
  const { api, returnBall } = session(drill)
  for (let i = 0; i < 7; i++) returnBall(z, x)
  returnBall(-0.01, 0.74)
  returnBall(-0.02, -0.74)
  returnBall(-1.36, 0)
  expect(api.read().review?.placement).toMatchObject({ direction, count, medianCm: cm })
  const cue = api.read().review?.cue
  expect(cue).toContain(cm + ' cm')
  if (direction === 'short') expect(cue).toContain('deeper aim')
  if (direction === 'deep') expect(cue).toContain('shorter aim')
})

test('inconsistent misses do not lead to a directional claim', () => {
  const { api, returnBall } = session()
  for (let i = 0; i < 10; i++) returnBall(-1, i % 2 ? 0.7 : -0.7)
  expect(api.read().review?.placement).toBeNull()
})

test('touch tightens only between blocks and requires a precision pass for mastery', () => {
  const { api, read, returnBall } = session('touch')
  function block(z: number, edge: number) {
    api.configure({}, 'touch')
    for (let i = 0; i < 10; i++) {
      expect(read().target!.minZ).toBe(edge)
      returnBall(z, 0)
    }
    return api.read().progress[1]
  }
  expect(block(-0.6, -0.68).consecutivePasses).toBe(1)
  expect(block(-0.6, -0.48).mastered).toBe(false)
  expect(block(-0.6, -0.68).mastered).toBe(false)
  expect(block(-0.4, -0.48).mastered).toBe(true)
  expect(block(-0.6, -0.48).mastered).toBe(true)
})

test('switch guidance follows the next world target even for a mirrored start', () => {
  const { api, returnBall, read } = session('switch')
  api.configure({ handedness: 'left' }, 'switch')
  expect(read().openingCue).toContain('left corner')
  returnBall(-1, -0.35)
  expect(read().openingCue).toContain('right corner')
  for (let i = 1; i < 10; i++) returnBall(-1, 0)
  expect(read().openingCue).toBeNull()
})

test('measure native edge contacts at the table surface, never enlarge interior target boundaries', () => {
  const depth = session('depth')
  depth.returnBall(-TABLE.length / 2 - 0.003, 0.30)
  depth.returnBall(-0.809, 0)
  depth.returnBall(-1.2, 0.5201)
  expect(depth.read().results).toEqual(['target', 'outside', 'outside'])
  const corner = session('switch')
  corner.returnBall(-1.0, TABLE.width / 2 + 0.0155)
  corner.returnBall(-TABLE.length / 2 - 0.01, -TABLE.width / 2 - 0.01)
  expect(corner.read().results).toEqual(['target', 'target'])
})

test('a practice reset loses no earned mastery and cannot finish an abandoned return', () => {
  const { api, returnBall, read, send } = session()
  for (let n = 0; n < 2; n++) {
    api.configure({}, 'depth')
    for (let i = 0; i < 10; i++) returnBall(-1, 0)
  }
  api.configure({}, 'depth')
  returnBall(-1, 0)
  send('paddle', 1)
  send('table', 1, 1)
  api.event({ kind: 'point', tick: 1, side: 1, position: { x: 0, y: 0, z: 0 }, speed: 0 })
  expect(read().results).toEqual([])
  expect(api.read().progress[0].mastered).toBe(true)
})

test.each([
  [0.81, 99, 'contain'],
  [0.95, 120, 'drive'],
  [1.14, 125, 'finish'],
] as const)('use contact geometry and opponent timing for post-return review at %d m', (y, gap, expected) => {
  const { api, read } = session()
  const position = { x: 0, y, z: 1 }
  api.event({ tick: 300, side: 1, speed: 2, kind: 'serve', position })
  api.event({ tick: 400, side: 1, speed: 6, kind: 'paddle', position })
  api.event({ tick: 465, side: 1, speed: 6, kind: 'table', position })
  api.event({ tick: 400 + gap, side: 0, speed: 6, kind: 'paddle', position })
  expect(read().lastOpportunity).toBeNull()
  api.event({ tick: 630, side: 0, speed: 6, kind: 'table', position: { ...position, z: -1 } })
  const last = read().lastOpportunity!
  expect(last.recommended).toBe(expected)
  expect(last.exchangeMs).toBeCloseTo(gap / 240 * 1000)
  expect(last.heightM).toBeCloseTo(y - TABLE.height - TABLE.netHeight)
})

test('a toss without observed paddle contact does not fabricate timing', () => {
  const { send, read } = session()
  send('serve', 1)
  send('table', 1, 1)
  send('paddle')
  send('table', 0, -1)
  expect(read().lastOpportunity).toBeNull()
})

test('simply following the incoming lane cannot demonstrate a change of direction', () => {
  const { api, send, read } = session('switch')
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1
    send('paddle', 1)
    send('table', 1, 0.9, side * 0.33)
    send('paddle')
    send('table', 0, -1.05, side * 0.39)
  }
  expect(read().hits).toBe(10)
  expect(read().passed).toBe(false)
  expect(api.read().review?.cue).toMatch(/redirect/i)
  expect(read().milestone).toMatchObject({ goal: 1, reached: false, redirectDue: true })
  api.configure({}, 'switch')
  expect(read().milestone?.goal).toBe(1)
})

test('the switch instruction explains redirection before the block and clears once met', () => {
  const { api, send, read } = session('switch')
  expect(api.coaching()?.text).toMatch(/redirect/i)
  send('paddle', 1)
  send('table', 1, 0.92, -0.43)
  send('paddle', 0)
  send('table', 0, -0.86, 0.31)
  send('point', 0)
  expect(read().corners?.redirected).toBe(1)
  expect(read().milestone).toMatchObject({ goal: 1, reached: true, redirectDue: false })
  expect(api.coaching()?.text).not.toMatch(/redirect/i)
  expect(read().criteria).toMatch(/each corner/)
})

test('post-bounce timing is measured on a completed touch and never carried over to a miss', () => {
  const { api, read } = session('touch')
  function feed(tick: number, kind: StudioEvent['kind'], side: Side, z: number) {
    api.event({ tick, kind, side, position: { x: 0, z, y: 1 }, speed: 6 })
  }
  feed(4, 'paddle', 1, -1.5)
  feed(70, 'table', 1, 0.8)
  feed(122, 'paddle', 0, 1.44)
  expect(read().bounceToContactMs).toBeNull()
  feed(166, 'table', 0, -0.43)
  expect(read().bounceToContactMs).toBeCloseTo(216.67, 1)
  feed(201, 'paddle', 1, -1.55)
  feed(250, 'table', 1, 0.8)
  feed(302, 'point', 1, 0)
  expect(read().bounceToContactMs).toBeNull()
  feed(405, 'paddle', 1, -1.5)
  feed(480, 'table', 1, 1.3)
  feed(480, 'paddle', 0, 1.3)
  feed(512, 'point', 1, 0)
  expect(read().bounceToContactMs).toBeNull()
})
