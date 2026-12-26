import { expect, it } from 'vitest'
import { earlyClaps, onsetWash, prepareSpace, renderSpace, type Space } from '../../src/audio/space'

it('can cancel a blocked-worker fallback and reproduce the offline venue in slices', async () => {
  let cancelled = false
  const cancel = prepareSpace(48000, () => { cancelled = true })
  cancel()
  const streamed = await new Promise<Space>(resolve => prepareSpace(44100, resolve))
  const offline = renderSpace(44100)
  const channels = (s: Space) => [...s.ir, ...s.bed, ...s.reactions.flat()]
  const expected = channels(offline)
  channels(streamed).forEach((signal, index) => {
    expect(signal.length).toBe(expected[index].length)
    expect(signal.every((sample, i) => sample === expected[index][i])).toBe(true)
  })
  expect(cancelled).toBe(false)
})

it('keeps distant spectators dark and the loop splice close to neighbouring samples', () => {
  for (const samples of renderSpace(48000).bed) {
    let power = 0, changes = 0
    for (let i = 1; i < samples.length; i++) {
      power += samples[i] ** 2
      changes += (samples[i] - samples[i - 1]) ** 2
    }
    const rms = Math.sqrt(power / samples.length)
    expect(rms).toBeGreaterThan(0.085)
    expect(rms).toBeLessThan(0.16)
    // First differences weight the brighter bands more heavily.
    expect(changes / power).toBeLessThan(0.12)
    const seam = Math.abs(samples[0] - samples[samples.length - 1])
    expect(seam).toBeLessThan(2 * Math.sqrt(changes / samples.length))
  }
})

it('avoids large holes between claps during the main audience response', () => {
  for (const channel of renderSpace(48000).reactions.flat()) {
    // 25 ms windows over 0.35–1.10 s in the 24 kHz effect bank.
    const levels = Array.from({ length: 30 }, (_, i) => {
      const start = 8400 + 600 * i
      const power = channel.subarray(start, start + 600).reduce((s, v) => s + v * v, 0)
      return 10 * Math.log10(power / 600)
    }).sort((a, b) => a - b)
    const percentile = (x: number) => {
      const u = x * (levels.length - 1)
      const i = Math.floor(u)
      return levels[i] + (u - i) * (levels[i + 1] - levels[i])
    }
    expect(percentile(0.95) - percentile(0.05)).toBeLessThan(10)
  }
})

it('matches sustained response level across the four independent applause seeds', () => {
  for (const channel of renderSpace(48000).reactions.flat()) {
    const power = channel.reduce((s, v) => s + v * v, 0)
    expect(Math.sqrt(power / channel.length)).toBeCloseTo(0.094, 5)
    expect(channel.every(v => Math.abs(v) <= 1)).toBe(true)
  }
})

it('damps the bright part of the diffuse tail faster than the body of the hit', () => {
  for (const rate of [24000, 44100, 48000, 96000]) {
    for (const signal of renderSpace(rate).ir) {
      function measure(start: number, end: number) {
        const range = signal.subarray(Math.round(start * rate), Math.round(end * rate))
        let body = 0, power = 0, treble = 0
        const mix = 1 - Math.exp(-2 * Math.PI * 1300 / rate)
        for (const sample of range) {
          body += (sample - body) * mix
          power += body * body
          treble += (sample - body) ** 2
        }
        return { level: 10 * Math.log10(power / range.length), colour: 10 * Math.log10(treble / power) }
      }
      const early = measure(0.065, 0.12)
      const late = measure(0.27, 0.38)
      expect(early.colour - late.colour).toBeGreaterThan(3)
      expect(early.level - late.level).toBeGreaterThan(12)
      expect(early.level - late.level).toBeLessThan(22)
    }
  }
})

it('keeps the blocked-worker wash near the regular audience level and closes the loop', () => {
  for (const seed of [2039, 2971]) {
    const data = onsetWash(seed)
    const power = data.reduce((s, x) => s + x * x, 0) / data.length
    expect(Math.sqrt(power)).toBeGreaterThan(0.075)
    expect(Math.sqrt(power)).toBeLessThan(0.13)
    expect(Math.abs(data[0] - data.at(-1)!)).toBeLessThan(2 * Math.sqrt(power))
  }
})

it('bounds provisional reaction envelopes until the full hall arrives', () => {
  for (const seed of [3659, 3923, 7891, 8155]) {
    const data = earlyClaps(seed)
    const rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length)
    expect(data.every(v => Math.abs(v) <= 1)).toBe(true)
    expect(data[0]).toBeCloseTo(0)
    expect(data[data.length - 1]).toBeCloseTo(0)
    expect(rms).toBeGreaterThan(0.072)
    expect(rms).toBeLessThan(0.105)
  }
})

it('borrows the startup bed without editing the playing buffer', () => {
  for (const source of [2039, 2971]) {
    const wash = onsetWash(source)
    const before = wash.slice()
    for (const seed of [3659, 3923, 7891, 8155]) {
      const reaction = earlyClaps(seed, wash)
      expect(reaction.every(v => Math.abs(v) <= 1)).toBe(true)
      const energy = reaction.reduce((sum, v) => sum + v * v, 0)
      const rms = Math.sqrt(energy / reaction.length)
      expect(rms).toBeGreaterThan(0.07)
      expect(rms).toBeLessThan(0.115)
      expect(wash.every((v, i) => v === before[i])).toBe(true)
    }
  }
})

it('shares claps across the stands while retaining a stereo audience', () => {
  for (const [left, right] of renderSpace(48000).reactions) {
    let cross = 0, l = 0, r = 0
    for (let n = 8400; n < 26400; n++) {
      cross += left[n] * right[n]
      l += left[n] ** 2
      r += right[n] ** 2
    }
    const correlation = cross / Math.sqrt(l * r)
    expect(correlation).toBeGreaterThan(0.25)
    expect(correlation).toBeLessThan(0.65)
  }
})

it('keeps the aggregate palm attacks out of the bright shell band', () => {
  for (const samples of renderSpace(48000).reactions.flat()) {
    let total = 0, bright = 0
    for (let n = 8400; n < 26400; n++) {
      total += samples[n] ** 2
      bright += (samples[n] - 2 * samples[n - 1] + samples[n - 2]) ** 2
    }
    expect(bright / total).toBeLessThan(0.2)
  }
})
