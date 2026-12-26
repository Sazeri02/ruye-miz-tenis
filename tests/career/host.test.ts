import { expect, it } from 'vitest'
import type { InputCommand, Snapshot, StudioContext, StudioEvent } from '../../src/contracts'
import { careerFor, createModule, launchCareerMatch } from '../../src/career'

function setup() {
  const root = new EventTarget() as HTMLElement
  const ctx = { root } as StudioContext
  const module = createModule(ctx)
  const career = careerFor(root)!
  career.start({ name: 'Eva', hand: 'left', style: 'balanced' })
  career.train('spin')
  career.train('rest')
  return { root, ctx, module, career }
}

it('reuses the registered host module, limits notifications and scopes disposal to one root', () => {
  const a = setup()
  const b = setup()
  expect(a.module).toBe(a.career)
  const actions: unknown[] = []
  let changes = 0
  a.root.addEventListener('careerchange', () => changes++)
  launchCareerMatch(a.root, { restart: () => actions.push('restart'), setPaused: v => actions.push(v) })
  expect(actions).toEqual(['restart', false])
  expect(a.module.active).not.toBeNull()
  expect(b.module.active).toBeNull()
  for (let tick = 0; tick < 240; tick++) {
    a.module.input!({ power: 1 } as InputCommand, { tick } as Snapshot)
  }
  expect(changes).toBe(1)
  a.module.event!({ kind: 'match', tick: 240, side: 0 } as StudioEvent,
    { phase: 'match', games: [3, 1], tick: 240 } as Snapshot)
  expect(changes).toBe(2)
  const replacement = createModule(a.ctx)
  expect(() => a.career.beginMatch()).toThrow('disposed')
  a.module.dispose!()
  expect(careerFor(a.root)).toBe(replacement)
  replacement.dispose!()
  expect(careerFor(a.root)).toBeUndefined()
  expect(careerFor(b.root)).toBe(b.module)
})

it('rolls back the active binding when the host refuses a match reset', () => {
  const { root, career } = setup()
  const saved = career.backup()
  expect(() => launchCareerMatch(root, {
    restart() { throw Error('reset failed') }, setPaused() {}
  })).toThrow('reset failed')
  expect(career.active).toBeNull()
  expect(career.backup()).toBe(saved)
})

it('drops partial game scores when a host reset rewinds simulation tick', () => {
  const { career } = setup()
  career.beginMatch()
  function game(n: number) {
    const state = { tick: n * 100, phase: n === 3 ? 'match' : 'game', games: [n, 0], score: [11, n] } as Snapshot
    career.input!({} as InputCommand, state)
    career.event!({ kind: 'game', tick: state.tick, side: 0 } as StudioEvent, state)
    if (n === 3) career.event!({ kind: 'match', tick: state.tick, side: 0 } as StudioEvent, state)
  }
  game(1)
  game(2)
  career.input!({} as InputCommand, { tick: 0 } as Snapshot)
  game(1)
  game(2)
  game(3)
  expect(career.state?.wins).toBe(1)
  expect(career.state?.results[0]?.card).toHaveLength(3)
})

it('carries the HUD labels, stable seed and requested opponent tier through the host reset', () => {
  const { root, career } = setup()
  const requested: unknown[] = []
  const actions = {
    restart(seed?: number, skill?: string) { requested.push([seed, skill]) },
    setPaused(paused: boolean) { requested.push(paused) }
  }
  const match = launchCareerMatch(root, actions)
  expect(match.names).toEqual(['Eva', 'Ines Valo'])
  expect(match.eventTitle).toBe('River Open · Quarterfinal')
  expect(match.bestOf).toBe(5)
  expect(requested).toEqual([[match.engineSeed, 'club'], false])
  expect(career.active).toBe(match)
  career.leaveMatch()
  expect(launchCareerMatch(root, actions).engineSeed).toBe(match.engineSeed)
})

it('does not unpause a cancelled reset', () => {
  const { root, career } = setup()
  let unpaused = false
  expect(() => launchCareerMatch(root, {
    restart() { career.leaveMatch() }, setPaused() { unpaused = true }
  })).toThrow('interrupted')
  expect(unpaused).toBe(false)
  expect(career.active).toBeNull()
})

