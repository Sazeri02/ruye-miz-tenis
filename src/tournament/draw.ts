export interface Entrant {
  readonly id: string
  readonly name: string
  readonly points: number
}

export interface EventSpec {
  /** Unique per edition, also namespaces match IDs. */
  readonly id: string
  readonly name: string
  readonly startsAt: number // UTC milliseconds
  readonly tables: number
  readonly slotMinutes: number
  readonly restMinutes: number
  /** Daily window from the UTC opening time. Omit for a continuous schedule. */
  readonly dailyMinutes?: number
  readonly bestOf: 3 | 5 | 7
  readonly championPoints: number
}

export interface Seed extends Entrant {
  readonly seed: number
}

export type GameScore = readonly [number, number]
export interface Result {
  readonly matchId: string
  readonly games: readonly GameScore[]
}

export interface DrawMatch {
  readonly id: string
  readonly round: string
  readonly roundSize: number
  readonly position: number
  readonly feedsFrom: readonly [string, string] | null
  readonly players: readonly [Seed | null, Seed | null]
  readonly status: 'bye' | 'pending' | 'scheduled' | 'ready' | 'complete'
  readonly start: number | null
  readonly table: number | null
  readonly games: readonly GameScore[]
  readonly winner: Seed | null
}

export interface Standing extends Entrant {
  readonly seed: number
  readonly rank: number
  readonly place: number | null
  readonly award: number
  readonly wins: number
}

function integer(value: number, min: number, max: number, field: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`Invalid ${field}`)
  }
  return value
}

function identity({ id, name }: Pick<Entrant, 'id' | 'name'>) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      typeof name !== 'string' || !name.trim() || name.length > 100) {
    throw new TypeError('Invalid ID or display name')
  }
  return { id, name }
}

export function validateEvent(spec: EventSpec): EventSpec {
  if (![3, 5, 7].includes(spec.bestOf)) throw new RangeError('Invalid match length')
  return Object.freeze({
    ...identity(spec),
    startsAt: integer(spec.startsAt, 0, 8_000_000_000_000_000, 'start time'),
    tables: integer(spec.tables, 1, 64, 'table count'),
    slotMinutes: integer(spec.slotMinutes, 1, 1440, 'slot duration'),
    restMinutes: integer(spec.restMinutes, 0, 1440, 'rest duration'),
    ...(spec.dailyMinutes === undefined ? {} : {
      dailyMinutes: integer(spec.dailyMinutes, spec.slotMinutes, 1440, 'daily window'),
    }),
    bestOf: spec.bestOf,
    championPoints: integer(spec.championPoints, 1, 1_000_000, 'champion points'),
  })
}

function byRank(a: Entrant, b: Entrant) {
  return b.points - a.points || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function seedField(field: readonly Entrant[]): readonly Seed[] {
  if (!Array.isArray(field) || field.length < 2 || field.length > 128 ||
      new Set(field.map(p => p.id)).size !== field.length) {
    throw new RangeError('Expected 2–128 distinct entrants')
  }
  const players = Array.from(field, p => ({
    ...identity(p),
    points: integer(p.points, 0, Number.MAX_SAFE_INTEGER - 1_000_000, 'ranking points'),
  }))
  return Object.freeze(players.sort(byRank).map((p, i) => Object.freeze({ ...p, seed: i + 1 })))
}

export function gameWinner(game: GameScore): 0 | 1 {
  if (!Array.isArray(game) || game.length !== 2) throw new TypeError('Invalid game')
  const [left, right] = game
  const high = Math.max(left, right)
  const low = Math.min(left, right)
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right) || low < 0 ||
    high !== Math.max(11, low + 2)) throw new RangeError('Invalid game score')
  return left > right ? 0 : 1
}

