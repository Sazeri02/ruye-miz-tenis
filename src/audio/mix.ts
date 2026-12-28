import { createSurrounds } from './reflections'
import { EventClock, type Sound } from './court'
import { BANK_RATE, blendNet, clipKey, synthesize, type Cue } from './synthesis'
import { earlyClaps, onsetWash, prepareSpace, renderSpace, type Space } from './space'

export const MAX_VOICES = 20
export type Channel = 'court' | 'crowd' | 'ui' | 'master'

function stereo(ctx: BaseAudioContext, left: Float32Array, right?: Float32Array) {
  const buffer = ctx.createBuffer(right ? 2 : 1, left.length, BANK_RATE)
  buffer.getChannelData(0).set(left)
  if (right) buffer.getChannelData(1).set(right)
  return buffer
}

// Matching only the single highest sample lets the phase of a random pulse
// obscure a change of force. Trim the completed mono shot once, leaving
// velocity and distance to the event fader. The nominal energies are in
// squared samples at BANK_RATE. Keep a little variation and the quieter rim.
export function impactTrim(cue: 'racket' | 'table', data: Float32Array, edge = 0) {
  const target = cue === 'racket' ? 14 * (1 - 0.25 * edge) : 18
  let energy = 0, peak = 0
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    energy += v * v
    peak = Math.max(peak, Math.abs(v))
  }
  if (!peak) return 1
  const trim = Math.sqrt(target / (0.9 * energy + 0.1 * target))
  // Maximum event gains are 0.805 on the blade and 0.612 on the board.
  return Math.min(trim, (cue === 'racket' ? 1.15 : 1.35) / peak)
}

// A brush excites the shell as well as the short rubber slip. Emphasize
// changes only during contact. More transfer sustains the fine texture for
// longer while leaving the supporting blade or board to ring out naturally.
export function addBrush(data: Float32Array, slip: Float32Array, amount: number) {
  const strength = amount * (1.8 - 0.8 * amount)
  const decay = Math.exp(-1 / (BANK_RATE * (0.002 + 0.009 * amount)))
  let previous = 0, envelope = strength
  for (let i = 0; i < slip.length; i++) {
    const dry = data[i]
    data[i] = dry + envelope * (0.28 * (dry - previous) + 0.48 * slip[i])
    previous = dry
    envelope *= decay
  }
}

// Two decorrelated soles share one voice. Project each separately before
// the direct path, and match the energy of the original centred landing.
export function splitSoles(first: Float32Array, second: Float32Array, a: number, b: number,
                           left: Float32Array, right: Float32Array) {
  const u = (a + 1) * Math.PI / 4
  const v = (b + 1) * Math.PI / 4
  const l1 = Math.cos(u), r1 = Math.sin(u)
  const l2 = Math.cos(v), r2 = Math.sin(v)
  const delay = Math.round(0.006 * BANK_RATE)
  let source = 0, total = 0
  for (let i = 0; i < first.length; i++) {
    const x = first[i]
    const y = i >= delay ? second[i - delay] * 0.92 : 0
    left[i] = x * l1 + y * l2
    right[i] = x * r1 + y * r2
    source += x * x
    total += left[i] ** 2 + right[i] ** 2
  }
  if (!total) return
  const scale = Math.sqrt(source / total)
  for (let i = 0; i < first.length; i++) {
    left[i] *= scale
    right[i] *= scale
  }
}

