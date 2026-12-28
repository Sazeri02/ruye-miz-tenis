/** One immutable render snapshot. Time values are in seconds. */
interface Sample<T> {
  time: number
  frame: T
}

export interface ReplayFrame<T> {
  before: T
  after: T
  mix: number
  sourceTime: number
}

/**
 * Bounded render history independent of the simulation. Supply a snapshot
 * copier for reused buffers, or an identity function for immutable records.
 * A backwards timestamp starts a new recording after a restart or seek.
 */
export class ReplayBuffer<T> {
  private readonly slots: Array<Sample<T> | undefined>
  private start = 0
  private count = 0

  constructor(capacity: number, private readonly copy: (frame: T) => T) {
    if (!Number.isInteger(capacity) || capacity < 2) throw new RangeError('Need at least two samples')
    this.slots = new Array(capacity)
  }

  private at(index: number): Sample<T> {
    return this.slots[(this.start + index) % this.slots.length]!
  }

  get size() { return this.count }
  get oldest() { return this.count ? this.at(0).time : undefined }
  get newest() { return this.count ? this.at(this.count - 1).time : undefined }

  clear() {
    this.slots.fill(undefined)
    this.start = this.count = 0
  }

  record(time: number, frame: T) {
    if (!Number.isFinite(time)) throw new RangeError('Invalid sample time')
    // Browser host functions such as structuredClone reject a buffer as receiver.
    const { copy } = this
    const sample = { time, frame: copy(frame) }
    const last = this.newest
    if (last !== undefined && time < last) this.clear()
    if (time === last) {
      this.slots[(this.start + this.count - 1) % this.slots.length] = sample
      return
    }
    this.slots[(this.start + this.count) % this.slots.length] = sample
    if (this.count === this.slots.length) this.start = (this.start + 1) % this.slots.length
    else this.count++
  }

  private floor(time: number) {
    let lo = 0
    let hi = this.count - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1
      if (this.at(mid).time <= time) lo = mid
      else hi = mid
    }
    return this.at(hi).time <= time ? hi : lo
  }

  /** Find the uninterrupted source segment around a recorded event. */
  segmentAt(time: number, adjacent: (a: T, b: T) => boolean) {
    if (!this.count || !Number.isFinite(time)) return
    // Addition of 1/HZ and division by HZ can round to opposite sides of
    // the same contact. Seek symmetrically, then use the recorded time.
    const tolerance = 1e-8
    const index = this.floor(time + tolerance)
    const recorded = this.at(index).time
    if (Math.abs(recorded - time) > tolerance) return
    let lo = index
    let hi = index
    while (lo > 0 && adjacent(this.at(lo - 1).frame, this.at(lo).frame)) --lo
    while (hi + 1 < this.count && adjacent(this.at(hi).frame, this.at(hi + 1).frame)) ++hi
    return { recorded, first: this.at(lo).time, last: this.at(hi).time, frame: this.at(index).frame }
  }

  /**
   * Pin just the frames bracketing a clip. Recording replaces whole slots,
   * so a short index of immutable references survives a wrap or restart
   * without cloning full snapshots a second time.
   */
  pin(start: number, end: number) {
    if (!this.count || !Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      throw new RangeError('Cannot pin an empty or invalid recording')
    }
    const first = this.floor(start)
    const last = Math.min(this.floor(end) + 1, this.count - 1)
    const clip = new ReplayBuffer<T>(Math.max(last - first + 1, 2), frame => frame)
    for (let i = first; i <= last; i++) clip.slots[clip.count++] = this.at(i)
    return {
      sample: (time: number) => clip.sample(time),
      // Include the samples bracketing both cuts. Visit actual records
      // once, independent of timestamp scale and playback frame rate.
      visit(from: number, to: number, accept: (frame: T) => void) {
        const first = clip.floor(from)
        const last = Math.min(clip.count - 1, clip.floor(to) + 1)
        for (let i = first; i <= last; ++i) accept(clip.at(i).frame)
      },
    }
  }

  sample(time: number): ReplayFrame<T> | undefined {
    if (!this.count || !Number.isFinite(time)) return
    const lo = this.floor(time)
    const a = this.at(lo)
    const b = this.at(Math.min(this.count - 1, lo + 1))
    const sourceTime = Math.max(a.time, Math.min(time, b.time))
    const mix = a.time === b.time ? 0 : (sourceTime - a.time) / (b.time - a.time)
    return { before: a.frame, after: b.frame, mix, sourceTime }
  }
}

export type ReplayShot = 'approach' | 'contact' | 'follow'

/** A random-access edit list. Cuts share source time, including on a scrub. */
export function planReplay(first: number, impact: number, last: number, speed = 0, extent: 'stroke' | 'point' = 'stroke', holdLanding = false) {
  if (![first, impact, last].every(Number.isFinite) || !(first <= impact && impact <= last && first < last)) {
    throw new RangeError('Impact must be in a nonempty recording')
  }
  const start = Math.max(first, impact - 1.25)
  // Individual strokes are short edits. Point highlights have an exact
  // contiguous end, sometimes more than a second after the last contact.
  const end = extent === 'point' ? last : Math.min(last, impact + 0.95)
  // A fixed time window at high speed requires a large zoom excursion.
  // Budget about 0.46 m of travel either side of impact. Keep the on-air
  // duration stable by changing playback rate, never the source snapshots.
  const halfSpan = Number.isFinite(speed) && speed > 0 ? Math.min(0.175, Math.max(0.025, 0.46 / speed)) : 0.175
  const rate = halfSpan / 0.7
  // Avoid one-frame edits and preserve exact source-clock inversion at all rates.
  const minimum = 0.2
  const threshold = halfSpan + minimum * rate
  const closeIn = impact - start <= threshold ? start : impact - halfSpan
  const closeOut = end - impact <= threshold ? end : impact + halfSpan
  const approach = closeIn === start ? 0 : Math.max(minimum, (closeIn - start) / 0.8)
  const follow = closeOut === end ? 0 : Math.max(minimum, (end - closeOut) / 0.65)
  const approachRate = approach ? (closeIn - start) / approach : 0
  const followRate = follow ? (end - closeOut) / follow : 0
  const cut = approach + (closeOut - closeIn) / rate
  const finish = cut + follow
  const duration = finish + (extent === 'point' && holdLanding ? 0.16 : 0)
  const impactTime = approach + (impact - closeIn) / rate
  return {
    start, end, duration, impactTime, halfSpan, closeIn, closeOut,
    timeAt(source: number) {
      if (!Number.isFinite(source)) throw new RangeError('Invalid source clock')
      if (source <= start) return 0
      if (source >= end) return duration
      if (source < closeIn) return (source - start) / approachRate
      if (source < closeOut) return approach + (source - closeIn) / rate
      return cut + (source - closeOut) / followRate
    },
    at(elapsed: number): { shot: ReplayShot; sourceTime: number; rate: number; done: boolean } {
      if (!Number.isFinite(elapsed)) throw new RangeError('Invalid replay clock')
      const time = Math.max(0, Math.min(duration, elapsed))
      const done = elapsed >= duration
      if (time === impactTime) return { shot: 'contact', rate, sourceTime: impact, done }
      if (time >= finish) return { shot: follow ? 'follow' : 'contact', sourceTime: end, rate: 0, done }
      if (time < approach) return { shot: 'approach', sourceTime: start + time * approachRate, rate: approachRate, done }
      if (time < cut) return { shot: 'contact', sourceTime: closeIn + (time - approach) * rate, rate, done }
      return { shot: 'follow', sourceTime: closeOut + (time - cut) * followRate, rate: followRate, done }
    },
  }
}
