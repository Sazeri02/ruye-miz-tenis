import { Bone, Group, MathUtils, Quaternion, Skeleton, Vector3 } from 'three'
import { HZ, type Side, type Snapshot, type StudioEvent } from '../contracts'
import { Footwork } from './feet'
import { Limb } from './limb'
import { Motion } from './strokes'

function joint(parent: Bone | Group, name: string, x: number, y: number, z = 0) {
  const bone = new Bone()
  bone.name = name
  bone.position.set(x, y, z)
  parent.add(bone)
  return bone
}

function chain(parent: Bone, side: 'Left' | 'Right', leg: boolean) {
  // Authored openings for this skinned rig, in degrees. The arm ends
  // at the palm and includes an 85 mm hand offset in its distal link.
  const solve = leg
    ? new Limb(Math.hypot(0.031, 0.409, 0.01), Math.hypot(0.019, 0.419, 0.01), [50, 165])
    : new Limb(Math.hypot(0.08, 0.286, 0.014), Math.hypot(0.038, 0.252, 0.034) + 0.085, [40, 160])
  const x = (side === 'Right' ? 1 : -1) * (leg ? 0.102 : 0.192)
  const top = joint(parent, side + (leg ? 'Thigh' : 'UpperArm'), x, 0)
  const middle = joint(top, side + (leg ? 'Shin' : 'Forearm'), 0, -solve.upper)
  const end = joint(middle, side + (leg ? 'Foot' : 'Hand'), 0, -solve.lower)
  const start = new Vector3()
  return { top, middle, end, solve, start }
}

const yAxis = new Vector3(0, 1, 0)
const xAxis = new Vector3(1, 0, 0)
const identity = new Quaternion()
// Long axis of the open hand after the character's bind correction.
const palmAxis = new Vector3(0, -Math.cos(1.1), -Math.sin(1.1))

/** Pose space faces -Z. Root transform takes it into the shared court. */
export class PlayerRig {
  readonly root = new Group()
  readonly hips = joint(this.root, 'Hips', 0, 0.84)
  readonly spine = joint(this.hips, 'Spine', 0, 0.22)
  readonly chest = joint(this.spine, 'Chest', 0, 0.3)
  readonly neck = joint(this.chest, 'Neck', 0, 0.075)
  readonly head = joint(this.neck, 'Head', 0, 0.13)
  readonly leftArm = chain(this.chest, 'Left', false)
  readonly rightArm = chain(this.chest, 'Right', false)
  readonly leftLeg = chain(this.hips, 'Left', true)
  readonly rightLeg = chain(this.hips, 'Right', true)
  readonly motion = new Motion()
  readonly feet = new Footwork()
  readonly skeleton: Skeleton
  readonly side: Side
  readonly gripTarget = new Vector3()
  gripError = 0
  #rest = 0
  #restUntil = Infinity
  #limbDt = 0
  #lastPose = -Infinity
  #presentation = 0
  readonly #look = new Quaternion()
  readonly #nod = new Quaternion()
  #nextService = Infinity
  #released = -Infinity
  #serviceClear = 0
  #passed = 0
  #trailing = 0
  #crossLoad = 0
  readonly #clearance = new Vector3()
  #withdraw = 0
  readonly #releasePoint = new Vector3()
  readonly #balanceTarget = new Vector3()
  readonly #balanceHand = new Quaternion()
  readonly #wrist = new Vector3()
  readonly #openPalm = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
    .multiply(new Quaternion().setFromAxisAngle(xAxis, Math.PI / 2 - 1.1))
  readonly #chestPosition = new Vector3()
  readonly #chestOrientation = new Quaternion()
  readonly #face = new Quaternion()
  readonly #target = new Vector3()
  readonly #pole = new Vector3()
  readonly #rotation = new Quaternion()
  readonly #shoulder = new Vector3()
  readonly #reach = new Vector3()
  readonly #tilt = new Quaternion()

