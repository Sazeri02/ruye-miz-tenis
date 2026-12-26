import { expect, it } from 'vitest'
import type { Snapshot, StudioEvent } from '../../src/contracts'
import { contact, Court, edgeWeight } from '../../src/audio/court'

const position = { x: -0.34, y: 0.78, z: 0.9 }
const hit: StudioEvent = { kind: 'table', speed: 10, side: 1, tick: 122, position }

function before(tick: number, down: number) {
  return {
    phase: 'rally', tick, players: [{ position }, { position }],
    ball: { position, velocity: { x: 0, y: -down, z: Math.sqrt(100 - down * down) } },
  } as Snapshot
}

it('makes a grazing ball quieter than a steep bounce at equal total velocity', () => {
  const skim = contact(hit, before(121, 0.5).ball.velocity)!
  const clean = contact(hit, before(121, 6.4).ball.velocity)!
  expect(skim.gain).toBeLessThan(clean.gain * 0.62)
  expect(skim.hardness).toBeLessThan(clean.hardness!)
  expect(hit.speed).toBe(10)
})

it('uses a copied velocity once, rejecting stale and same-tick secondary contacts', () => {
  const court = new Court()
  const previous = before(121, 0.5)
  const rendered = before(122, 0)
  court.step(previous, () => {})
  previous.ball.velocity.y = -8
  const first = court.event(hit, rendered)!
  expect(first.gain).toBeLessThan(contact(hit)!.gain)
  expect(court.event(hit, rendered)).toEqual(contact(hit))
  court.step(before(124, 0.5), () => {})
  const later = { ...hit, tick: 130 }
  expect(court.event(later, before(130, 0))).toEqual(contact(later))
})

it('colours peripheral contacts in the rotated blade plane and tolerates a missing pose', () => {
  const center = { x: 0, y: 1, z: 0 }
  const player = { position, paddle: center, rotation: { x: 0, y: 1, z: 0, w: 1 } }
  expect(edgeWeight({ x: 0.006, y: 1, z: 0 }, player)).toBe(0)
  expect(edgeWeight({ x: 0, y: 1, z: -0.075 }, player)).toBe(1)
  expect(edgeWeight({ x: 0, y: 1.079, z: 0 }, player)).toBeCloseTo(1)
  expect(edgeWeight({ x: 0, y: 1, z: -0.06 }, player)).toBeCloseTo(0.5)
  expect(edgeWeight({ x: 0, y: 1, z: -0.2 }, player)).toBe(0)
  expect(edgeWeight(center)).toBe(0)
  const state = { phase: 'rally', players: [player, player] } as Snapshot
  const strike = { ...hit, kind: 'paddle' as const }
  const core = new Court().event({ ...strike, position: center }, state)!
  const rim = new Court().event({ ...strike, position: { ...center, z: 0.075 } }, state)!
  expect(rim.rate / core.rate).toBeCloseTo(1.049)
  expect(rim.gain).toBeLessThan(core.gain)
})
