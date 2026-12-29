import type { PerspectiveCamera } from 'three'
import { CourtView } from './view'
import { sideReturns, type SideReturns } from './reflections'
import { HZ, TABLE, type PlayerState, type Snapshot, type StudioEvent, type Vec3 } from '../contracts'
import { Gait } from './gait'
import type { Cue } from './synthesis'

export interface Sound {
  cue: Cue
  tick: number
  gain: number
  rate: number
  pan: number
  hard: boolean
  room?: number
  returns?: SideReturns
  trebleDb?: number
  hardness?: number
  edge?: number
  brush?: number
  feet?: [number, number]
}

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high))

// A near-end pair is the fallback until the first live camera frame.
export function location(p: Vec3, view?: CourtView) {
  const distance = Math.hypot(p.x - (view?.mic.x ?? 0), p.y - 1, p.z - (view?.mic.z ?? 4))
  const fallback = clamp(p.x / (0.85 + 0.24 * distance), -0.86, 0.86)
  return {
    pan: view?.pan(p, fallback) ?? fallback,
    returns: sideReturns(p, distance, view?.mic),
    // The diffuse hall return falls off more slowly than the direct path.
    room: 0.22 + 0.037 * clamp(distance - 2, 0, 6),
    // A mild off-axis shelf keeps the nearest transients most present.
    trebleDb: -0.68 * clamp(distance - 2, 0, 6),
    level: 1 / (1 + 0.103 * Math.max(0, distance - 2)),
  }
}

// The event has the world contact point, while the pose is sampled at
// tick end. Use a broad transition instead of asserting an exact rim hit.
export function edgeWeight(point: Vec3, player?: PlayerState) {
  if (!player?.paddle || !player.rotation) return 0
  const { x, y, z, w } = player.rotation
  const k = 2 / (x * x + y * y + z * z + w * w)
  const dx = point.x - player.paddle.x
  const dy = point.y - player.paddle.y
  const dz = point.z - player.paddle.z
  // Project on the two local blade axes. Equipment radii are in metres.
  const u = dx + k * (dy * (x * y + w * z) + dz * (x * z - w * y) - dx * (y * y + z * z))
  const v = dy + k * (dx * (x * y - w * z) + dz * (y * z + w * x) - dy * (x * x + z * z))
  const r = Math.hypot(u / 0.075, v / 0.079)
  if (!Number.isFinite(r) || Math.hypot(dx, dy, dz) > 0.12) return 0
  const t = clamp((r - 0.6) / 0.4, 0, 1)
  return t * t * (3 - 2 * t)
}

// Rotated local Z. V1 supplies the end-of-tick pose, so this is an
// estimate of the contact normal, especially near the blade rim.
function bladeNormal(player?: PlayerState) {
  const q = player?.rotation
  if (!q) return
  const { x, y, z, w } = q
  const k = 2 / (x * x + y * y + z * z + w * w)
  if (!Number.isFinite(k) || !k) return
  return { x: k * (x * z + w * y), y: k * (y * z - w * x), z: 1 - k * (x * x + y * y) }
}

// A reversal has greater compression than a glancing stroke at the same
// exit speed. Retain some shell excitation even for weak normal impulses.
function bladeLoading(speed: number, before: Vec3, after: Vec3, n: Vec3) {
  const normal = (after.x - before.x) * n.x + (after.y - before.y) * n.y + (after.z - before.z) * n.z
  return Number.isFinite(normal) ? Math.hypot(0.86 * normal, 0.28 * speed) : speed
}

// Retain the original linear response through 70% of nominal load. Ease
// the slope to zero at 130% so hard reversals still have contrast.
function softLimit(load: number) {
  if (load <= 0.7) return Math.max(0, load)
  const t = Math.min(1, (load - 0.7) / 0.6)
  return 0.7 + 0.3 * t * (2 - t)
}

function brushLoad(before: Vec3, after: Vec3, n?: Vec3) {
  const x = after.x - before.x, y = after.y - before.y, z = after.z - before.z
  // |Δω × r| estimates tangential transfer. Twist about the normal adds
  // no speed at the contact point. Use the total change without a pose.
  const change = n ? Math.hypot(y * n.z - z * n.y, z * n.x - x * n.z, x * n.y - y * n.x)
    : Math.hypot(x, y, z)
  return Number.isFinite(change) ? softLimit((change * TABLE.ballRadius - 0.3) / 5) : 0
}

