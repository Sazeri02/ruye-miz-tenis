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

it('uses angular change instead of absolute spin and consumes it only once', () => {
  function amount(from: number, to: number, kind: StudioEvent['kind'] = 'paddle') {
    const court = new Court()
    const previous = before(121, 0.5)
    const current = before(122, 0)
    previous.ball.spin = { x: from, y: 0, z: 0 }
    current.ball.spin = { x: to, y: 0, z: 0 }
    court.step(previous, () => {})
    const first = court.event({ ...hit, kind }, current)!
    expect(court.event(hit, current)?.brush).toBeUndefined()
    return first.brush ?? 0
  }
  expect(amount(380, 380)).toBe(0)
  expect(amount(380, 379)).toBe(0)
  expect(amount(-150, 30)).toBeCloseTo(0.66)
  expect(amount(-150, 30, 'table')).toBeCloseTo(0.66 * 0.38)
  expect(amount(150, -30)).toBeCloseTo(0.66)
  expect(amount(-900, 900)).toBe(1)
  expect(amount(0, NaN)).toBe(0)
})

it('bounds worker memory and matches immediate playback during startup', async () => {
  const { clipKey, renderBank, synthesize } = await import('../../src/audio/synthesis')
  const bank = renderBank()
  expect(bank.size).toBe(61)
  let bytes = 0
  for (const data of bank.values()) bytes += data.byteLength
  expect(bytes).toBeLessThan(768 * 1024)
  const expected = synthesize('racket', 3659 + 4232 * 4, true)
  expect(bank.get(clipKey('racket', true, 4))!.every((v, i) => v === expected[i])).toBe(true)
  expect(clipKey('net', true, 1)).not.toBe(clipKey('net', false, 1))
  expect(clipKey('brush', true, 1)).toBe(clipKey('brush', false, 1))
  const tape = synthesize('net', 3659 + 4232, true)
  expect(bank.get(clipKey('net', true, 1))!.every((v, i) => v === tape[i])).toBe(true)
  expect(clipKey('shoe', true, 1)).not.toBe(clipKey('shoe', false, 1))
})

it('distinguishes a blade reversal from a glance and rejects an incompatible exit snapshot', () => {
  const event = { ...hit, kind: 'paddle' as const }
  const sample = (incoming: number, outgoing: number, turned = false) => {
    const court = new Court()
    const a = before(121, 0)
    const b = before(122, 0)
    const axis = turned ? 'x' : 'z'
    a.ball.velocity = { x: 0, y: 0, z: 0, [axis]: incoming }
    b.ball.velocity = { x: 0, y: 0, z: 0, [axis]: outgoing }
    b.players[1].rotation = { x: 0, y: turned ? 1 : 0, z: 0, w: 1 }
    court.step(a, () => {})
    return court.event(event, b)!
  }
  const glance = sample(9, 10)
  const reversal = sample(-8, 10)
  expect(reversal.gain).toBeGreaterThan(1.7 * glance.gain)
  expect(reversal.hardness).toBeGreaterThan(0.9)
  expect(glance.hardness).toBeLessThan(0.03)
  expect(sample(-8, 10, true).gain).toBeCloseTo(reversal.gain)
  expect(sample(-8, 3).gain).toBeCloseTo(contact(event)!.gain)
  expect(event.speed).toBe(10)
})
