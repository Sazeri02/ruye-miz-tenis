import type { MatchActions } from './menu'
import type { Pair } from './score'

interface Entrant { id: string; name: string; points: number }
export interface Appearance { names: Pair<string>; bestOf: number; eventTitle: string }
interface Draw {
  event: { name: string }
  results: readonly unknown[]
  champion?: Entrant
}
interface Tour {
  current: Draw
  playerId: string
  events: readonly Draw[]
  complete: boolean
  nextEvent(): void
}
type Step =
  | {kind: 'play'; appearance: { opponent: Entrant; match: { round: string; table: number } }}
  | {kind: 'finished'; champion: Entrant}
  | {kind: 'otherTables'}
interface Slot {
  read(): {status:'empty'|'invalid'|'unavailable'} | {status:'loaded'; tour: Tour}
  write(tour: Tour): 'saved'|'unavailable'|'conflict'
}

/** Optional department 20 surface. Keep partial checkouts independently buildable. */
interface Competition {
  Tour: new (player: string, roster: Entrant[], start: number, bestOf: 5) => Tour
  tourSlot(storage: Storage): Slot
  tournamentModule(root: HTMLElement): { cancel(): void; activeMatchId: string | null } | undefined
  launchTournament(root: HTMLElement, actions: Required<MatchActions>, tour: Tour,
    onRecorded: () => void): Promise<Appearance>
  playerStep(draw: Draw, id: string): Step
  createWorkerTable(): { run: unknown; dispose(): void }
  advanceToPlayer(draw: Draw, id: string, run: unknown,
    options: { signal: AbortSignal; onRecorded(): void }): Promise<Step>
}

const roster = ['You', 'M. Sen', 'E. Rocha', 'T. Nori', 'C. Park', 'R. Conte', 'I. Bara', 'A. Sare']
  .map((name, i) => ({ id: 'entrant-' + i, name, points: i * 100 }))

export function circuit(root: HTMLElement, actions: MatchActions, apply: (match: Appearance) => void) {
  const api = import.meta.glob<Competition>('../tournament/index.ts', { eager: true })['../tournament/index.ts']
  const observer = api?.tournamentModule?.(root)
  if (!observer || !api?.launchTournament || !actions.setPaused || !actions.restart) return
  const host = { restart: actions.restart, setPaused: actions.setPaused }
  let storage: Slot | undefined
  let tour: Tour | undefined
  let issue = ''
  let worker: ReturnType<Competition['createWorkerTable']> | undefined
  let task: AbortController | undefined
  let participating = false

  function load() {
    try {
      storage = api.tourSlot(localStorage)
      const saved = storage.read()
      if (saved.status === 'loaded') tour = saved.tour
      else if (saved.status !== 'empty') issue = 'The saved circuit cannot be opened. Your data has been kept.'
    } catch {
      issue = 'Enable local storage to play a circuit on this device.'
    }
  }

  function save() {
    if (!tour || !storage) throw new Error('Circuit unavailable')
    const result = storage.write(tour)
    if (result !== 'saved') {
      issue = result === 'conflict' ? 'The circuit changed in another tab. Reload to use the newer save.'
        : 'Unable to save this circuit. Check your browser storage.'
      throw new Error(issue)
    }
  }

  function cancel() {
    task?.abort()
    task = undefined
    worker?.dispose()
    worker = undefined
  }

  return {
    get participating() { return participating },
    get active() { return !!observer.activeMatchId },
    read() {
      if (!storage && !issue) load()
      const step = tour && api.playerStep(tour.current, tour.playerId)
      return {
        issue, step, complete: !!tour?.complete,
        event: tour?.current.event.name, number: tour?.events.length ?? 0,
        results: tour?.current.results.length ?? 0,
      }
    },
    async advance() {
      if (issue || task) return
      const current = new AbortController()
      task = current
      try {
        if (!tour) tour = new api.Tour(roster[0].id, roster, Date.now(), 5)
        else if (tour.current.champion && !tour.complete) tour.nextEvent()
        save()
        if (api.playerStep(tour.current, tour.playerId).kind === 'otherTables') {
          worker ??= api.createWorkerTable()
          await api.advanceToPlayer(tour.current, tour.playerId, worker.run,
            { signal: current.signal, onRecorded: save })
        }
      } finally {
        if (task === current) task = undefined
      }
    },
    async play() {
      if (!tour || issue) throw new Error('No playable fixture')
      const info = await api.launchTournament(root, host, tour, save)
      participating = true
      apply(info)
    },
    cancel,
    dispose() {
      cancel()
      if (participating) observer.cancel()
    },
  }
}
export type Circuit = ReturnType<typeof circuit>
