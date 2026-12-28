import { PerspectiveCamera, Vector3, MathUtils } from 'three'
import { TABLE } from '../contracts'
import { shoeLimit, type ScoreRect } from './score'
import type { ReplayShot } from './replay'

export type Anchor = Readonly<{ x: number; y: number; z: number }>
export type End = 1 | -1
interface InsertPose {
  ball: Anchor
  relativeTime: number
}
interface Coverage {
  ranges: readonly { min: Anchor; max: Anchor }[]
  apex: Anchor
}
interface ReplayCue extends InsertPose {
  shot: ReplayShot
  score?: ScoreRect
  finish?: Anchor
  halfSpan?: number
  athletes?: readonly { position: Anchor }[]
  coverage?: Coverage
  impact: Anchor
  insert?: readonly InsertPose[]
}
export type CameraCue =
  | { shot: 'wide' | 'sideline'; titleBottom?: number; score?: ScoreRect; subjects?: readonly { position: Anchor }[]; ball?: Anchor; dt?: number }
  | { shot: 'player'; score?: ScoreRect; titleBottom?: number; player: Anchor; opponent?: Anchor; ball?: Anchor; dt?: number }
  | { shot: 'reaction'; player: Anchor; elapsed: number; head?: Anchor; titleBottom?: number; score?: ScoreRect }
  | ReplayCue

export interface Insets {
  /** Fractions of the viewport reserved for a score strip or other overlays. */
  top: number
  bottom: number
  left: number
  right: number
}

// A strictly broadside view projects both posts onto the same column.
// Keep the slight offset constant through live exchanges.
const yaw = MathUtils.degToRad(-2.25)
const along = Math.cos(yaw)
const across = Math.sin(yaw)
const sidelineThrow = 9.5
const sidelinePull = 6.25
const reachPitch = 3.8
const floorPitch = 2.3
const masterTangent = Math.tan(MathUtils.degToRad(27.068 / 2))

// Keep the measured 16:9 composition. The other formats are authored:
// a minimum horizontal half-angle of 16.6° reserves the service lane,
// and a 7% longer lens keeps the 1.65 m marker under 30% on ultrawide.
function liveTangent(aspect: number) {
  const longer = 1 + 0.07 * MathUtils.smoothstep(aspect, 16 / 9, 21 / 9)
  return Math.max(masterTangent / longer, 0.298 / aspect)
}

// Subject protection can open the lens immediately. Close at no more
// than 24 vertical degrees per second, including the first point frame.
function releaseLens(target: number, previous: number, dt: number) {
  if (target >= previous) return target
  const released = target + (previous - target) * Math.exp(-dt / 0.65)
  const floor = Math.max(0, Math.atan(previous) - MathUtils.degToRad(12 * dt))
  return Math.max(released, Math.tan(floor))
}

// The app can hand one camera to separate live and replay directors.
const shifted = new WeakSet<PerspectiveCamera>()

const margins: Insets = { top: 0.08, bottom: 0.06, left: 0.05, right: 0.05 }

function box(x: number, low: number, high: number, z: number) {
  const corners = []
  for (const i of [-x, x]) for (const j of [low, high]) for (const k of [-z, z]) {
    corners.push(new Vector3(i, j, k))
  }
  return corners
}

// Feet and far headroom drive the vertical bounds. Allow more height
// for the lob than for the players near the ends.
const court = [...box(1.8, 0, 2.05, 2.65), ...box(1.15, 0.76, 2.55, 1.37)]
const contactZone = box(0.14, -0.14, 0.14, 0.14)
const body = box(0.46, 0, 2, 0.22)
const strikeZone = box(0.56, 0.86, 1.9, 0.2)
const sideline = box(1.04, 0, 2.26, 3.07)
// With live player bounds, reserve the service area on each side.
// Fitting an empty 3.07 m retreat on both ends shrinks tablet play.
const serviceBounds = box(0.95, 0.76, 1.9, 1.95)
const compact = box(1.08, 0, 2.02, 2.27)
// A broad service lane keeps both sidelines and the incoming toss in
// view. The players' moving bounds are fitted independently below.
const lane = box(0.95, 0.76, 1.66, 1.6)
const table = box(0.92, 0.76, 1.55, 1.37)

/** Reuses one unparented camera. No timers, input handlers or simulation writes. */
export class BroadcastRig {
  private readonly target = new Vector3()
  private readonly scratch = new Vector3()

  private shoulder = new Vector3()
  private following = false
  private crop = false
  private lateral = false
  private left = 0
  private right = 0
  private up = 0
  private down = 0
  private extraTilt = 0
  private focusZ = 0
  private exitZ = 0
  private retreat = 0
  private depthLead = 0
  private previousShot?: CameraCue['shot']
  private previousAspect = 0
  private previousRise = 0
  private previousShift = 0
  private previousTangent = 0

