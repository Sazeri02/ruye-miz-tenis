import { overlap } from './digit'
import { allowMotion } from './visibility'
import { Quaternion, type Group, type InstancedMesh, Matrix4, Vector3 } from 'three'
import { HZ, type Snapshot, type StudioEvent } from '../contracts'
import { COURT } from './court'

// Record the official's indices as the production equipment is modelled.
// The pose bank for each material can also contain spectators and props.
export type Joint = [batch: string, index: number]

export function bindHead(root: Group, pieces: Joint[]) {
  const joints = pieces.map(([name, index]) => {
    const mesh = root.getObjectByName(name) as InstancedMesh
    const rest = new Matrix4()
    allowMotion(mesh, index)
    mesh.getMatrixAt(index, rest)
    return { mesh, rest, index }
  })
  const buffers = new Set(joints.map((j) => j.mesh.instanceMatrix))
  const neck = new Vector3(-COURT.width / 2 + 0.218, 1.503, 0)
  const pivot = new Vector3(),
    turn = new Matrix4(),
    tilt = new Matrix4(),
    pose = new Matrix4()
  let previousYaw = NaN,
    previousPitch = NaN
  return ({ phase, tick, server, ball }: Snapshot, signal = 0) => {
    if (!Number.isFinite(tick)) return
    const time = Math.floor(tick / (HZ / 30)) / 30
    const target = phase === 'rally' ? ball?.position : undefined
    const distance = Math.max(2.2, (target?.x ?? 0) - neck.x)
    const depth = target?.z ?? (phase === 'ready' ? (server === 0 ? 1.68 : -1.68) : 1.68 * signal)
    const yaw = -Math.max(-0.49, Math.min(0.49, Math.atan2(depth, distance) * 0.88))
    const elevation = Math.atan2(1.6 - (target?.y ?? 0.91), Math.hypot(distance, depth))
    const pitch = Math.max(-0.21, Math.min(0.19, elevation - 0.126)) + 0.008 * Math.sin(time * 2.2)
    if (yaw === previousYaw && pitch === previousPitch) return
    previousYaw = yaw
    previousPitch = pitch
    turn.makeRotationY(yaw).multiply(tilt.makeRotationZ(-pitch))
    pivot.copy(neck).applyMatrix4(turn)
    turn.setPosition(pivot.subVectors(neck, pivot))
    for (const { mesh, rest, index } of joints)
      mesh.setMatrixAt(index, pose.multiplyMatrices(turn, rest))
    for (const attribute of buffers) attribute.needsUpdate = true
  }
}

export interface SignalArm {
  upper: number
  lower: number
  cuff: number
  fingers: number[]
}

