import { drawFixture, drawSetup } from './draw'
import type { CareerDraw } from './draw'
import type { CareerModule } from './index'
import { nextMatch } from './progression'

type DrawSeed = ReturnType<typeof drawSetup>

interface Observer {
  readonly activeMatchId: string | null
  bind(draw: CareerDraw, matchId: string, near: 0 | 1, onRecorded: () => void): AbortSignal
  cancel(): void
}

/** Department 20 owns seeding, table simulation and scoring. A partial build
 * need not ship its modules to run an ordinary career. */
export interface DrawAdapter<Runner> {
  Tournament: {
    new (event: DrawSeed['event'], field: DrawSeed['field']): CareerDraw
    load(encoded: string): CareerDraw
  }
  createWorkerTable(): { check(signal: AbortSignal): Promise<void>, run: Runner, dispose(): void }
  advanceToPlayer(draw: CareerDraw, playerId: string, run: Runner,
    options: { signal: AbortSignal }): Promise<{ kind: string }>
}

/** Preflight separate native tables before binding the human. Only a completed
 * human match changes the journal. Closing the preview owns no UI or engine. */
export async function prepareAppearance<T>(career: CareerModule, observer: Observer,
  adapter: DrawAdapter<T>, signal: AbortSignal) {
  const state = career.state
  if (!state || !nextMatch(state)) throw new Error('Finish training first')
  function available() {
    signal.throwIfAborted()
    if (state !== career.state || career.active || observer.activeMatchId) throw new Error('Fixture changed')
  }
  available()
  const { event, field, playerId } = drawSetup(state, 0)
  const saved = career.restoreDraw(adapter.Tournament.load)
  if (state.round && !saved) throw new Error('Finish the current event before entering a draw')
  const draw = saved ?? new adapter.Tournament(event, field)
  const worker = adapter.createWorkerTable()
  try {
    await worker.check(signal)
    available()
    const ready = await adapter.advanceToPlayer(draw, playerId, worker.run, { signal })
    available()
    const appearance = drawFixture(state, draw)
    if (ready.kind !== 'play' || !appearance) throw new Error('Waiting for opponents')
    return {
      ...appearance,
      career,
      draw,
      begin() {
        available()
        let detach: (() => void) | undefined
        const binding = career.beginDrawMatch(draw, () => detach?.())
        try {
          if (appearance.matchId !== binding.matchId || appearance.nearIndex !== binding.nearIndex) {
            throw new Error('Draw changed')
          }
          const stream = observer.bind(draw, binding.matchId, binding.nearIndex, binding.onRecorded)
          // The tournament observer aborts its signal just before settlement.
          // Defer cleanup until the synchronous callback has had a chance to run.
          const interrupted = () => {
            signal.removeEventListener('abort', cancel)
            queueMicrotask(() => {
              if (career.active === binding.fixture) career.leaveMatch()
            })
          }
          function cancel() {
            if (!stream.aborted && observer.activeMatchId === binding.matchId) observer.cancel()
          }
          detach = cancel
          stream.addEventListener('abort', interrupted, { once: true })
          signal.addEventListener('abort', cancel, { once: true })
          if (signal.aborted || stream.aborted || career.active !== binding.fixture) {
            cancel()
            throw new Error('Match interrupted')
          }
          return stream
        } catch (error) {
          career.leaveMatch()
          throw error
        }
      }
    }
  } finally {
    worker.dispose()
  }
}

export type PreparedAppearance = Awaited<ReturnType<typeof prepareAppearance>>

interface RegisteredDraw extends DrawAdapter<unknown> {
  tournamentModule(root: HTMLElement): Observer | undefined
}

// The application installs this module before career. Reuse its exact observer
// instance. Neither a stripped-down host nor an exhibition starts a worker.
const peers = import.meta.glob<RegisteredDraw>('../tournament/index.ts', { eager: true })
export function drawService(root: HTMLElement, career: CareerModule) {
  const peer = peers['../tournament/index.ts']
  const observer = peer?.tournamentModule?.(root)
  if (!peer?.createWorkerTable || !peer.advanceToPlayer || !peer.Tournament || !observer) return
  return (signal: AbortSignal) => prepareAppearance(career, observer, peer, signal)
}
