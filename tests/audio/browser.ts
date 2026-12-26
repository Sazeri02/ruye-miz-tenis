// From the running Vite app, call (await import('/tests/audio/browser.ts')).probe()
// in DevTools. Offline rendering needs no microphone or playback permission.
import { contact } from '../../src/audio/court'
import { createMix, MAX_VOICES } from '../../src/audio/mix'
import type { StudioEvent } from '../../src/contracts'

export async function probe(rate = 48000) {
  const ctx = new OfflineAudioContext(2, rate, rate)
  const start = performance.now()
  const mix = createMix(ctx)
  const initMs = performance.now() - start
  const hit: StudioEvent = {
    tick: 0, kind: 'paddle', position: { x: 0.95, y: 0.84, z: 1 }, speed: 16, side: 0,
  }
  const t0 = performance.now()
  mix.play(contact(hit)!)
  const firstMs = performance.now() - t0
  const rendered = await ctx.startRendering()
  const left = rendered.getChannelData(0)
  const right = rendered.getChannelData(1)
  const rms = (data: Float32Array, t: number, end: number) => {
    const block = data.subarray(Math.floor(t * rate), Math.floor(end * rate))
    return Math.sqrt(block.reduce((sum, v) => sum + v * v, 0) / block.length)
  }
  const onsetMs = right.findIndex(v => Math.abs(v) > 0.04) / rate * 1000
  const stereoDb = 20 * Math.log10(rms(right, 0, 0.02) / rms(left, 0, 0.02))
  const peak = right.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
  const bed = rms(right, 0.8, 1)
  const tail = rms(right, 0.04, 0.085)
  mix.dispose()
  const stress = new OfflineAudioContext(2, rate, rate)
  const submix = createMix(stress)
  for (let i = 0; i < 100; i++) submix.play(contact(hit)!)
  const voices = submix.voices
  const loud = await stress.startRendering()
  const crest = loud.getChannelData(1).reduce((p, v) => Math.max(p, Math.abs(v)), 0)
  submix.dispose()
  const result = { rate, initMs, firstMs, onsetMs, stereoDb, peak, bed, tail, voices, crest }
  if (!(onsetMs >= 5 && onsetMs < 10 && stereoDb > 4 && peak > 0.2 && peak < 1 &&
        bed > 0 && tail > 0 && voices === MAX_VOICES && crest < 0.94 && crest > peak)) {
    throw new Error(JSON.stringify(result))
  }
  return result
}

// Measure the live startup path separately from the synchronous DSP reference.
export async function startup() {
  const ctx = new OfflineAudioContext(2, 48000, 48000)
  const t = performance.now()
  const mix = createMix(ctx, ctx.destination, true)
  const created = performance.now()
  try {
    mix.play({ cue: 'racket', tick: 0, gain: 0.5, rate: 1, pan: 0, hard: true })
    if (mix.voices !== 1) throw new Error('No direct voice while space loads')
    while (!mix.ready) {
      if (performance.now() - t > 5000) throw new Error('Space did not become ready')
      await new Promise(requestAnimationFrame)
    }
    const loaded = performance.now()
    mix.play({ cue: 'applause', tick: 1, gain: 0.4, rate: 1, pan: 0, hard: false })
    const applauseMs = performance.now() - loaded
    const out = (await ctx.startRendering()).getChannelData(0)
    if (!out.subarray(24000).some(v => Math.abs(v) > 0.075)) throw new Error('No reaction')
    return { initMs: created - t, spaceMs: loaded - created, applauseMs }
  } finally {
    mix.dispose()
  }
}

// Audition an original synthetic exchange, including the room and stereo field.
// Schedule at actual render boundaries so EventClock sees a moving audio clock.
export async function rally() {
  const ctx = new OfflineAudioContext(2, 48000 * 5, 48000)
  const mix = createMix(ctx)
  const cues = [
    [0.12, 'shoe', 0.13, 0.2],
    [0.25, 'racket', 0.5, 0.36],
    [0.42, 'table', 0.38, -0.12],
    [0.63, 'racket', 0.58, -0.45],
    [0.81, 'table', 0.41, 0.11],
    [0.93, 'shoe', 0.16, 0.39],
    [1.11, 'racket', 0.72, 0.42],
    [1.22, 'net', 0.29, -0.11],
    [1.39, 'table', 0.28, 0.26],
    [1.65, 'floor', 0.24, 0.15],
    [1.65, 'applause', 0.4, 0],
    [4.4, 'ui', 0.14, 0],
  ] as const
  // OfflineAudioContext permits a single suspension per audio quantum.
  const scheduled = Array.from(new Set(cues.map(cue => cue[0])), time =>
    ctx.suspend(time).then(() => {
      for (const [at, cue, gain, pan] of cues) {
        if (at === time) {
          mix.play({ cue, gain, pan, tick: Math.round(time * 240), rate: 1, hard: gain > 0.4 })
        }
      }
      return ctx.resume()
    }))
  const [result] = await Promise.all([ctx.startRendering(), ...scheduled])
  if (!result.getChannelData(0).subarray(96000, 120000).some(v => Math.abs(v) > 0.06)) {
    throw new Error('Missing point response after floor')
  }
  mix.dispose()
  return result
}

