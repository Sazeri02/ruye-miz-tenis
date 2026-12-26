import { beginAppearance, tournamentModule, type PlayerMatch } from './module'
import { advanceToPlayer, type OtherTable } from './player'
import { createWorkerTable } from './worker'
import { Tour, tourSlot, type TourStorage } from './tour'

/** The two existing menu callbacks are required to launch a fresh match. */
export interface TournamentActions {
  restart(): void
  setPaused(value: boolean): void
}

/** Call from a paused menu. The host performs the actual reset between frames. */
export function launchTournament(
  root: HTMLElement, actions: TournamentActions, tour: Tour, onRecorded?: () => void,
): Promise<PlayerMatch> {
  return beginAppearance(root, tour, match => {
    if (match.bestOf !== 5) throw new Error('This host requires best of five')
    actions.restart()
    actions.setPaused(false)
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
}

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
  const loaded = slot.read()
  let tour = loaded.status === 'loaded' ? loaded.tour : null
  let saveError: 'invalid' | 'unavailable' | 'conflict' | null =
    loaded.status === 'invalid' || loaded.status === 'unavailable' ? loaded.status : null
  let active: PlayerMatch | null = null
  let disposed = false
  let pending: AbortController | null = null
  const worker = options.otherTable ? null : createWorkerTable()
  const resolve = options.otherTable ?? worker!.run
  function notify() { root.dispatchEvent(new Event('tournamentchange')) }

  function live() {
    if (disposed || tournamentModule(root) !== observer) throw new Error('Tournament menu detached')
  }

  function checkpoint() {
    const result = slot.write(tour!)
    saveError = result === 'saved' ? null : result
    if (saveError) {
      notify()
      throw new Error('Tournament save ' + saveError)
    }
  }

  async function resume() {
    live()
    if (!tour) throw new Error('No tournament in progress')
    if (pending || active || observer?.activeMatchId) throw new Error('Match already active')
    if (saveError) throw new Error('Retry tournament save first')
    checkpoint() // Confirm another tab has not progressed before starting a match.
    const operation = pending = new AbortController()
    notify()
    try {
      const step = await advanceToPlayer(tour.current, tour.playerId, resolve, {
        signal: operation.signal, onRecorded: checkpoint,
      })
      operation.signal.throwIfAborted()
      live()
      if (step.kind === 'finished') return null
      const request = await launchTournament(root, actions, tour, () => {
        active = null
        try { checkpoint() } finally { notify() }
      })
      active = request
      return request
    } finally {
      if (pending === operation) pending = null
      notify()
    }
  }

  function leave() {
    pending?.abort()
    pending = null
    if (active && observer?.activeMatchId === active.id) {
      observer.cancel()
      actions.setPaused(true)
    }
    active = null
    notify()
  }

  return {
    get phase() {
      if (saveError) return 'blocked'
      if (pending) return 'preparing'
      if (active) return 'playing'
      if (!tour) return 'empty'
      if (tour.complete) return 'complete'
      return tour.current.champion ? 'results' : 'ready'
    },
    get saveError() { return saveError },
    retrySave() {
      live()
      if (!tour || !saveError || pending || active) throw new Error('No pending save')
      checkpoint()
      notify()
    },
    get tour() { return tour },
    get active() { return active },
    async start(name: string, startsAt = Date.now()) {
      live()
      if (tour || loaded.status !== 'empty') throw new Error('Tournament slot occupied or unreadable')
      tour = invitation(name, startsAt)
      checkpoint()
      return resume()
    },
    resume,
    async nextEvent() {
      live()
      if (!tour || active || pending || saveError) throw new Error('No settled event')
      tour.nextEvent()
      checkpoint()
      return resume()
    },
    leave,
    dispose() { disposed = true; leave(); worker?.dispose() },
  }
}
