import type { Career, Result } from './progression'

export interface RivalRecord {
  readonly opponent: string
  readonly wins: number
  readonly losses: number
  readonly gamesWon: number
  readonly gamesLost: number
  readonly recent: readonly Result[]
}

/** Derived once per credited match, including replay of a version 1 save.
 * The roster is fixed. Retain three cards per rival and count every encounter. */
export function creditRival(records: readonly RivalRecord[], result: Result): readonly RivalRecord[] {
  const old = records.find(r => r.opponent === result.opponent)
  const record: RivalRecord = {
    opponent: result.opponent,
    wins: (old?.wins ?? 0) + Number(result.won),
    losses: (old?.losses ?? 0) + Number(!result.won),
    gamesWon: (old?.gamesWon ?? 0) + result.games[0],
    gamesLost: (old?.gamesLost ?? 0) + result.games[1],
    recent: [result, ...old?.recent.slice(0, 2) ?? []]
  }
  return [record, ...records.filter(r => r !== old)]
}

export function headToHead(state: Career, opponent: string) {
  return state.rivals.find(r => r.opponent === opponent)
}