// Check the same saved-level path used on first gesture, including a live
// mid-impact mute. A lingering wet tail would fail the last assertion.
export async function silence() {
  const results: Record<string, number> = {}
  for (const channel of ['master', 'court', 'ui', 'crowd', 'live'] as const) {
    const ctx = new OfflineAudioContext(2, 24000, 48000)
    const mix = createMix(ctx, ctx.destination, false,
      channel === 'live' ? { crowd: 0 } : { crowd: channel === 'master' ? 1 : 0, [channel]: 0 })
    mix.play({ cue: channel === 'ui' ? 'ui' : channel === 'crowd' ? 'applause' : 'racket',
      tick: 0, gain: 1, rate: 1, hard: true, pan: 0 })
    if (channel === 'live') {
      void ctx.suspend(0.012).then(() => {
        mix.setVolume('court', 0)
        return ctx.resume()
      })
    }
    const output = await ctx.startRendering()
    const offset = channel === 'live' ? 960 : 0
    const peak = (data: Float32Array) => data.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
    if (offset && peak(output.getChannelData(0).subarray(0, offset)) < 0.2) {
      throw new Error('Missing signal before mute')
    }
    results[channel] = Math.max(...[0, 1].map(c => peak(output.getChannelData(c).subarray(offset))))
    mix.dispose()
    if (results[channel] > 1e-6) throw new Error(JSON.stringify(results))
  }
  return results
}

// Compare equal-speed centre-line strikes at the two player ends. Measure
// the direct transient separately from the diffuse tail with crowd disabled.
export async function depth() {
  async function at(z: number) {
    const ctx = new OfflineAudioContext(2, 24000, 48000)
    const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
    const hit = contact({ tick: 0, speed: 14, side: 0, kind: 'paddle', position: { x: 0, y: 1, z } })!
    mix.play(hit)
    const data = (await ctx.startRendering()).getChannelData(0)
    const db = (x: Float32Array) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length)
    const direct = db(data.subarray(330, 940))
    const diffuse = db(data.subarray(2800, 8000))
    mix.dispose()
    return { direct, diffuse, balance: diffuse - direct }
  }
  const near = await at(1.7)
  const far = await at(-1.7)
  if (!(near.direct > far.direct && far.balance > near.balance + 3 && far.balance < -15)) {
    throw new Error(JSON.stringify({ near, far }))
  }
  return { near, far }
}

// Clear during an impact with a reaction queued in the future. Confirm that
// neither the old hall tail nor a stale reaction leaks into the next exchange.
export async function rewind() {
  const ctx = new OfflineAudioContext(2, 48000, 48000)
  const mix = createMix(ctx, ctx.destination, false, { crowd: 0.5 })
  const shot = { cue: 'racket', gain: 0.6, pan: 0, hard: true, tick: 600, rate: 1 } as const
  mix.play(shot)
  mix.play({ ...shot, cue: 'applause' })
  const clear = ctx.suspend(0.017).then(() => {
    mix.clearExchange()
    if (mix.voices) throw new Error('Stale voice after exchange reset')
    return ctx.resume()
  })
  const resume = ctx.suspend(0.8).then(() => {
    mix.play({ ...shot, tick: 1 })
    return ctx.resume()
  })
  const [result] = await Promise.all([ctx.startRendering(), clear, resume])
  mix.dispose()
  const channel = result.getChannelData(0)
  const peak = (from: number, to: number) => channel.subarray(from, to)
    .reduce((p, v) => Math.max(p, Math.abs(v)), 0)
  const before = peak(0, 800)
  const gap = peak(1200, 38000)
  const after = peak(38400, 40200)
  if (!(before > 0.2 && after > 0.2 && gap < 0.02)) throw new Error(JSON.stringify({ before, gap, after }))
  return { before, gap, after }
}

// Render the same variant on each side of the old velocity-layer boundary.
export async function continuity() {
  const result: Record<string, number> = {}
  const energy = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0)
  for (const kind of ['paddle', 'table', 'floor'] as const) {
    const data = []
    for (const speed of [8.999, 9.001]) {
      const ctx = new OfflineAudioContext(2, 4096, 48000)
      const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
      mix.play(contact({ tick: 0, kind, speed, position: { x: 0, y: 1, z: 1 }, side: 0 })!)
      data.push((await ctx.startRendering()).getChannelData(0))
      mix.dispose()
    }
    const [a, b] = data
    const delta = b.map((v, i) => v - a[i])
    result[kind] = Math.sqrt(energy(delta) / energy(a))
    if (!(result[kind] < 0.01)) throw new Error(JSON.stringify(result))
  }
  return result
}

