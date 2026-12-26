import { HZ, type Snapshot, type StudioEvent, type Vec3 } from '../contracts'
import type { Cue } from './synthesis'

export interface Sound {
  cue: Cue
  tick: number
  gain: number
  rate: number
  pan: number
  hard: boolean
  room?: number
}

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high))

// A near-end pair of courtside microphones, independent of camera cuts.
// This keeps hard pans off centre court and distant hits audible in mono.
export function location(p: Vec3) {
  const distance = Math.hypot(p.x, p.y - 1, p.z - 4)
  return {
    pan: clamp(p.x / (0.85 + 0.24 * distance), -0.86, 0.86),
    // The diffuse hall return falls off more slowly than the direct path.
    room: 0.22 + 0.037 * clamp(distance - 2, 0, 6),
    level: 1 / (1 + 0.103 * Math.max(0, distance - 2)),
  }
}

export function contact(event: StudioEvent): Sound | undefined {
  const { kind, position, tick, speed } = event
  if (![tick, speed, position.x, position.y, position.z].every(Number.isFinite)) return
  const { pan, level, room } = location(position)
  const force = Math.sqrt(clamp(speed / 22, 0, 1))
  const base = { tick, pan, room, hard: speed > 9, rate: 0.89 + force * 0.19 }
  const gain = level * (0.115 + 0.69 * force)
  switch (kind) {
    case 'paddle': return { ...base, cue: 'racket', gain }
    case 'table': return { ...base, cue: 'table', gain: gain * 0.76 }
    case 'floor': return { ...base, cue: 'floor', gain: gain * 0.5 }
    case 'net': return { ...base, cue: 'net', gain: gain * 0.48 }
    case 'let': return { ...base, cue: 'ui', gain: 0.14, pan: 0, rate: 0.86 }
  }
}

type Foot = { x: number; z: number; tick: number; travel: number; last: number }

export class Court {
  private lastTick = -1
  private lastHit = -Infinity
  private lastReaction = -Infinity
  private rally = 0
  private feet: (Foot | undefined)[] = []

  private advance(tick: number) {
    if (tick < this.lastTick) {
      this.feet = []
      this.lastHit = this.lastReaction = -Infinity
      this.rally = 0
    }
    this.lastTick = tick
  }

  event(e: StudioEvent, state: Snapshot): Sound | undefined {
    if (!Number.isSafeInteger(e.tick)) return
    this.advance(e.tick)
    if (e.kind === 'point' || e.kind === 'game' || e.kind === 'match') {
      // Compound scoring events describe one audience reaction.
      if (e.tick - this.lastReaction < HZ * 0.75) return
      const big = state.phase === 'match' || state.phase === 'game' || e.kind !== 'point'
      const gain = big ? 0.53 : Math.min(0.39, 0.18 + 0.021 * this.rally)
      this.rally = 0
      this.lastReaction = e.tick
      return { cue: 'applause', tick: e.tick, gain, rate: big ? 0.88 : 1, hard: false, pan: 0 }
    }
    // Engine V1 emits serve on release from the open hand. Only the later
    // paddle collision excites the blade, even if the serve is a fault.
    if (e.kind === 'serve') {
      this.rally = 0
      return
    }
    const sound = contact(e)
    if (sound?.cue === 'racket') {
      if (e.tick - this.lastHit <= 2) return // ignore repeated contacts during one compression
      this.lastHit = e.tick
      this.rally++
    }
    if (e.kind === 'let') this.rally = 0
    return sound
  }

  step(state: Snapshot, play: (sound: Sound) => void) {
    const tick = state.tick
    this.advance(tick)
    for (let side = 0; side < 2; side++) {
      const p = state.players[side].position
      const foot = this.feet[side]
      if (!foot || state.phase !== 'rally' || tick - foot.tick > HZ * 0.15) {
        this.feet[side] = { x: p.x, z: p.z, tick, travel: 0, last: -Infinity }
        continue
      }
      if (tick <= foot.tick) continue
      const distance = Math.hypot(p.x - foot.x, p.z - foot.z)
      const speed = distance * HZ / (tick - foot.tick)
      foot.x = p.x
      foot.z = p.z
      foot.tick = tick
      if (speed < 1.25 || speed > 10) {
        foot.travel = 0
        continue
      }
      foot.travel += distance
      if (foot.travel < 0.49 || tick - foot.last < HZ * 0.21) continue
      foot.travel = 0
      foot.last = tick
      const { level, pan, room } = location(p)
      play({ cue: 'shoe', tick, room, rate: 0.86 + speed * 0.044, pan, hard: false,
        gain: level * Math.min(0.176, speed * 0.038) })
    }
  }
}

// Bound drift between simulation and audio clocks after slow frames or a pause.
export class EventClock {
  private anchor = -Infinity
  private previousFrame = -1
  private interval = 0

  // Retain headroom for the largest recent presentation interval. When
  // rendering speeds up, bleed off excess latency without an audible jump.
  frame(tick: number, now: number) {
    const step = (tick - this.previousFrame) / HZ
    if (this.previousFrame >= 0 && step > 0 && step <= 16 / HZ) {
      this.interval = Math.max(step, this.interval * Math.exp(-step / 0.16))
      const excess = this.anchor + tick / HZ - now - this.interval - 0.007
      if (excess > 0) this.anchor -= Math.min(excess, step * 0.04)
    } else if (step < 0 || step > 16 / HZ) {
      this.interval = 0
      this.anchor = -Infinity
    }
    this.previousFrame = tick
  }

  at(tick: number, now: number) {
    const t = tick / HZ
    if (this.anchor + t < now || this.anchor + t > now + 0.055) this.anchor = now + 0.007 - t
    return t + this.anchor
  }
}
