import type { InputCommand, Snapshot, StudioEvent } from '../contracts'
import { gameWinner, validateScore, type EventSpec, type GameScore } from './draw'
import type { OtherTable } from './player'

/** Own a separate engine plus a second opponent for native side 0. Never reuse the live table. */
export interface NativeTable {
  reset(seed: number, bestOf: EventSpec['bestOf']): Snapshot
  command(state: Snapshot): InputCommand
  step(command: InputCommand): { state: Snapshot, events: readonly StudioEvent[] }
}

export interface TableOptions {
  /** Safety bound in simulation ticks. Reaching it leaves the fixture unplayed. */
  maxTicks?: number
  /** Supply a host scheduler when running in a worker or test. */
  yieldControl?: () => Promise<void>
}

function yieldToBrowser(): Promise<void> {
  const { port1, port2 } = new MessageChannel()
  return new Promise(resolve => {
    port1.onmessage = () => {
      port1.close()
      port2.close()
      resolve()
    }
    port2.postMessage(null)
  })
}

// Stable fixture identity gives the same reset after a cancelled or interrupted job.
export function fixtureSeed(id: string) {
  let seed = 0
  for (const char of id) seed = (Math.imul(31, seed) + char.charCodeAt(0)) >>> 0
  return seed
}

export function assertTableReset(state: Snapshot) {
  if (state.tick !== 0 || state.phase !== 'ready' || state.score[0] !== 0 || state.score[1] !== 0 ||
      state.games[0] !== 0 || state.games[1] !== 0) {
    throw new Error('Invalid table reset')
  }
}

/** Drive native physics and both opponents until the authoritative match event. */
export function nativeTable(host: NativeTable, options: TableOptions = {}): OtherTable {
  const { maxTicks = 240 * 60 * 60, yieldControl = yieldToBrowser } = options
  if (!Number.isSafeInteger(maxTicks) || maxTicks < 1) throw new RangeError('Invalid tick limit')
  let active: AbortSignal | true | undefined
  return async (match, event, signal) => {
    signal?.throwIfAborted()
    if (active === true || (active && !active.aborted) || match.status !== 'ready') {
      throw new Error('Native table unavailable')
    }
    const task = signal ?? true
    active = task
    try {
      let state = host.reset(fixtureSeed(match.id), event.bestOf)
      assertTableReset(state)
      const games: GameScore[] = []
      const wins: [number, number] = [0, 0]
      let slice = performance.now()
      for (let tick = 0; tick < maxTicks; tick++) {
        if (tick % 128 === 0 && performance.now() - slice >= 4) {
          await yieldControl()
          signal?.throwIfAborted()
          slice = performance.now()
        }
        const expected = state.tick + 1
        const packet = host.step(host.command(state))
        state = packet.state
        if (state.tick !== expected) throw new Error('Non-consecutive table tick')
        let gameAtTick = false
        let matchAtTick = false
        for (const call of packet.events) {
          if (call.kind !== 'game' && call.kind !== 'match') continue
          if (matchAtTick) throw new Error('Repeated match decision')
          if (call.tick !== state.tick) throw new Error('Stale scoring event')
          if (state.phase !== 'game' && state.phase !== 'match') throw new Error('Invalid game phase')
          if (call.kind === 'game') {
            if (gameAtTick) throw new Error('Repeated game decision')
            gameAtTick = true
            if (call.side !== gameWinner(state.score)) throw new Error('Inconsistent game winner')
            games.push([state.score[0], state.score[1]])
            wins[call.side]++
          }
          if (wins[0] !== state.games[0] || wins[1] !== state.games[1]) {
            throw new Error('Inconsistent table score')
          }
          if (call.kind === 'match') {
            if (!gameAtTick || state.phase !== 'match' || call.side !== validateScore(games, event.bestOf)) {
              throw new Error('Inconsistent table winner')
            }
            matchAtTick = true
          }
        }
        if (matchAtTick) return games
        if (state.phase === 'match' ||
            (gameAtTick && (wins[0] * 2 > event.bestOf || wins[1] * 2 > event.bestOf))) {
          throw new Error('Missing terminal event')
        }
        // The native game counters change on the decision tick. Do not
        // consume a second rally or accept a later packet as its substitute.
        if (!gameAtTick && (wins[0] !== state.games[0] || wins[1] !== state.games[1])) {
          throw new Error('Missing game decision')
        }
        if (state.phase === 'game' && !gameAtTick) {
          const last = games[games.length - 1]
          if (!last || last[0] !== state.score[0] || last[1] !== state.score[1]) {
            throw new Error('Inconsistent game break')
          }
        }
      }
      throw new Error('Native table exceeded tick limit')
    } finally {
      if (active === task) active = undefined
    }
  }
}
