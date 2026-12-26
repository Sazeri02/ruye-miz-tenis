import { expect, test } from 'vitest'
import { createModule, type Drill, type Difficulty } from '../../src/design'
import type { StudioContext, StudioEvent } from '../../src/contracts'

function arena() {
  return createModule({ root: {} } as StudioContext)
}
function complete(api: ReturnType<typeof arena>, difficulty: Difficulty, drill: Drill, count = 10) {
  api.configure({ difficulty, handedness: 'left', guidance: 'practice' }, drill)
  let tick = 0
  function emit(kind: StudioEvent['kind'], side: 0 | 1, x = 0, z = 0) {
    api.event({ kind, side, tick: ++tick, position: { x, y: 1, z }, speed: 6 })
  }
  for (let i = 0; i < count; i++) {
    const zone = api.read().practice!.target!
    emit('paddle', 1)
    emit('table', 1, 0, 1)
    emit('paddle', 0)
    emit('table', 0, (zone.minX + zone.maxX) / 2, (zone.minZ + zone.maxZ) / 2)
  }
}

test('an arena replacement can carry completed skills without reviving a rally or partial block', () => {
  const a = arena()
  complete(a, 'advanced', 'depth')
  complete(a, 'advanced', 'depth')
  complete(a, 'club', 'touch')
  complete(a, 'club', 'switch', 9)
  const file = a.exportProgress()
  a.dispose()
  const b = arena()
  expect(b.restoreProgress(file)).toBe(true)
  expect(b.read().practice).toBeNull()
  expect(b.read().progress[0]).toMatchObject({ mastered: true, blocks: 2 })
  b.configure({ difficulty: 'club' }, 'touch')
  expect(b.read().practice?.challenge).toBe('confirm')
  expect(b.read().progress[2].blocks).toBe(0)
  expect(b.exportProgress()).toEqual(file)
})

test('bad progress records never partially replace good data', () => {
  const a = arena()
  complete(a, 'advanced', 'depth')
  const good = a.exportProgress()
  for (const invalid of ['{', 'null', '{}', '[]', ' '.repeat(8192) + good,
    good.replace('"version":1', '"version":2'), good.replace('"best":10', '"best":11'),
    good.replace('"blocks":1', '"blocks":0'), good.replace('"mastered":false', '"mastered":true'),
    good.replace('"depth"', '"__proto__"')]) {
    expect(a.restoreProgress(invalid)).toBe(false)
    expect(a.exportProgress()).toBe(good)
  }
})

test('all nine skills round-trip while each difficulty keeps its own streak', () => {
  const a = arena()
  const b = arena()
  for (const difficulty of ['club', 'advanced', 'elite'] as const) {
    for (const drill of ['depth', 'touch', 'switch'] as const) {
      complete(a, difficulty, drill)
      if (difficulty === 'elite') complete(a, difficulty, drill)
    }
  }
  const file = a.exportProgress()
  expect(b.restoreProgress(file)).toBe(true)
  for (const difficulty of ['club', 'advanced', 'elite'] as const) {
    b.configure({ difficulty })
    expect(b.read().progress.every(card => card.mastered === (difficulty === 'elite'))).toBe(true)
  }
  expect(b.exportProgress()).toEqual(file)
})

test('a record must represent a possible sequence of completed practice blocks', () => {
  const a = arena()
  let invalidAccepted = 0
  let validRejected = 0
  for (const [drill, goal] of [['depth', 7], ['touch', 6], ['switch', 5]] as const) {
    let previous = new Set(['0/0/0'])
    for (let blocks = 1; blocks <= 5; blocks++) {
      const possible = new Set<string>()
      for (const card of previous) {
        const [oldBest, streak, earned] = card.split('/').map(Number)
        for (let hits = 0; hits <= 10; hits++) {
          // Five or six switch hits can still fail with too few on one side.
          const results = drill === 'switch' && (hits === 5 || hits === 6)
            ? [false, true] : [hits >= goal]
          for (const passed of results) {
            const next = passed ? streak + 1 : 0
            possible.add([Math.max(hits, oldBest), next, next >= 2 ? 1 : earned].join('/'))
          }
        }
      }
      for (let best = 0; best <= 10; best++) {
        for (let consecutivePasses = 0; consecutivePasses <= blocks; consecutivePasses++) {
          for (const mastered of [false, true]) {
            const entry = { difficulty: 'club', drill, blocks, best, consecutivePasses, mastered }
            const accepted = a.restoreProgress(JSON.stringify({ version: 1, entries: [entry] }))
            const valid = possible.has([best, consecutivePasses, Number(mastered)].join('/'))
            if (accepted && !valid) invalidAccepted++
            if (!accepted && valid) validRejected++
          }
        }
      }
      previous = possible
    }
  }
  expect({ invalidAccepted, validRejected }).toEqual({ invalidAccepted: 0, validRejected: 0 })
})
