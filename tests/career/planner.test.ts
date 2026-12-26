import { expect, it } from 'vitest'
import {
  createCareer, matchAttributes, nextMatch, prepare, rankingForecast,
  rankingPoints, recordResult, trainingPlans
} from '../../src/career'
import type { Career } from '../../src/career'

const initial = () => createCareer({ name: 'Nia', hand: 'right', style: 'control' })
function advanceRound(state: Career, won: boolean) {
  return recordResult(state, { id: nextMatch(state)!.id, games: won ? [3, 1] : [2, 3] })
}
function stop(state: Career, wins: number) {
  let ready = prepare(prepare(state, 'rest'), 'rest')
  for (let i = 0; i < wins; i++) ready = advanceRound(ready, true)
  return wins === 3 ? ready : advanceRound(ready, false)
}

it('previews all drill orders, including rest caps, without spending a session', () => {
  const state = initial()
  const plans = trainingPlans(state)
  expect(plans).toHaveLength(25)
  for (const plan of plans) {
    const actual = plan.sessions.reduce(prepare, state)
    expect(actual.energy).toBe(plan.energy)
    expect(actual.attributes).toEqual(plan.permanent)
    expect(matchAttributes(actual)).toEqual(plan.effective)
    expect(trainingPlans(actual)).toEqual([])
  }
  expect(plans.find(p => p.sessions.join() === 'power,rest')!.energy).toBe(100)
  expect(plans.find(p => p.sessions.join() === 'rest,power')!.energy).toBe(74)
  expect(state.sessions).toBe(2)
  expect(trainingPlans({ ...state, energy: 0 }).every(p => p.sessions[0] === 'rest')).toBe(true)
  const maxed = { power: 99, precision: 99, footwork: 99, spin: 99 }
  expect(trainingPlans({ ...state, attributes: maxed }).map(p => p.sessions)).toEqual([['rest', 'rest']])
})

it('forecasts all finishes across three seasons including expiring points', () => {
  let state = initial()
  for (let week = 0; week < 24; week++) {
    const forecasts = rankingForecast(state)
    for (let wins = 0; wins <= 3; wins++) {
      const actual = stop(state, wins)
      expect(actual.rank).toBe(forecasts[wins]!.rank)
      expect(rankingPoints(actual)).toBe(forecasts[wins]!.total)
    }
    state = stop(state, week % 4)
  }
  const semi = advanceRound(prepare(prepare(state, 'rest'), 'rest'), true)
  expect(rankingForecast(semi).map(f => f.finish)).toEqual(['Semifinal', 'Final', 'Champion'])
})

it('retains mixed season finishes and game totals after the recent form window rolls over', () => {
  let state = initial()
  for (let i = 0; i < 8; i++) state = stop(state, i % 4)
  const first = state.seasons[0]!
  expect(first).toMatchObject({ season: 1, wins: 12, losses: 6, titles: 2, gamesWon: 48, gamesLost: 30 })
  expect(first.finishes.map(r => r.week)).toEqual([1,2,3,4,5,6,7,8])
  expect(first.points).toBe(rankingPoints(state))
  for (let i = 0; i < 8; i++) state = stop(state, 3)
  expect(state.results.every(r => r.season === 2)).toBe(true)
  expect(state.seasons).toHaveLength(2)
  expect(state.seasons[0]).toEqual(first)
  expect(state.seasons[1]).toMatchObject({ points: 960, closingRank: 1, titles: 8 })
})

it('keeps preparation meaningful at the skill cap without permanently reducing trained levels', () => {
  let state = initial()
  const skilled = { power: 99, spin: 99, precision: 99, footwork: 99 }
  state = { ...state, attributes: skilled }
  for (let week = 0; week < 8; week++) state = stop(state, 0)
  expect(state.attributes).toEqual(skilled)
  expect(matchAttributes(state)).toEqual({ power: 95, spin: 95, precision: 95, footwork: 95 })
  const plans = trainingPlans(state)
  expect(plans).toHaveLength(21)
  expect(plans.find(p => p.sessions.join() === 'spin,rest')?.effective.spin).toBe(99)
  const sharpened = prepare(state, 'spin')
  expect(() => prepare(sharpened, 'spin')).toThrow()
  expect(sharpened.attributes).toEqual(skilled)
  expect(matchAttributes(sharpened).spin).toBe(99)
})

it('ages form by completed stops only, including over the season break', () => {
  let state = initial()
  for (let week = 0; week < 7; week++) state = stop(state, 0)
  state = prepare(prepare({ ...state, attributes: { ...state.attributes, spin: 98 } }, 'spin'), 'rest')
  state = advanceRound(advanceRound(advanceRound(state, true), true), true)
  expect(state.season).toBe(2)
  expect(matchAttributes(state).spin).toBe(99)
  state = stop(state, 0)
  expect(matchAttributes(state).spin).toBe(98)
  expect(state.attributes.spin).toBe(99)
  expect(matchAttributes(state).precision).toBe(state.attributes.precision)
})

it('attributes projected losses to fatigue and stale form for every available sequence', () => {
  let state = initial()
  state = { ...state, attributes: { power: 86, spin: 99, precision: 88, footwork: 98 } }
  for (let i = 0; i < 8; i++) state = stop(state, 0)
  for (const energy of [0, 20, 75, 100]) {
    const plans = trainingPlans({ ...state, energy })
    for (const plan of plans) {
      const middle = prepare({ ...state, energy }, plan.sessions[0]!)
      const end = prepare(middle, plan.sessions[1]!)
      expect(plan.energyPath).toEqual([energy, middle.energy, end.energy])
      for (const key of ['power', 'spin', 'precision', 'footwork'] as const) {
        expect(plan.effective[key] + plan.fatigue + plan.form[key]).toBe(plan.permanent[key])
      }
    }
  }
})

it('shows a positive event award and a net loss when defending a title', () => {
  let state = initial()
  for (let i = 0; i < 8; i++) state = stop(state, 3)
  const [quarter, semi, final, champion] = rankingForecast(state)
  expect(quarter).toMatchObject({ award: 10, net: -70, total: 890, rank: 2, movement: -1 })
  expect(semi).toMatchObject({ award: 20, net: -60, total: 900, rank: 1, movement: 0 })
  expect(final).toMatchObject({ award: 40, net: -40, total: 920, rank: 1, movement: 0 })
  expect(champion).toMatchObject({ award: 80, net: 0, total: 960, rank: 1, movement: 0 })
  for (let week = 0; week < 16; week++) {
    for (const [wins, forecast] of rankingForecast(state).entries()) {
      const end = stop(state, wins)
      expect(forecast.net).toBe(rankingPoints(end) - rankingPoints(state))
      expect(forecast.movement).toBe(state.rank - end.rank)
    }
    state = stop(state, week % 4)
  }
})
