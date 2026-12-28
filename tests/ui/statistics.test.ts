import { expect, test } from 'vitest'
import type { StudioEvent, Side } from '../../src/contracts'
import { MatchStatistics } from '../../src/ui/statistics'

function event(tick: number, kind: StudioEvent['kind'], side: Side, speed = 0): StudioEvent {
  return { tick, kind, side, speed, position: {x: 0, y: 1, z: 0} }
}

test('lets, rebounds and repeated point events do not inflate statistics', () => {
  const stats = new MatchStatistics()
  const score: [number, number] = [11, 7]
  for (const e of [
    event(1,'serve',1), event(2,'paddle',1,25), event(3,'let',1),
    event(4,'serve',0), event(5,'paddle',0,8), event(6,'table',1),
    event(7,'paddle',1,11), event(8,'paddle',0,10),
    event(9,'point',0), event(9,'point',0), event(9,'game',0), event(9,'match',0),
  ]) stats.observe(e, score)
  score[0] = 0
  expect(stats.read()).toEqual({
    players: [
      { won: 1, services: 1, serviceWins: 1, fastest: 10 },
      { won: 0, services: 0, serviceWins: 0, fastest: 11 },
    ], longest: 3, games: [[11,7]],
  })
})

test('clock rewind and partial joins keep service statistics honest', () => {
  const stats = new MatchStatistics()
  stats.observe(event(20,'paddle',1,8), [0,0])
  stats.observe(event(21,'point',0), [1,0])
  expect(stats.read().players[0]).toEqual({won:1,services:0,serviceWins:0,fastest:0})
  stats.clock(0)
  stats.observe(event(1,'serve',1), [0,0])
  stats.observe(event(2,'point',0), [1,0])
  expect(stats.read().players[0].won).toBe(1)
  expect(stats.read().players[1].services).toBe(1)
  expect(stats.read().players[1].serviceWins).toBe(0)
})

test('point feedback uses only the completed rally and both sides’ outgoing shots', () => {
  const stats = new MatchStatistics()
  const send = (tick: number, kind: StudioEvent['kind'], side: Side, speed = 0) =>
    stats.observe(event(tick, kind, side, speed), [1, 0])
  send(1, 'serve', 1)
  send(2, 'paddle', 1, 50)
  send(3, 'let', 1)
  send(4, 'serve', 1, 30)
  send(5, 'paddle', 1, 9.6)
  send(6, 'table', 1, 27)
  send(7, 'paddle', 0, 7)
  send(8, 'net', 0, 25)
  expect(send(9, 'point', 0)).toEqual({ contacts: 2, peak: 9.6 })
  expect(send(9, 'point', 0)).toBeUndefined()
  expect(send(9, 'game', 0)).toBeUndefined()
  send(10, 'serve', 0)
  send(11, 'paddle', 0, 12)
  stats.clock(0)
  expect(send(1, 'point', 1)).toBeUndefined()
  send(2, 'serve', 0)
  expect(send(3, 'point', 1)).toBeUndefined()
  send(4, 'serve', 1)
  send(5, 'paddle', 1, Number.NaN)
  expect(send(6, 'point', 0)).toEqual({ contacts: 1, peak: 0 })
})
