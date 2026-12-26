import { type Group, type InstancedMesh, Matrix4, Vector3 } from 'three'
import { HZ, type Snapshot } from '../contracts'
import { COURT } from './court'

// Record the official's indices as the production equipment is modelled.
// The pose bank for each material can also contain spectators and props.
export type Joint = [batch: string, index: number]

export function bindHead(root: Group, pieces: Joint[]) {
  const joints = pieces.map(([name, index]) => {
    const mesh = root.getObjectByName(name) as InstancedMesh
    const rest = new Matrix4()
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
  return ({ phase, tick, server, ball }: Snapshot) => {
    if (!Number.isFinite(tick)) return
    const time = Math.floor(tick / (HZ / 30)) / 30
    const target = phase === 'rally' ? ball?.position : undefined
    const distance = Math.max(2.2, (target?.x ?? 0) - neck.x)
    const depth = target?.z ?? (phase === 'ready' ? (server === 0 ? 1.68 : -1.68) : 0)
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
