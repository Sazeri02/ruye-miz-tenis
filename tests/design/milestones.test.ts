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

test('a single high score cannot freeze a returning player at the pass mark', () => {
  const { api, play } = training()
  play('depth', 6)
  play('depth', 1)
  play('depth', 1)
  api.configure({}, 'depth')
  expect(api.read().practice?.milestone?.goal).toBe(3)
  expect(api.read().progress[0].best).toBe(6)
  expect(play('depth', 3).practice?.milestone?.reached).toBe(true)
  expect(api.read().progress[0].consecutivePasses).toBe(0)
})

test('local form clears on profile restore and never includes a 48 cm confirmation attempt', () => {
  const { api, play } = training()
  play('touch', 4)
  play('touch', 2)
  play('touch', 6)
  play('touch', 0)
  api.configure({}, 'touch')
  expect(api.read().practice?.milestone?.goal).toBe(5)
  expect(api.restoreProgress('invalid')).toBe(false)
  expect(api.read().practice?.milestone?.goal).toBe(5)
  expect(api.restoreProgress(api.exportProgress())).toBe(true)
  api.configure({}, 'touch')
  expect(api.read().progress.find(item => item.drill === 'touch')?.best).toBe(6)
  expect(api.read().practice?.milestone?.goal).toBe(2)
})

test('between points the milestone explains progress independently of the corrective cue', () => {
  const { api, play } = training()
  const { review } = play('depth', 3)
  expect(api.coaching()?.text).toBe(review?.cue)
  expect(api.coaching()?.progress).toContain('Milestone reached')
  expect(api.coaching()?.progress).toContain('3/10')
  expect(api.coaching()?.progress).toContain('7')
})

test('a milestone never interrupts play, reveals a target in quiet mode or eclipses a pass', () => {
  const { api, play } = training()
  api.configure({ guidance: 'practice' }, 'switch')
  expect(api.coaching()?.progress).toMatch(/redirect/i)
  api.event({ tick: 1, kind: 'serve', side: 1, speed: 1, position: { x: 0, y: 1, z: -1 } })
  expect(api.coaching()?.progress).toBeUndefined()
  api.configure({ guidance: 'off' }, 'switch')
  expect(api.coaching()).toBeNull()
  play('depth', 10)
  expect(api.coaching()?.progress).toBeUndefined()
})
