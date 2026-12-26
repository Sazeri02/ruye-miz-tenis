import { DynamicDrawUsage, Mesh, SkinnedMesh, Vector3 } from 'three'
import type { StudioContext, StudioModule } from '../contracts'
import { innerLayer } from './waist'
import { motion } from './motion'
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
  const fabric = createFabric(geometry, kind, scale, kind === 'jersey' ? innerLayer(mesh) : undefined)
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
  const drive = motion(mesh, fabric.rest, fabric.particle)
  if (drive.bend.lengthSq()) fabric.publish(drive.bend)
  const lastPosition = mesh.getWorldPosition(new Vector3())
  const position = new Vector3()
  const average = new Float32Array(fabric.rest.length)
  let interval = 0
  let remainder = 0
  let disposed = false
  let quiet = 0

  function reset() {
    if (disposed) return
    mesh.getWorldPosition(lastPosition)
    drive.reset()
    interval = remainder = quiet = 0
    average.fill(0)
    fabric.reset(drive.bend)
  }

  function update(dt: number, quality: Quality = 'full') {
    if (disposed || dt === 0) return
    if (!Number.isFinite(dt) || dt < 0 || dt > 0.1) return reset()
    mesh.getWorldPosition(position)
    if (position.distanceTo(lastPosition) > 0.35) return reset()
    lastPosition.copy(position)
    const moving = drive.advance(dt, interval)
    interval = dt
    const wasAsleep = quiet >= 1
    quiet = moving ? 0 : quiet + dt
    if (quiet >= 1) {
      if (!wasAsleep) {
        fabric.reset(drive.bend)
        average.fill(0)
      }
      remainder = 0
      return
    }
    // Integrate the acceleration over each solver interval. A 240 Hz
    // display can otherwise lose half the impulses before a 120 Hz tick.
    const passes = quality === 'full' ? 2 : 1
    let available = Math.min(dt, 4*STEP - remainder)
    let steps = 0
    while (available > 1e-10) {
      const slice = Math.min(STEP - remainder, available)
      if (slice >= STEP - 1e-10 && remainder === 0) {
        fabric.step(drive.accelerations, passes)
        steps++
      } else {
        const ratio = slice / STEP
        for (let i = 0; i < average.length; i++) average[i] += ratio * drive.accelerations[i]
        remainder += slice
        if (remainder >= STEP - 1e-10) {
          fabric.step(average, passes)
          average.fill(0)
          remainder = 0
          steps++
        }
      }
      available -= slice
    }
    if (steps) fabric.publish(drive.bend)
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
      const tag = object.userData.cloth ?? (object instanceof SkinnedMesh ? object.name : null)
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
