import { allowPivot } from './visibility'
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Vector3 } from 'three'
import { HZ, type Snapshot } from '../contracts'

// Keep a bind pose so seeking, pausing and restarting a match never accumulate
// drift. The compact path limits movement to the first two rows.
export function bindAudience(
  root: Group,
  locks: Map<number, number>,
  scalps: number[],
  gaze: number[],
) {
  const heads = (root.getObjectByName('crowd-heads') ??
    root.getObjectByName('gallery-heads')) as InstancedMesh
  const hair = root.getObjectByName('fabric-hair') as InstancedMesh
  const extras = root.getObjectByName('fabric-oval') as InstancedMesh
  const layers = locks.size ? [heads, hair, extras] : [heads, hair]
  const observers = gaze.map((i) => {
    const pivot = new Vector3().fromArray(heads.instanceMatrix.array, i * 16 + 12)
    pivot.y -= 0.087
    // Bound the tracking term by the diagonal of the clamped ball box.
    // Add idle yaw and pitch, accounting for both extreme orientations.
    const distance = Math.hypot(pivot.x, pivot.z)
    const arc = 2 * ((Math.SQRT2 * 2 * 0.74) / distance + 0.049 + 0.042)
    allowPivot(heads, i, pivot, arc)
    allowPivot(hair, scalps[i]!, pivot, arc)
    const lock = locks.get(i)
    if (lock !== undefined) allowPivot(extras, lock, pivot, arc)
    // There is one hair instance per occupied seat in both LODs. Use
    // that stable index for idle timing and individual tracking gain.
    const seat = scalps[i]!
    const id = seat * 2.399963
    return {
      i,
      seat,
      lock,
      pivot,
      id,
      right: new Vector3(-pivot.z / distance, 0, pivot.x / distance),
      pan: (0.56 + 0.18 * Math.sin(id)) / (distance * distance),
      lift: (0.25 + 0.09 * Math.cos(id)) / distance,
      cadence: 0.86 + 0.12 * (seat % 7),
    }
  })
  const rest = layers.map((mesh) => {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    return mesh.instanceMatrix.array.slice()
  })
  const rotation = new Matrix4(),
    pose = new Matrix4(),
    offset = new Vector3()
  let previous = -1,
    lastTick = -1,
    previousX = NaN,
    previousY = NaN,
    previousZ = NaN,
    tracking = false
  return ({ tick, phase, ball }: Snapshot) => {
    const step = Math.floor(tick / (HZ / 24))
    if (!Number.isFinite(step)) return
    const seconds = step / 24
    const bx = phase === 'rally' ? Math.max(-2, Math.min(2, ball.position.x)) : 0
    const by = phase === 'rally' ? ball.position.y - 1 : 0
    const bz = phase === 'rally' ? Math.max(-2, Math.min(2, ball.position.z)) : 0
    // Sequential presentation samples the crowd at 24 Hz. A changed target
    // at the same tick, or an in-step rewind, is a seek and must be sampled now.
    const forward = tick > lastTick
    const repeated = tick === lastTick && previousX === bx && previousY === by && previousZ === bz
    lastTick = tick
    previousX = bx
    previousY = by
    previousZ = bz
    if (step === previous && tracking === (phase === 'rally') && (forward || repeated)) return
    previous = step
    tracking = phase === 'rally'
    for (const { i, seat, lock, pivot, id, right, pan, lift, cadence } of observers) {
      const { x, y, z } = pivot
      const yaw = (x * bz - z * bx) * pan + 0.049 * Math.sin(id + 0.83 * seconds)
      // Share the original pitch allowance between idle motion and a
      // small upward nod for a lob. Keep both inside the culling arc.
      const pitch =
        0.019 * Math.sin(1.5 * id + seconds * cadence) -
        Math.max(-0.023, Math.min(0.023, by * lift))
      rotation.makeRotationAxis(right, pitch)
      rotation.premultiply(pose.makeRotationY(yaw))
      offset.copy(pivot).applyMatrix4(rotation)
      rotation.setPosition(x - offset.x, y - offset.y, z - offset.z)
      for (let layer = 0; layer < (lock === undefined ? 2 : 3); layer++) {
        const index = layer === 2 ? lock! : layer === 1 ? seat : i
        pose.fromArray(rest[layer]!, 16 * index)
        layers[layer]!.setMatrixAt(index, pose.premultiply(rotation))
      }
    }
    for (const mesh of layers) mesh.instanceMatrix.needsUpdate = true
  }
}
