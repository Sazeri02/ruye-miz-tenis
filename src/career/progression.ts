import { creditRival, type RivalRecord } from './rival'
import { validateCard } from './scorecard'
import { finishPoints, rankFor } from './standings'
/** The match engine owns points, games and wins. Career consumes completed matches only. */
export type Hand = 'left' | 'right'
export type Style = 'attack' | 'control' | 'balanced'
export interface Player {
  readonly name: string
  readonly hand: Hand
  readonly style: Style
}
export type Skill = 'power' | 'spin' | 'precision' | 'footwork'
export type Attributes = Readonly<Record<Skill, number>>
export type Practice = Skill | 'rest'

const starting: Record<Style, Attributes> = {
  attack: { power: 63, spin: 57, precision: 47, footwork: 53 },
  control: { power: 47, spin: 55, precision: 62, footwork: 56 },
  balanced: { power: 55, spin: 55, precision: 55, footwork: 55 }
}
export const calendar = [
  { city: 'Porto', name: 'River Open', points: 80 },
  { city: 'Lyon', name: 'Lyon Classic', points: 100 },
  { city: 'Bremen', name: 'North Cup', points: 80 },
  { city: 'Prague', name: 'Central Masters', points: 140 },
  { city: 'Busan', name: 'Harbour Open', points: 100 },
  { city: 'Osaka', name: 'Night Classic', points: 120 },
  { city: 'Taipei', name: 'Island Masters', points: 140 },
  { city: 'Singapore', name: 'Tour Finals', points: 200 }
] as const
export const opponents = [
  'Ines Valo', 'Roman Dane', 'Hana Kiri', 'Omar Rafi',
  'Noa Ellison', 'Jun Kato', 'Lina Chen', 'Alex Koval',
  'Marc Ives', 'Sol Marin', 'Nora Kehl', 'Dani Silva'
] as const
export const rounds = ['Quarterfinal', 'Semifinal', 'Final'] as const
export type Award = 'first-win' | 'first-title' | 'clean-sweep' | 'top-ten' | 'number-one' | 'specialist'
export type Games = readonly [number, number] // Games won, player first
export interface MatchResult {
  readonly id: string
  readonly games: Games
  readonly rival?: string
  readonly card?: readonly Games[]
}
export interface Result extends MatchResult {
  readonly opponent: string
  readonly round: typeof rounds[number]
  readonly week: number
  readonly season: number
  readonly won: boolean
  readonly points: number
}
export interface SeasonRecord {
  readonly season: number
  readonly wins: number
  readonly losses: number
  readonly titles: number
  readonly gamesWon: number
  readonly gamesLost: number
  readonly points: number
  readonly closingRank: number
  readonly finishes: readonly Result[]
}
export interface Career {
  readonly seasons: readonly SeasonRecord[]
  readonly player: Player
  readonly attributes: Attributes
  readonly lastPractice: Attributes
  readonly energy: number
  readonly season: number
  readonly week: number
  readonly round: number
  readonly sessions: number
  readonly points: readonly number[]
  readonly rank: number
  readonly bestRank: number
  readonly wins: number
  readonly losses: number
  readonly titles: number
  readonly results: readonly Result[]
  readonly rivals: readonly RivalRecord[]
  readonly achievements: readonly Award[]
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
export function createCareer(profile: Player): Career {
  const { hand, style } = profile
  const name = profile.name.trim().normalize('NFC')
  check(name.length && Array.from(name).length <= 28 && !/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/u.test(name), 'Invalid name')
  check(hand === 'left' || hand === 'right', 'Invalid playing hand')
  check(typeof style === 'string' && Object.hasOwn(starting, style), 'Unknown playing style')
  return {
    player: { name, hand, style }, attributes: { ...starting[style] }, energy: 100,
    lastPractice: { power: 0, spin: 0, precision: 0, footwork: 0 },
    season: 1, week: 1, round: 0, sessions: 2, points: [], rank: 100, bestRank: 100,
    wins: 0, losses: 0, titles: 0, rivals: [], results: [], achievements: [], seasons: []
  }
}

function reward(c: Career, award: Award): Career {
  return c.achievements.includes(award) ? c : { ...c, achievements: [...c.achievements, award] }
}
export const trainingCost = { power: 26, spin: 21, precision: 17, footwork: 24, rest: -36 } as const
function currentStop(c: Career) {
  return (c.season - 1) * calendar.length + c.week
}

/** Advanced technique loses up to four effective levels when left out of
 * preparation. A maintenance drill restores form without changing potential. */
export function formPenalty(c: Career, skill: Skill): number {
  if (c.attributes[skill] < 85) return 0
  return Math.max(0, Math.min(4, currentStop(c) - c.lastPractice[skill] - 1))
}

export function canTrain(c: Career, practice: Practice): boolean {
  return c.sessions > 0 && (practice === 'rest' ||
    (c.energy >= trainingCost[practice] && (c.attributes[practice] < 99 || formPenalty(c, practice) > 0)))
}

export function prepare(c: Career, practice: Practice): Career {
  check(c.sessions > 0, 'Match due')
  check(typeof practice === 'string' && Object.hasOwn(trainingCost, practice), 'Unknown training')
  const energy = Math.min(100, c.energy - trainingCost[practice])
  check(energy >= 0, 'Rest to recover energy')
  const next = { ...c, sessions: c.sessions - 1, energy }
  if (practice === 'rest') return next
  const level = c.attributes[practice]
  check(canTrain(c, practice), 'Skill already in peak form')
  next.lastPractice = { ...c.lastPractice, [practice]: currentStop(c) }
  const value = Math.min(99, level + (level < 70 ? 3 : level < 85 ? 2 : 1))
  next.attributes = { ...c.attributes, [practice]: value }
  return value >= 85 ? reward(next, 'specialist') : next
}

export function fatiguePenalty(c: Career) {
  return Math.ceil(Math.max(0, 75 - c.energy) / 5)
}

export function matchAttributes(c: Career): Attributes {
  const penalty = fatiguePenalty(c)
  const effective = (skill: Skill) => c.attributes[skill] - penalty - formPenalty(c, skill)
  return {
    power: effective('power'), spin: effective('spin'),
    precision: effective('precision'), footwork: effective('footwork')
  }
}

export function nextMatch(c: Career) {
  if (c.sessions > 0) return null
  const event = calendar[c.week - 1]!
  const opponent: string = opponents[((c.season - 1) * 5 + (c.week - 1) * 3 + c.round) % opponents.length]!
  return {
    id: 'career-' + [c.season, c.week, c.round + 1].join('-'),
    event, round: rounds[c.round]!, bestOf: 5 as const,
    player: c.player, attributes: matchAttributes(c),
    opponent, difficulty: Math.min(99, 43 + c.week * 2 + c.round * 6 + Math.floor((100 - c.rank) / 4))
  }
}

export function rankingPoints(c: Career): number {
  return c.points.reduce((sum, value) => sum + value, 0)
}

function summarizeSeason(state: Career, season: number): SeasonRecord {
  // A full season has at most eight draws of three matches, all inside the form window.
  const matches = state.results.filter(r => r.season === season)
  const finishes = matches.filter(r => !r.won || r.round === 'Final')
  const wins = matches.filter(r => r.won).length
  return {
    season, wins, losses: matches.length - wins, titles: finishes.filter(r => r.won).length,
    gamesWon: matches.reduce((n, r) => n + r.games[0], 0),
    gamesLost: matches.reduce((n, r) => n + r.games[1], 0),
    points: finishes.reduce((n, r) => n + r.points, 0), closingRank: state.rank, finishes
  }
}

// Points earned in a season and the latest eight ranking awards diverge
// after rollover. Include in-progress matches without counting an early award.
export function seasonReport(state: Career, season = state.season) {
  check(Number.isInteger(season) && season >= 1 && season <= state.season, 'Unknown season')
  const archived = state.seasons[season - 1]
  const { closingRank, ...totals } = archived ?? summarizeSeason(state, season)
  return { ...totals, rank: closingRank, complete: !!archived,
    openingRank: state.seasons[season - 2]?.closingRank ?? 100 }
}

export function recordResult(c: Career, result: MatchResult): Career {
  const match = nextMatch(c)
  check(match && match.id === result.id, 'No matching fixture')
  const target = (match.bestOf + 1) / 2
  check(Array.isArray(result.games) && result.games.length === 2, 'Invalid games')
  const [home, away] = result.games
  // Explicitly inspect both sides. Array.every skips holes in sparse input.
  check([home, away].every(n => Number.isInteger(n) && n >= 0 && n <= target), 'Invalid games')
  check((home === target) !== (away === target), 'Unfinished or tied match')
  if (result.card !== undefined) validateCard(result.card, result.games)
  const won = home === target
  const title = won && c.round === rounds.length - 1
  const complete = !won || title
  const points = complete ? finishPoints(match.event.points, c.round + Number(won)) : 0
  const rival = result.rival
  if (rival !== undefined) check(opponents.some(name => name === rival), 'Unknown rival')
  const entry: Result = {
    id: match.id, games: [home, away], opponent: rival ?? match.opponent, round: match.round,
    ...(rival !== undefined && { rival }),
    ...(result.card && { card: result.card.map(([a,b]) => [a,b] as const) }),
    season: c.season, week: c.week, won, points
  }
  const endSeason = complete && c.week === calendar.length
  const scores = complete ? [...c.points, points].slice(-calendar.length) : c.points
  // Fictional ladder, one rolling season. A perfect season is worth 960 points.
  const rank = rankFor(scores.reduce((sum, x) => sum + x, 0))
  let next: Career = {
    ...c, energy: complete ? Math.min(100, c.energy + 18) : Math.max(0, c.energy - 12),
    week: endSeason ? 1 : c.week + Number(complete), season: c.season + Number(endSeason),
    sessions: complete ? 2 : 0, round: complete ? 0 : c.round + 1,
    wins: c.wins + Number(won), losses: c.losses + Number(!won), titles: c.titles + Number(title),
    points: scores, rank, bestRank: Math.min(c.bestRank, rank),
    rivals: creditRival(c.rivals, entry),
    results: [...c.results, entry].slice(-calendar.length * rounds.length)
  }
  if (endSeason) next = { ...next, seasons: [...c.seasons, summarizeSeason(next, c.season)] }
  if (won) next = reward(next, 'first-win')
  if (title) next = reward(next, 'first-title')
  if (title && next.results.slice(-3).every(r => r.games[1] === 0)) next = reward(next, 'clean-sweep')
  if (rank <= 10) next = reward(next, 'top-ten')
  if (rank === 1) next = reward(next, 'number-one')
  return next
}