// The solver supplies the ball centre even when its closest point on the
// playing surface is on an end, sideline or corner.
function tableApproach(event: StudioEvent, v: Vec3) {
  const p = event.position
  const x = p.x - clamp(p.x, -TABLE.width / 2, TABLE.width / 2)
  const y = p.y - TABLE.height
  const z = p.z - clamp(p.z, -TABLE.length / 2, TABLE.length / 2)
  const d = Math.hypot(x, y, z)
  if (y < 0 || Math.abs(d - TABLE.ballRadius) > 0.002) return
  const approach = -(v.x * x + v.y * y + v.z * z) / d
  // Gravity alone changes vertical speed by about 0.041 m/s per tick.
  // Allow a little lift as well so a near-tangent skim stays a skim.
  if (approach >= -0.06 && Math.abs(Math.hypot(v.x, v.y, v.z) - event.speed) < 0.5) {
    return { x: x / d, y: y / d, z: z / d, approach }
  }
}

// Use tangential travel plus ω × r at the contact point as in the solver.
// A given impulse does less sliding work when the ball is nearly rolling.
function tableBrush(event: StudioEvent, v: Vec3, before: Vec3, after: Vec3) {
  const n = tableApproach(event, v)
  if (!n) return 0
  const r = TABLE.ballRadius
  const slip = Math.hypot(
    v.x + n.approach * n.x - r * (before.y * n.z - before.z * n.y),
    v.y + n.approach * n.y - r * (before.z * n.x - before.x * n.z),
    v.z + n.approach * n.z - r * (before.x * n.y - before.y * n.x))
  // The texture reaches full weight at 6 m/s of slip. This is a mix
  // setting and leaves the native friction response alone.
  const t = Math.min(1, slip / 6)
  return 0.38 * brushLoad(before, after, n) * t * (2 - t)
}

export function contact(event: StudioEvent, incoming?: Vec3, view?: CourtView): Sound | undefined {
  const { kind, position, tick } = event
  let speed = event.speed
  if (![tick, speed, position.x, position.y, position.z].every(Number.isFinite)) return
  // Keep a little tangential excitation for skims. As with the net, only
  // trust a previous velocity that agrees with the reported incoming speed.
  if (kind === 'table' && incoming) {
    const n = tableApproach(event, incoming)
    if (n) speed = Math.min(speed, Math.hypot(1.52 * Math.max(0, n.approach), 0.18 * speed))
  }
  if (kind === 'net' && incoming) {
    // The event point is the ball centre. Recover the normal of the
    // closest mesh/tape surface, including the rounded effective edge.
    const span = TABLE.width / 2 + TABLE.netHeight
    const dx = position.x - clamp(position.x, -span, span)
    const dy = position.y - clamp(position.y, TABLE.height, TABLE.height + TABLE.netHeight)
    const dz = position.z
    const distance = Math.hypot(dx, dy, dz)
    const incomingSpeed = Math.hypot(incoming.x, incoming.y, incoming.z)
    if (Math.abs(distance - TABLE.ballRadius) < 0.002 && Math.abs(incomingSpeed - speed) < 0.5) {
      const approach = -(dx * incoming.x + dy * incoming.y + dz * incoming.z) / distance
      if (approach > 0) speed = Math.min(speed, Math.hypot(approach, 0.14 * speed))
    }
  }
  const { pan, level, room, returns, trebleDb } = location(position, view)
  const force = Math.sqrt(kind === 'paddle' ? softLimit(speed / 22) : clamp(speed / 22, 0, 1))
  // Gradually load the brighter shell response as compression increases.
  const x = clamp((speed - 2) / 16, 0, 1)
  const hardness = x * x * (3 - 2 * x)
  const base = { tick, pan, room, returns, trebleDb, hardness, hard: speed > 9, rate: 0.89 + force * 0.19 }
  const gain = level * (0.115 + 0.69 * force)
  switch (kind) {
    case 'paddle': return { ...base, cue: 'racket', gain }
    case 'table': {
      // Board compression is typically much lower than a blade reversal.
      // Use a softer knee (half blend at 6.5 m/s) with room for steep hits.
      const board = 1 - 1 / (1 + (speed / 6.5) ** 2)
      return { ...base, cue: 'table', hardness: board, gain: gain * 0.76 }
    }
    case 'floor': return { ...base, cue: 'floor', gain: gain * 0.5 }
    case 'net': {
      // The solver reports the ball centre for both mesh and top tape.
      // Crossfade across the top radius to avoid a binary timbre jump.
      const top = TABLE.height + TABLE.netHeight
      const t = clamp((position.y - top) / TABLE.ballRadius + 0.5, 0, 1)
      const tape = t * t * (3 - 2 * t)
      return { ...base, cue: 'net', hardness: tape, gain: gain * (0.48 + 0.13 * tape) }
    }
    case 'let': return { ...base, cue: 'ui', gain: 0.14, pan: 0, rate: 0.86 }
  }
}

