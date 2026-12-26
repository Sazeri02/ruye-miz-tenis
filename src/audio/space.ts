import { audience, finish, noise, renderCue } from './synthesis'

export type Stereo = [Float32Array, Float32Array]
export interface Space {
  ir: Stereo
  bed: Stereo
  reactions: Stereo[]
}

function* reflection(rate: number, seed: number): Generator<void, Float32Array> {
  const data = new Float32Array(Math.round(rate * 0.76))
  const random = noise(seed)
  let low = 0
  const pole = Math.exp(-8 / rate)
  const tone = 1 - Math.exp(-19900 / rate)
  // Successive wall and seat reflections absorb high frequencies more
  // quickly than the low body of the attack. The balance changes smoothly
  // as propagation distance increases, at the device sample rate.
  const shade = 1 - Math.exp(-2 * Math.PI * 980 / rate)
  const damping = Math.exp(-6.5 / rate)
  let body = 0
  let clarity = 1
  const first = Math.round(0.033 * rate)
  let amplitude = 0.027 * Math.exp(-8 * first / rate) * Math.sqrt(48000 / rate)
  for (let i = first; i < data.length; i++) {
    if ((i & 4095) === 4095) yield
    low += (random() - low) * tone
    body += (low - body) * shade
    data[i] = (body + (low - body) * clarity) * amplitude
    clarity *= damping
    amplitude *= pole
  }
  return data
}

// Both ears hear each block of seats. Preserve a broad stereo bed,
// with a narrower response than two unrelated mono performances.
function* gather(left: Float32Array, right: Float32Array): Generator<void, Stereo> {
  const share = 0.24
  let power = 0, peak = 0
  for (let i = 0; i < left.length; i++) {
    if ((i & 4095) === 4095) yield
    const a = left[i] + share * right[i]
    const b = right[i] + share * left[i]
    left[i] = a
    right[i] = b
    power += a * a
    peak = Math.max(peak, Math.abs(a), Math.abs(b))
  }
  // Both inputs have the same energy. Symmetric mixing preserves
  // that equality, so normalize with one common trim.
  const trim = 1 / Math.max(peak, Math.sqrt(power / left.length) / 0.094)
  for (let i = 0; i < left.length; i++) {
    if ((i & 4095) === 4095) yield
    left[i] *= trim
    right[i] *= trim
  }
  return [left, right]
}

function* generate(rate: number): Generator<void, Space> {
  const ir: Stereo = [yield* reflection(rate, 73), yield* reflection(rate, 95)]
  const bed: Stereo = [yield* audience(425, 3.83, true), yield* audience(109, 3.83, true)]
  const reactions: Stereo[] = []
  for (const seed of [3659, 7891]) {
    const left = yield* renderCue('applause', seed)
    const right = yield* renderCue('applause', seed + 264)
    reactions.push(yield* gather(left, right))
  }
  return { ir, bed, reactions }
}

export function renderSpace(rate: number): Space {
  return finish(generate(rate))
}

// A browser can block worker scripts. Use the same samples in short tasks,
// giving presentation and controls a chance to run between batches.
export function prepareSpace(rate: number, install: (space: Space) => void) {
  const job = generate(rate)
  const { port1, port2 } = new MessageChannel()
  function cancel() {
    port1.onmessage = null
    port1.close()
    port2.close()
  }
  let queued = performance.now()
  port1.onmessage = () => {
    const start = performance.now()
    // A busy software renderer may yield only one message per frame.
    // Keep 3 ms slices while responsive. Spend up to another 6 ms when
    // message delivery itself has already taken 100 ms or longer.
    const budget = 3 + Math.max(0, Math.min(6, (start - queued - 20) * 0.075))
    const deadline = start + budget
    do {
      const part = job.next()
      if (part.done) {
        cancel()
        install(part.value)
        return
      }
    } while (performance.now() < deadline)
    queued = performance.now()
    port2.postMessage(0)
  }
  port2.postMessage(0)
  return cancel
}

// A blocked worker can leave generation spread across many rendered
// frames. Start with a short, low-bandwidth diffuse wash in the same
// audience bus. No additional assets or access to external audio.
export function onsetWash(seed: number) {
  const data = new Float32Array(9416)
  const random = noise(seed)
  let body = 0, seats = 0, bass = 0
  for (let i = 0; i < data.length; ++i) {
    body += 0.48 * (random() - body)
    seats += 0.36 * (body - seats)
    bass += 0.11 * (seats - bass)
    data[i] = (seats - bass) * 0.62
  }
  // Crossfade 125 ms of history across the loop seam.
  for (let i = 0; i < 1000; ++i) data[i] += (1 - i / 1000) * (data[i + data.length - 1000] - data[i])
  return data.subarray(0, data.length - 1000)
}

// A point can arrive before the full reactions. Model a smaller cluster
// of nearby claps at 8 kHz so the player still hears the scoring event.
export function earlyClaps(seed: number, wash?: Float32Array) {
  // Reuse a copy of the low band when the fallback is already playing.
  // Reverse its time order to avoid reinforcing the concurrent loop.
  const data = wash ? wash.slice().reverse() : onsetWash(seed)
  const random = noise(seed + 911)
  for (let person = 0; person < 18; person++) {
    const period = 1920 + random() * 390
    const strength = 0.32 + 0.07 * random()
    for (let t = 1730 + 1200 * random(); t < data.length - 136; t += period + 160 * random()) {
      const start = Math.round(t)
      let body = 0
      let level = strength
      for (let i = start; i < start + 136; ++i) {
        const sample = random()
        body += 0.43 * (sample - body)
        data[i] += level * (sample - body)
        level *= 0.984
      }
    }
  }
  for (let i = 0; i < 1350; ++i) data[i] *= i / 1350
  for (let i = 0; i < 3550; ++i) data[data.length - 1 - i] *= i / 3550
  return data
}
