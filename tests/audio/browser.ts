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
