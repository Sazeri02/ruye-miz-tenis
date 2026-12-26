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
  workers[0].reply({ matchId: match.id, games: result(match, 3, 1).games })
  workers[1].reply({ matchId: match.id, games: result(match).games })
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

test('malformed replies reject and release the worker for a clean retry', async () => {
  const { workers, table, draw, match } = setup()
  const attempt = table.run(match, draw.event)
  workers[0].reply(null as unknown as TableReply)
  await expect(attempt).rejects.toThrow('Invalid worker response')
  const retry = table.run(match, draw.event)
  workers[1].reply({ matchId: match.id, games: result(match).games })
  await expect(retry).resolves.toEqual(result(match).games)
})

test('a silent worker expires and its queued callbacks cannot detach the next job', async () => {
  vi.useFakeTimers()
  try {
    const { workers, table, draw, match } = setup()
    const timed = table.run(match, draw.event)
    const late = workers[0].onmessage!
    const expired = expect(timed).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(120_000)
    await expired
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    const retry = table.run(match, draw.event)
    late({ data: { error: 'late' } } as MessageEvent<TableReply>)
    expect(workers[1].terminate).not.toHaveBeenCalled()
    workers[1].reply({ matchId: match.id, games: result(match).games })
    await expect(retry).resolves.toEqual(result(match).games)
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})

test('a readiness check warms the same worker but cannot masquerade as a result', async () => {
  const { workers, table, draw, match } = setup()
  const pending = table.check()
  expect(workers[0].postMessage.mock.calls[0][0]).toMatchObject({ check: true })
  workers[0].reply({ ready: true })
  await expect(pending).resolves.toBeUndefined()
  const attempt = table.run(match, draw.event)
  expect(workers).toHaveLength(1)
  workers[0].reply({ ready: true })
  await expect(attempt).rejects.toThrow('Missing worker score')
  expect(draw.results).toHaveLength(0)
})

test('leaving a warmed table releases its engine and allows the next session to restart', async () => {
  const { workers, table, draw, match } = setup()
  const check = table.check()
  workers[0].reply({ ready: true })
  await check
  table.release()
  table.release()
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  const after = table.run(match, draw.event)
  workers[1].reply({ matchId: match.id, games: result(match).games })
  await expect(after).resolves.toEqual(result(match).games)
  table.dispose()
  expect(workers[1].terminate).toHaveBeenCalledOnce()
})

test('a late result on the warm worker cannot count for a different pairing', async () => {
  const { workers, table, draw, match } = setup()
  const first = table.run(match, draw.event)
  const worker = workers[0]
  const earlier = { games: result(match).games, matchId: match.id }
  worker.reply(earlier)
  await first
  const second = draw.next[1]
  const pending = table.run(second, draw.event)
  worker.reply(earlier)
  await expect(pending).rejects.toThrow('fixture')
  expect(worker.terminate).toHaveBeenCalledOnce()
  const retry = table.run(second, draw.event)
  const card = result(second, 3, 1).games
  workers[1].reply({ games: card, matchId: second.id })
  await expect(retry).resolves.toEqual(card)
})

test('a nonresponsive startup fails promptly without shortening live native matches', async () => {
  vi.useFakeTimers()
  try {
    const { workers, table, draw, match } = setup()
    const pending = table.check().catch(e => e.message)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    expect(await pending).toContain('timed out')
    const retry = table.check()
    workers[1].reply({ ready: true })
    await retry
    const score = table.run(match, draw.event)
    await vi.advanceTimersByTimeAsync(16_000)
    expect(workers[1].terminate).not.toHaveBeenCalled()
    workers[1].reply({ matchId: match.id, games: result(match).games })
    await expect(score).resolves.toEqual(result(match).games)
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})
