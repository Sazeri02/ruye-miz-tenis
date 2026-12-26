import { beginAppearance, type PlayerMatch } from './module'
import type { Tour } from './tour'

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
