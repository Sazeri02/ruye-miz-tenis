import { beginAppearance, tournamentModule, type PlayerMatch, type PlayerDraw, type TournamentModule } from './module'
import { advanceToPlayer, playerRoute, playerStep, type OtherTable } from './player'
import { createWorkerTable } from './worker'
import { Tour, tourSlot, type TourStorage } from './tour'

/** The two existing menu callbacks are required to launch a fresh match. */
export interface TournamentActions {
  restart(engineSeed?: number): void
  setPaused(value: boolean): void
}

/** Call from a paused menu. The host performs the actual reset between frames. */
export function launchTournament(
  root: HTMLElement, actions: TournamentActions, tour: PlayerDraw, onRecorded?: () => void,
): Promise<PlayerMatch> {
  const observer = tournamentModule(root)
  if (observer && preparing.has(observer)) return Promise.reject(new Error('Match already active'))
  return launch(root, actions, tour, onRecorded)
}

/** Structural subset of the career department. Career owns its journal and attributes. */
export interface CareerController {
  readonly active: object | null
  beginDrawMatch(draw: PlayerDraw['current']): {
    fixture: { opponent: string }
    matchId: string
    nearIndex: 0 | 1
    onRecorded(): void
  }
  leaveMatch(): void
}

/** Launch only a settled local pairing. Clean up both bindings on failure. */
export async function launchCareerDraw(
  root: HTMLElement, actions: TournamentActions, career: CareerController, entry: PlayerDraw,
  signal?: AbortSignal,
): Promise<PlayerMatch> {
  signal?.throwIfAborted()
  const observer = tournamentModule(root)
  if (!observer) throw new Error('Tournament module not registered')
  if (observer.activeMatchId || preparing.has(observer)) throw new Error('Match already active')
  const step = playerStep(entry.current, entry.playerId)
  if (step.kind !== 'play') throw new Error('No player fixture ready')
  const binding = career.beginDrawMatch(entry.current)
  const exit = new AbortController()
  const operation = signal ? AbortSignal.any([signal, exit.signal]) : exit.signal
  let playing = false
  function cleanup() {
    root.removeEventListener('careerchange', careerChanged)
    signal?.removeEventListener('abort', release)
  }
  function careerChanged() {
    if (career.active === binding.fixture) return
    cleanup()
    exit.abort()
    if (playing && !career.active && !observer!.activeMatchId) actions.setPaused(true)
    playing = false
  }
  function release() {
    cleanup()
    if (career.active !== binding.fixture) return
    const pause = playing && !observer!.lifetime.aborted &&
      (!observer!.activeMatchId || observer!.activeMatchId === binding.matchId)
    playing = false
    career.leaveMatch()
    if (pause && !career.active) actions.setPaused(true)
  }
  try {
    const { match, nearIndex, opponent } = step.appearance
    if (binding.matchId !== match.id || binding.nearIndex !== nearIndex ||
        binding.fixture.opponent !== opponent.name || career.active !== binding.fixture) {
      throw new Error('Career fixture mismatch')
    }
    signal?.throwIfAborted()
    root.addEventListener('careerchange', careerChanged)
    signal?.addEventListener('abort', release, { once: true })
    const request = await launch(root, actions, entry, () => {
      playing = false
      cleanup()
      try { binding.onRecorded() } finally { release() }
    }, operation, release)
    operation.throwIfAborted()
    playing = true
    return request
  } catch (error) {
    release()
    throw error
  }
}