  private fit(point: Vector3, safe: Insets) {
    const { x, y, z } = point.applyMatrix4(this.camera.matrixWorldInverse)
    if (this.lateral) {
      this.left = Math.max(this.left, x / z)
      this.right = Math.max(this.right, x / -z)
    }
    const width = 1 - 2 * MathUtils.clamp(x < 0 ? safe.left : safe.right, 0, 0.4)
    if (this.crop) {
      this.up = Math.max(this.up, y / -z)
      this.down = Math.max(this.down, y / z)
      return this.lateral ? 0 : Math.abs(x) / (-z * this.camera.aspect * width)
    }
    const height = 1 - 2 * MathUtils.clamp(y < 0 ? safe.bottom : safe.top, 0, 0.4)
    return Math.max(Math.abs(x) / (-z * this.camera.aspect * width), Math.abs(y) / (-z * height))
  }

  // Track the ends independently of the score-driven pitch limits below.
  private sidelineLens(cue: Extract<CameraCue, { shot: 'wide' | 'sideline' }>,
                       base: number, reach: number, dt?: number) {
    const side = this.end
    // Pan toward the space opened by a retreat.
    // A dead zone holds the table still through ordinary exchanges.
    let offset = 0
    let distance = 0
    let split = 0
    for (const subject of cue.subjects ?? []) {
      const { x, z } = subject.position
      split = Math.max(split, MathUtils.smoothstep(side * x, 1.1, 3.1))
      // A diagonal recovery toward the lens fills the picture sooner
      // than a retreat straight back from the end line.
      const apparent = Math.abs(z) * sidelineThrow / Math.max(1, sidelineThrow - side * x)
      const depth = MathUtils.smoothstep(Math.abs(z), 2.18, 3.65)
      distance = Math.max(distance, depth)
      const extra = Math.max(0, apparent - 3.35)
      offset += Math.sign(z) * (depth * 0.33 + Math.min(1.6, extra * 0.5))
    }
    // The side boundary arrives sooner on tablets. Start following
    // a deep lob before the exact frame fit has to pull the lens out.
    // A retreat in the same direction already supplies this pan.
    if (cue.ball) {
      const z = cue.ball.z
      const start = Math.max(1.78, sidelineThrow * this.camera.aspect * base - 1.04)
      this.exitZ = Math.sign(z) * MathUtils.clamp((Math.abs(z) - start) * 0.53, 0, 1.35)
    } else {
      // Preserve the line of travel through the point hold.
      this.exitZ = dt !== undefined ? this.exitZ * Math.exp(-dt / 0.32) : 0
    }
    if (this.exitZ * offset < 0) offset += this.exitZ
    else if (Math.abs(this.exitZ) > Math.abs(offset)) offset = this.exitZ
    const take = dt !== undefined ? -Math.expm1(-dt / 0.23) : 1
    this.focusZ += (offset - this.focusZ) * take
    this.retreat += (distance - this.retreat) * take
    // Let the lens absorb part of a split step before tilting down.
    return MathUtils.radToDeg(2 * Math.atan(base)) + this.retreat * 1.35 +
      Math.max(reach * sidelinePull, split * 5.5)
  }

  private insertField(cue: ReplayCue, { ball, relativeTime }: InsertPose,
    portrait: number, safe: Insets) {
    const { x, y, z } = cue.impact
    const camera = this.camera
    const eye = camera.position
    const aim = this.target
    const side = this.end
    // Keep a tight, steady composition over the strike itself, then
    // follow the ball away with a two-subject frame on either side.
    const blend = 0.33 * MathUtils.smoothstep(Math.abs(relativeTime) / (cue.halfSpan ?? 0.175), 0.06, 0.8)
    aim.set(x, y, z).lerp(ball, blend)
    let halfHeight = 0.285
    if (cue.score) {
      aim.y -= portrait * 0.105
      // Leave a little optical headroom in the lower-score edit.
      // Moving the aim higher loses the bottom of the blade instead.
      if (cue.score.top > 0.5) halfHeight += 0.045
      // A rising exit toward a compact upper-left score needs
      // horizontal space beside it. Lead the exit from the impact
      // anchor, leaving head-on and descending contacts unchanged.
      if (cue.score.bottom < 0.5 && camera.aspect > 1) {
        const corner = MathUtils.smoothstep(cue.score.right, 0.23, 0.44) *
          MathUtils.smoothstep(camera.aspect, 1, 1.4)
        const toward = MathUtils.smoothstep(side * (ball.z - z), 0, 0.13)
        const lead = corner * toward * MathUtils.smoothstep(ball.y - y, 0, 0.27)
        halfHeight += 0.02 * corner
        aim.z += side * 0.208 * lead
        aim.y += 0.026 * lead
      }
    }
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    let tangent = halfHeight / (eye.distanceTo(aim) * Math.min(camera.aspect, 1))
    // Keep the blade's 140 mm envelope, but allow only 45 mm around
    // the 20 mm radius ball as the two subjects separate.
    for (const corner of contactZone) {
      tangent = Math.max(tangent, this.fit(this.scratch.copy(corner).add(cue.impact), safe),
        this.fit(this.scratch.copy(corner).multiplyScalar(0.045 / 0.14).add(ball), safe))
    }
    return tangent
  }

