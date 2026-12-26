import { expect, test } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { createModule, launchTournament, Tour } from '../../src/tournament'
import { field, spec } from './fixture'

function setup() {
  const root = new EventTarget() as HTMLElement
  const observer = createModule({ root } as StudioContext)
  const calls: string[] = []
  const actions = {
    restart() { calls.push('reset') },
    setPaused(value: boolean) { calls.push(value ? 'pause' : 'resume') },
  }
  return { root, observer, actions, calls }
}

test('launch uses the live host observer and schedules reset before resume', async () => {
  const { root, observer, actions, calls } = setup()
  const tour = new Tour('p8', field(8), spec.startsAt, 5)
  const match = await launchTournament(root, actions, tour)
  expect(calls).toEqual(['reset', 'resume'])
  expect(match.ids).toEqual(['p8', 'p1'])
  expect(match.eventTitle).toBe('Opal Quay Open · Quarterfinals')
  expect(observer.activeMatchId).toBe(match.id)
  await expect(launchTournament(root, actions, tour)).rejects.toThrow('unavailable')
  expect(calls).toHaveLength(2)
})

test('format and reset failures leave the match available for retry', async () => {
  const { root, observer, actions, calls } = setup()
  await expect(launchTournament(root, actions, new Tour('p1', field(2), 0))).rejects.toThrow('best of five')
  const tour = new Tour('p1', field(2), 0, 5)
  await expect(launchTournament(root, {
    ...actions, restart() { throw Error('reset failed') },
  }, tour)).rejects.toThrow('reset failed')
  expect(observer.activeMatchId).toBeNull()
  expect(calls).toEqual([])
  await expect(launchTournament(root, actions, tour)).resolves.toMatchObject({ bestOf: 5 })
})

import { openTournament } from '../../src/tournament'

function memory() {
  const map = new Map<string, string>()
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } }
}

test('an abandoned invitation resumes exactly the same players and event', async () => {
  const storage = memory()
  const home = setup()
  const session = openTournament(home.root, home.actions, { storage })
  const match = await session.start('Hana', spec.startsAt)
  expect(match.names).toEqual(['Hana', 'Dara Veil'])
  expect(match.ids).toEqual(['local', 'guest-1'])
  session.leave()
  expect(home.calls).toEqual(['reset', 'resume', 'pause'])
  expect(home.observer.activeMatchId).toBeNull()
  expect(session.tour!.current.results).toHaveLength(0)
  session.dispose()
  await expect(session.resume()).rejects.toThrow('detached')
  const next = setup()
  const reload = openTournament(next.root, next.actions, { storage })
  expect(next.calls).toHaveLength(0)
  await expect(reload.start('Wrong')).rejects.toThrow('occupied')
  expect(await reload.resume()).toEqual(match)
})
