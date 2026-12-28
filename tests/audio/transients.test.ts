import { expect, it } from 'vitest'
import { TABLE, type Snapshot, type Vec3 } from '../../src/contracts'
import { contact, Court } from '../../src/audio/court'
import { addBrush, impactTrim } from '../../src/audio/mix'
import { BANK_RATE, synthesize } from '../../src/audio/synthesis'

const energy = (x: Float32Array) => x.reduce((total, v) => total + v * v, 0)
const seeds = Array.from({ length: 5 }, (_, i) => 3659 + 4232 * i)
const top = { x: 0, y: TABLE.height + TABLE.ballRadius, z: 0 }

function bounce(velocity?: Vec3, position = top) {
  return contact({ kind: 'table', tick: 1, speed: 6, side: 0, position }, velocity)!
}

it('opens the table shell across ordinary bounce speeds without exhausting its upper range', () => {
  const sample = (down: number) => bounce({ x: 0, y: -down, z: Math.sqrt(36 - down * down) })
  const skim = sample(0.5), rally = sample(2.5), steep = sample(3.5)
  expect(skim.hardness).toBeLessThan(0.08)
  expect(rally.hardness).toBeGreaterThan(0.2)
  expect(steep.hardness! - rally.hardness!).toBeGreaterThan(0.1)
  expect(steep.hardness).toBeLessThan(0.6)
})

it('keeps a near-tangent bounce soft across one tick of vertical acceleration', () => {
  const level = (y: number) => bounce({ x: 0, y, z: Math.sqrt(36 - y * y) }).gain
  expect(level(0)).toBeCloseTo(level(-0.002), 5)
  expect(level(0.02)).toBeCloseTo(level(0), 4)
  expect(level(1)).toBe(bounce().gain)
})

it('keeps fast blade reversals distinct without raising the gain ceiling', () => {
  const strike = (speed: number) => contact({ kind: 'paddle', speed, tick: 1, side: 0, position: top })!
  expect(strike(26).gain).toBeGreaterThan(strike(22).gain)
  expect(strike(26).rate).toBeGreaterThan(strike(22).rate)
  expect(strike(100).gain).toBeLessThanOrEqual(0.805)
})

it('projects onto a rounded side or end and rejects mismatched approach data', () => {
  for (const axis of ['x', 'z'] as const) {
    const half = (axis === 'x' ? TABLE.width : TABLE.length) / 2
    for (const sign of [-1, 1]) {
      const point = { ...top, [axis]: sign * (half + 0.016), y: TABLE.height + 0.012 }
      // Normal (±0.8, 0.6). Both velocities have the same downward component.
      const direct = bounce({ x: 0, y: -Math.sqrt(27), z: 0, [axis]: -sign * 3 }, point)
      const glancing = bounce({ x: 0, y: -Math.sqrt(27), z: 0, [axis]: sign * 3 }, point)
      expect(glancing.gain).toBeLessThan(direct.gain * 0.7)
      expect(glancing.hardness).toBeLessThan(direct.hardness!)
    }
  }
  expect(bounce({ x: 0, y: -0.2, z: 0 })).toEqual(bounce())
  expect(bounce({ x: NaN, y: -1, z: 0 })).toEqual(bounce())
})

function traction(kind: 'paddle' | 'table', spin: Vec3, { turn = 0, tick = 1, roll = 0, speed = 6 } = {}) {
  const player = { position: top, paddle: top, rotation: { x: 0, y: turn, z: 0, w: 1 } }
  const court = new Court()
  const snapshot: Snapshot = {
    phase: 'rally', tick: 0, players: [player, player], server: 0, score: [0, 0], games: [0, 0],
    ball: { position: top, velocity: { x: 0, y: -Math.sqrt(20), z: 4 }, spin: { x: roll, y: 0, z: 0 } },
  }
  court.step(snapshot, () => {})
  snapshot.tick = tick
  snapshot.ball.spin = spin
  snapshot.ball.velocity.y *= -1
  return court.event({ kind, tick: 1, side: 0, speed, position: top }, snapshot)!.brush ?? 0
}

