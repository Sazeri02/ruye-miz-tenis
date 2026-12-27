import { describe, expect, it } from 'vitest'
import type { Snapshot, StudioEvent } from '../../src/contracts'
import { Court, EventClock, contact, type Sound } from '../../src/audio/court'
import { BANK_RATE, synthesize, type Cue } from '../../src/audio/synthesis'

const position = { x: 0.5, y: 0.9, z: 1 }
const hit: StudioEvent = { kind: 'paddle', tick: 0, speed: 12, side: 0, position }
const state = { phase: 'rally' } as Snapshot

describe('court cues', () => {
  it('uses speed, distance and signed X and rejects invalid samples', () => {
    const near = contact(hit)!
    expect(near.pan).toBeGreaterThan(0)
    expect(near.gain).toBeGreaterThan(contact({ ...hit, speed: 4 })!.gain)
    const far = contact({ ...hit, position: { ...position, x: -0.5, z: -1 } })!
    expect(far.pan).toBeLessThan(0)
    expect(far.gain).toBeLessThan(near.gain)
    expect(contact({ ...hit, speed: NaN })).toBeUndefined()
    expect(contact({ ...hit, speed: 9999 })!.gain).toBeLessThan(1)
  })

  it('coalesces compound events and resets after a seek', () => {
    const court = new Court()
    const trigger = (kind: StudioEvent['kind'], tick: number) => court.event({ ...hit, kind, tick }, state)
    expect(trigger('serve', 10)).toBeUndefined()
    expect(trigger('paddle', 20)?.cue).toBe('racket')
    expect(trigger('paddle', 20)).toBeUndefined()
    expect(trigger('table', 31)?.cue).toBe('table')
    expect(trigger('net', 39)?.cue).toBe('net')
    expect(trigger('floor', 48)?.cue).toBe('floor')
    expect(trigger('let', 60)?.cue).toBe('ui')
    expect(trigger('point', 100)?.cue).toBe('applause')
    expect(trigger('game', 100)).toBeUndefined()
    expect(trigger('match', 100)).toBeUndefined()
    expect(trigger('paddle', 0)?.cue).toBe('racket')
  })

  it('derives bounded steps from movement at multiple render rates', () => {
    for (const step of [2, 4, 8]) {
      const court = new Court()
      const events: Sound[] = []
      for (let tick = 0; tick <= 240; tick += step) {
        const players = [{ position: { ...position, x: tick / 80 } }, { position }]
        court.step({ ...state, tick, players } as Snapshot, sound => events.push(sound))
      }
      expect(events.length).toBe(6)
      expect(events.every(s => s.cue === 'shoe')).toBe(true)
    }
  })

  it('preserves tick spacing in a batch and resynchronizes after a pause', () => {
    const clock = new EventClock()
    const start = clock.at(240, 0)
    expect(clock.at(243, 0) - start).toBeCloseTo(3 / 240)
    expect(clock.at(244, 10)).toBeCloseTo(10.007)
    expect(clock.at(9700, 10)).toBeLessThan(10.055)
  })

  it('keeps catch-up cues in sample order even with one stale clock read', () => {
    for (const rate of [32000, 44100, 48000, 96000]) {
      // First run with a stationary clock, then replay one old quantum
      // at each possible position in the host's maximum batch.
      for (let stale = 0; stale <= 16; stale++) {
        const clock = new EventClock()
        clock.frame(0, 0)
        let previous = -1
        for (let tick = 1; tick <= 16; tick++) {
          const now = 0.067 - (tick === stale ? 128 / rate : 0)
          const start = clock.at(tick, now)
          expect(start).toBeGreaterThanOrEqual(now)
          expect(start).toBeLessThanOrEqual(now + 0.055)
          expect(Math.round(start * rate)).toBeGreaterThan(Math.round(previous * rate))
          previous = start
        }
      }
    }
  })

  it('keeps a buffered tick aligned across a frame correction, but releases it on reset', () => {
    const clock = new EventClock()
    clock.frame(0, 0)
    clock.frame(8, 0.033)
    clock.at(16, 0.066)
    clock.frame(16, 0.066)
    const start = clock.at(17, 0.067)
    clock.frame(17, 0.067)
    expect(clock.at(17, 0.067)).toBe(start)
    clock.frame(0, 0.068)
    expect(clock.at(17, 0.068)).toBeCloseTo(0.075, 8)
    expect(clock.at(17, 5)).toBeCloseTo(5.007, 8)
  })
})

