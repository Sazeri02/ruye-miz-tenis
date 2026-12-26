import { expect, test } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { createModule as registerCareer, drawSetup } from '../../src/career'
import { createModule, launchCareerDraw, Tournament } from '../../src/tournament'
import { spec } from './fixture'

function setup() {
  const root = new EventTarget() as HTMLElement
  const ctx = { root } as StudioContext
  const observer = createModule(ctx)
  const career = registerCareer(ctx, { getItem: () => null, setItem() {} })
  career.start({ name: 'Rin', style: 'attack', hand: 'left' })
  career.train('rest')
  career.train('rest')
  const { event, field, playerId } = drawSetup(career.state!, spec.startsAt)
  const current = new Tournament(event, field)
  const actions = { setPaused(_value: boolean) {}, restart() {} }
  return { root, observer, career, entry: { current, playerId }, actions }
}

test('a failed career reset releases both modes and permits an immediate clean retry', async () => {
  const { root, observer, career, entry, actions } = setup()
  const saved = career.backup()
  const broken = { ...actions, restart() { throw Error('Host failed') } }
  await expect(launchCareerDraw(root, broken, career, entry)).rejects.toThrow('Host failed')
  expect(career.active).toBeNull()
  expect(observer.activeMatchId).toBeNull()
  const abort = new AbortController()
  const match = await launchCareerDraw(root, actions, career, entry, abort.signal)
  expect(match.names).toEqual(['Rin', career.active!.opponent])
  abort.abort()
  expect(career.active).toBeNull()
  expect(observer.activeMatchId).toBeNull()
  expect(career.backup()).toBe(saved)
  expect(entry.current.results).toHaveLength(0)
})

test('cancelling a live career draw pauses the orphaned court only once', async () => {
  const { root, career, entry, actions } = setup()
  const changes: boolean[] = []
  const stop = new AbortController()
  await launchCareerDraw(root, {
    ...actions, setPaused(value) { changes.push(value) },
  }, career, entry, stop.signal)
  stop.abort()
  await Promise.resolve()
  expect(changes).toEqual([false, true])
})

test('leaving through the career host releases the tournament observer', async () => {
  const { root, career, entry, actions, observer } = setup()
  const match = await launchCareerDraw(root, actions, career, entry)
  career.leaveMatch()
  expect(observer.activeMatchId).toBeNull()
  expect(entry.current.results).toHaveLength(0)
  await expect(launchCareerDraw(root, actions, career, entry)).resolves.toEqual(match)
})

test('a career win saves the same draw and detaches cancellation before settlement', async () => {
  const { root, career, entry, observer } = setup()
  const stop = new AbortController()
  const changes: boolean[] = []
  const match = await launchCareerDraw(root, {
    restart() {}, setPaused(value) { changes.push(value) },
  }, career, entry, stop.signal)
  for (let game = 1; game <= 3; game++) {
    const snapshot = { tick: game, games: [game, 0], score: [11, 7], phase: game === 3 ? 'match' : 'game' }
    observer.event!({ kind: 'game', tick: game, side: 0 } as never, snapshot as never)
    if (game === 3) observer.event!({ kind: 'match', tick: game, side: 0 } as never, snapshot as never)
  }
  stop.abort()
  await Promise.resolve()
  expect(changes).toEqual([false])
  expect(career.state!.results).toHaveLength(1)
  expect(career.state!.results[0]).toMatchObject({
    opponent: match.names[1], games: [3, 0], card: [[11, 7], [11, 7], [11, 7]],
  })
  expect(career.restoreDraw(Tournament.load)?.save()).toBe(entry.current.save())
  expect(observer.notificationError).toBeNull()
})