  // Rotate the upper body around the pelvis on the shortest arc needed
  // to approach the handle. The scapula supplies the last few centimetres.
  #extend(chest: Vector3, q: Quaternion) {
    const arm = this.rightArm
    const hips = this.hips.position
    const shoulder = this.#shoulder.set(0.192, 0, 0).applyQuaternion(q).add(chest).sub(hips)
    const reach = this.#reach.subVectors(this.gripTarget, hips)
    const distance = shoulder.distanceTo(reach)
    // In blade space, the grip lies below the rubber and the elbow
    // should pass behind its face. Fold sooner when the shoulder lies
    // above the grip and approaches the blade plane.
    const localArm = this.#wrist
      .subVectors(shoulder, reach)
      .applyQuaternion(this.#rotation.copy(this.#face).invert())
    const fold =
      MathUtils.smoothstep(localArm.y, 0.25, 0.47) *
      MathUtils.smoothstep(localArm.z, -0.38, -0.1)
    // Fade the elbow correction on tucked strokes to avoid steering
    // the forearm into the torso.
    const steer = fold * MathUtils.smoothstep(distance, 0.42, 0.56)
    const limit = arm.solve.preferredReach(distance, 0.08 * fold)
    arm.top.position.set(0.192, 0, 0)
    if (distance === limit) return steer
    const compact = distance < limit
    const a = shoulder.length(),
      b = reach.length()
    const allowable = Math.acos(
      Math.max(-1, Math.min(1, (a * a + b * b - limit * limit) / (2 * a * b))),
    )
    // A late low return can leave the handle well below the knee.
    // Allow a deeper hinge and squat only as the handle drops.
    const low = Math.max(0, Math.min(1, (0.65 - this.gripTarget.y) / 0.4))
    // Cross-body reaches require the racket shoulder to rotate ahead
    // of the hip. Do not drag both planted feet toward the backhand.
    const wide = Math.max(0, Math.min(1, (-this.gripTarget.x - 0.18) / 0.5))
    // In retreat the handle can be far forward as well as low. Hinge
    // through the hips instead of asking a loaded knee to sink farther.
    const forward = Math.max(0, Math.min(1, (-this.gripTarget.z - 0.6) / 0.18))
    const allowance = Math.max(
      0.43 * low,
      0.38 * wide * wide * (3 - 2 * wide),
      0.33 * forward * forward * (3 - 2 * forward),
    )
    // Close to the pelvis the shortest arc can flip as a low handle
    // crosses the spine axis. Unload through the knees and scapula there.
    const radius = Math.max(0, Math.min(1, (b - 0.115) / 0.24))
    const hinge = radius * radius * (3 - 2 * radius)
    // Open a cramped follow-through by turning the shoulder away from
    // the grip. Translating the hand itself would pull it off the handle.
    const angle = shoulder.angleTo(reach)
    const bend = compact
      ? Math.min(0.14, angle, allowable - angle)
      : Math.min((0.34 + allowance) * hinge, angle - allowable)
    const tilt = this.#tilt.setFromUnitVectors(shoulder.normalize(), reach.normalize())
    if (compact) tilt.invert()
    tilt.slerp(identity, 1 - Math.max(0, bend) / Math.max(1e-8, tilt.angleTo(identity)))
    chest.sub(hips).applyQuaternion(tilt).add(hips)
    q.premultiply(tilt)
    const local = this.#rotation
      .copy(this.hips.quaternion)
      .invert()
      .multiply(tilt)
      .multiply(this.hips.quaternion)
    this.spine.position.applyQuaternion(local)
    this.spine.quaternion.premultiply(local)
    reach
      .subVectors(this.gripTarget, chest)
      .applyQuaternion(local.copy(q).invert())
      .sub(arm.top.position)
    const extra = reach.length() - limit
    const slide = MathUtils.clamp(extra, -0.055, 0.055)
    arm.top.position.addScaledVector(reach.normalize(), slide)
    if (extra > slide) {
      // Load through the knees instead of extending the bones or moving
      // the authoritative paddle. Resolve leg reach again after translation.
      const transfer = reach
        .applyQuaternion(q)
        .multiplyScalar(Math.min(0.205 + 0.11 * low, extra - slide))
      chest.sub(hips)
      hips.add(transfer)
      hips.y = Math.max(0.6 - 0.095 * low, hips.y)
      this.#constrainLegs()
      chest.add(hips)
    }
    return steer
  }

