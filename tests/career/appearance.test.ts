import { expect, it } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { createModule, drawSetup } from '../../src/career'
import { prepareAppearance } from '../../src/career/appearance'

function setup() {
  const career = createModule({} as StudioContext)
  career.start({ name: 'Kai', hand: 'left', style: 'attack' })
  career.trainPlan(['spin', 'rest'])
  const { event, field } = drawSetup(career.state!, 0)
  class Draw {
    static load() { return new Draw() }
    readonly event = event
    readonly seeds = field
    readonly next = [{
      id: 'test', players: [field[3]!, field[0]!] as const, roundSize: 8, games: [], winner: null
    }]
    readonly matches = this.next
  }
  let disposed = 0
  const adapter = {
    Tournament: Draw,
    createWorkerTable() {
      return { check: async () => {}, run: () => {}, dispose() { disposed++ } }
    },
    advanceToPlayer: async () => ({ kind: 'play' })
  }
  const operation = new AbortController()
  const stream = new AbortController()
  const observer = {
    activeMatchId: null as string | null,
    bind() {
      observer.activeMatchId = 'test'
      return stream.signal
    },
    cancel() {
      observer.activeMatchId = null
      stream.abort()
    }
  }
  return { career, adapter, observer, operation, stream, disposed: () => disposed }
}

it('prepares a seeded opponent without training, scoring or binding the host', async () => {
  const { career, adapter, observer, operation, disposed } = setup()
  const original = career.backup()
  const preview = await prepareAppearance(career, observer, adapter, operation.signal)
  expect(preview.nearIndex).toBe(1)
  expect(preview.fixture.opponent).toBe(preview.draw.seeds[3]!.name)
  expect(observer.activeMatchId).toBeNull()
  expect(career.active).toBeNull()
  expect(career.backup()).toBe(original)
  expect(disposed()).toBe(1)
  operation.abort()
  expect(() => preview.begin()).toThrow()
})

it('releases secondary resources after an interrupted worker check', async () => {
  const { career, adapter, observer, operation, disposed } = setup()
  const pending = prepareAppearance(career, observer, adapter, operation.signal)
  operation.abort()
  await expect(pending).rejects.toThrow()
  expect(disposed()).toBe(1)
  expect(career.active).toBeNull()
})

it('rolls back a failed host binding and keeps the same fixture available', async () => {
  const { career, adapter, observer, operation } = setup()
  const before = career.backup()
  const preview = await prepareAppearance(career, observer, adapter, operation.signal)
  observer.bind = () => { throw Error('Host busy') }
  expect(() => preview.begin()).toThrow('Host busy')
  expect(career.active).toBeNull()
  expect(career.backup()).toBe(before)
})

it.each(['leaveMatch', 'dispose'] as const)('detaches the tournament stream on %s', async method => {
  const { career, adapter, observer, operation, stream } = setup()
  const appearance = await prepareAppearance(career, observer, adapter, operation.signal)
  appearance.begin()
  expect(stream.signal.aborted).toBe(false)
  career[method]!()
  expect(stream.signal.aborted).toBe(true)
  expect(observer.activeMatchId).toBeNull()
  expect(career.active).toBeNull()
})

it('retains the fixture without credit when the tournament cancels a scoring stream', async () => {
  const { career, adapter, observer, operation } = setup()
  const before = career.backup()
  const appearance = await prepareAppearance(career, observer, adapter, operation.signal)
  appearance.begin()
  observer.cancel()
  await Promise.resolve()
  expect(career.active).toBeNull()
  expect(career.backup()).toBe(before)
})