export class Court {
  private readonly view = new CourtView()

  listen(camera: PerspectiveCamera) {
    this.view.follow(camera)
  }

  private lastTick = -1
  private lastHit = -Infinity
  private lastReaction = -Infinity
  private rally = 0
  private incoming = { x: 0, y: 0, z: 0 }
  private previousSpin = { x: 0, y: 0, z: 0 }
  private spinTick = -1
  private velocityTick = -1
  private feet = [new Gait(), new Gait()]

  private advance(tick: number) {
    if (tick < this.lastTick) {
      this.feet = [new Gait(), new Gait()]
      this.lastHit = this.lastReaction = -Infinity
      this.velocityTick = this.spinTick = -1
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
      // The match module publishes the final phase and post-point score
      // before the first event of a point/game/match sequence.
      const match = state.phase === 'match' || e.kind === 'match'
      const game = state.phase === 'game' || e.kind === 'game'
      const [a, b] = state.score ?? [0, 0]
      const pressure = Math.max(a, b) >= 10 ? 1 / (1 + 0.26 * Math.abs(a - b)) : 0
      const ordinary = Math.min(0.43, 0.18 + 0.021 * this.rally + 0.127 * pressure)
      const gain = match ? 0.63 : game ? 0.49 : ordinary
      const rate = match ? 0.85 : game ? 0.92 : 1 - 0.04 * pressure
      this.rally = 0
      this.lastReaction = e.tick
      // The first few spectators behind the winner react ahead of the
      // rest of the room. Use the live angle before the reaction edit.
      const root = state.players?.[e.side]?.position
      const sector = root ? this.view.pan({ x: root.x, y: 1.1, z: root.z }, 0) : 0
      const pan = clamp(0.57 * sector, -0.24, 0.24)
      return { cue: 'applause', tick: e.tick, gain, rate, hard: false, pan }
    }
    // Engine V1 emits serve on release from the open hand. Only the later
    // paddle collision excites the blade, even if the serve is a fault.
    if (e.kind === 'serve') {
      this.rally = 0
      return
    }
    const incoming = this.velocityTick >= 0 && this.velocityTick === e.tick - 1 ? this.incoming : undefined
    const face = e.kind === 'paddle' ? bladeNormal(state.players?.[e.side]) : undefined
    // V1 reports outgoing speed on the blade. A mismatched snapshot may
    // already include a second collision, invalidating both impulse estimates.
    const after = state.ball?.velocity
    const matched = state.tick === e.tick && (e.kind !== 'paddle' || (after &&
      Math.abs(Math.hypot(after.x, after.y, after.z) - e.speed) <= Math.max(0.3, 0.05 * e.speed)))
    const loaded = face && incoming && matched ? { ...e, speed: bladeLoading(e.speed, incoming, after, face) } : e
    const sound = contact(loaded, incoming, this.view)
    // Only the first physical event can trust the previous tick's velocity.
    if (sound && e.kind !== 'let') {
      const spin = state.ball?.spin
      if (matched && incoming && this.spinTick === e.tick - 1 && spin &&
          (e.kind === 'paddle' || e.kind === 'table')) {
        const load = e.kind === 'table' ? tableBrush(e, incoming, this.previousSpin, spin)
          : brushLoad(this.previousSpin, spin, face)
        if (load > 0) sound.brush = load
      }
      this.velocityTick = this.spinTick = -1
    }
    if (sound?.cue === 'racket') {
      if (e.tick - this.lastHit <= 2) return // ignore repeated contacts during one compression
      const edge = edgeWeight(e.position, state.players?.[e.side])
      sound.edge = edge
      sound.rate *= 1 + 0.049 * edge
      sound.gain *= 1 - 0.14 * edge
      this.feet[1 - e.side].split(e.tick)
      this.lastHit = e.tick
      this.rally++
    }
    if (e.kind === 'let') this.rally = 0
    return sound
  }

