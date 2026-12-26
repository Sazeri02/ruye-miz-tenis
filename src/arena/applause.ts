import { allowPivot } from './visibility'
import { DynamicDrawUsage, type Group, type InstancedMesh, Matrix4, Vector3 } from 'three'
import { HZ, type Snapshot, type StudioEvent } from '../contracts'

const amplitude = 0.194
const poseRate = 24
export type Arm = { forearm: number; palm?: number; actor: number; side: number; sign: number }

// Precompute an elbow pivot and outward hinge direction per arm. Rotating the
// hand and sleeve as one rigid unit keeps wrist and elbow lengths unchanged.
export function bindApplause(root: Group, actors: Arm[], compact = false) {
  if (!actors.length) return
  const sleeves = root.getObjectByName(compact ? 'fabric-forearm' : 'fabric-limb') as InstancedMesh
  const hands = root.getObjectByName('fabric-oval') as InstancedMesh
  sleeves.instanceMatrix.setUsage(DynamicDrawUsage)
  const hinges = actors.map(({ forearm, palm, actor, side, sign }) => {
    const arm = new Matrix4(),
      hand = new Matrix4()
    sleeves.getMatrixAt(forearm, arm)
    if (palm !== undefined) hands.getMatrixAt(palm, hand)
    // In the gallery the hand is part of the sleeve geometry.
    const tip = new Vector3(0, 0.5, 0).applyMatrix4(arm)
    const elbow = new Vector3().setFromMatrixPosition(arm).multiplyScalar(2).sub(tip)
    allowPivot(sleeves, forearm, elbow, 2 * amplitude)
    if (palm !== undefined) allowPivot(hands, palm, elbow, 2 * amplitude)
    const outward = new Vector3(sign, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), (side * Math.PI) / 2)
    const axis = tip.sub(elbow).cross(outward).normalize()
    const delay = 0.14 + 0.046 * (actor % 9)
    const rate = 2.02 + 0.078 * (actor % 13)
    const count = 3 + (actor % 4)
    return { arm, hand, elbow, axis, forearm, palm, delay, rate, count }
  })
  const rotation = new Matrix4(),
    pose = new Matrix4(),
    offset = new Vector3()
  let triggered = -Infinity,
    previous = -1,
    active = false
  function event({ kind, tick }: StudioEvent) {
    if (kind === 'point' || kind === 'game' || kind === 'match') {
      triggered = tick
      previous = -1
    }
  }
  function frame({ tick, phase }: Snapshot) {
    if (!Number.isFinite(tick)) return
    if (phase === 'rally' || tick < triggered) triggered = -Infinity
    const step = Math.floor(tick / (HZ / poseRate))
    const t = step / poseRate - triggered / HZ
    const animate = t >= 0 && t < 3.6
    if (!animate && !active) return
    if (step === previous && active === animate) return
    previous = step
    active = animate
    for (const { arm, hand, axis, elbow, forearm, palm, delay, rate, count } of hinges) {
      const cycle = (t - delay) * rate
      // The two contact edges should actually meet on a presented pose.
      // Reserve one sample around each impact, including off-grid events.
      const halfContact = (0.5 * rate) / poseRate
      const beat = cycle - Math.floor(cycle)
      if (!animate || cycle <= 0 || cycle >= count || Math.min(beat, 1 - beat) <= halfContact) {
        sleeves.setMatrixAt(forearm, arm)
        if (palm !== undefined) hands.setMatrixAt(palm, hand)
        continue
      }
      // Slightly longer release, faster closing stroke.
      const travel = (beat - halfContact) / (1 - 2 * halfContact)
      const swing = travel - 0.32 * travel * (1 - travel)
      const angle = amplitude * (1 - Math.cos(2 * Math.PI * swing))
      rotation.makeRotationAxis(axis, angle)
      offset.copy(elbow).applyMatrix4(rotation).negate().add(elbow)
      rotation.setPosition(offset)
      sleeves.setMatrixAt(forearm, pose.multiplyMatrices(rotation, arm))
      if (palm !== undefined) hands.setMatrixAt(palm, pose.multiplyMatrices(rotation, hand))
    }
    sleeves.instanceMatrix.needsUpdate = true
    if (!compact) hands.instanceMatrix.needsUpdate = true
  }
  return { frame, event }
}
