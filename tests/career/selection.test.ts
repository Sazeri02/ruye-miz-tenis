import { expect, it } from 'vitest'
import { createCareer, prepare, recordResult, nextMatch } from '../../src/career'
import { drawSelection } from '../../src/career/selection'

const starter = createCareer({ name: 'Mina', hand: 'left', style: 'control' })
const trained = prepare(prepare(starter, 'precision'), 'rest')

it('remembers the same prepared quarterfinal only in its own tab and never advances it', () => {
  const store = new Map<string, string>()
  const sessionStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key)
  }
  const view = { sessionStorage } as unknown as Window
  const choice = drawSelection(view)
  choice.remember(starter)
  expect(store.size).toBe(0)
  choice.remember(trained)
  const returned = drawSelection(view)
  expect(returned.shouldResume(trained)).toBe(true)
  expect(returned.shouldResume({ ...trained, week: 2 })).toBe(false)
  expect(returned.shouldResume({ ...trained, player: { ...trained.player, name: 'Other' } })).toBe(false)
  expect(returned.shouldResume(prepare(prepare(starter, 'spin'), 'rest'))).toBe(false)
  expect(returned.shouldResume(recordResult(trained, { id: nextMatch(trained)!.id, games: [3, 0] }))).toBe(false)
  returned.forget()
  expect(choice.shouldResume(trained)).toBe(false)
  expect(trained.results).toHaveLength(0)
})

it('keeps the scheduled fixture available when the browser refuses tab storage', () => {
  const choice = drawSelection({ get sessionStorage() { throw Error('Policy') } } as unknown as Window)
  choice.remember(trained)
  expect(choice.shouldResume(trained)).toBe(false)
  choice.forget()
})