function launch(
  root: HTMLElement, actions: TournamentActions, tour: PlayerDraw, onRecorded?: () => void,
  operation?: AbortSignal, onInterrupted?: (reason: string | null) => void,
) {
  const observer = tournamentModule(root)
  return beginAppearance(root, tour, (match, binding) => {
    operation?.throwIfAborted()
    const cancel = () => { if (!binding.aborted) observer?.cancel() }
    operation?.addEventListener('abort', cancel, { once: true })
    binding.addEventListener('abort', () => {
      operation?.removeEventListener('abort', cancel)
      // Errors must clear the session before the UI builds this frame's
      // result menu. For a normal abort, let onRecorded settle first.
      if (!operation?.aborted && onInterrupted) {
        const reason = observer?.error ?? null
        if (reason) onInterrupted(reason)
        else queueMicrotask(() => onInterrupted(null))
      }
    }, { once: true })
    if (match.bestOf !== 5) throw new Error('This host requires best of five')
    actions.restart(match.engineSeed)
    binding.throwIfAborted()
    try {
      actions.setPaused(false)
      binding.throwIfAborted()
    } catch (error) {
      // A host may already have resumed its loop before updating menu state.
      try { actions.setPaused(true) }
      catch (rollback) {
        throw new AggregateError([error, rollback], 'Could not restore paused court')
      }
      throw error
    }
  }, onRecorded)
}

/** A standalone invitation draw. Career mode supplies its own field via drawSetup. */
export function invitation(name: string, startsAt: number): Tour {
  const rivals = ['Dara Veil', 'Jun Orin', 'Mira Solen', 'Theo Daire', 'Mei Arden', 'Nilo Ren', 'Zia Orlo']
  const field = rivals.map((name, index) => ({
    id: 'guest-' + (index + 1), name, points: 280 - index * 32,
  }))
  field.push({ id: 'local', name: name.trim(), points: 0 })
  return new Tour('local', field, startsAt, 5)
}

export interface SessionOptions {
  storage?: TourStorage
  key?: string
  otherTable?: OtherTable
  /** Opt in to two native background workers on hosts with spare CPU budget. */
  workerCount?: 1 | 2
}

// A menu may be mounted more than once on the same observer. Reserve the
// court during async preparation, before the native scoring bind can protect it.
const preparing = new WeakMap<TournamentModule, AbortController>()