  constructor(readonly end: End = 1, readonly camera = new PerspectiveCamera(30, 16 / 9, 0.05, 120)) {}

  frame(cue: CameraCue, aspect: number, safe: Insets = margins): PerspectiveCamera {
    const camera = this.camera
    if (aspect > 0 && Number.isFinite(aspect)) camera.aspect = aspect
    this.up = this.down = 0
    const score = cue.shot === 'wide' || cue.shot === 'player' || cue.shot === 'approach' || cue.shot === 'follow'
      ? cue.score : undefined
    this.crop = !!score
    this.left = this.right = 0
    // A pinned replay already knows the extreme landing. Shift once on
    // the cut instead of spending equal width on the empty opposite side.
    const pinnedFollow = cue.shot === 'follow' && !!cue.coverage && !!cue.finish
    this.lateral = this.crop && camera.aspect < 1.15 &&
      (pinnedFollow || cue.shot === 'player' || (cue.shot === 'wide' && !!cue.subjects))
    const portrait = 1 - MathUtils.smoothstep(camera.aspect, 0.5, 1.05)
    const insert = 1 - MathUtils.smoothstep(camera.aspect, 0.9, 1.5)
    const expansion = MathUtils.smoothstep(camera.aspect, 0.60, 1.15)
    const left = MathUtils.clamp(safe.left, 0, 0.4)
    const right = MathUtils.clamp(safe.right, 0, 0.4)
    const title = cue.shot === 'wide' || cue.shot === 'player' ? cue.titleBottom ?? 0 : 0
    // Hold room for the result title above the receiver on phones. Its
    // first visible frame must not move the court abruptly after landing.
    const header = score && score.bottom < 0.5 ? score.bottom : 0
    // Prepare for a point on either exit path. A lateral return
    // can hit the floor before it crosses the baseline.
    const approaching = cue.shot === 'wide' && cue.ball
      ? Math.max(MathUtils.smoothstep(this.end * cue.ball.z, 2.6, 3.85),
        MathUtils.smoothstep(Math.abs(cue.ball.x), 1.05, 1.95)) : 0
    // Short misses can reach the floor without crossing either threshold.
    // Only below the playing surface, lead the result graphic using the
    // measured board height (one title row plus gap is about 82% of it).
    // The actual graphic takes precedence once the score is published.
    const descent = (cue.shot === 'wide' || cue.shot === 'player' || cue.shot === 'sideline') && cue.ball
      ? 1 - MathUtils.smoothstep(cue.ball.y, 0.08, 0.76) : 0
    const reserve = this.lateral && header && score ? Math.max(
      0.082 * (1 - expansion) * (cue.shot === 'player' ? 1 : approaching),
      0.82 * (header - score.top) * descent,
    ) : 0
    const top = MathUtils.clamp(Math.max(title, header + reserve) + 0.018,
      MathUtils.clamp(safe.top, 0, 0.4), 0.4)
    const bottom = MathUtils.clamp(score && score.top > 0.5 ? 1 - score.top + 0.018 : 0, MathUtils.clamp(safe.bottom, 0, 0.4), 0.4)
    const eye = camera.position
    const aim = this.target
    const side = this.end
    let fov: number
    let bounds: readonly Vector3[] | undefined
    if (cue.shot !== this.previousShot) this.previousAspect = 0
    this.previousShot = cue.shot
    if (cue.shot !== 'player') this.following = false
    // Lead a deep return toward the camera before it runs under the
    // near player. Ease the retreat back after the point without a cut.
    if (cue.shot === 'player' || cue.shot === 'wide') {
      const lead = this.lateral && cue.ball ? portrait * MathUtils.smoothstep(side * cue.ball.z, 1.82, 4.48) : 0
      this.depthLead = this.previousAspect === camera.aspect && cue.dt !== undefined && cue.dt >= 0
        ? Math.max(lead, this.depthLead * Math.exp(-cue.dt / 0.72)) : lead
    }
    if (cue.shot !== 'sideline' || camera.aspect !== this.previousAspect) this.extraTilt = 0
    switch (cue.shot) {
      case 'sideline': {
        // The projected near edge covers 31.5% of 16:9. Keep the camera on
        // the same side of the action axis as the replay cameras.
        // A shorter throw at the same apparent table width clears the
        // near 0.76 m barrier for wide, low returns. Keep a fixed mount.
        eye.set(sidelineThrow * side * along, 6, sidelineThrow * side * across)
        const tracked = !!cue.subjects?.length
        const base = tracked ? liveTangent(camera.aspect) : masterTangent
        const dt = this.previousAspect === camera.aspect && cue.dt !== undefined && cue.dt >= 0
          ? cue.dt : undefined
        const reach = cue.ball ? MathUtils.smoothstep(side * cue.ball.x, 1.55, 3.32) : 0
        fov = this.sidelineLens(cue, base, reach, dt)
        const normal = Math.atan2(eye.y - 1.308, sidelineThrow)
        // Resolve score clearance along the actual panned axis so that
        // a deep retreat does not tilt the court past the far player.
        const arm = Math.hypot(eye.x, eye.z - this.focusZ)
        const axisX = eye.x / arm
        const axisZ = (eye.z - this.focusZ) / arm
        // The previous wider lens is still releasing at the decision.
        // Use the field available this frame when reserving HUD space.
        const planned = Math.tan(MathUtils.degToRad(fov / 2))
        const tangent = dt === undefined ? planned : releaseLens(planned, this.previousTangent, dt)
        // The shot can keep dropping for another 0.68 m after the
        // main lens move. Lead the remaining descent with pitch alone.
        const low = cue.ball ? MathUtils.smoothstep(side * cue.ball.x, 2.55, 4.12) *
          (1 - MathUtils.smoothstep(cue.ball.y, 0.62, 1.62)) : 0
        const desiredTilt = MathUtils.degToRad(reachPitch * reach + floorPitch * low)
        let tilt = desiredTilt
        let maxTilt = Infinity
        if (cue.subjects) {
          // The scoreboard sits below the left end. Protect the shoe closest
          // to the camera, even for a wide split step toward the sideline.
          for (const { position } of cue.subjects) {
            if (side * position.z < 0) continue
            const depth = arm - position.x * axisX - (position.z - this.focusZ) * axisZ
            const radius = 0.46 * Math.abs(axisX) + 0.22 * Math.abs(axisZ)
            const foot = Math.atan2(eye.y - position.y, depth - radius)
            // Estimate the leftmost shoe at the normal pitch. The margin
            // starts blending before it reaches the edge of the score.
            const viewZ = (depth - radius) * Math.cos(normal) + (eye.y - position.y) * Math.sin(normal)
            const viewX = position.x * axisZ - (position.z - this.focusZ) * axisX -
              0.46 * Math.abs(axisZ) - 0.22 * Math.abs(axisX)
            const left = 0.5 + viewX / (2 * viewZ * camera.aspect * tangent)
            const reserve = Math.atan((2 * shoeLimit(cue.score, left) - 1) * tangent)
            tilt = Math.max(tilt, foot - reserve - normal)
            if (cue.score && cue.score.bottom < 0.5) {
              // A top-mounted board can hide the face on a retreat toward
              // the far sideline. Bound the pitch with the far crown.
              const crown = Math.atan2(eye.y - position.y - 1.9, depth + radius)
              const top = Math.min(0.44, cue.score.bottom + 0.012)
              const room = Math.atan((1 - 2 * top) * tangent)
              maxTilt = Math.min(maxTilt, crown + room - normal)
              tilt = Math.min(tilt, maxTilt)
            }
          }
        }
        // Lead an exit toward the score before it crosses the panel's
        // right edge. A lower score can conceal the last few centimetres
        // of an otherwise routine missed return.
        if (cue.ball && cue.score) {
          const { x, y, z } = cue.ball
          const distance = arm - x * axisX - (z - this.focusZ) * axisZ
          const depth = distance * Math.cos(normal) + (eye.y - y) * Math.sin(normal)
          const screenX = 0.5 + (x * axisZ - (z - this.focusZ) * axisX) / (2 * depth * camera.aspect * tangent)
          if (cue.score.bottom < 0.5) {
            const weight = 1 - MathUtils.smoothstep(screenX - cue.score.right, 0.04, 0.19)
            const top = Math.min(0.44, cue.score.bottom + 0.031)
            const limit = Math.atan2(eye.y - y - TABLE.ballRadius, distance) + Math.atan((1 - 2 * top) * tangent) - normal
            const previous = Math.max(tilt, this.extraTilt)
            if (weight && limit < previous) maxTilt = Math.min(maxTilt, MathUtils.lerp(previous, limit, weight))
            if (limit < tilt) tilt = MathUtils.lerp(tilt, limit, weight)
          } else if (cue.score.top > 0.5) {
            const weight = 1 - MathUtils.smoothstep(screenX - cue.score.right, 0.02, 0.10)
            // Open toward the floor while descending, then protect the
            // lower rim exactly. Do not follow table bounces or the toss.
            const bottom = Math.max(0.56, cue.score.top - 0.018)
            const room = Math.atan((2 * bottom - 1) * tangent)
            const floor = Math.atan2(eye.y, distance) - normal - room
            const lead = 1 - MathUtils.smoothstep(y, 0.16, TABLE.height)
            const rim = Math.atan2(eye.y - y + TABLE.ballRadius, distance) - normal - room
            tilt = MathUtils.lerp(tilt, Math.max(tilt, floor * lead, rim), weight)
          }
        }
        // A residual downward tilt must not move a retreating athlete
        // or an incoming lob back under the upper score.
        if (dt !== undefined && Math.abs(this.extraTilt) > Math.abs(tilt) && tilt * this.extraTilt >= 0) {
          const released = tilt + (this.extraTilt - tilt) * Math.exp(-dt / 0.36)
          tilt = Math.min(released, maxTilt)
        }
        this.extraTilt = tilt
        aim.set(0, eye.y - arm * Math.tan(normal + tilt), this.focusZ)
        // A high score can block the last part of the tilt. Budget for
        // that constraint over the whole approach, before the pitch stops.
        if (cue.ball && cue.score && cue.score.bottom < 0.5) {
          const travel = MathUtils.smoothstep(side * cue.ball.x, 1.55, 4)
          const blocked = Math.max(0, reachPitch + floorPitch - MathUtils.radToDeg(Math.max(0, maxTilt)))
          fov += Math.max(0, travel * (sidelinePull + blocked * 2.4) - reach * sidelinePull)
        }
        bounds = tracked ? serviceBounds : sideline
        break
      }
      case 'wide':
        // With live poses we can stay closer and see the toss above the
        // near shoulder. Keep a long safety master for untracked coverage.
        if (cue.subjects) {
          // Reduce lateral offset as the display narrows. Otherwise the
          // diagonal depth of the court consumes most of a phone's width.
          const offset = MathUtils.lerp(1.08, 1.75, MathUtils.smoothstep(camera.aspect, 0.48, 1))
          eye.set(-offset * side, MathUtils.lerp(7.14, 6.45, expansion),
            MathUtils.lerp(6.81, 6.18, expansion) * side)
        }
        else eye.set(1.05 * side, 6.35, 9.4 * side)
        aim.set(0, 0.77, 0.15 * side)
        fov = 24
        bounds = cue.subjects ? (this.lateral ? lane : compact) : court
        break
      case 'player': {
        // Mount above the serving hand with a soft horizon. The player’s
        // retreat moves the camera back before their head can pass the lens.
        const delta = cue.dt ?? -1
        const blend = !this.following || delta < 0 ? 1 : -Math.expm1(-delta / 0.12)
        this.following = true
        this.shoulder.lerp(cue.player, blend)
        const x = MathUtils.clamp(this.shoulder.x, -2.6, 2.6)
        const depth = Math.max(1.8, side * this.shoulder.z, side * cue.player.z - 0.3)
        const narrow = 1 - MathUtils.smoothstep(camera.aspect, 0.5, 1.4)
        eye.set(x * 0.92 - (0.29 + 0.21 * narrow) * side, 3.76 + 0.85 * narrow,
          (depth + 1.73 + 0.65 * narrow + 1.15 * this.depthLead) * side)
        aim.set(x * (0.31 + 0.23 * narrow), 0.97, (0.44 + 0.48 * narrow) * side)
        fov = 36
        bounds = table
        break
      }
      case 'reaction': {
        const push = MathUtils.smoothstep(cue.elapsed, 0, 2.5)
        const facing = cue.player.z < 0 ? 1 : -1
        if (cue.head) {
          // Leave the returning blade and wrist in the waist-up shot. Turn
          // toward the end line on a phone, staying on the same side of the
          // playing axis so the winner retains inward looking room.
          const narrow = 1 - MathUtils.smoothstep(camera.aspect, 0.5, 1)
          const open = facing === side ? narrow : 0
          const lowerTitle = camera.aspect > 1 && cue.score && cue.score.bottom < 0.5
          eye.set(cue.player.x + side * (3.65 - 2.7 * open - 0.25 * push), 1.54,
            cue.player.z + facing * (4.3 + 1.25 * open))
          aim.set(cue.head.x - side * 0.126 * open, cue.head.y - (lowerTitle ? 0.335 : 0.216),
            cue.head.z + facing * 0.33 * Math.min(camera.aspect, 1) * (1 - open))
          const halfHeight = (lowerTitle ? 0.71 : 0.675) + 0.04 * open - 0.045 * push
          fov = MathUtils.radToDeg(2 * Math.atan(halfHeight / eye.distanceTo(aim)))
          break
        }
        const lead = 0.19 * Math.min(camera.aspect, 1)
        eye.set(side * (4.7 - push * 0.34), 1.55, facing * 0.88)
        aim.set(cue.player.x, cue.player.y + 1.435, cue.player.z + facing * lead)
        // Tighten the crop independently of subject distance. The earlier
        // distance correction cancelled the optical effect of dollying in.
        const halfHeight = 0.62 - 0.055 * push
        fov = MathUtils.radToDeg(2 * Math.atan(halfHeight / eye.distanceTo(aim)))
        break
      }
      case 'approach': {
        // Look down the long dimension of a phone. A sideline lens
        // spends most of this frame on the ceiling and a near barrier.
        // Look toward the server for the portrait opening. Interpolate
        // around the table to avoid flipping ends on a narrow resize.
        // Lift the sightline over the shoulder through the first exchange.
        const angle = MathUtils.lerp(Math.atan2(3.9, 5.65), Math.atan2(-6.25, 2.5), portrait)
        const radius = MathUtils.lerp(Math.hypot(5.65, 3.9), Math.hypot(2.5, 6.25), portrait)
        eye.set(side * radius * Math.cos(angle), 2.88 + 3.92 * portrait, side * radius * Math.sin(angle))
        aim.set(0, 0.9, 0)
        fov = 28
        bounds = table
        break
      }
      case 'contact': {
        const { z } = cue.impact
        // A steeper insert puts the court under the blade in portrait.
        // Leave the header clear of the contact and the striking hand.
        eye.set((4.4 - 0.9 * insert) * side, 1.63 + 2.8 * insert, -z * (0.24 + 1.35 * insert))
        // Choose the lens from both sides of the pinned contact before
        // showing the insert. The actual sample still protects a curved
        // return between them. Evaluate it last to leave the pan in place.
        let field = 0
        if (cue.insert) for (const pose of cue.insert) {
          field = Math.max(field, this.insertField(cue, pose, portrait, safe))
        }
        field = Math.max(field, this.insertField(cue, cue, portrait, safe))
        fov = MathUtils.radToDeg(2 * Math.atan(field))
        break
      }
      case 'follow': {
        eye.set(side * 5.65, 1.68, side * 1.16)
        // If the ray to the low edge of the returning ball hits the near
        // board, cut to an inside corner looking down the return instead.
        // Decide once from the pinned finish to keep scrubbing reversible.
        const finish = cue.finish
        if (finish && side * finish.x > 0) {
          const depth = 5.65 - side * finish.x
          const heightAtBoard = eye.y + (finish.y - 0.02 - eye.y) * 1.45 / Math.max(depth, 0.01)
          if (heightAtBoard < 0.86) {
            const behind = -Math.sign(finish.z) || Math.sign(cue.impact.z) || side
            eye.set(side * 3.65, 2.18, behind * 4.75)
          }
        }
        // The pinned clip knows the endpoint. Set the lens before the cut
        // rather than pulling out abruptly as the return reaches the floor.
        aim.set(0, 0.91, cue.finish
          ? Math.sign(cue.finish.z) * MathUtils.clamp((Math.abs(cue.finish.z) - 1.8) * 0.43, 0, 1.1)
          : MathUtils.clamp(cue.ball.z, -2, 2) * 0.075)
        if (portrait && finish) {
          // The portrait follow has to fit the landing as well as the
          // two ends. Look down the return and leave space on its side.
          // For a deep finish just behind a player, the opposite end
          // looks straight through that player. Look back up the court
          // from a higher camera behind the landing instead.
          const deep = Math.abs(finish.z) > 3.7 && Math.abs(finish.x) < 1.35
          const direction = Math.sign(finish.z) || -Math.sign(cue.impact.z) || -side
          // Clear the striker when the follow opens just after a low return.
          const shoulder = deep ? 0 : 1 - MathUtils.smoothstep(Math.abs(finish.x), 1.3, 2)
          const endAngle = deep ? Math.atan2(6.8 * direction, 1.45) : Math.atan2(-6.95 * direction, 0.65 + 1.80 * shoulder)
          const angle = MathUtils.lerp(Math.atan2(eye.z, side * eye.x), endAngle, portrait)
          const radius = MathUtils.lerp(Math.hypot(eye.x, eye.z), Math.hypot(6.95, 0.65), portrait)
          eye.set(side * radius * Math.cos(angle), MathUtils.lerp(eye.y, deep ? 6.25 : 3.85 + 1.45 * shoulder, portrait), radius * Math.sin(angle))
          aim.x = MathUtils.clamp(finish.x * 0.3, -1.25, 1.25) * portrait
        }
        fov = 27
        bounds = table
        break
      }
    }
    if (cue.shot !== 'contact') {
      camera.lookAt(aim)
      camera.updateMatrixWorld()
    }
    // Keep focus on the face when framing deliberately leads the winner.
    camera.focus = cue.shot === 'reaction' && cue.head
      ? -this.scratch.copy(cue.head).applyMatrix4(camera.matrixWorldInverse).z : eye.distanceTo(aim)
    camera.userData.broadcastShot = cue.shot
    let tangent = Math.tan(MathUtils.degToRad(fov / 2))
    if (bounds) {
      for (let i = 0; i < bounds.length; ++i) {
        this.scratch.copy(bounds[i])
        if (bounds === lane) this.scratch.lerp(compact[i], expansion)
        tangent = Math.max(tangent, this.fit(this.scratch, safe))
      }
    } else if (cue.shot === 'reaction') {
      tangent /= Math.min(cue.head ? Math.max(0.9, camera.aspect) : camera.aspect, 1)
    }
    if (this.lateral) {
      // Keep the service lane centred until a player reaches beyond it.
      tangent = Math.max(tangent, this.left / (camera.aspect * (1 - 2 * left)),
        this.right / (camera.aspect * (1 - 2 * right)))
    }
    if (cue.shot === 'reaction') {
      for (const sign of [-1, 1]) {
        const base = cue.head ?? cue.player
        this.scratch.set(base.x, base.y + (cue.head ? 0.18 : 1.88), base.z + sign * 0.14)
        tangent = Math.max(tangent, this.fit(this.scratch, safe))
      }
    }
    if ('impact' in cue && cue.shot !== 'contact') {
      if (cue.athletes) {
        for (const [index, athlete] of cue.athletes.entries()) {
          const range = cue.coverage?.ranges[index]
          const lo = range?.min ?? athlete.position
          const hi = range?.max ?? athlete.position
          for (const point of body) {
            this.scratch.set(
              point.x + (point.x < 0 ? lo.x : hi.x),
              point.y + (point.y === 0 ? lo.y : hi.y),
              point.z + (point.z < 0 ? lo.z : hi.z),
            )
            tangent = Math.max(tangent, this.fit(this.scratch, safe))
          }
        }
      }
      for (const corner of contactZone) {
        tangent = Math.max(tangent, this.fit(this.scratch.copy(corner).add(cue.ball), safe))
        if (cue.coverage) {
          tangent = Math.max(tangent, this.fit(this.scratch.copy(corner).add(cue.coverage.apex), safe))
        }
        if (cue.shot === 'follow' && cue.finish) {
          tangent = Math.max(tangent, this.fit(this.scratch.copy(corner).add(cue.finish), safe))
        }
      }
    }
    if (cue.shot === 'player') {
      if (score) {
        for (const point of body) {
          tangent = Math.max(tangent, this.fit(this.scratch.copy(point).add(cue.player), safe))
          if (cue.opponent) tangent = Math.max(tangent, this.fit(this.scratch.copy(point).add(cue.opponent), safe))
        }
      }
      const other = cue.opponent
      this.scratch.set(other?.x ?? 0, (other?.y ?? 0) + 1.82, other?.z ?? -1.92 * side)
      tangent = Math.max(tangent, this.fit(this.scratch, safe))
      for (const point of strikeZone) {
        tangent = Math.max(tangent, this.fit(this.scratch.copy(point).add(cue.player), safe))
      }
    }
    if ('subjects' in cue && cue.subjects) {
      // Normal play stays in a fixed dead zone. Expand immediately to protect
      // deep recoveries, then release slowly without chasing ordinary strokes.
      for (const subject of cue.subjects) {
        for (const point of body) {
          tangent = Math.max(tangent, this.fit(this.scratch.copy(point).add(subject.position), safe))
        }
      }
    }
    if (cue.shot === 'player' || cue.shot === 'wide' || cue.shot === 'sideline') {
      if (this.depthLead > 0 && cue.shot !== 'sideline') {
        // Start from the athlete-only frame before fitting the descending
        // ball. The exact point fit below may always widen this further.
        const base = Math.max(tangent, (this.up + this.down) / (2 * (1 - top - bottom)))
        const open = MathUtils.degToRad(cue.shot === 'player' ? 81 : 59) / 2
        tangent = Math.max(tangent, Math.tan(MathUtils.lerp(Math.atan(base), open, this.depthLead)))
      }
      const b = cue.ball
      // Stay on a live return down to the floor. A wide miss can remain
      // in play for dozens of ticks after dropping below the table.
      // The live engine can still award a point out to 6 m along Z
      // and 4 m across X (native/engine/src/rally.cpp).
      const inPlay = b && (cue.shot === 'sideline'
        ? Math.abs(b.z) <= 6 && Math.abs(b.x) <= 4
        : Math.abs(b.z) < 5.5 && Math.abs(b.x) < 4)
      if (inPlay && b.y >= 0 && b.y < 5.5) {
        const required = this.fit(this.scratch.copy(b), safe)
        if (cue.shot === 'sideline') {
          // Ease into the horizontal fit before reaching the safe edge.
          // The rounded maximum never undercuts the required field.
          const { x, z } = this.scratch
          const width = camera.aspect * (1 - 2 * (x < 0 ? left : right))
          const edge = (Math.abs(x) + TABLE.ballRadius) / ((-z - TABLE.ballRadius) * width)
          const band = tangent * 0.12
          const overlap = Math.max(0, band - Math.abs(tangent - edge))
          tangent = Math.max(tangent, edge) + overlap * overlap / (4 * band)
        }
        tangent = Math.max(tangent, required)
      }
    }
    // Fit the whole vertical span, allowing the principal point to shift.
    // A symmetric fit wastes space on the side opposite a deep retreat.
    if (this.lateral) {
      // Taper the permitted pan continuously across a square resize.
      const room = 0.3 * (1 - expansion)
      // Share the first move out of the service lane between pan and
      // widening. A pan alone would snap the net sideways on the first step.
      const centred = Math.max(this.left / (camera.aspect * (1 - 2 * left)),
        this.right / (camera.aspect * (1 - 2 * right)))
      tangent = Math.max(tangent, MathUtils.lerp(tangent, centred, pinnedFollow ? 0 : 0.48),
        this.left / (2 * camera.aspect * (0.5 - left + room)),
        this.right / (2 * camera.aspect * (0.5 - right + room)),
        (this.left + this.right) / (2 * camera.aspect * (1 - left - right)))
    }
    if (this.crop) tangent = Math.max(tangent, (this.up + this.down) / (2 * (1 - top - bottom)))
    let desiredRise = 0
    let desiredShift = 0
    if (cue.shot === 'player' || ('subjects' in cue && cue.subjects)) {
      if (this.previousAspect === camera.aspect && cue.dt !== undefined && cue.dt >= 0) {
        // A point removes the ball from the active bounds. Keep the net
        // moving continuously while the lens releases. The new crop still
        // takes precedence if a moving subject needs immediate protection.
        const settle = Math.exp(-cue.dt / 0.24)
        desiredRise = this.previousRise * settle
        desiredShift = this.previousShift * settle
        tangent = releaseLens(tangent, this.previousTangent, cue.dt)
      }
      this.previousAspect = camera.aspect
      this.previousTangent = tangent
    } else {
      this.previousAspect = 0
    }
    camera.fov = MathUtils.radToDeg(2 * Math.atan(tangent))
    // Recompute the allowable shift after the lens release. Prefer the
    // unshifted camera whenever both subject bounds already fit.
    let rise = this.crop ? MathUtils.clamp(desiredRise,
      this.down / (2 * tangent) + bottom - 0.5, 0.5 - top - this.up / (2 * tangent)) : 0
    if (this.lateral && eye.y > 6.9) {
      // The nearest end of the 7 m lighting bank can enter the frame on
      // deep recoveries. Reserve the top of the picture for the far court.
      this.scratch.set(-2 * side, 6.93, 4.62 * side).applyMatrix4(camera.matrixWorldInverse)
      const rail = 0.5 + this.scratch.y / (2 * tangent * this.scratch.z)
      rise = Math.max(rise, Math.min(rail + 0.01, 0.5 - top - this.up / (2 * tangent)))
    }
    const span = 2 * camera.aspect * tangent
    let shift = this.lateral ? MathUtils.clamp(desiredShift,
      this.right / span + right - 0.5, 0.5 - left - this.left / span) : 0
    if (cue.shot === 'reaction' && cue.head) {
      const { x, y, z } = cue.head
      this.scratch.set(x, y + 0.18, z).applyMatrix4(camera.matrixWorldInverse)
      const crown = 0.5 + this.scratch.y / (2 * tangent * this.scratch.z)
      // On short landscapes the board and point title occupy opposite
      // edges. Frame beside the board to avoid pushing the grip into the
      // lower title. On phones keep the crown below both upper graphics.
      let banner = cue.titleBottom ?? 0
      if (cue.score && cue.score.bottom < 0.5) {
        const temple = 0.5 + (this.scratch.x - 0.14) / (-span * this.scratch.z)
        if (camera.aspect > 1 && cue.score.right < 0.5) {
          shift = Math.min(0, temple - cue.score.right - 0.018)
        } else if (temple < cue.score.right + 0.018) banner = Math.max(banner, cue.score.bottom)
      }
      rise = Math.min(0, crown - Math.min(0.47, banner + 0.022))
    }
    this.previousRise = rise
    this.previousShift = shift
    if (rise || shift) {
      camera.setViewOffset(camera.aspect, 1, shift * camera.aspect, rise, camera.aspect, 1)
      shifted.add(camera)
    } else if (shifted.delete(camera)) {
      camera.clearViewOffset()
    } else camera.updateProjectionMatrix()
    return camera
  }
}
