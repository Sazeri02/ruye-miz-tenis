import { Euler, Quaternion, Vector3 } from 'three'
import type { Point } from './batches'

const minReach = 0.226,
  maxReach = 0.334

// The closed pose must be reachable from both cuffs at once. Project the
// desired contact onto the perpendicular bisector of the elbows, then use
// the common in-plane distance to enforce the forearm length limits.
function clapCentre(left: Vector3, right: Vector3, target: Vector3, halfWidth: number) {
  const mid = left.clone().lerp(right, 0.5)
  const axis = right.clone().sub(left)
  const span = axis.length() * 0.5 - halfWidth
  axis.normalize()
  const radial = target.sub(mid).projectOnPlane(axis)
  const distance = (length: number) => Math.sqrt(Math.max(0, length * length - span * span))
  radial.clampLength(distance(minReach), distance(maxReach))
  return { centre: mid.add(radial), axis }
}

interface Posture {
  width: number
  height: number
  lean: number
  yaw: number
  tilt: number
  phase: number
  seed: number
  together: boolean
}

// Compute joint landmarks once, in the local coordinates of a stand.
export function spectatorPose([x, y, z]: Point, posture: Posture) {
  const { height, width, lean, yaw, tilt, seed, phase, together } = posture
  // A pelvic pivot keeps both levels of detail planted in the seat.
  // Reuse independent bits of the seat draw. A different mesh index
  // after switching detail level must not select a different pose.
  const gesture = (seed >>> 8) & 7
  const lead = seed & 0x8000 ? 1 : -1
  const folded = !together && gesture < 2
  const shift = Math.sin(phase * 2.37)
  const chinRest = (s: number) => !together && gesture === 2 && s === lead
  const roll = (together ? 0.01 : 0.064) * Math.sin(phase)
  // Applause opens the hands laterally. Keep the chest closer to
  // the seat axis on corner seats and let the neck finish the turn.
  const turn = yaw * (together ? 0.21 : 0.31)
  const trunk = new Quaternion().setFromEuler(new Euler(lean, turn, roll, 'YXZ'))
  const hip = new Vector3(x, y + 0.46, z - 0.032)
  const spine = (h: number) => new Vector3(0, h, 0).applyQuaternion(trunk).add(hip)
  const centre = spine(height / 2).toArray()
  const neck = spine(height)
  const head = neck.clone().add(new Vector3(0.037 * Math.sin(yaw), 0.136, 0.037 * Math.cos(yaw)))
  const look = new Quaternion().setFromEuler(new Euler(tilt, yaw, 0.065 * Math.cos(phase), 'YXZ'))
  const facing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn)
  const forward = (dx: number, dy: number, dz: number) =>
    new Vector3(dx, dy, dz).applyQuaternion(facing)
  const applause = (left: Vector3, right: Vector3, grip: number) => {
    const target = left
      .clone()
      .lerp(right, 0.5)
      .add(forward(0, 0.113 + 0.086 * shift, 0.17))
    return clapCentre(left, right, target, grip)
  }
  // Resting hands use the same landmarks in the two levels of detail.
  // Measure across the body for a crossed arm and from the seat for
  // a knee rest. The chin pose keeps one elbow tucked beside the ribs.
  function restingWrist(s: number, elbow: Vector3, other: Vector3) {
    const high = s === lead
    let wrist: Vector3
    if (folded) {
      wrist = forward(-s * 0.093, high ? 0.145 : 0.005, 0.138).add(elbow.clone().lerp(other, 0.5))
    } else if (chinRest(s)) {
      wrist = forward(s * 0.068, 0.002, 0.131).add(neck)
    } else if (high && (gesture === 3 || gesture === 4)) {
      wrist = forward(-s * 0.036, 0.041 + shift * 0.029, 0.151).add(elbow.clone().lerp(other, 0.5))
    } else {
      const across = gesture === 5 && high
      wrist = new Vector3(
        x + s * (across ? 0.018 : 0.106 + shift * 0.032),
        y + (across ? 0.65 : 0.595) + s * 0.014 * shift,
        z + 0.258 + s * 0.036 * shift,
      )
    }
    // With a deep lean the thigh can be closer than a forearm.
    // Reach along it, instead of extending down through the knee.
    wrist.sub(elbow)
    if (wrist.lengthSq() < minReach ** 2)
      wrist.z = Math.sqrt(minReach ** 2 - wrist.x ** 2 - wrist.y ** 2)
    return wrist.clampLength(0, maxReach).add(elbow)
  }
  // Offset the feet independently in depth. Leave the pelvic end
  // centred above the pan and keep the toes behind the tread nosing.
  const footTurn = 0.046 * Math.sin(phase * 1.7) + turn * 0.12
  const legDepth = 0.935 + 0.027 * Math.cos(phase)
  const spread = 0.063 + 0.051 * shift
  const joint = (s: number) => {
    const elbow = new Vector3(
      s * width * 0.513,
      height - 0.312 + shift * 0.022 + (chinRest(s) ? 0.034 : 0),
      chinRest(s) ? 0.148 : 0.065,
    )
      .applyQuaternion(trunk)
      .add(hip)
    elbow.x = x + s * Math.min(0.209, s * (elbow.x - x))
    return elbow
  }

  function arms(left: Vector3, right: Vector3, radius: number) {
    const meeting = together ? applause(left, right, radius) : undefined
    const wristAt = (s: number) =>
      meeting
        ? meeting.centre.clone().addScaledVector(meeting.axis, s * radius)
        : restingWrist(s, s < 0 ? left : right, s < 0 ? right : left)
    return { meeting, wristAt }
  }

  function orientPalm(s: number, wrist: Vector3, elbow: Vector3, axis?: Vector3) {
    const direction = wrist.clone().sub(elbow)
    if (wrist.y < y + 0.68 && !folded) direction.y *= 0.12
    if (chinRest(s)) direction.set(-s * 0.41, 0.49, -0.57).applyQuaternion(facing)
    return axis
      ? new Quaternion()
          .setFromUnitVectors(new Vector3(1, 0, 0), axis)
          .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.72 - 0.19 * shift))
      : new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction.normalize())
  }
  return {
    centre,
    trunk,
    neck,
    look,
    head,
    shift,
    footTurn,
    legDepth,
    spread,
    folded,
    elbow: joint,
    arms,
    orientPalm,
  }
}