it('scopes presentation to one root and disposes the previous HUD on launch', async () => {
  const { installCareerMenu, careerHost } = await import('../../src/career')
  const { ctx, root, career } = setup()
  const actions = { restart() {}, setPaused() {} }
  const names: (readonly string[])[] = []
  let disposed = 0
  const install = installCareerMenu(ctx, actions, (_ctx, options) => {
    if (options.names) names.push(options.names)
    return { dispose() { disposed++ } }
  })
  expect(() => installCareerMenu(ctx, actions, () => ({}))).toThrow('already attached')
  expect(disposed).toBe(0)
  const match = launchCareerMatch(root, actions)
  expect(names).toEqual([match.names])
  expect(disposed).toBe(1)
  expect(careerHost(root)).toBeDefined()
  career.leaveMatch()
  install.dispose!()
  expect(disposed).toBe(2)
  expect(careerHost(root)).toBeUndefined()
})

it('retains the old board if the host rejects or interrupts its reset', async () => {
  const { attachCareerHost } = await import('../../src/career')
  for (const failure of ['reject', 'interrupt', 'detach']) {
    const { root, career } = setup()
    const previous = career.backup()
    const seen: string[] = []
    const actions = {
      restart() {
        if (failure === 'reject') throw new Error('reset failed')
        if (failure === 'interrupt') career.leaveMatch()
        if (failure === 'detach') detach()
      },
      present() { seen.push('present') },
      setPaused() { seen.push('unpause') }
    }
    const detach = attachCareerHost(root, actions)
    expect(() => launchCareerMatch(root, actions)).toThrow(/interrupted|reset failed/)
    expect(seen).toEqual([])
    expect(career.active).toBeNull()
    expect(career.backup()).toBe(previous)
  }
})

it('never resumes the engine if presentation interrupts a queued launch', async () => {
  const { attachCareerHost } = await import('../../src/career')
  const { root, career } = setup()
  const calls: string[] = []
  const actions = {
    restart() { calls.push('restart') },
    present() { calls.push('present'); career.leaveMatch() },
    setPaused() { calls.push('unpause') }
  }
  attachCareerHost(root, actions)
  expect(() => launchCareerMatch(root, actions)).toThrow('interrupted')
  expect(calls).toEqual(['restart', 'present'])
  expect(career.active).toBeNull()
})

it('preserves the full event and round for menus with a separate round label', async () => {
  const { installCareerMenu } = await import('../../src/career')
  const { ctx, root } = setup()
  const actions = { restart() {}, setPaused() {} }
  const labels: string[] = []
  const menu = installCareerMenu(ctx, actions, (_ctx, options) => {
    if (options.eventTitle && options.round) labels.push(options.eventTitle, options.round)
    return {}
  }, { separateRound: true })
  launchCareerMatch(root, actions)
  expect(labels).toEqual(['River Open · Quarterfinal', 'Quarterfinal'])
  menu.dispose!()
})

it('binds career hand and skill to the same tactical review without enabling guidance', async () => {
  const design = await import('../../src/design')
  const { ctx, root } = setup()
  const review = design.createModule(ctx)
  review.configure({ guidance: 'off' })
  const actions = { restart() {}, setPaused() {} }
  expect(() => launchCareerMatch(root, { ...actions, restart() { throw Error('No reset') } })).toThrow('No reset')
  expect(review.read().settings).toEqual({ difficulty: 'advanced', guidance: 'off', handedness: 'right' })
  const match = launchCareerMatch(root, actions)
  expect(review.read().settings).toEqual({ difficulty: match.skill, guidance: 'off', handedness: 'left' })
  expect(review.read().opponent.skill).toBe('club')
  review.dispose()
})

it('respects an independent practice session when a host starts career play', async () => {
  const design = await import('../../src/design')
  const { ctx, root } = setup()
  const review = design.createModule(ctx)
  review.configure({ guidance: 'practice', difficulty: 'elite' }, design.drills[0])
  const before = review.read()
  expect(before.practice).not.toBeNull()
  launchCareerMatch(root, { restart() {}, setPaused() {} })
  expect(review.read()).toEqual(before)
  review.dispose()
})
