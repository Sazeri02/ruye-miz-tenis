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

  /**
   * Pin just the frames bracketing a clip. Recording replaces whole slots,
   * so a short index of immutable references survives a wrap or restart
   * without cloning full snapshots a second time.
   */
  pin(start: number, end: number): Pick<ReplayBuffer<T>, 'sample'> {
    if (!this.count || !Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      throw new RangeError('Cannot pin an empty or invalid recording')
    }
    const first = this.floor(start)
    const last = Math.min(this.floor(end) + 1, this.count - 1)
    const clip = new ReplayBuffer<T>(Math.max(last - first + 1, 2), frame => frame)
    for (let i = first; i <= last; i++) clip.slots[clip.count++] = this.at(i)
    return { sample: time => clip.sample(time) }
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
export function planReplay(first: number, impact: number, last: number) {
  if (![first, impact, last].every(Number.isFinite) || !(first <= impact && impact <= last && first < last)) {
    throw new RangeError('Impact must be in a nonempty recording')
  }
  const start = Math.max(first, impact - 1.25)
  const end = Math.min(last, impact + 0.95)
  const closeIn = Math.max(start, impact - 0.16)
  const closeOut = Math.min(end, impact + 0.19)
  const approach = (closeIn - start) / 0.8
  const cut = approach + (closeOut - closeIn) / 0.25
  const duration = cut + (end - closeOut) / 0.65
  const impactTime = approach + (impact - closeIn) / 0.25
  return {
    start, end, duration, impactTime,
    at(elapsed: number): { shot: ReplayShot; sourceTime: number; done: boolean } {
      if (!Number.isFinite(elapsed)) throw new RangeError('Invalid replay clock')
      const time = Math.max(0, Math.min(duration, elapsed))
      const done = elapsed >= duration
      if (time < approach) return { shot: 'approach', sourceTime: start + time * 0.8, done }
      if (time < cut || closeOut === end) {
        return { shot: 'contact', sourceTime: done ? end : closeIn + (time - approach) * 0.25, done }
      }
      return { shot: 'follow', sourceTime: done ? end : closeOut + (time - cut) * 0.65, done }
    },
  }
}