describe('original synthesis bank', () => {
  for (const cue of ['racket', 'table', 'floor', 'net', 'shoe', 'ui', 'applause'] as Cue[]) {
    it(cue + ' has a reproducible finite envelope and silent endpoints', () => {
      const x = synthesize(cue, 1337)
      expect(x.every(Number.isFinite)).toBe(true)
      expect(Math.abs(x[0])).toBe(0)
      expect(Math.abs(x[x.length - 1])).toBe(0)
      const peak = Math.max(...x.map(Math.abs))
      if (cue === 'applause') {
        const rms = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)
        expect(peak).toBeLessThanOrEqual(1)
        expect(Math.max(peak, rms / 0.094)).toBeCloseTo(1)
      } else expect(peak).toBeCloseTo(1)
      const copy = synthesize(cue, 1337)
      expect(x.every((v, i) => v === copy[i])).toBe(true)
    })
  }

  it('gives the board a longer tail than the blade', () => {
    function tail(cue: Cue) {
      const x = synthesize(cue, 176, true)
      const energy = (v: Float32Array) => v.reduce((s, n) => s + n * n, 0)
      return energy(x.subarray(BANK_RATE * 0.025)) / energy(x)
    }
    expect(tail('table')).toBeGreaterThan(tail('racket') * 3)
  })
})

it('retains a bright speed-dependent attack across all impact variants', () => {
  for (const cue of ['racket', 'table'] as const) {
    for (let i = 0; i < 5; i++) {
      const brightness = (hard: boolean) => {
        const x = synthesize(cue, 3659 + i * 4232, hard)
        const delta = x.reduce((a, v, index) => a + (v - (x[index - 1] ?? 0)) ** 2, 0)
        return delta / x.reduce((a, v) => a + v * v, 0)
      }
      expect(brightness(false)).toBeGreaterThan(0.2)
      expect(brightness(true)).toBeGreaterThan(brightness(false) * 1.3)
    }
  }
})

it('delays reaction buildup, rolls off hiss and returns towards quiet', () => {
  for (const seed of [3659, 3923, 7891, 8155]) {
    const x = synthesize('applause', seed)
    const energy = (a: Float32Array) => a.reduce((sum, v) => sum + v * v, 0)
    const onset = energy(x.subarray(0, 2400))
    const body = energy(x.subarray(9600, 12000))
    const tail = energy(x.subarray(48000, 50400))
    expect(body).toBeGreaterThan(onset * 5)
    expect(body).toBeGreaterThan(tail * 10)
    const changes = x.reduce((s, v, i) => s + (v - (x[i - 1] ?? 0)) ** 2, 0)
    expect(changes / energy(x)).toBeLessThan(0.35)
  }
})

it('keeps the V1 toss silent until physical service contact', () => {
  // Event ordinals from a seed 0 simulation, neutral serve at half power.
  const court = new Court()
  const result: [number, string][] = []
  for (const [tick, kind, speed] of [
    [1, 'serve', 2.2], [96, 'paddle', 6.30], [125, 'table', 6.21],
    [248, 'table', 3.98], [408, 'floor', 4.29], [408, 'point', 0],
  ] as const) {
    const s = court.event({ ...hit, tick, kind, speed }, state)
    if (s) result.push([s.tick, s.cue])
  }
  expect(result).toEqual([[96, 'racket'], [125, 'table'], [248, 'table'],
    [408, 'floor'], [408, 'applause']])
})

it('separates the damped floor from the more resonant tabletop', () => {
  for (let i = 0; i < 5; i++) {
    for (const hard of [false, true]) {
      const tail = (cue: Cue) => {
        const data = synthesize(cue, 3659 + i * 4232, hard)
        const energy = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0)
        return energy(data.subarray(BANK_RATE * 0.02)) / energy(data)
      }
      expect(tail('floor')).toBeLessThan(tail('table') / 4)
    }
  }
})

