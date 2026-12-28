import { Matrix4, Mesh, SkinnedMesh, Vector3 } from 'three'

export type LimbLoads = { left: Vector3, right: Vector3 }

/**
 * Difference affine transforms, then rotate the acceleration back to bind
 * space. Evaluating this field at a rest point includes angular motion
 * around joints even if the root is stationary.
 */
function tracker(mesh: Mesh, joint: number) {
  const pose = new Matrix4()
  let rotated = false
  const last = new Matrix4()
  const velocity = new Float64Array(12)
  const field = new Float64Array(12)
  const acceleration = new Vector3()
  const shift = new Vector3()
  const toLocal = new Matrix4()
  const world = new Matrix4()
  function sample() {
    if (mesh instanceof SkinnedMesh) {
      const bone = mesh.skeleton.bones[joint]
      bone.updateWorldMatrix(true, false)
      world.multiplyMatrices(bone.matrixWorld, mesh.skeleton.boneInverses[joint])
        .multiply(mesh.bindMatrix)
    } else {
      mesh.updateWorldMatrix(true, false)
      world.copy(mesh.matrixWorld)
    }
    pose.extractRotation(world).copyPosition(world)
  }
  function reset() {
    sample()
    last.copy(pose)
    velocity.fill(0)
    field.fill(0)
  }
  reset()
  function advance(dt: number, interval: number) {
    sample()
    const m = pose.elements, p = last.elements
    shift.set(m[12]-p[12], m[13]-p[13], m[14]-p[14])
    toLocal.copy(pose).setPosition(0, 0, 0).transpose()
    let moving = false
    rotated = false
    for (let col = 0; col < 4; col++) {
      for (let axis = 0; axis < 3; axis++) {
        const a = col*4 + axis
        const k = col*3 + axis
        const delta = m[a] - p[a]
        if (col < 3 && Math.abs(delta) > 1e-10) rotated = true
        const v = delta / dt
        const f = interval ? 2 * (v - velocity[k]) / (interval + dt) : 0
        acceleration.setComponent(axis, f)
        velocity[k] = v
        if (Math.abs(f) > 0.01) moving = true
      }
      acceleration.applyMatrix4(toLocal).toArray(field, col*3)
    }
    last.copy(pose)
    return moving
  }
  return { advance, reset, field, pose, shift, get rotated() { return rotated } }
}

export function motion(mesh: Mesh, rest: Float32Array, particle: Uint32Array, mobility: Float32Array, shorts = false) {
  const trackers = new Map<number, ReturnType<typeof tracker>>()
  const drivers: { field: Float64Array, i: number, w: number }[] = []
  const accelerations = new Float32Array(rest.length)
  const ids = mesh.geometry.getAttribute('skinIndex')
  const weights = mesh.geometry.getAttribute('skinWeight')
  const seen = new Uint8Array(rest.length / 3)
  for (let v = 0; v < particle.length; v++) {
    const j = particle[v]
    if (seen[j]) continue
    seen[j] = 1
    const skin = mesh instanceof SkinnedMesh
    for (let c = 0; c < (skin ? 4 : 1); c++) {
      const w = skin ? weights.getComponent(v, c) : 1
      if (!w) continue
      const id = skin ? ids.getComponent(v, c) : 0
      let driver = trackers.get(id)
      if (!driver) trackers.set(id, driver = tracker(mesh, id))
      // A pinned particle still contributes a joint to the relative
      // pose measurement, but the integrator ignores its acceleration.
      if (mobility[j]) drivers.push({ field: driver.field, i: 3*j, w })
    }
  }

  // Relative chest inclination and twist cancel translations and heading.
  // These are finite even when a paused athlete holds a bent stance.
  const bend = new Vector3()
  function joint(name: string, reference = false) {
    if (!(mesh instanceof SkinnedMesh)) return
    const index = mesh.skeleton.bones.findIndex(b => b.name.toLowerCase() === name)
    // A fully weighted panel still needs a parent reference for the joint.
    if (reference && index >= 0 && !trackers.has(index)) trackers.set(index, tracker(mesh,index))
    return trackers.get(index)?.pose
  }
  const left = joint(shorts ? 'leftupperleg' : 'leftupperarm')
  const right = joint(shorts ? 'rightupperleg' : 'rightupperarm')
  const hips = joint('hips', shorts && !!(left || right))
  const chest = shorts ? undefined : joint('chest', !!(left || right))
  const reference = shorts ? hips : chest
  const limbs = { left: new Vector3(), right: new Vector3() }
  const relative = new Matrix4()
  const inverse = new Matrix4()
  function limbFold(limb: Matrix4 | undefined, output: Vector3) {
    if (!limb) return
    relative.multiplyMatrices(inverse, limb)
    // A radial direction pointing up in the parent frame shortens that
    // side of the panel. The skew part measures signed axial twist and
    // stays continuous through a half turn.
    const e = relative.elements
    output.set(e[1], 0.5 * (e[8] - e[2]), e[9])
  }
  function measureBend() {
    if (reference && (left || right)) {
      inverse.copy(reference).invert()
      limbFold(left, limbs.left)
      limbFold(right, limbs.right)
    }
    if (!hips || !chest) return
    relative.copy(hips).invert().multiply(chest)
    const e = relative.elements
    // Both off-axis terms carry the same component from a diagonal
    // lean. Subtract them so a pure bend does not wind the torso.
    bend.set(e[4], 0.5 * (e[8] - e[2]), e[6])
  }
  measureBend()

  let poseChanged = false
  function advance(dt: number, interval: number) {
    let moving = false
    poseChanged = false
    // A shared translation leaves normals unchanged. Relative joint
    // translations alter the slope of every row spanning both bones.
    let shift: Vector3 | undefined
    for (const driver of trackers.values()) {
      moving = driver.advance(dt, interval) || moving
      shift ??= driver.shift
      poseChanged ||= driver.rotated || shift.distanceToSquared(driver.shift) > 1e-20
    }
    measureBend()
    accelerations.fill(0)
    if (moving) {
      for (const { field, i, w } of drivers) {
        for (let a = 0; a < 3; a++) {
          accelerations[i+a] += w * (field[a]*rest[i] + field[3+a]*rest[i+1]
            + field[6+a]*rest[i+2] + field[9+a])
        }
      }
    }
    return moving
  }
  function reset() {
    for (const driver of trackers.values()) driver.reset()
    measureBend()
  }
  return { advance, reset, accelerations, bend, limbs, get poseChanged() { return poseChanged } }
}
