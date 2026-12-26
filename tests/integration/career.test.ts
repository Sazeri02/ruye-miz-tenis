import { expect, it, vi } from 'vitest'
import type { Snapshot, StudioContext } from '../../src/contracts'
import { attachCareer, type CareerAPI } from '../../src/app/careerHost'

const fixture = {
  id: 'career-1-1-1', player: { name: 'Ari Nouri' }, opponent: 'Ines Valo',
  event: { name: 'River Open' }, round: 'Quarterfinal', bestOf: 5
}

function setup() {
  const root = new EventTarget() as HTMLElement
  const actions = { restart: vi.fn(), setPaused: vi.fn() }
  const career = { active: { ...fixture } }
  const install = vi.fn(() => ({ dispose: vi.fn(), frame: vi.fn() }))
  const ctx = { root } as StudioContext
  const change = () => root.dispatchEvent(new Event('careerchange'))
  return { root, actions, career, install, ctx, change }
}

it('waits for the legacy desk and ignores journal writes before and after kickoff', () => {
  const { actions, career, install, ctx, change } = setup()
  const desk = { active: null as typeof fixture | null }
  const host = attachCareer(ctx, desk, actions, install, () => 77)
  change()
  expect(install).not.toHaveBeenCalled()
  expect(actions.setPaused.mock.calls).toEqual([[true]])
  desk.active = career.active
  change()
  change()
  expect(actions.setPaused.mock.calls).toEqual([[true], [false]])
  expect(actions.restart.mock.calls).toEqual([[77]])
  expect(install).toHaveBeenCalledWith(ctx, {
    names: ['Ari Nouri', 'Ines Valo'], eventTitle: 'River Open · Quarterfinal',
    round: 'Quarterfinal', bestOf: 5, competition: false, actions: { setPaused: actions.setPaused }
  })
  host.dispose?.()
  expect(install.mock.results[0].value.dispose).toHaveBeenCalledOnce()
})

it('removes the legacy startup listener when the player leaves before kickoff', () => {
  const { actions, career, install, ctx, change } = setup()
  attachCareer(ctx, career, actions, install).dispose?.()
  change()
  expect(install).not.toHaveBeenCalled()
  expect(actions.restart).not.toHaveBeenCalled()
})

it('prefers the registered host, replaces the old overlay and delivers each frame once', () => {
  const { actions, career, install, ctx, change } = setup()
  const detach = vi.fn()
  let session!: Parameters<NonNullable<CareerAPI['attachCareerHost']>>[1]
  const host = attachCareer(ctx, career, actions, install, () => 77, {
    attachCareerHost(root, value) {
      expect(root).toBe(ctx.root)
      session = value
      return detach
    }
  })
  change()
  expect(install).not.toHaveBeenCalled()
  session.restart(3000000000)
  session.present(fixture)
  session.setPaused(false)
  change()
  host.frame?.({} as Snapshot, 0, 0)
  session.restart(81)
  session.present({ ...fixture, id: 'next', opponent: 'Jun' })
  host.frame?.({} as Snapshot, 0, 0)
  const [first, second] = install.mock.results.map(r => r.value)
  expect(first.dispose).toHaveBeenCalledOnce()
  expect(first.frame).toHaveBeenCalledOnce()
  expect(second.frame).toHaveBeenCalledOnce()
  expect(actions.restart.mock.calls).toEqual([[3000000000], [81]])
  expect(install).toHaveBeenCalledTimes(2)
  host.dispose?.()
  expect(detach).toHaveBeenCalledOnce()
  expect(second.dispose).toHaveBeenCalledOnce()
})

it('retires the score and input hooks when the desk reopens after a result', () => {
  const { actions, install, ctx } = setup()
  const changed = vi.fn()
  const career = { active: fixture as typeof fixture | null }
  let session!: Parameters<NonNullable<CareerAPI['attachCareerHost']>>[1]
  const host = attachCareer(ctx, career, actions, install, undefined, {
    attachCareerHost(_, value) { session = value; return vi.fn() }
  }, changed)
  session.present(fixture)
  session.setPaused(true)
  expect(changed).toHaveBeenCalledOnce()
  const hud = install.mock.results[0].value
  expect(hud.dispose).not.toHaveBeenCalled()
  career.active = null
  session.setPaused(true)
  host.frame?.({} as Snapshot, 0, 0)
  expect(hud.frame).not.toHaveBeenCalled()
  host.dispose?.()
  expect(hud.dispose).toHaveBeenCalledOnce()
  expect(changed).toHaveBeenCalledTimes(2)
  expect(actions.setPaused).toHaveBeenLastCalledWith(true)
})