// Check the mixed output at the original bed period, including resampling.
// The audience should retain its level without repeating the exact wash.
export async function audienceDrift(rate = 48000) {
  const ctx = new OfflineAudioContext(2, 18 * rate, rate)
  const mix = createMix(ctx)
  try {
    const data = (await ctx.startRendering()).getChannelData(0)
    const correlations = [1, 2, 3, 4].map(n => {
      const lag = Math.round(3.83 * rate * n)
      let xy = 0, xx = 0, yy = 0
      for (let i = rate; i < data.length - lag; i++) {
        xy += data[i] * data[i + lag]
        xx += data[i] ** 2
        yy += data[i + lag] ** 2
      }
      return xy / Math.sqrt(xx * yy)
    })
    const rms = Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length)
    if (!correlations.every(r => Math.abs(r) < 0.1) || !(rms > 0.002 && rms < 0.008)) {
      throw new Error(JSON.stringify({ correlations, rms }))
    }
    return { correlations, rms }
  } finally {
    mix.dispose()
  }
}

// The engine can release the next toss one second after a point.
// Compare identical seeded crowd renders with and without a second serve.
export async function nextServe() {
  const rate = 48000
  const render = async (serve: boolean) => {
    const ctx = new OfflineAudioContext(2, rate * 3, rate)
    const mix = createMix(ctx)
    const reaction = { tick: 0, cue: 'applause', pan: 0, hard: false, gain: 0.39, rate: 1 } as const
    mix.play(reaction)
    const toss = ctx.suspend(1).then(() => {
      if (serve) mix.hush()
      return ctx.resume()
    })
    const fresh = ctx.suspend(2).then(() => {
      mix.play({ ...reaction, tick: 480 })
      return ctx.resume()
    })
    const [out] = await Promise.all([ctx.startRendering(), toss, fresh])
    mix.dispose()
    return out.getChannelData(0)
  }
  const control = await render(false)
  const play = await render(true)
  const energy = (x: Float32Array, from: number, to: number) =>
    x.subarray(Math.round(from * rate), Math.round(to * rate)).reduce((s, a) => s + a * a, 0)
  const change = (from: number, to: number) =>
    10 * Math.log10(energy(play, from, to) / energy(control, from, to))
  const before = change(0.4, 0.9)
  const contact = change(1.32, 1.5)
  const after = change(2.6, 2.98)
  if (!(Math.abs(before) < 0.01 && contact < -8 && Math.abs(after) < 0.01)) {
    throw new Error(JSON.stringify({ before, contact, after }))
  }
  return { before, contact, after }
}

// Compare the first 10 ms of direct sound before the first wall arrival.
// First-difference energy is a repeatable relative brightness measure.
export async function distanceColour(rate = 48000) {
  async function read(z: number) {
    const ctx = new OfflineAudioContext(2, Math.round(rate / 10), rate)
    const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
    try {
      mix.play(contact({ kind: 'paddle', tick: 0, side: 0, speed: 14, position: { x: 0, y: 1, z } })!)
      const data = (await ctx.startRendering()).getChannelData(0)
      let energy = 0, changes = 0
      for (let i = Math.round(0.007 * rate); i < Math.round(0.017 * rate); i++) {
        energy += data[i] ** 2
        changes += (data[i] - data[i - 1]) ** 2
      }
      return { level: 10 * Math.log10(energy), brightness: 10 * Math.log10(changes / energy) }
    } finally {
      mix.dispose()
    }
  }
  const near = await read(1.9)
  const far = await read(-1.9)
  const tilt = near.brightness - far.brightness
  if (!(near.level > far.level && tilt > 0.5 && tilt < 2)) {
    throw new Error(JSON.stringify({ rate, near, far, tilt }))
  }
  return { rate, near, far, tilt }
}

// Inspect actual sources without changing any shared browser prototypes.
// A five-step pitch variation should visit both applause banks in turn.
export function responseSequence() {
  const ctx = new OfflineAudioContext(2, 24000, 24000)
  const mix = createMix(ctx)
  try {
    const create = ctx.createBufferSource.bind(ctx)
    const starts: AudioBufferSourceNode[] = []
    ctx.createBufferSource = () => {
      const source = create()
      starts.push(source)
      return source
    }
    const banks = new Set<AudioBuffer | null>()
    const combinations = new Set<string>()
    let previous = -1
    for (let n = 0; n < 16; n++) {
      mix.play({ cue: 'applause', tick: n * 240, pan: 0, rate: 1, gain: 0.3, hard: false })
      const source = starts[n]
      if (!source?.buffer) throw Error('Missing applause source')
      banks.add(source.buffer)
      const bank = Array.from(banks).indexOf(source.buffer)
      if (bank === previous) throw Error('Repeated applause at point ' + (n + 1))
      previous = bank
      combinations.add(bank + '/' + source.playbackRate.value)
    }
    if (banks.size !== 2 || combinations.size !== 10) throw Error('Unexpected reaction bank')
    return { banks: banks.size, combinations: combinations.size }
  } finally {
    mix.dispose()
  }
}