  #constrainLegs() {
    for (const limb of [this.leftLeg, this.rightLeg]) {
      const offset = this.#target.copy(limb.top.position).applyQuaternion(this.hips.quaternion)
      this.feet.constrain(
        this.hips.position,
        offset,
        limb.solve.maxReach,
        Math.sign(limb.top.position.x),
      )
    }
  }

  constructor(side: Side) {
    this.side = side
    this.root.name = 'studio.animation.' + side
    this.root.rotation.y = side * Math.PI
    // Cache bind transforms in a neutral, vertical limb configuration.
    this.root.updateMatrixWorld(true)
    const bones: Bone[] = []
    this.root.traverse((node) => {
      if (node instanceof Bone) bones.push(node)
    })
    this.skeleton = new Skeleton(bones)
  }

  #apply(
    limb: ReturnType<typeof chain>,
    parent: Vector3,
    orientation: Quaternion,
    endRotation: Quaternion,
  ) {
    const { top, middle, end, solve, start } = limb
    start.copy(top.position).applyQuaternion(orientation).add(parent)
    const residual = solve.solve(start, this.#target, this.#pole, this.#limbDt)
    top.quaternion.copy(orientation).invert().multiply(solve.proximal)
    middle.quaternion.copy(solve.proximal).invert().multiply(solve.distal)
    end.quaternion.copy(solve.distal).invert().multiply(endRotation)
    return residual
  }

  reset() {
    for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) limb.solve.reset()
    this.motion.reset()
    this.feet.reset()
    this.#nextService = Infinity
    this.#released = -Infinity
    this.#serviceClear = 0
    this.#passed = 0
    this.#trailing = 0
    this.#crossLoad = 0
    this.#clearance.set(0, 0, 0)
    this.#withdraw = 0
    this.#rest = 0
    this.#restUntil = Infinity
    this.#lastPose = -Infinity
    this.#presentation = 0
  }

  endPoint(tick: number) {
    this.feet.plant(tick, 0)
    this.#restUntil = tick + 0.73 * HZ
  }

  prepareService(tick: number) {
    this.#nextService = tick
  }

  release(event: StudioEvent) {
    this.#released = event.tick
    this.#releasePoint.copy(event.position)
  }

  update(state: Snapshot, tick: number) {
    const player = state.players[this.side]
    const direction = this.side ? -1 : 1
    this.root.position.copy(player.position)
    const action = this.motion
    action.sample(tick)
    const t = tick / HZ
    const dt = t - this.#lastPose
    const seek = dt < 0 || dt > 0.25
    this.#lastPose = t
    this.#limbDt = seek ? Infinity : dt
    // A reviewed 25 Hz exchange shows players relaxing about 0.24–0.36 s
    // after the final visible stroke. Use a reversible 0.28 s posture blend.
    const resting =
      state.phase === 'match' ||
      state.phase === 'game' ||
      (state.phase === 'point' && tick < this.#restUntil)
    if (state.phase !== 'point') this.#restUntil = Infinity
    if (seek) this.#rest = resting ? 1 : 0
    else this.#rest = Math.max(0, Math.min(1, this.#rest + dt * (resting ? 1 / 0.28 : -1 / 0.235)))
    const relax = this.#rest * this.#rest * (3 - 2 * this.#rest)
    this.feet.update(player.position, direction, tick)
    const { drive, depth, load } = this.feet
    // Move the pelvis back over the heels as the paddle draws across
    // the abdomen. Keep the racket elbow in front of the ribcage.
    const service = (tick - this.#released - 95) / HZ
    const fold = Math.max(0, Math.min(1, (service + 0.39) / 0.16, (0.06 - service) / 0.16))
    // When a moving forehand closes against the shirt, draw the
    // racket elbow around the front of the ribs. Taper the adjustment
    // for a lateral reach and share the service clearance pose.
    const moving = Math.min(1, load / 0.58)
    const depthGap = direction * (player.position.z - player.paddle.z)
    const close = Math.max(0, Math.min(1, (0.36 - depthGap) / 0.25))
    const narrow = Math.max(0, Math.min(1, (0.4 - Math.abs(player.paddle.x - player.position.x)) / 0.23))
    const effort = moving * moving * (3 - 2 * moving)
    const inside =
      effort * action.forward * close * close * (3 - 2 * close) * narrow * narrow * (3 - 2 * narrow)
    const room = Math.max(fold * fold * (3 - 2 * fold), inside)
    // As the blade brushes down through a cut serve, finish the weight
    // transfer before full extension. Keep the support feet in place.
    const brush = Math.max(0, Math.min(1, (service + 0.086) / 0.116, (0.17 - service) / 0.14))
    const through = brush * brush * (3 - 2 * brush)
    // Preserve the hip hinge during a retreat. In the observed wide
    // exchanges a planted, low stance precedes the next return.
    // Hold the forward hinge through the end of the drive so the
    // retracting blade does not pull the chest back in a single frame.
    // During a running return, root travel already supplies the reach.
    // Adding the standing preload can put a short grip behind the ribs.
    // Once the ball carries past the player, keep the hips over the
    // stance even when another swing arrives. The grip still follows
    // the authoritative paddle on the trailing side of the body.
    const past = direction * (state.ball.position.z - player.position.z)
    const miss = Math.max(0, Math.min(1, (past + 0.22) / 0.94))
    if (seek || !action.forward) {
      this.#passed = 0
      this.#trailing = 0
    }
    if (state.phase === 'rally' && action.forward)
      this.#passed = Math.max(this.#passed, miss * miss * (3 - 2 * miss))
    const preload = action.forward * (1 - effort) * (1 - this.#passed)
    // A ball already past the racket side leaves room to lower the
    // shoulder and fold the elbow behind an upright, trailing blade.
    // Carry the side bend through point end until the swing releases.
    if (state.phase === 'rally' && action.forward) {
      const side = direction * (state.ball.position.x - player.position.x)
      const outside = Math.max(0, Math.min(1, (side - 0.21) / 0.42))
      const trailing = Math.max(0, Math.min(1, (past - 0.45) / 0.74))
      this.#trailing = Math.max(this.#trailing, outside * trailing * trailing * (3 - 2 * trailing))
    }
    const reachFactor = Math.min(1, action.forward / 0.6)
    // The wrist can already trail the hips before the ball has cleared
    // the player. Load the racket-side knee and turn the elbow behind
    // a low blade as it comes back, independently of ball travel.
    const lane = direction * (player.position.x - player.paddle.x)
    const lowBlade =
      MathUtils.smoothstep(-lane, 0.18, 0.52) *
      (1 - MathUtils.smoothstep(depthGap, 0, 0.43)) *
      (1 - MathUtils.smoothstep(player.paddle.y, 0.76, 1.04))
    const chase =
      Math.max(lowBlade, reachFactor * reachFactor * (3 - 2 * reachFactor) * this.#passed * this.#trailing)
    // Make space ahead of the sternum when the grip crosses the
    // body on a close backhand or cut. Face the loaded shoulder
    // toward the table and carry weight back over the stance.
    const acrossBody = Math.max(0, Math.min(1, (lane + 0.16) / 0.47))
    const short = Math.max(0, Math.min(1, (0.6 - depthGap) / 0.55))
    const space = acrossBody * acrossBody * (3 - 2 * acrossBody) * short * short * (3 - 2 * short)
    // A cut can arrive directly under the navel. Sit back and
    // unweight the racket leg before the wrist reaches the waistband.
    const centre = Math.max(0, Math.min(1, (0.29 - Math.abs(lane)) / 0.23))
    const deep = Math.max(0, Math.min(1, (0.46 - depthGap) / 0.38))
    const waist = Math.max(0, Math.min(1, (0.94 - player.paddle.y) / 0.18))
    const sit = action.stroke === 'chop' ? 1 : action.stroke === 'serve' ? 0 : waist * waist * (3 - 2 * waist)
    const tuck = sit * centre * centre * (3 - 2 * centre) * deep * deep * (3 - 2 * deep)
    // As the blade crosses onto the free side, keep the pelvis
    // centred instead of shifting it into the path of the blade.
    const freeSide = Math.max(0, Math.min(1, (lane - 0.05) / 0.16))
    const hipRoom = tuck * (1 - freeSide * freeSide * (3 - 2 * freeSide))
    // On a high backhand the grip can pass directly under the shoulder.
    // Shift toward the racket side before the elbow has to fold sharply.
    const highRoom = action.stroke === 'backhand'
      ? MathUtils.smoothstep(player.paddle.y, 1.08, 1.38) *
        (1 - MathUtils.smoothstep(Math.abs(lane), 0.16, 0.4)) *
        (1 - MathUtils.smoothstep(depthGap, 0.16, 0.5))
      : 0
    // Keep the immediate clearance cue for the arm. Limit the combined
    // lateral and rearward pelvic transfer during a fast wrist reversal.
    const shift = this.#target.set(0.075 * highRoom - 0.12 * hipRoom, 0, 0.09 * tuck).sub(this.#clearance)
    if (!seek) shift.clampLength(0, 2.4 * dt)
    this.#clearance.add(shift)
    // A standing forehand can also finish against the shirt. Keep
    // knee compression but shorten the step when the grip is inside.
    const tight = Math.max(0, Math.min(1, (0.49 - depthGap) / 0.27))
    const cushion = Math.max(0, Math.min(1, (0.38 - Math.abs(lane)) / (0.38 - 0.06)))
    const shorten = cushion * cushion * (3 - 2 * cushion) * tight * tight * (3 - 2 * tight)
    // Reclaim space through the knees over several frames. Following
    // a fast handle reversal directly would snap the chest backward.
    const limit = dt * (shorten > this.#withdraw ? 12 : 5)
    this.#withdraw += seek
      ? shorten - this.#withdraw
      : Math.max(-limit, Math.min(limit, shorten - this.#withdraw))
    const step = preload * (1 - 0.82 * this.#withdraw)
    const cross = action.stroke === 'serve' ? 0 : Math.max(space, tuck)
    // The blade can cross the waistband in a few simulation ticks.
    // Turn the shoulders promptly, but load the hips over a longer step.
    const rate = cross > this.#crossLoad ? 8 : 6
    const delta = cross - this.#crossLoad
    this.#crossLoad += seek ? delta : Math.max(-rate * dt, Math.min(rate * dt, delta))
    const support = this.#crossLoad
    const uncoil = Math.max(0, Math.min(1, (0.44 - action.yaw) / 0.34))
    const hinge = step * (0.2 + 0.02 * uncoil * uncoil * (3 - 2 * uncoil))
    const lean =
      0.09 * depth - 0.34 - 0.13 * load - hinge - action.compression * 1.4 + 0.245 * relax + 0.3 * chase + 0.09 * support
    this.hips.position.set(
      action.shift + 0.035 * drive,
      0.815 - 0.059 * load + 0.042 * relax - action.compression + 0.004 * Math.sin(t * 4.8),
      0.055 + 0.025 * depth + 0.12 * room + 0.04 * inside - 0.222 * step - 0.025 * through + 0.144 * support,
    ).add(this.#clearance)
    this.hips.position.y +=
      this.feet.splitLift - this.feet.splitLoad - 0.072 * preload - 0.042 * through - 0.083 * chase
    // A positive load puts weight on the racket leg. In the rig's -Z
    // forward frame this brings the +X shoulder back with negative yaw.
    const turn = -action.yaw * (1 - 1.22 * room)
    this.hips.quaternion.setFromAxisAngle(yAxis, -0.38 * action.pelvis)
    this.spine.position.set(0, 0.22, 0)
    this.spine.rotation.set(lean, turn * 0.42 + 0.48 * cross, -0.185 * drive - 0.37 * chase, 'YXZ')
    this.chest.rotation.set(-0.07 + 0.045 * relax, turn * 0.2 + 0.25 * cross, 0, 'YXZ')
    const q = this.#chestOrientation.copy(this.hips.quaternion).multiply(this.spine.quaternion)
    const chest = this.#chestPosition
      .copy(this.chest.position)
      .applyQuaternion(q)
      .add(this.spine.position)
      .add(this.hips.position)
    q.multiply(this.chest.quaternion)
    const target = this.#target
    // Snapshot paddle is the blade centre. The handle runs down local Y.
    const face = this.#face
      .copy(this.root.quaternion)
      .invert()
      .multiply(this.#rotation.copy(player.rotation))
      .normalize()
    this.gripTarget.set(0, -0.13, 0).applyQuaternion(face)
    target.subVectors(player.paddle, player.position)
    target.x *= direction
    target.z *= direction
    this.gripTarget.add(target)
    // Start loading the knees as soon as the handle drops. Waiting for
    // the arm to reach full extension produces a discontinuous torso tilt.
    const sink = Math.min(1, Math.max(0, (0.86 - this.gripTarget.y) / 0.58))
    const drop = Math.min(Math.max(0, this.hips.position.y - 0.54), 0.146 * sink)
    const initial = this.hips.position.y
    this.hips.position.y -= drop
    const lateral = Math.max(0, Math.min(1, (-this.gripTarget.x - 0.18) / 0.4))
    const transfer = 0.093 * lateral * lateral * (3 - 2 * lateral)
    this.hips.position.x -= transfer
    chest.x -= transfer
    // Constrain the loaded stance once. Limiting the hips before the
    // squat and again afterwards double-counts the drop on a wide step.
    this.#constrainLegs()
    chest.y += this.hips.position.y - initial
    const elbowRoom = this.#extend(chest, q)
    target.subVectors(state.ball.position, player.position)
    target.x *= direction
    target.z *= direction
    target.sub(chest)
    const gaze = Math.max(-0.7, Math.min(0.7, Math.atan2(-target.x, Math.max(0.3, -target.z))))
    const pitch = Math.max(
      -0.55,
      Math.min(0.24, Math.atan2(target.y - 0.2, Math.max(0.4, Math.hypot(target.x, target.z)))),
    )
    // Track in court-facing coordinates so torso rotation cannot snap the
    // head when a rally ends and the ball resets to the server's hand.
    this.#look.rotateTowards(
      this.#rotation.setFromAxisAngle(yAxis, gaze * (1 - 0.75 * relax)),
      seek ? Math.PI : dt * 6,
    )
    this.#nod.rotateTowards(
      this.#rotation.setFromAxisAngle(xAxis, pitch * (1 - 0.75 * relax)),
      seek ? Math.PI : dt * 4,
    )
    this.neck.quaternion.copy(q).invert().multiply(this.#look)
    this.head.quaternion.copy(this.#nod)

    target.copy(this.gripTarget)
    // If the wrist drops behind the shoulder, bias the elbow outward.
    // Keep the usual pole on strokes reaching forward over the table.
    const rear = Math.max(0, Math.min(1, (target.z - chest.z) / 0.135))
    this.#pole.set(
      0.63 + rear * 0.52 - 0.9 * chase,
      -1,
      0.48 + action.elevation + rear * 0.48 - 2 * room + 3.2 * chase - 2.6 * cross - 1.9 * shorten * preload,
    )
    this.#pole.add(this.#wrist.set(0, -elbowRoom, -1.4 * elbowRoom).applyQuaternion(face))
    this.gripError = this.#apply(this.rightArm, chest, q, face)
    // service_pose moves the grip to the toss line over 70 ticks. Open
    // toward that line slightly ahead of the blade so the guide wrist
    // does not reverse abruptly when the blade stops moving sideways.
    let crossing = -this.gripTarget.x
    const sinceRelease = tick - this.#released
    if (action.stroke === 'serve' && sinceRelease >= 0 && sinceRelease <= 70) {
      const open = Math.max(0, (sinceRelease - 42) / 28)
      const lane = direction * (player.position.x - this.#releasePoint.x)
      crossing = Math.max(crossing, lane * open * open * (3 - 2 * open))
    }
    const across = Math.max(0, Math.min(1, (crossing - 0.015) / 0.42))
    let clear = across * across * (3 - 2 * across)
    // The prescribed service grip retracts abruptly just after contact.
    // Keep the opening until then, and close the arm over the follow-through.
    // A blade still crossing the body always gets its full clearance.
    const follow = (tick - action.impact) / HZ
    if (seek || action.stroke !== 'serve' || follow < 0 || follow >= 0.14) this.#serviceClear = 0
    else {
      this.#serviceClear = Math.max(this.#serviceClear, clear)
      const u = Math.max(0, (follow - 0.03) / 0.11)
      clear = Math.max(clear, this.#serviceClear * (1 - u * u * (3 - 2 * u)))
    }
    // Counterbalance deep reaches with the free arm, keeping the wrist
    // below the head instead of curling it back onto the shoulder.
    const crouch = Math.max(0, Math.min(1, (0.65 - this.gripTarget.y) / 0.4))
    const counter = crouch * crouch * (3 - 2 * crouch)
    // Leave space for the fingers between the off shoulder and the
    // temple when the torso leans over a very wide backhand.
    const open = clear * lateral * lateral
    // Let the free hand lead the load, then draw its elbow in as the
    // racket advances. Reduce the arc on deep reaches and during toss.
    const guide =
      (0.12 * action.yaw + 0.056 * action.pelvis) * (1 - open) * (1 - counter) * (1 - action.toss)
    // When a wide return wraps behind the lead leg, draw the free
    // elbow back and open the forearm away from the blade's path.
    const behind = Math.max(0, Math.min(1, (this.gripTarget.z + 0.51) / 0.39))
    const wrap = open * behind * behind * (3 - 2 * behind)
    this.gripTarget.applyQuaternion(this.root.quaternion).add(this.root.position)
    target.set(
      -0.3 - action.yaw * 0.16 - 0.32 * clear - 0.185 * open - 0.25 * counter * (1 - clear),
      1.105 +
        action.elevation +
        // Keep the free palm below the ascending ball, then clear the
        // striking line as the shoulder winds into the serve.
        0.014 * action.toss -
        0.17 * relax +
        0.08 * clear -
        0.14 * open -
        0.145 * counter -
        0.65 * drop,
      -0.41 - guide - 0.1 * action.toss + 0.16 * relax + 0.06 * clear + 0.23 * open + 0.14 * counter,
    )
    // A shorter crossing ball passes near the inside of the elbow.
    const pocket = behind * clear * (1 - open)
    target.x -= 0.085 * wrap
    target.y += 0.085 * wrap
    target.z += 0.44 * wrap + 0.15 * pocket
    // A fully outstretched tossing arm can put the upper sleeve through
    // the blade. Fold the elbow behind the toss line during the load.
    target.z += 0.225 * room
    // When travel and swing lean in the same direction, keep the free
    // palm clear of the face. The open serving pose overrides this guide.
    const crown = this.#shoulder.set(0, 0.075, 0).applyQuaternion(q).add(chest)
    crown.y += 0.13
    const gap = Math.max(0, 0.35 - target.distanceTo(crown))
    target.x -= gap
    target.y -= gap * 0.4
    // As the chest comes forward the free shoulder catches up to
    // the guiding hand. Let that hand lead the shoulder slightly
    // farther out and down, before blending the prescribed toss.
    const shoulder = this.#shoulder.copy(this.leftArm.top.position).applyQuaternion(q).add(chest)
    const foldIn = Math.max(0, Math.min(1, (0.29 - shoulder.distanceTo(target)) / 0.18))
    const extend = foldIn * foldIn * (3 - 2 * foldIn)
    target.x -= 0.105 * extend
    target.y -= 0.045 * extend
    target.z -= 0.04 * extend
    // The engine emits serve on toss release. The free hand starts beneath
    // the ball, rises briefly from the release point, then clears the line.
    const holding = state.server === this.side && state.phase === 'ready'
    // During the last part of the one-second point pause, prepare the
    // next server's hand before the ball reappears in the ready packet.
    if (state.phase !== 'point') this.#nextService = Infinity
    const preparing = state.server === this.side && tick >= this.#nextService - 0.2 * HZ
    const age = holding || preparing ? 0 : (tick - this.#released) / HZ
    const remaining = 1 - Math.max(0, Math.min(1, age / 0.235))
    if (holding || preparing)
      this.#presentation = seek ? 1 : Math.min(1, this.#presentation + dt / 0.18)
    else if (age >= 0.235) this.#presentation = 0
    else this.#presentation = Math.min(1, this.#presentation + Math.max(0, dt) / 0.08)
    const present = this.#presentation * this.#presentation * (3 - 2 * this.#presentation)
    const weight = present * remaining * remaining * (3 - 2 * remaining)
    if (weight > 0) {
      const wrist = this.#wrist.subVectors(
        holding ? state.ball.position : this.#releasePoint,
        player.position,
      )
      if (preparing)
        wrist.set(
          -direction * 0.16,
          1.02 - player.position.y,
          direction * Math.max(1.54, direction * player.position.z - 0.38) - player.position.z,
        )
      wrist.x *= direction
      // Lift away from rest and roll off the vertical speed before the
      // arm opens laterally. A clamped ramp made both ends snap.
      const lift = Math.max(0, Math.min(1, age / 0.12))
      wrist.y += 0.09 * lift * lift * (3 - 2 * lift) - 0.044
      wrist.z = wrist.z * direction + 0.068
      target.lerp(wrist, weight)
    }
    // Bound the guide arm's travel in the moving player's frame.
    // Directly follow an authoritative toss or a seek without lag.
    const offset = this.#shoulder.subVectors(target, this.#balanceTarget)
    const stride = 10 * Math.max(0, dt)
    if (!seek && !weight && offset.lengthSq() > stride * stride)
      target.copy(this.#balanceTarget).add(offset.setLength(stride))
    this.#balanceTarget.copy(target)
    this.#pole.set(-0.86 - 0.58 * wrap, -1 + 0.88 * wrap, 0.62 + 0.92 * wrap + 0.8 * pocket + 1.35 * room)
    const hand = this.#rotation
      .setFromAxisAngle(xAxis, -0.4 * action.toss)
      .slerp(this.#openPalm, weight)
    this.#apply(this.leftArm, chest, q, hand)

    // Follow the solved forearm outside the presentation pose. Leave a
    // small amount of relaxed flexion and preserve the flat serving palm.
    const forearm = this.leftArm.solve
    const directionToFingers = this.#target.subVectors(forearm.end, forearm.hinge).normalize()
    const aligned = this.#tilt.setFromUnitVectors(palmAxis, directionToFingers)
    aligned.slerp(hand, 0.16 + 0.84 * weight)
    this.#balanceHand.rotateTowards(aligned, seek || weight >= 1 ? Math.PI : 22 * dt)
    this.leftArm.end.quaternion.copy(forearm.distal).invert().multiply(this.#balanceHand)
    for (let sign = -1; sign <= 1; sign += 2) {
      const foot = sign < 0 ? this.feet.left : this.feet.right
      target.copy(foot.local)
      target.y += this.feet.splitLift
      const sole = this.#rotation
        .setFromAxisAngle(yAxis, foot.yaw)
        .multiply(this.#tilt.setFromAxisAngle(xAxis, foot.pitch))
      this.#pole.set(sign * 0.27, 0, -1)
      this.#apply(
        sign < 0 ? this.leftLeg : this.rightLeg,
        this.hips.position,
        this.hips.quaternion,
        sole,
      )
    }
    this.root.updateMatrixWorld(true)
  }

  dispose() {
    this.root.removeFromParent()
    this.skeleton.dispose()
  }
}