it('uses surface motion, ignoring twist about a table or a rotated blade normal', () => {
  const alongX = { x: 180, y: 0, z: 0 }
  const alongZ = { x: 0, y: 0, z: 180 }
  expect(traction('table', { x: 0, y: 180, z: 0 })).toBe(0)
  expect(traction('paddle', alongZ)).toBe(0)
  expect(traction('paddle', alongX, { turn: 1 })).toBe(0)
  expect(traction('paddle', alongZ, { turn: 1 })).toBeCloseTo(traction('paddle', alongX))
  expect(traction('paddle', alongX, { tick: 2 })).toBe(0)
  expect(traction('paddle', alongX, { speed: 3 })).toBe(0)
})

it('distinguishes skidding against the table from rolling at equal angular transfer', () => {
  // At +4 m/s in Z, +200 rad/s about X cancels motion at the bottom of the ball.
  const amount = (roll: number, speed = 6) =>
    traction('table', { x: roll + 60, y: 0, z: 0 }, { roll, speed })
  expect(amount(200)).toBe(0)
  expect(amount(100)).toBeGreaterThan(0)
  expect(amount(-100)).toBeGreaterThan(amount(100) * 1.5)
  expect(amount(-100, 3)).toBe(0)
})

it('retains contrast above the previous 265 rad/s transfer ceiling', () => {
  const amount = (x: number) => traction('paddle', { x, y: 0, z: 0 })
  expect(amount(265)).toBeGreaterThan(amount(225))
  expect(amount(315)).toBeGreaterThan(amount(265) + 0.04)
  expect(amount(1e5)).toBe(1)
})

for (const cue of ['racket', 'table'] as const) {
  it(`${cue} keeps the shell pulses aligned and front-loads a harder strike`, () => {
    const onset = (x: Float32Array) => energy(x.subarray(0, BANK_RATE * 0.002)) / energy(x)
    for (const seed of seeds) {
      const soft = synthesize(cue, seed)
      const hard = synthesize(cue, seed, true)
      const dot = soft.reduce((sum, v, i) => sum + v * hard[i], 0)
      expect(dot / Math.sqrt(energy(soft) * energy(hard))).toBeGreaterThan(0.95)
      expect(onset(hard) - onset(soft)).toBeGreaterThan(0.04)
    }
  })

  it(`${cue} keeps repeated hits within 1 dB without consuming the peak margin`, () => {
    const gain = cue === 'racket' ? 0.805 : 0.805 * 0.76
    for (const hard of [false, true]) {
      const levels = seeds.map(seed => {
        const data = synthesize(cue, seed, hard)
        const trim = impactTrim(cue, data)
        const peak = data.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
        expect(gain * trim * peak).toBeLessThan(0.93)
        return 10 * Math.log10(energy(data) * trim * trim)
      })
      expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(1)
    }
  })

  it(`${cue} makes spin transfer brighter without a volume jump or a longer body`, () => {
    for (const seed of seeds) {
      const slip = synthesize('brush', seed)
      for (const hard of [false, true]) {
        const dry = synthesize(cue, seed, hard)
        const reference = energy(dry) * impactTrim(cue, dry) ** 2
        let previous = 0
        for (const transfer of [0, 0.3, 0.6, 1]) {
          const data = dry.slice()
          addBrush(data, slip, transfer * (cue === 'racket' ? 1 : 0.38))
          const power = energy(data)
          const changes = data.reduce((s, v, i) => s + (v - (data[i - 1] ?? 0)) ** 2, 0)
          expect(changes / power).toBeGreaterThan(previous)
          previous = changes / power
          const level = power * impactTrim(cue, data) ** 2
          expect(Math.abs(10 * Math.log10(level / reference))).toBeLessThan(1)
          const start = transfer === 0 ? 0 : slip.length
          expect(data.subarray(start).every((v, i) => v === dry[start + i])).toBe(true)
        }
      }
    }
  })
}