function pacedContacts(initialFps: number, finalFps: number) {
  const clock = new EventClock()
  let previous = 0
  let scheduled = 0
  let spacingError = 0
  let recoveredDelay = 0
  // Two four-second segments. Use a 31-tick cadence to sample frame phases.
  for (const [segment, fps] of [initialFps, finalFps].entries()) {
    for (let frame = 1; frame <= 4 * fps; frame++) {
      const now = 4 * segment + frame / fps
      const tick = Math.round(now * 240)
      for (let j = previous + 1; j <= tick; j++) {
        if ((j - 1) % 31 !== 0) continue
        const start = clock.at(j, now)
        if (j > 1) spacingError = Math.max(spacingError, Math.abs(start - scheduled - 31 / 240))
        if (now > 5) recoveredDelay = Math.max(recoveredDelay, start - now)
        scheduled = start
      }
      clock.frame(tick, now)
      previous = tick
    }
  }
  return { spacingError, recoveredDelay }
}

it('keeps the simulation cadence at 25 fps and sheds stale lookahead at higher rates', () => {
  expect(pacedContacts(25, 25).spacingError).toBeLessThan(1e-6)
  expect(pacedContacts(25, 60).recoveredDelay).toBeLessThan(0.024)
  const fast = pacedContacts(25, 120)
  expect(fast.recoveredDelay).toBeLessThan(0.016)
  expect(fast.spacingError).toBeLessThan(0.006)
})

it('preserves a four-stroke phase sequence across 240 possible presentation offsets', () => {
  // Approximate visual midpoints reported by reference research, used only
  // as stress spacing. They do not establish recorded impact times.
  for (const fps of [25, 30, 60, 120]) {
    let maxError = 0
    let maxDelay = 0
    for (let offset = 0; offset < 240; offset++) {
      const clock = new EventClock()
      const ticks = [0.52, 1.20, 1.62, 2.10].map(t => Math.round(t * 240) + offset)
      const scheduled: number[] = []
      for (let frame = 0; frame < 4 * fps; frame++) {
        const now = frame / fps
        const tick = Math.floor(now * 240)
        const next = ticks[scheduled.length]
        if (next <= tick) {
          const start = clock.at(next, now)
          scheduled.push(start)
          maxDelay = Math.max(maxDelay, start - now)
        }
        clock.frame(tick, now)
      }
      for (let i = 1; i < ticks.length; i++) {
        const delta = scheduled[i] - scheduled[i - 1]
        const intended = (ticks[i] - ticks[i - 1]) / 240
        maxError = Math.max(maxError, Math.abs(delta - intended))
      }
    }
    expect(maxError).toBeLessThan(0.002)
    expect(maxDelay).toBeLessThan(0.048)
  }
})

it('quiets the murmur for service and lifts it only during a sustained exchange', () => {
  const court = new Court()
  court.event({ ...hit, kind: 'serve' }, state)
  expect(court.audienceLevel('ready')).toBe(1)
  expect(court.audienceLevel('rally')).toBeCloseTo(0.54)
  for (let i = 1; i <= 20; i++) {
    court.event({ ...hit, tick: i * 60 }, state)
    if (i === 2) expect(court.audienceLevel('rally')).toBeCloseTo(0.54)
    if (i === 7) expect(court.audienceLevel('rally')).toBeCloseTo(0.945)
    if (i >= 12) expect(court.audienceLevel('rally')).toBeCloseTo(1.35)
  }
  court.event({ ...hit, kind: 'let', tick: 1210 }, state)
  expect(court.audienceLevel('rally')).toBeCloseTo(0.54)
  expect(court.audienceLevel('point')).toBe(1)
})

it('distinguishes game, match and deuce from routine points without replaying the crowd', () => {
  const response = (phase: Snapshot['phase'], score: Snapshot['score']) => {
    const court = new Court()
    const view = { ...state, phase, score }
    court.event(hit, state)
    const point = court.event({ ...hit, kind: 'point', tick: 90 }, view)!
    expect(court.event({ ...hit, kind: 'game', tick: 90 }, view)).toBeUndefined()
    expect(court.event({ ...hit, kind: 'match', tick: 90 }, view)).toBeUndefined()
    return point
  }
  const start = response('point', [1, 0])
  const lead = response('point', [10, 4])
  const deuce = response('point', [10, 10])
  const game = response('game', [11, 9])
  const match = response('match', [11, 9])
  expect(lead.gain).toBeGreaterThan(start.gain)
  expect(deuce.gain).toBeGreaterThan(lead.gain)
  expect(game.gain).toBeGreaterThan(deuce.gain)
  expect(match.gain).toBeGreaterThan(game.gain)
  expect(match.rate).toBeLessThan(game.rate)
  expect(response('point', [10, 11])).toEqual(response('point', [11, 10]))
})
