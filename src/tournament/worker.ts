import { validateScore } from './draw'
import type { OtherTable } from './player'
import type { DrawMatch, EventSpec, GameScore } from './draw'

export interface TableJob {
  match: DrawMatch
  event: EventSpec
  wasmUrl: string
}
export type TableReply = { games: readonly GameScore[] } | { error: string }

/** One private WASM instance per worker, created lazily and reused for successive fixtures. */
export function createWorkerTable(
  launch = () => new Worker(new URL('./table.worker.ts', import.meta.url), { type: 'module' }),
  timeoutMs = 120_000,
) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError('Invalid table timeout')
  }
  let worker: Worker | undefined
  let cancel: (() => void) | undefined
  let disposed = false

  function terminate() {
    worker?.terminate()
    worker = undefined
  }

  const run: OtherTable = async (match, event, signal) => {
    signal?.throwIfAborted()
    if (disposed || cancel) throw new Error('Tournament worker unavailable')
    const wasmUrl = new URL(import.meta.env.BASE_URL + 'wasm/studio.mjs', document.baseURI).href
    const agent = worker ??= launch()
    return new Promise<readonly GameScore[]>((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('Tournament table timed out')), timeoutMs)
      function finish() {
        clearTimeout(timer)
        agent.onmessage = agent.onerror = agent.onmessageerror = null
        signal?.removeEventListener('abort', abort)
        cancel = undefined
      }
      function fail(error: unknown) {
        if (cancel !== abort) return
        finish()
        terminate()
        reject(error)
      }
      function abort() { fail(signal?.reason ?? new DOMException('Table disposed', 'AbortError')) }
      cancel = abort
      signal?.addEventListener('abort', abort, { once: true })
      agent.onerror = e => fail(new Error(e.message))
      agent.onmessageerror = () => fail(new Error('Invalid worker response'))
      agent.onmessage = ({ data }: MessageEvent<TableReply>) => {
        if (cancel !== abort) return
        if (!data || typeof data !== 'object') return fail(new Error('Invalid worker response'))
        if ('error' in data) return fail(new Error(data.error))
        try { validateScore(data.games, event.bestOf) }
        catch { return fail(new Error('Invalid worker score')) }
        finish()
        resolve(data.games)
      }
      try {
        agent.postMessage({ match, event, wasmUrl } satisfies TableJob)
      } catch (error) { fail(error) }
    })
  }

  return {
    run,
    dispose() {
      disposed = true
      cancel?.()
      terminate()
    },
  }
}
