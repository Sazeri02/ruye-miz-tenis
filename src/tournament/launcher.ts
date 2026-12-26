import { beginAppearance, tournamentModule, type PlayerMatch } from './module'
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
}

/** Open once when installing the menu. Loading the slot never starts a match. */
export function openTournament(root: HTMLElement, actions: TournamentActions, options: SessionOptions = {}) {
  const observer = tournamentModule(root)
  if (!observer) throw new Error('Tournament module not registered')
  const storage = options.storage ?? root.ownerDocument.defaultView!.localStorage
  const slot = tourSlot(storage, options.key)
  const loaded = slot.read()
  let tour = loaded.status === 'loaded' ? loaded.tour : null
  let active: PlayerMatch | null = null
  let disposed = false

  function live() {
    if (disposed || tournamentModule(root) !== observer) throw new Error('Tournament menu detached')
  }

  function checkpoint() {
    const result = slot.write(tour!)
    if (result !== 'saved') throw new Error('Tournament save ' + result)
  }

  async function resume() {
    live()
    if (!tour) throw new Error('No tournament in progress')
    const request = await launchTournament(root, actions, tour, () => {
      active = null
      checkpoint()
    })
    active = request
    return request
  }

  function leave() {
    if (active && observer?.activeMatchId === active.id) {
      observer.cancel()
      actions.setPaused(true)
    }
    active = null
  }

  return {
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
    leave,
    dispose() { leave(); disposed = true },
  }
}
