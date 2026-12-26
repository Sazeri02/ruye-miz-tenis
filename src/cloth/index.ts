import { DynamicDrawUsage, Matrix4, Mesh, Vector3 } from 'three'
import type { StudioContext, StudioModule } from '../contracts'
import { createFabric, STEP, type Garment } from './fabric'

export type { Garment }
export type Quality = 'full' | 'reduced'

/**
 * Bind one Y-up garment after its rig has been positioned. Use independent
 * meshes with a static scale. Object motion supplies both linear acceleration
 * and local forces from the rotation of a torso, upper arm or thigh.
 */
export function bindGarment(mesh: Mesh, kind: Garment) {
  const source = mesh.geometry
  const scale = mesh.getWorldScale(new Vector3())
  if (Math.min(scale.x, scale.y, scale.z) <= 0) throw new RangeError('Expected positive garment scale')
  const geometry = source.clone()
  const fabric = createFabric(geometry, kind, scale)
  for (const key of ['position', 'normal']) {
    const attr = geometry.getAttribute(key)
    if ('setUsage' in attr) attr.setUsage(DynamicDrawUsage)
  }
  geometry.computeBoundingSphere()
  const pad = fabric.travel / Math.min(scale.x, scale.y, scale.z)
  geometry.boundingSphere!.radius += pad
  if (geometry.boundingBox) {
    geometry.computeBoundingBox()
    geometry.boundingBox.expandByScalar(pad)
  }
  mesh.geometry = geometry
  const pose = new Matrix4()
  const last = new Matrix4()
  const velocity = new Float64Array(12)
  const field = new Float64Array(12)
  const acceleration = new Vector3()
  const toLocal = new Matrix4()
  let interval = 0
  let remainder = 0
  let disposed = false
  let quiet = 0

  function sample() {
    mesh.updateWorldMatrix(true, false)
    pose.extractRotation(mesh.matrixWorld).copyPosition(mesh.matrixWorld)
  }
  sample()
  last.copy(pose)

  function reset() {
    if (disposed) return
    sample()
    last.copy(pose)
    interval = remainder = quiet = 0
    velocity.fill(0)
    field.fill(0)
    fabric.reset()
  }

  function update(dt: number, quality: Quality = 'full') {
    if (disposed || dt === 0) return
    if (!Number.isFinite(dt) || dt < 0 || dt > 0.1) return reset()
    sample()
    const m = pose.elements, p = last.elements
    if (Math.hypot(m[12]-p[12], m[13]-p[13], m[14]-p[14]) > 0.35) return reset()
    toLocal.copy(pose).setPosition(0, 0, 0).transpose()
    let moving = false
    for (let col = 0; col < 4; col++) {
      for (let axis = 0; axis < 3; axis++) {
        const a = col*4 + axis
        const k = col*3 + axis
        const v = (m[a] - p[a]) / dt
        // Midpoints of two velocity samples are separated by (dt + lastDt)/2.
        const f = interval ? 2 * (v - velocity[k]) / (interval + dt) : 0
        acceleration.setComponent(axis, f)
        velocity[k] = v
        if (Math.abs(f) > 0.01) moving = true
      }
      acceleration.applyMatrix4(toLocal).toArray(field, col*3)
    }
    last.copy(pose)
    interval = dt
    const wasAsleep = quiet >= 1
    quiet = moving ? 0 : quiet + dt
    if (quiet >= 1) {
      if (!wasAsleep) fabric.reset()
      remainder = 0
      return
    }
    // Limit work after hitches. Two simulation ticks per 60 Hz render.
    remainder = Math.min(4*STEP, remainder + dt)
    const steps = Math.floor((remainder + 1e-10) / STEP)
    remainder -= steps * STEP
    for (let i = 0; i < steps; i++) fabric.step(field, quality === 'full' ? 2 : 1)
    if (steps) fabric.publish()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (mesh.geometry === geometry) mesh.geometry = source
    fabric.dispose()
    geometry.dispose()
  }
  return { update, reset, dispose, particles: fabric.count }
}

/** Mark a render mesh via userData.cloth, or call bindGarment directly. */
export function createModule(ctx: StudioContext): StudioModule {
  const active = new Map<Mesh, ReturnType<typeof bindGarment>>()
  let quality: Quality = 'full'
  let rescan = 0
  function discover() {
    ctx.scene.traverse(object => {
      if (!(object instanceof Mesh) || active.has(object)) return
      const tag = object.userData.cloth
      if (tag !== 'jersey' && tag !== 'shorts' && tag !== 'sleeve') return
      active.set(object, bindGarment(object, tag))
    })
    for (const [mesh, fabric] of active) {
      let parent = mesh.parent
      while (parent && parent !== ctx.scene) parent = parent.parent
      if (!parent) {
        fabric.dispose()
        active.delete(mesh)
      }
    }
  }
  return {
    frame(_state, dt) {
      rescan -= dt
      if (rescan <= 0) {
        discover()
        rescan = 0.5
      }
      for (const fabric of active.values()) fabric.update(dt, quality)
    },
    resize(width) { quality = width < 768 ? 'reduced' : 'full' },
    dispose() {
      for (const fabric of active.values()) fabric.dispose()
      active.clear()
    },
  }
}
