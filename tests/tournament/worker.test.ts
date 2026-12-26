import { afterEach, expect, test, vi } from 'vitest'
import { createWorkerTable } from '../../src/tournament'
import { fixture, result } from './fixture'
import type { TableJob, TableReply } from '../../src/tournament/worker'

class Agent {
  onmessage: ((event: MessageEvent<TableReply>) => void) | null = null
  postMessage = vi.fn<(job: TableJob) => void>()
  terminate = vi.fn()
  reply(data: TableReply) {
    this.onmessage?.({ data } as MessageEvent<TableReply>)
  }
}

function setup() {
  vi.stubGlobal('document', { baseURI: 'https://example.test/' })
  const workers: Agent[] = []
  const table = createWorkerTable(() => {
    const agent = new Agent()
    workers.push(agent)
    return agent as unknown as Worker
  })
  const draw = fixture()
  return { workers, table, draw, match: draw.next[0] }
}

afterEach(() => vi.unstubAllGlobals())

test('one active job, immediate cancellation, isolation from late replies and disposal', async () => {
  const { workers, table, draw, match } = setup()
  const stop = new AbortController()
  const early = table.run(match, draw.event, stop.signal)
  expect(workers[0].postMessage.mock.calls[0][0].match.id).toBe(match.id)
  await expect(table.run(match, draw.event)).rejects.toThrow('unavailable')
  stop.abort()
  await expect(early).rejects.toMatchObject({ name: 'AbortError' })
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  const next = table.run(match, draw.event)
  workers[0].reply({ games: result(match, 3, 1).games })
  workers[1].reply({ games: result(match).games })
  await expect(next).resolves.toEqual(result(match).games)
  const pending = table.run(match, draw.event)
  table.dispose()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(workers).toHaveLength(2)
  expect(workers[1].terminate).toHaveBeenCalledOnce()
  await expect(table.run(match, draw.event)).rejects.toThrow('unavailable')
})

test('missing native capability reports an error and discards the worker', async () => {
  const { workers, table, draw, match } = setup()
  const score = table.run(match, draw.event)
  workers[0].reply({ error: 'Missing engine or AI integration' })
  await expect(score).rejects.toThrow('Missing engine')
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  expect(draw.results).toHaveLength(0)
})
