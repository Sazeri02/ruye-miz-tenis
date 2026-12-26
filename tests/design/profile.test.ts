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
