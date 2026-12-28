import { entryName } from './registration'
import type { MatchActions } from './menu'
import type { Pair } from './score'

interface Entrant { id: string; name: string; seed: number }
export interface Appearance { names: Pair<string>; bestOf: number; eventTitle: string; round: string }
interface Draw {
  event: { name: string }
  seeds: readonly Entrant[]
  results: readonly unknown[]
  champion?: Entrant
}
interface Tour {
  current: Draw
  playerId: string
  events: readonly Draw[]
  complete: boolean
  leader: Entrant
}
type Step =
  | {kind: 'play'; appearance: { opponent: Entrant; match: { round: string; table: number } }}
  | {kind: 'finished'; champion: Entrant}
  | {kind: 'otherTables'}

/** Department 20 owns storage, worker fixtures and native result binding. */
interface Session {
  readonly lastResult?: {
    names: Pair<string>
    scores: readonly Pair<number>[]
    games: Pair<number>
    winner: string
  } | null
  readonly active: Appearance | null
  readonly phase: string
  readonly saveError: 'unavailable' | 'invalid' | 'conflict' | null
  readonly tour: Tour | null
  checkHost?(): Promise<void>
  start(name: string): Promise<Appearance | null>
  resume(): Promise<Appearance | null>
  nextEvent(): Promise<Appearance | null>
  newSeason?(name: string): Promise<Appearance | null>
  retrySave(): void
  leave(): void
  dispose(): void
}
interface Competition {
  tournamentModule(root: HTMLElement): object | undefined
  invitation(name: string, startsAt: number): Tour
  openTournament(root: HTMLElement, actions: Required<MatchActions>): Session
  playerStep(draw: Draw, id: string): Step
  eventReport?(tour: Tour, fresh: boolean): {
    overview: HTMLElement
    resultRound?: string
    nextEvent?: string
    read(): {
      title: string
      kicker: string
      content: HTMLElement
      actions: { label: string; select(): void; retain?: boolean }[]
    }
  }
}

export function circuit(root: HTMLElement, actions: MatchActions, apply: (match: Appearance | null) => void) {
  // The same partial checkout also runs without a tournament module installed.
  const api = import.meta.glob<Competition>('../tournament/index.ts', { eager: true })['../tournament/index.ts']
  if (!api?.openTournament || !api.tournamentModule?.(root) || !actions.setPaused || !actions.restart) return
  const session = api.openTournament(root, { restart: actions.restart, setPaused: actions.setPaused })
  let participating = false
  let invitation: Tour | undefined
  let playerName = 'You'
  const entryTime = Date.now()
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
      // Preview the published field without creating a save or resetting the engine.
      const preview = tour ?? (invitation ??= api.invitation(playerName, entryTime))
      const { current, playerId } = preview
      return {
        report: issue ? undefined : api.eventReport?.(preview, !tour),
        issue, retry: !!tour && saveError === 'unavailable', fresh: !tour,
        step: api.playerStep(current, playerId), complete: preview.complete,
        last: session.lastResult, leader: preview.leader,
        canReplace: preview.complete && !issue && !!session.newSeason,
        event: current.event.name, number: preview.events.length, results: current.results.length,
        player: current.seeds.find(p => p.id === playerId)!,
        size: current.seeds.length,
      }
    },
    rename(display: string) {
      if (!invitation || session.tour || session.saveError) return 'This circuit already has a registered player.'
      const rivals = invitation.current.seeds.filter(p => p.id !== invitation!.playerId).map(p => p.name)
      const result = entryName(display, rivals)
      if (!result.name) return result.problem
      playerName = result.name
      invitation = api.invitation(playerName, entryTime)
    },
    async check() {
      if (!session.saveError) await session.checkHost?.()
    },
    retry() {
      session.retrySave()
    },
    async advance(progress: (count: number, total: number) => void, replace = false) {
      const update = () => {
        const draw = session.tour?.current
        if (session.phase === 'preparing' && draw) progress(draw.results.length, draw.seeds.length - 1)
      }
      root.addEventListener('tournamentchange', update)
      try {
        const { tour } = session
        if (replace && (!session.newSeason || !tour?.complete)) throw new Error('Circuit incomplete')
        // The invitation can have been loaded from storage on this page.
        const registered = tour?.current.seeds.find(p => p.id === tour.playerId)?.name
        const match = replace ? await session.newSeason!(registered ?? playerName)
          : !tour ? await session.start(playerName)
          : tour.current.champion ? await session.nextEvent()
          : await session.resume()
        if (!match) return false
        participating = true
        apply(match)
        return true
      } finally {
        root.removeEventListener('tournamentchange', update)
      }
    },
    exhibition() {
      if (!participating) return
      session.leave()
      participating = false
      apply(null)
      actions.restart?.()
      actions.setPaused?.(false)
    },
    cancel() {
      if (session.phase === 'preparing') session.leave()
    },
    dispose() { session.dispose() },
  }
}
export type Circuit = ReturnType<typeof circuit>
