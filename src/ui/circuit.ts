import type { MatchActions } from './menu'
import type { Pair } from './score'

interface Entrant { id: string; name: string }
interface Appearance { names: Pair<string>; bestOf: number; eventTitle: string; round: string }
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
}
type Step =
  | {kind: 'play'; appearance: { opponent: Entrant; match: { round: string; table: number } }}
  | {kind: 'finished'; champion: Entrant}
  | {kind: 'otherTables'}

/** Department 20 owns storage, worker fixtures and native result binding. */
interface Session {
  readonly active: Appearance | null
  readonly phase: string
  readonly saveError: 'unavailable' | 'invalid' | 'conflict' | null
  readonly tour: Tour | null
  start(name: string): Promise<Appearance | null>
  resume(): Promise<Appearance | null>
  nextEvent(): Promise<Appearance | null>
  leave(): void
  dispose(): void
}
interface Competition {
  tournamentModule(root: HTMLElement): object | undefined
  openTournament(root: HTMLElement, actions: Required<MatchActions>): Session
  playerStep(draw: Draw, id: string): Step
}

export function circuit(root: HTMLElement, actions: MatchActions, apply: (match: Appearance) => void) {
  // The same partial checkout also runs without a tournament module installed.
  const api = import.meta.glob<Competition>('../tournament/index.ts', { eager: true })['../tournament/index.ts']
  if (!api?.openTournament || !api.tournamentModule?.(root) || !actions.setPaused || !actions.restart) return
  const session = api.openTournament(root, { restart: actions.restart, setPaused: actions.setPaused })
  let participating = false
  return {
    get participating() { return participating },
    get active() { return !!session.active },
    read() {
      const { tour, saveError } = session
      const issue = saveError && ({
        invalid: 'The saved circuit cannot be opened. Your data has been kept.',
        unavailable: 'Unable to access the circuit save. Check your browser storage.',
        conflict: 'The circuit changed in another tab. Reload to use the newer save.',
      })[saveError]
      return {
        issue, step: tour && api.playerStep(tour.current, tour.playerId), complete: !!tour?.complete,
        event: tour?.current.event.name, number: tour?.events.length ?? 0,
        results: tour?.current.results.length ?? 0,
      }
    },
    async advance() {
      const { tour } = session
      const match = !tour ? await session.start('You') : tour.current.champion
        ? await session.nextEvent() : await session.resume()
      if (!match) return false
      participating = true
      apply(match)
      return true
    },
    cancel() {
      if (session.phase === 'preparing') session.leave()
    },
    dispose() { session.dispose() },
  }
}
export type Circuit = ReturnType<typeof circuit>