/** Open once when installing the menu. Loading the slot never starts a match. */
export function openTournament(root: HTMLElement, actions: TournamentActions, options: SessionOptions = {}) {
  const observer = tournamentModule(root)
  if (!observer) throw new Error('Tournament module not registered')
  // Browsers may throw even when reading the localStorage property itself.
  const storage: TourStorage = options.storage ?? {
    getItem: key => root.ownerDocument.defaultView!.localStorage.getItem(key),
    setItem: (key, data) => root.ownerDocument.defaultView!.localStorage.setItem(key, data),
  }
  const slot = tourSlot(storage, options.key)
  let loaded = slot.read()
  let tour = loaded.status === 'loaded' ? loaded.tour : null
  let saveError: 'invalid' | 'unavailable' | 'conflict' | null =
    loaded.status === 'invalid' || loaded.status === 'unavailable' ? loaded.status : null
  let pendingSeason: Tour | null = null
  let active: PlayerMatch | null = null
  let hostError: string | null = null
  let matchError: string | null = null
  let playing: AbortController | null = null
  let disposed = false
  let pending: AbortController | null = null
  if (options.workerCount !== undefined && options.workerCount !== 1 && options.workerCount !== 2) {
    throw new RangeError('Expected one or two native workers')
  }
  if (options.otherTable && options.workerCount === 2) {
    throw new Error('Provide independent resolvers to advanceToPlayer for a custom pair')
  }
  const worker = options.otherTable ? null : createWorkerTable()
  let second = options.workerCount === 2 ? createWorkerTable() : null
  let verified = !worker
  const resolve = options.otherTable ?? worker!.run
  function notify() {
    if (!disposed) root.dispatchEvent(new Event('tournamentchange'))
  }

  function live() {
    if (disposed || tournamentModule(root) !== observer) throw new Error('Tournament menu detached')
  }

  // A failed result write can leave the only copy of a native decision
  // in this tab. Request a browser warning only while a retry can save it.
  const view = root.ownerDocument?.defaultView
  function warnOnExit(event: BeforeUnloadEvent) {
    event.preventDefault()
  }

  function checkpoint(recorded = false) {
    const result = slot.write(tour!)
    saveError = result === 'saved' ? null : result
    if (saveError !== 'unavailable') view?.removeEventListener('beforeunload', warnOnExit)
    else if (recorded) view?.addEventListener('beforeunload', warnOnExit)
    if (saveError) {
      notify()
      throw new Error('Tournament save ' + saveError)
    }
  }

  function replaceSeason(next: Tour) {
    const result = slot.replace(next)
    if (result !== 'saved') {
      // Keep displaying the completed circuit until the attempted replacement
      // is confirmed. Ordinary quota failures leave the old final playable.
      if (slot.awaitingConfirmation || pendingSeason || result === 'conflict') {
        pendingSeason = next
        saveError = result
      }
      throw new Error('Tournament save ' + result)
    }
    pendingSeason = null
    saveError = null
    tour = next
  }

  function idle() {
    live()
    if (pending || active || observer?.activeMatchId || preparing.has(observer!)) throw new Error('Match already active')
  }

  function launchable() {
    idle()
    if (hostError) throw new Error('Check tournament host before launching')
  }

  // Previewing a draw does not enter it. Back may leave a verified worker
  // attached to the exhibition for an entire play session.
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  function releaseTables() {
    clearTimeout(idleTimer)
    idleTimer = undefined
    worker?.release()
    second?.release()
    verified = !worker
  }

  function reserve() {
    clearTimeout(idleTimer)
    idleTimer = undefined
    const operation = pending = new AbortController()
    preparing.set(observer!, operation)
    return operation
  }

  function release(operation: AbortController) {
    if (pending === operation) {
      pending = null
      // An external signal may have cancelled the second check after a
      // successful first check. No reservation survives a failed preflight.
      if (!verified) releaseTables()
      else if (worker && !disposed) idleTimer = setTimeout(releaseTables, 30_000)
    }
    if (preparing.get(observer!) === operation) preparing.delete(observer!)
  }

  function unsupported() {
    if (!tour || tour.complete) return false
    const upcoming = tour.current.champion ? tour.schedule[tour.events.length] : tour.current.event
    return upcoming.bestOf !== 5
  }

  async function resume() {
    launchable()
    if (!tour) throw new Error('No tournament in progress')
    if (saveError) throw new Error('Retry tournament save first')
    if (unsupported()) throw new Error('This host requires best of five')
    if (tour.current.champion) return null
    return play()
  }

  async function verify(gate: AbortSignal) {
    try {
      await worker!.check(gate)
      gate.throwIfAborted()
      if (second) {
        try { await second.check(gate) }
        catch {
          gate.throwIfAborted()
          // The first engine is usable. A device may refuse a second worker.
          // Only startup can fall back. Never hide a rejected match result.
          second.dispose()
          second = null
        }
      }
      gate.throwIfAborted()
      live()
      verified = true
      hostError = null
    } catch (error) {
      verified = false
      if (!gate.aborted) hostError = error instanceof Error ? error.message : 'Host unavailable'
      throw error
    }
  }

  async function play(transition?: () => void) {
    const operation = reserve()
    notify()
    try {
      if (!verified) await verify(operation.signal)
      operation.signal.throwIfAborted()
      live()
      // A different tab may have replaced the completed event while the
      // worker loaded. Preserve our old standings if its slot has changed.
      if (transition && tour) checkpoint()
      transition?.()
      if (!tour) throw new Error('No tournament in progress')
      checkpoint() // Recheck storage after worker initialization.
      const step = await advanceToPlayer(tour.current, tour.playerId, resolve, {
        signal: operation.signal, secondTable: second?.run,
        onRecorded() { checkpoint(true); notify() },
      })
      operation.signal.throwIfAborted()
      live()
      if (step.kind === 'finished') return null
      const request = await launch(root, actions, tour, () => {
        playing = null
        active = null
        try { checkpoint(true) } finally { notify() }
      }, operation.signal, reason => {
        if (playing !== operation) return
        active = null
        playing = null
        matchError = reason
        if (reason && !observer?.activeMatchId) actions.setPaused(true)
        notify()
      })
      operation.signal.throwIfAborted()
      matchError = null
      playing = operation
      active = request
      return request
    } finally {
      release(operation)
      notify()
    }
  }

  function leave() {
    if (pending) {
      const operation = pending
      release(operation)
      operation.abort()
    }
    if (playing) {
      const ownsMatch = active && observer?.activeMatchId === active.id
      playing.abort()
      playing = null
      if (ownsMatch && !observer?.activeMatchId) actions.setPaused(true)
    }
    active = null
    releaseTables()
    notify()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    view?.removeEventListener('beforeunload', warnOnExit)
    observer!.lifetime.removeEventListener('abort', dispose)
    leave()
    worker?.dispose()
    second?.dispose()
  }
  observer.lifetime.addEventListener('abort', dispose, { once: true })

  return {
    get phase() {
      // The UI only offers cancellation for preparing. A previous check
      // failure remains in hostError until the retry actually succeeds.
      if (pending) return 'preparing'
      if (saveError || hostError) return 'blocked'
      if (active) return 'playing'
      if (matchError) return 'interrupted'
      if (!tour) return 'empty'
      if (tour.complete) return 'complete'
      if (unsupported()) return 'unsupported'
      return tour.current.champion ? 'results' : 'ready'
    },
    /** Warm and verify the isolated native table before enabling the menu action. */
    async checkHost(signal?: AbortSignal) {
      idle()
      signal?.throwIfAborted()
      if (!worker) return
      const operation = reserve()
      const gate = signal ? AbortSignal.any([signal, operation.signal]) : operation.signal
      notify()
      try {
        await verify(gate)
      } finally {
        release(operation)
        notify()
      }
    },
    get workerCount() { return second ? 2 : worker ? 1 : 0 },
    get hostError() { return hostError },
    get matchError() { return matchError },
    get saveError() { return saveError },
    /** Re-read only if the menu has no local tournament to lose. */
    retryLoad() {
      idle()
      if (tour) throw new Error(saveError ? 'Preserve unsaved tournament first' : 'Tournament already loaded')
      loaded = slot.read()
      tour = loaded.status === 'loaded' ? loaded.tour : null
      saveError = loaded.status === 'invalid' || loaded.status === 'unavailable' ? loaded.status : null
      notify()
      return loaded.status
    },
    retrySave() {
      live()
      if (!tour || !saveError || pending || active) throw new Error('No pending save')
      try {
        if (pendingSeason) replaceSeason(pendingSeason)
        else checkpoint()
      } finally { notify() }
    },
    get tour() { return tour },
    get active() { return active },
    /** Native player order for the most recent human result in this event, even after reload. */
    get lastResult() {
      if (!tour) return null
      const route = playerRoute(tour.current, tour.playerId)
      const row = route.slice().reverse().find(r => r.status === 'won' || r.status === 'lost')
      if (!row) return null
      const { match, nearIndex, scores } = row
      const player = match.players[nearIndex]!
      const opponent = row.opponents[0]
      const wins = scores.filter(([a, b]) => a > b).length
      return {
        id: match.id, eventTitle: tour.current.event.name + ' · ' + match.round,
        names: [player.name, opponent.name] as const,
        ids: [player.id, opponent.id] as const,
        winner: match.winner!.id, scores, games: [wins, scores.length - wins] as const,
      }
    },
    async start(name: string, startsAt = Date.now()) {
      launchable()
      if (tour || loaded.status !== 'empty') throw new Error('Tournament slot occupied or unreadable')
      const next = invitation(name, startsAt)
      return play(() => { tour = next })
    },
    /** Explicitly replace a finished season. Keep the old tour if the write fails. */
    async newSeason(name: string, startsAt = Date.now()) {
      launchable()
      if (!tour?.complete || saveError) throw new Error('Finish the current circuit first')
      const next = invitation(name, startsAt)
      return play(() => replaceSeason(next))
    },
    resume,
    async nextEvent() {
      launchable()
      if (!tour || saveError) throw new Error('No settled event')
      if (unsupported()) throw new Error('This host requires best of five')
      const current = tour
      return play(() => { current.nextEvent() })
    },
    leave,
    dispose,
  }
}