  // Spectators quiet for service, then begin to stir during long points.
  // This scales only the low spectator wash, never individual reactions.
  audienceLevel(phase: Snapshot['phase']) {
    if (phase !== 'rally') return 1
    const t = clamp((this.rally - 2) / 10, 0, 1)
    return 0.54 + 0.81 * t * t * (3 - 2 * t)
  }

  stroke(tick: number) {
    this.feet[0].stroke(tick)
  }

  step(state: Snapshot, play: (sound: Sound) => void) {
    const tick = state.tick
    this.advance(tick)
    if (state.ball) {
      this.incoming.x = state.ball.velocity.x
      this.incoming.y = state.ball.velocity.y
      this.incoming.z = state.ball.velocity.z
      this.velocityTick = tick
      const spin = state.ball.spin
      if (spin) {
        this.previousSpin.x = spin.x
        this.previousSpin.y = spin.y
        this.previousSpin.z = spin.z
        this.spinTick = tick
      }
    }
    for (let side = 0; side < 2; side++) {
      const p = state.players[side].position
      const landing = this.feet[side].observe(tick, p, state.phase === 'rally')
      if (!landing) continue
      const { speed, loaded, slip } = landing
      const foot = { x: p.x + landing.lateral, y: 0, z: p.z }
      const { level, pan, room, returns, trebleDb } = location(foot, this.view)
      // Keep one logical landing and one scheduling timestamp for a
      // simultaneous plant. Both feet can still occupy different angles.
      const feet: Sound['feet'] = landing.plant ? [
        location({ ...foot, x: p.x - landing.halfWidth }, this.view).pan,
        location({ ...foot, x: p.x + landing.halfWidth }, this.view).pan,
      ] : undefined
      play({ cue: 'shoe', tick, room, returns, trebleDb, feet, rate: landing.plant ? 0.78 : 0.88 + speed * 0.033, pan, hard: loaded,
        hardness: slip, gain: level * Math.min(0.176, speed * (0.03 + 0.013 * slip)) })
    }
  }
}

const MAX_FRAME_TICKS = 16 // host catch-up limit in src/app/loop.ts

// Bound drift between simulation and audio clocks after slow frames or a pause.
export class EventClock {
  private anchor = -Infinity
  private queuedAt = -Infinity
  private queuedTick = -1
  private previousFrame = -1
  private interval = 0
  private predicted = -Infinity

  // Retain headroom for the largest recent presentation interval. When
  // rendering speeds up, bleed off excess latency without an audible jump.
  frame(tick: number, now: number) {
    const step = (tick - this.previousFrame) / HZ
    if (this.previousFrame >= 0 && step > 0 && step <= MAX_FRAME_TICKS / HZ) {
      this.interval = Math.max(step, this.interval * Math.exp(-step / 0.16))
      // Seed the first event from the observed frame cadence. Otherwise
      // whichever frame contains the first hit sets the phase for a rally.
      this.predicted = now - tick / HZ + Math.min(0.045, this.interval + 0.004)
      const excess = this.anchor + tick / HZ - now - this.interval - 0.007
      if (excess > 0) this.anchor -= Math.min(excess, step * 0.04)
    } else if (step < 0 || step > MAX_FRAME_TICKS / HZ) {
      this.interval = 0
      this.predicted = -Infinity
      this.anchor = -Infinity
      this.queuedAt = -Infinity
      this.queuedTick = -1
    }
    this.previousFrame = tick
  }

  at(tick: number, now: number) {
    if (tick === this.queuedTick && this.queuedAt >= now) return this.queuedAt
    const t = tick / HZ
    const pending = tick > this.queuedTick && this.queuedAt > now
    const deadline = now + 0.055
    const normalLead = 0.047
    if (this.anchor + t < now || (!pending && this.anchor + t > deadline)) {
      const lead = this.predicted + t - now
      this.anchor = lead >= 0.002 && lead <= normalLead ? this.predicted : now + 0.007 - t
    }
    // Re-anchoring a late batch can put a new contact ahead of a queued
    // one. Split the last 8 ms between a stale read (128 frames at 32 kHz)
    // and distinct starts for up to 16 ticks in a single host frame.
    const slot = 0.004 / MAX_FRAME_TICKS
    const limit = now + normalLead + clamp(tick - this.previousFrame, 0, MAX_FRAME_TICKS) * slot
    let start = Math.min(t + this.anchor, limit)
    if (pending) {
      const gap = clamp(deadline - this.queuedAt, 0, slot)
      start = Math.max(start, this.queuedAt + gap)
    }
    this.queuedTick = tick
    this.queuedAt = start
    return start
  }
}