export function createMix(ctx: BaseAudioContext, destination: AudioNode = ctx.destination,
                          background = false, initial: Partial<Record<Channel, number>> = {}) {
  let clock = new EventClock()
  const master = ctx.createGain()
  const channels = { court: ctx.createGain(), crowd: ctx.createGain(), ui: ctx.createGain(), master }
  for (const name of Object.keys(channels) as Channel[]) {
    const level = initial[name] ?? 1
    channels[name].gain.value = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1
  }
  // Attenuate dry and wet together so a court mute also silences room tails.
  const surrounds = createSurrounds(ctx, channels.court)
  let reverb = ctx.createConvolver()
  reverb.normalize = false
  reverb.connect(channels.court)
  for (const channel of [channels.court, channels.ui, channels.crowd]) channel.connect(master)

  const safety = ctx.createWaveShaper()
  safety.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    return Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.23 * Math.tanh((Math.abs(x) - 0.7) / 0.23))
  })
  master.connect(safety).connect(destination)

  const bed = ctx.createBufferSource()
  bed.loop = true
  // Very slow drift in the diffuse wash prevents a fixed 3.83 s echo
  // pattern over a long rally. This signal only drives a control input.
  const drift = ctx.createOscillator()
  drift.frequency.value = 0.119
  const depth = ctx.createGain()
  depth.gain.value = 0.014
  drift.connect(depth).connect(bed.playbackRate)
  const bedGain = ctx.createGain()
  bedGain.gain.value = 0
  const audience = ctx.createGain()
  let audienceTarget = 1
  function followAudience(level: number) {
    if (level === audienceTarget) return
    // A faster hush at service leaves the first contact clear. Let the
    // murmur rise more gradually so adjacent strokes do not pump the mix.
    const time = level < audienceTarget ? 0.12 : 0.29
    audience.gain.setTargetAtTime(level, ctx.currentTime, time)
    audienceTarget = level
  }
  bed.connect(bedGain).connect(audience).connect(channels.crowd)

  const buffers = new Map<string, AudioBuffer>()
  const voices = new Map<AudioBufferSourceNode, () => void>()
  const reactions = new Set<GainNode>()
  // Independent round robins keep alternating racket/table patterns from
  // locking to one timbre per player. UI clicks never change a court voice.
  const next: Record<Cue, number> = { racket: 0, brush: 0, rim: 0, table: 0, floor: 0, net: 0, shoe: 0, ui: 0, applause: 0 }
  let disposed = false

  let worker: Worker | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  function stopWorker() {
    if (timeout !== undefined) clearTimeout(timeout)
    timeout = undefined
    if (worker) {
      worker.onmessage = worker.onmessageerror = worker.onerror = null
      worker.terminate()
      worker = undefined
    }
  }
  let cancelFallback: (() => void) | undefined
  let starter: { source: AudioBufferSourceNode, gain: GainNode, started: number } | undefined
  let ready = false
  function install(space: Space) {
    stopWorker()
    if (disposed || ready) return
    cancelFallback = undefined
    const ir = ctx.createBuffer(2, space.ir[0].length, ctx.sampleRate)
    ir.getChannelData(0).set(space.ir[0])
    ir.getChannelData(1).set(space.ir[1])
    reverb.buffer = ir
    bed.buffer = stereo(ctx, ...space.bed)
    space.reactions.forEach((pair, i) => buffers.set('applause' + i, stereo(ctx, ...pair)))
    if (starter) {
      // Match the current rise when full generation wins an early race.
      // The two crowd textures have independent seeds, so interpolate
      // their power while the main audience bus continues to follow play.
      const { source, gain, started } = starter
      const start = ctx.currentTime + 0.005
      const fade = 0.32
      const end = start + fade
      const level = 0.041 * (1 - Math.exp(-(start - started) / 0.13))
      gain.gain.setValueAtTime(level, start)
      bedGain.gain.setValueAtTime(0, start)
      for (let i = 1; i <= 16; i++) {
        const u = i / 16
        const angle = u * Math.PI / 2
        const at = start + fade * u
        gain.gain.linearRampToValueAtTime(level * Math.cos(angle), at)
        bedGain.gain.linearRampToValueAtTime(0.041 * Math.sin(angle), at)
      }
      source.stop(end + 0.01)
    } else {
      bedGain.gain.setValueAtTime(0, ctx.currentTime)
      bedGain.gain.linearRampToValueAtTime(0.041, ctx.currentTime + 0.47)
    }
    if (!starter) drift.start()
    bed.start()
    ready = true
  }

  function fallback() {
    stopWorker()
    if (disposed || ready || cancelFallback) return
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    const left = onsetWash(2039)
    source.buffer = ctx.createBuffer(2, left.length, 8000)
    source.buffer.getChannelData(0).set(left)
    source.buffer.getChannelData(1).set(onsetWash(2971))
    source.loop = true
    // The shortened loop is most exposed when rendering is slow.
    // Share the full bed's modulation and start its clock only once.
    depth.connect(source.playbackRate)
    drift.start()
    gain.gain.value = 0
    gain.gain.setTargetAtTime(0.041, ctx.currentTime, 0.13)
    source.connect(gain).connect(audience)
    starter = { source, gain, started: ctx.currentTime }
    source.onended = () => {
      if (!disposed) depth.disconnect(source.playbackRate)
      source.disconnect()
      gain.disconnect()
      starter = undefined
    }
    source.start()
    cancelFallback = prepareSpace(ctx.sampleRate, install)
  }

  if (background) {
    try {
      worker = new Worker(new URL('./space.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e: MessageEvent<Space | Map<string, Float32Array>>) => {
        if (disposed) return
        if (e.data instanceof Map) {
          for (const [key, samples] of e.data) {
            if (!buffers.has(key)) buffers.set(key, stereo(ctx, samples))
          }
        } else install(e.data)
      }
      worker.onerror = event => {
        event.preventDefault()
        fallback()
      }
      worker.onmessageerror = fallback
      // Some embed policies accept a Worker but never deliver any
      // response or error. Do not leave the venue silent indefinitely.
      timeout = setTimeout(fallback, 2000)
      worker.postMessage(ctx.sampleRate)
    } catch {
      fallback()
    }
  } else install(renderSpace(ctx.sampleRate))

  function clip(cue: Cue, hard: boolean, variant: number) {
    const key = clipKey(cue, hard, variant)
    const cached = buffers.get(key)
    if (cached) return cached
    const seed = 3659 + variant * 4232
    // The full bank will replace this key on installation. An already
    // playing source retains its own buffer and will not fire twice.
    if (cue === 'applause') {
      const wash = starter?.source.buffer
      const left = earlyClaps(seed, wash?.getChannelData(0))
      const response = ctx.createBuffer(2, left.length, 8000)
      response.getChannelData(0).set(left)
      response.getChannelData(1).set(earlyClaps(seed + 264, wash?.getChannelData(1)))
      buffers.set(key, response)
      return response
    }
    const sound = stereo(ctx, synthesize(cue, seed, hard))
    buffers.set(key, sound)
    return sound
  }

  // Blend the two cached velocity layers with identical seeds. This keeps
  // the modal frequencies in phase and avoids extra voices or a quantized
  // bank of static intermediate layers.
  function impactLayer(sound: Sound, variant: number) {
    if (sound.cue === 'shoe' && sound.feet) {
      const first = clip('shoe', false, variant).getChannelData(0)
      const second = clip('shoe', false, (variant + 2) % 5).getChannelData(0)
      const pair = ctx.createBuffer(2, first.length, BANK_RATE)
      // Subtle stagger within a single estimated two-foot support tick.
      // Vary which sole leads without moving the body or the overall cue.
      const [a, b] = sound.feet
      splitSoles(first, second, variant % 2 ? b : a, variant % 2 ? a : b,
        pair.getChannelData(0), pair.getChannelData(1))
      return pair
    }
    const { cue, hard, hardness } = sound
    if (hardness === undefined || (cue !== 'racket' && cue !== 'table' && cue !== 'floor' && cue !== 'net' && cue !== 'shoe')) {
      return clip(cue, hard, variant)
    }
    const edge = cue === 'racket' ? sound.edge ?? 0 : 0
    if (!edge && !sound.brush && (hardness <= 0 || (hardness >= 1 && cue !== 'net'))) return clip(cue, hardness >= 1, variant)
    const soft = clip(cue, false, variant).getChannelData(0)
    const strong = clip(cue, true, variant).getChannelData(0)
    const result = ctx.createBuffer(1, soft.length, BANK_RATE)
    const data = result.getChannelData(0)
    if (cue === 'net') {
      blendNet(soft, strong, hardness, data)
      return result
    }
    for (let i = 0; i < data.length; i++) data[i] = soft[i] + hardness * (strong[i] - soft[i])
    if (edge) {
      const rim = clip('rim', false, variant).getChannelData(0)
      for (let i = 0; i < data.length; i++) {
        data[i] = (1 - 0.29 * edge) * data[i] + rim[i] * 0.58 * edge
      }
    }
    if (sound.brush) {
      const brush = clip('brush', false, variant).getChannelData(0)
      addBrush(data, brush, sound.brush)
    }
    return result
  }

  function play(sound: Sound) {
    if (disposed) return
    const { cue, tick, rate, pan, gain } = sound
    if (voices.size >= MAX_VOICES) {
      const [oldest, release] = voices.entries().next().value!
      oldest.stop()
      release()
    }
    const source = ctx.createBufferSource()
    const fader = ctx.createGain()
    const stereoPan = ctx.createStereoPanner()
    const channel = cue === 'applause' ? channels.crowd : cue === 'ui' ? channels.ui : channels.court
    const variation = next[cue]++ % 5
    source.buffer = impactLayer(sound, cue === 'ui' ? 0 : cue === 'applause' ? variation % 2 : variation)
    source.playbackRate.value = rate * (cue === 'ui' ? 1 : 1 + [0, -0.015, 0.009, 0.019, -0.008][variation])
    if (cue === 'applause') reactions.add(fader)
    const trim = cue === 'racket' || cue === 'table'
      ? impactTrim(cue, source.buffer.getChannelData(0), sound.edge)
      : cue === 'applause' ? 0.54 : 1
    fader.gain.value = gain * trim
    stereoPan.pan.value = sound.feet ? 0 : pan
    source.connect(fader)
    // Shape the direct path only. The venue impulse already includes
    // wall absorption, and the menu and audience bypass this stage.
    const colour = channel === channels.court && sound.trebleDb ? ctx.createBiquadFilter() : undefined
    if (colour) {
      colour.type = 'highshelf'
      colour.frequency.value = 2600
      colour.gain.value = sound.trebleDb!
      fader.connect(colour).connect(stereoPan)
    } else fader.connect(stereoPan)
    stereoPan.connect(channel)
    // Send before panning. A wall reflection can reach both ears even
    // when a direct contact is hard to one side of the microphone pair.
    const send = channel === channels.court ? ctx.createGain() : undefined
    if (send) {
      send.gain.value = (sound.room ?? 0.3) * Math.SQRT1_2
      fader.connect(send).connect(reverb)
    }
    const disconnectReturns = send && sound.returns && surrounds.connect(send, sound.returns)
    const release = () => {
      source.onended = null
      source.disconnect()
      reactions.delete(fader)
      fader.disconnect()
      stereoPan.disconnect()
      colour?.disconnect()
      send?.disconnect()
      disconnectReturns?.()
      voices.delete(source)
    }
    source.onended = release
    voices.set(source, release)
    // A cold cache miss can span multiple Web Audio quanta. Read the clock
    // after synthesis so we never intentionally schedule in the past.
    const start = clock.at(tick, ctx.currentTime) + (cue === 'applause' ? 0.145 : 0)
    if (cue === 'applause' && pan !== 0) {
      // Let the far rows catch up. Avoid dragging the whole audience to
      // one ear, especially after a winner close-up changes the camera.
      stereoPan.pan.setValueAtTime(pan, start)
      stereoPan.pan.setTargetAtTime(0, start + 0.35, 0.32)
    }
    source.start(start)
  }

  function setVolume(channel: Channel, level: number) {
    if (!disposed && Number.isFinite(level)) {
      const param = channels[channel].gain
      const now = ctx.currentTime
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now)
      else {
        const current = param.value
        param.cancelScheduledValues(now)
        param.setValueAtTime(current, now)
      }
      param.linearRampToValueAtTime(Math.max(0, Math.min(1, level)), now + 0.005)
    }
  }

  // A fast restart can put the next toss under the previous applause.
  // Fade only existing reactions. New scoring events keep their full level.
  function hush() {
    for (const fader of reactions) fader.gain.setTargetAtTime(0, ctx.currentTime, 0.115)
  }

  function stopVoices() {
    for (const [source, release] of voices) {
      source.stop()
      release()
    }
  }

  // Suspending the AudioContext freezes scheduled starts and convolution
  // tails in place. Keep the audience bed but discard the old exchange.
  function clearExchange() {
    if (disposed) return
    stopVoices()
    clock = new EventClock()
    followAudience(1)
    if (!ready) return
    const ir = reverb.buffer
    reverb.disconnect()
    reverb = ctx.createConvolver()
    reverb.normalize = false
    reverb.buffer = ir
    reverb.connect(channels.court)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    stopWorker()
    cancelFallback?.()
    if (ready || starter) drift.stop()
    if (starter) {
      starter.source.stop()
      starter.source.disconnect()
      starter.gain.disconnect()
      starter = undefined
    }
    if (ready) bed.stop()
    stopVoices()
    for (const node of [drift, depth, bed, bedGain, audience, reverb, safety, ...Object.values(channels)]) node.disconnect()
    surrounds.dispose()
    buffers.clear()
  }

  function frame(tick: number, level = 1) {
    followAudience(level)
    clock.frame(tick, ctx.currentTime)
  }

  return { play, frame, hush, setVolume, clearExchange, dispose, get ready() { return ready }, get voices() { return voices.size } }
}