export function bindSignal(root: Group, arms: SignalArm[]) {
  const limbs = root.getObjectByName('fabric-limb') as InstancedMesh
  const hands = root.getObjectByName('hand-digit') as InstancedMesh
  // The whole hand batch is smaller than a visibility bank. Include the reach in its own bounds.
  hands.boundingSphere!.radius += 1.1
  // The point gesture travels farther than the spectator applause arc.
  // Only these instances need space for an overhead reach in tight cuts.
  for (const { upper, lower, cuff } of arms) {
    allowMotion(limbs, upper, 1.1)
    allowMotion(limbs, lower, 1.1)
    allowMotion(limbs, cuff, 1.1)
  }
  const rest = (mesh: InstancedMesh, index: number) => {
    const matrix = new Matrix4()
    mesh.getMatrixAt(index, matrix)
    return matrix
  }
  const bind = arms.map(({ upper, lower, cuff, fingers }, side) => {
    const a = rest(limbs, upper),
      b = rest(limbs, lower)
    const shoulder = new Vector3(0, -0.5, 0).applyMatrix4(a)
    const elbow = new Vector3(0, 0.5, 0).applyMatrix4(a)
    const forearm = new Vector3(0, 0.5, 0).applyMatrix4(b).sub(elbow).normalize()
    // A horizontal upper arm and a vertical forearm at full extension.
    const finish = new Vector3(0, 1, 0)
    const lift = Math.atan2(shoulder.y - elbow.y, Math.abs(elbow.z - shoulder.z)) * (side === 0 ? -1 : 1)
    return {
      a,
      b,
      upper,
      lower,
      cuff,
      cuffRest: rest(limbs, cuff),
      shoulder,
      elbow,
      forearm,
      finish,
      lift,
      digits: fingers.map((index, i) => {
        const matrix = rest(hands, index)
        const part = (i - 1) % 3
        return {
          index,
          matrix,
          part,
          hinge: new Vector3(0, 0, -0.5 / overlap).applyMatrix4(matrix),
          opposed: i === 14,
          flex:
            i === 0
              ? 0
              : i === 13
                ? 1.32
                : i === 14
                  ? side === 0
                    ? -0.99
                    : 0.99
                  : [1.23, 1.52, 1.05][part]!,
        }
      }),
    }
  })
  const curl = new Matrix4(),
    folded = new Matrix4(),
    turn = new Matrix4(),
    pose = new Matrix4(),
    pivot = new Vector3(),
    end = new Vector3()
  const target = new Vector3(),
    rotation = new Quaternion()
  let start = -Infinity,
    winner = -1,
    previous = -1,
    weight = 0
  const ease = (v: number) => {
    const t = Math.min(1, Math.max(0, v))
    return t * t * (3 - 2 * t)
  }
  function move(side: number, w: number) {
    const arm = bind[side]!
    turn.makeRotationX(w * arm.lift)
    pivot.copy(arm.shoulder).applyMatrix4(turn)
    turn.setPosition(pivot.subVectors(arm.shoulder, pivot))
    limbs.setMatrixAt(arm.upper, w ? pose.multiplyMatrices(turn, arm.a) : arm.a)
    end.copy(arm.elbow).applyMatrix4(turn)
    // Move the elbow clear of the tabletop before raising the wrist.
    target.lerpVectors(arm.forearm, arm.finish, w * w).normalize()
    turn.makeRotationFromQuaternion(rotation.setFromUnitVectors(arm.forearm, target))
    pivot.copy(arm.elbow).applyMatrix4(turn)
    turn.setPosition(pivot.subVectors(end, pivot))
    limbs.setMatrixAt(arm.lower, w ? pose.multiplyMatrices(turn, arm.b) : arm.b)
    limbs.setMatrixAt(arm.cuff, w ? pose.multiplyMatrices(turn, arm.cuffRest) : arm.cuffRest)
    // Curl the four fingers toward the palm after the hand leaves the desk.
    const close = ease((w - 0.26) / 0.74)
    for (const digit of arm.digits) {
      if (!digit.flex || digit.part === 0) folded.copy(turn)
      if (digit.flex) {
        // Oppose the thumb across the folded index and middle fingers.
        if (digit.opposed) curl.makeRotationY(digit.flex * ease((w - 0.55) / 0.45))
        else curl.makeRotationZ(-digit.flex * close)
        pivot.copy(digit.hinge).applyMatrix4(curl)
        curl.setPosition(pivot.subVectors(digit.hinge, pivot))
        folded.multiply(curl)
      }
      hands.setMatrixAt(digit.index, w ? pose.multiplyMatrices(folded, digit.matrix) : digit.matrix)
    }
    limbs.instanceMatrix.needsUpdate = hands.instanceMatrix.needsUpdate = true
  }
  return {
    event(e: StudioEvent) {
      if (e.kind === 'point' && (e.side === 0 || e.side === 1)) {
        start = e.tick
        winner = e.side
      } else if (e.kind === 'let' || e.kind === 'serve') start = -Infinity
    },
    frame({ tick, phase }: Snapshot) {
      if (!Number.isFinite(tick)) return
      if (tick < start || phase === 'rally' || phase === 'ready') start = -Infinity
      const t = (tick - start) / HZ
      const next = t < 1 ? ease((t - 0.055) / 0.29) * (1 - ease((t - 0.68) / 0.29)) : 0
      if (previous !== winner && weight > 0) move(previous, 0)
      if (next !== weight || (next > 0 && winner !== previous)) move(winner, next)
      previous = winner
      weight = next
      return winner === 0 ? weight : -weight
    },
  }
}