export function validateScore(games: readonly GameScore[], bestOf: number): 0 | 1 {
  if (!Array.isArray(games) || games.length > bestOf) throw new RangeError('Invalid match')
  const wins: [number, number] = [0, 0]
  const target = (bestOf + 1) / 2
  for (const game of games) {
    if (wins.includes(target)) throw new RangeError('Match already decided')
    wins[gameWinner(game)]++
  }
  if (!wins.includes(target)) throw new RangeError('Match unfinished')
  return wins[0] === target ? 0 : 1
}

// Mirror each seed into the other half of its pairing. Missing seeds give
// byes to the strongest players and consume neither a slot nor a table.
function seedOrder(count: number) {
  let slots = [1, 2]
  while (slots.length < count) {
    const sum = slots.length * 2 + 1
    slots = slots.flatMap(n => [n, sum - n])
  }
  return slots
}

// Rest and slot durations are lower bounds. If a full match cannot fit,
// use the next opening at the same UTC time, including for a partial wave.
function nextOpening(event: EventSpec, earliest: number): number {
  if (event.dailyMinutes === undefined) return earliest
  const elapsed = (earliest - event.startsAt) % 86_400_000
  return elapsed + event.slotMinutes * 60_000 <= event.dailyMinutes * 60_000
    ? earliest : earliest + 86_400_000 - elapsed
}

export function buildDraw(event: EventSpec, seeds: readonly Seed[]) {
  const order = seedOrder(seeds.length)
  const matches: DrawMatch[] = []
  let previous: DrawMatch[] = []
  let earliest = event.startsAt
  for (let size = order.length; size >= 2; size /= 2) {
    const round = size === 2 ? 'Final' : size === 4 ? 'Semifinals' :
      size === 8 ? 'Quarterfinals' : `Round of ${size}`
    const current: DrawMatch[] = []
    let scheduled = 0
    let wave = earliest
    for (let i = 0; i < size; i += 2) {
      const id = `${event.id}-R${size}-M${i / 2 + 1}`
      const a = previous[i]
      const b = previous[i + 1]
      const left = a ? a.winner : seeds[order[i]! - 1] ?? null
      const right = b ? b.winner : seeds[order[i + 1]! - 1] ?? null
      const bye = !a && !right
      if (!bye && scheduled % event.tables === 0) {
        wave = nextOpening(event, earliest)
        earliest = wave + event.slotMinutes * 60_000
      }
      const start = bye ? null : wave
      const match: DrawMatch = {
        id, round, roundSize: size, position: i / 2 + 1,
        feedsFrom: a && b ? Object.freeze([a.id, b.id] as const) : null,
        players: Object.freeze([left, right] as const),
        status: bye ? 'bye' : !left || !right ? 'pending' : start === event.startsAt ? 'ready' : 'scheduled',
        start,
        table: bye ? null : scheduled % event.tables + 1,
        winner: bye ? left : null, games: Object.freeze([]),
      }
      current.push(Object.freeze(match))
      if (!bye) scheduled++
    }
    matches.push(...current)
    previous = current
    earliest += event.restMinutes * 60_000
  }
  return Object.freeze(matches)
}

export function standings(event: EventSpec, seeds: readonly Seed[], matches: readonly DrawMatch[]): readonly Standing[] {
  const finishes = new Map<string, number>()
  const wins = new Map<string, number>()
  const champion = matches[matches.length - 1]!.winner
  for (const match of matches) {
    if (match.status !== 'complete') continue
    const winner = match.winner!
    const loser = match.players[0] === winner ? match.players[1]! : match.players[0]!
    wins.set(winner.id, (wins.get(winner.id) ?? 0) + 1)
    finishes.set(loser.id, match.roundSize / 2 + 1)
  }
  if (champion) finishes.set(champion.id, 1)
  const rows = seeds.map(seed => {
    const place = finishes.get(seed.id) ?? null
    const award = champion && place ? Math.floor(event.championPoints / (place === 1 ? 1 : (place - 1) * 2)) : 0
    return { ...seed, place, award, points: seed.points + award, wins: wins.get(seed.id) ?? 0 }
  })
  return Object.freeze(rows.sort(byRank).map((p, i) => Object.freeze({ ...p, rank: i + 1 })))
}
