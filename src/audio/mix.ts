import { EventClock, type Sound } from './court'
import { BANK_RATE, audience, noise, synthesize, type Cue } from './synthesis'

export const MAX_VOICES = 20
export type Channel = 'court' | 'crowd' | 'ui' | 'master'

function stereo(ctx: BaseAudioContext, left: Float32Array, right?: Float32Array) {
  const buffer = ctx.createBuffer(right ? 2 : 1, left.length, BANK_RATE)
  buffer.getChannelData(0).set(left)
  if (right) buffer.getChannelData(1).set(right)
  return buffer
}

function room(ctx: BaseAudioContext) {
  const ir = ctx.createBuffer(2, Math.round(ctx.sampleRate * 0.76), ctx.sampleRate)
  // Early wall returns followed by a darker diffuse decay. No direct impulse.
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c)
    const random = noise(73 + c * 22)
    let low = 0
    for (let i = Math.round(0.033 * ctx.sampleRate); i < data.length; i++) {
      low += (random() - low) * (1 - Math.exp(-19900 / ctx.sampleRate))
      data[i] = 0.027 * low * Math.exp(-8 * i / ctx.sampleRate) * Math.sqrt(48000 / ctx.sampleRate)
    }
    for (const t of [0.014, 0.022, 0.035, 0.051]) {
      const i = Math.round((t + random() * 0.002) * ctx.sampleRate)
      data[i] += 0.29 * Math.exp(-28 * t)
    }
  }
  const node = ctx.createConvolver()
  node.normalize = false
  node.buffer = ir
  return node
}

export function createMix(ctx: BaseAudioContext, destination: AudioNode = ctx.destination) {
  const clock = new EventClock()
  const master = ctx.createGain()
  const channels = { court: ctx.createGain(), crowd: ctx.createGain(), ui: ctx.createGain(), master }
  const reverb = room(ctx)
  const send = ctx.createGain()
  send.gain.value = 0.31
  channels.court.connect(send).connect(reverb).connect(master)
  for (const channel of [channels.court, channels.ui, channels.crowd]) channel.connect(master)

  const safety = ctx.createWaveShaper()
  safety.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    return Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.23 * Math.tanh((Math.abs(x) - 0.7) / 0.23))
  })
  master.connect(safety).connect(destination)

  const bed = ctx.createBufferSource()
  bed.buffer = stereo(ctx, audience(425, 3.83, true), audience(109, 3.83, true))
  bed.loop = true
  const bedGain = ctx.createGain()
  bedGain.gain.value = 0
  bedGain.gain.linearRampToValueAtTime(0.041, ctx.currentTime + 0.47)
  bed.connect(bedGain).connect(channels.crowd)
  bed.start()

  const buffers = new Map<string, AudioBuffer>()
  const voices = new Map<AudioBufferSourceNode, () => void>()
  let serial = 0
  let disposed = false

  function clip(cue: Cue, hard: boolean, variant: number) {
    const key = cue + (hard && (cue === 'racket' || cue === 'table') ? '+' : '') + variant
    const cached = buffers.get(key)
    if (cached) return cached
    const seed = 3659 + variant * 4232
    const sound = stereo(ctx, synthesize(cue, seed, hard),
      cue === 'applause' ? synthesize(cue, seed + 264, hard) : undefined)
    buffers.set(key, sound)
    return sound
  }

  function play(sound: Sound) {
    if (disposed) return
    const { cue, hard, tick, rate, pan, gain } = sound
    const start = clock.at(tick, ctx.currentTime) + (cue === 'applause' ? 0.145 : 0)
    if (voices.size >= MAX_VOICES) {
      const [oldest, release] = voices.entries().next().value!
      oldest.stop()
      release()
    }
    const source = ctx.createBufferSource()
    const fader = ctx.createGain()
    const stereoPan = ctx.createStereoPanner()
    const channel = cue === 'applause' ? channels.crowd : cue === 'ui' ? channels.ui : channels.court
    const variation = serial++ % 4
    source.buffer = clip(cue, hard, cue === 'ui' ? 0 : variation)
    source.playbackRate.value = rate * (cue === 'ui' ? 1 : 0.982 + variation * 0.012)
    fader.gain.value = gain
    stereoPan.pan.value = pan
    source.connect(fader).connect(stereoPan).connect(channel)
    const release = () => {
      source.onended = null
      source.disconnect()
      fader.disconnect()
      stereoPan.disconnect()
      voices.delete(source)
    }
    source.onended = release
    voices.set(source, release)
    source.start(start)
  }

  function setVolume(channel: Channel, level: number) {
    if (!disposed && Number.isFinite(level)) {
      channels[channel].gain.setTargetAtTime(Math.max(0, Math.min(1, level)), ctx.currentTime, 0.012)
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    bed.stop()
    for (const [source, release] of voices) {
      source.stop()
      release()
    }
    for (const node of [bed, bedGain, send, reverb, safety, ...Object.values(channels)]) node.disconnect()
    buffers.clear()
  }

  return { play, setVolume, dispose, get voices() { return voices.size } }
}
