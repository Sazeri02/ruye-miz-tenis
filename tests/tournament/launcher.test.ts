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
