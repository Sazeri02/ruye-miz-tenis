import { expect, test } from 'vitest'
import { createModule, type Drill } from '../../src/design'
import type { StudioContext, StudioEvent } from '../../src/contracts'

function training() {
  const api = createModule({ root: {} } as StudioContext)
  let tick = 0
  function ball(hit: boolean) {
    const target = api.read().practice!.target!
    function emit(kind: StudioEvent['kind'], side: 0 | 1, z: number, x = 0) {
      api.event({ kind, side, tick: ++tick, position: { x, y: 0.95, z }, speed: 4 })
    }
    emit('paddle', 1, -1.48)
    emit('table', 1, 1)
    if (hit) {
      emit('paddle', 0, 1.36)
      emit('table', 0, (target.minZ + target.maxZ) / 2, (target.minX + target.maxX) / 2)
    }
    emit('point', hit ? 0 : 1, 1)
  }
  function play(drill: Drill, hits: number) {
    api.configure({}, drill)
    for (let i = 0; i < 10; ++i) ball(i < hits)
    return api.read()
  }
  return { api, ball, play }
}

test.each([['depth', 3], ['touch', 2], ['switch', 1]] as const)(
  '%s has a reachable first milestone separate from its pass mark', (drill, goal) => {
    const { api, ball } = training()
    api.configure({}, drill)
    expect(api.read().practice?.milestone).toMatchObject({ goal, reached: false })
    for (let i = 0; i < 10; i++) ball(i < goal)
    expect(api.read().practice).toMatchObject({ milestone: { goal, reached: true }, passed: false })
    const card = api.read().progress.find(item => item.drill === drill)
    expect(card).toMatchObject({ consecutivePasses: 0, mastered: false })
    api.configure({}, drill)
    expect(api.read().practice?.milestone?.goal).toBe(goal + 1)
    api.configure({ difficulty: 'club' }, drill)
    expect(api.read().practice?.milestone?.goal).toBe(goal)
  },
)

test('confirmation and mastered drills retain only the full criterion', () => {
  const { api, play } = training()
  expect(play('touch', 6).practice?.passed).toBe(true)
  expect(play('touch', 6).practice?.milestone).toBeNull()
  api.configure({}, 'touch')
  expect(api.read().practice?.milestone).toBeNull()
})
