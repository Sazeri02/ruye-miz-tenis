import { DynamicDrawUsage, Mesh, SkinnedMesh, Vector3, type Object3D, type PerspectiveCamera } from 'three'
import type { StudioContext, StudioModule } from '../contracts'
import { innerLayer, seatHem } from './waist'
import type { SectionCache } from './thigh'
import { fitKnit } from './knit'
import { fitCollar } from './collar'
import { motion } from './motion'
import { createFabric, STEP, type Garment } from './fabric'

export type { Garment }
export type Quality = 'full' | 'reduced' | 'distant'

/** Approximate garment span in CSS pixels with dead bands at both cuts. */
export function clothQuality(pixels: number, current: Quality): Quality {
  if (pixels < (current === 'distant' ? 125 : 100)) return 'distant'
  if (pixels < (current === 'full' ? 195 : 225)) return 'reduced'
  return 'full'
}

/**
 * Bind one Y-up garment after its rig has been positioned. Use independent
 * meshes with a static scale. Object motion supplies both linear acceleration
 * and local forces from the rotation of a torso, upper arm or thigh.
 */
export function bindGarment(mesh: Mesh, kind: Garment) {
  return bind(mesh, kind)
}

function bind(mesh: Mesh, kind: Garment, cache?: SectionCache) {
  const source = mesh.geometry
  const scale = mesh.getWorldScale(new Vector3())
  if (Math.min(scale.x, scale.y, scale.z) <= 0) throw new RangeError('Expected positive garment scale')
  const geometry = source.clone()
  if (kind === 'jersey') fitCollar(mesh, geometry)
  const lower = kind === 'jersey' ? innerLayer(mesh) : undefined
  if (lower) seatHem(mesh, geometry, lower)
  fitKnit(mesh, geometry, scale)
  const fabric = createFabric(geometry, kind, scale, lower, mesh, cache)
  for (const key of ['position', 'normal']) {
    const attr = geometry.getAttribute(key)
    if ('setUsage' in attr) attr.setUsage(DynamicDrawUsage)
  }
  geometry.computeBoundingSphere()
  const pad = fabric.travel / Math.min(scale.x, scale.y, scale.z)
  geometry.boundingSphere!.radius += pad
  mesh.geometry = geometry
  const drive = motion(mesh, fabric.rest, fabric.particle, fabric.weight, kind === 'shorts')
  if (drive.bend.lengthSq() || drive.limbs.left.lengthSq() || drive.limbs.right.lengthSq()) {
    fabric.publish(drive.bend, drive.limbs)
  }
  const lastPosition = mesh.getWorldPosition(new Vector3())
  const position = new Vector3()
  const average = new Float32Array(fabric.rest.length)
  geometry.computeBoundingBox()
  const span = geometry.boundingBox!.getSize(new Vector3()).y * scale.y
  const center = geometry.boundingBox!.getCenter(new Vector3())
  geometry.boundingBox!.expandByScalar(pad)
  let lod: Quality = 'full'
  let stepSize = STEP
  function select(camera: PerspectiveCamera, height: number) {
    position.copy(center).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    const pixels = span * height * camera.projectionMatrix.elements[5] / (2*Math.max(0.01, -position.z))
    lod = clothQuality(pixels, lod)
    return lod
  }
  let interval = 0
  let remainder = 0
  let disposed = false
  let quiet = 1
  // Filter pose loads before projecting vertices. This lets the joints
  // release a fold gradually while keeping the contact limits intact.
  const bend = drive.bend.clone()
  const limbs = { left: drive.limbs.left.clone(), right: drive.limbs.right.clone() }
  const relaxation = kind === 'jersey' ? 0.030 : 0.022
  function settle() {
    bend.copy(drive.bend)
    limbs.left.copy(drive.limbs.left)
    limbs.right.copy(drive.limbs.right)
    average.fill(0)
    fabric.reset(drive.bend, drive.limbs)
  }

  function reset() {
    if (disposed) return
    mesh.getWorldPosition(lastPosition)
    drive.reset()
    interval = remainder = 0
    quiet = 1
    settle()
  }

  function update(dt: number, quality: Quality = 'full') {
    if (disposed || dt === 0) return
    if (!Number.isFinite(dt) || dt < 0 || dt > 0.1) return reset()
    mesh.getWorldPosition(position)
    if (position.distanceTo(lastPosition) > 0.35) return reset()
    lastPosition.copy(position)
    const moving = drive.advance(dt, interval)
    interval = dt
    const nextStep = quality === 'distant' ? 2*STEP : STEP
    if (nextStep !== stepSize) {
      // Preserve solver phase and the accumulated change in velocity.
      // "average" is already divided by the old step duration.
      if (remainder) {
        const ratio = stepSize / nextStep
        for (let i = 0; i < average.length; i++) average[i] *= ratio
      }
      remainder *= nextStep / stepSize
      stepSize = nextStep
    }
    const wasAsleep = quiet >= 1
    const newPose = wasAsleep && (bend.distanceToSquared(drive.bend) > 1e-10 ||
      limbs.left.distanceToSquared(drive.limbs.left) > 1e-10 ||
      limbs.right.distanceToSquared(drive.limbs.right) > 1e-10)
    quiet = moving || newPose ? 0 : quiet + dt
    if (quiet >= 1) {
      if (!wasAsleep) settle()
      else if (drive.poseChanged) fabric.shade()
      // A sleeping garment still shares the simulation phase, so an
      // impulse on the next display frame lands in the correct tick.
      remainder = (remainder + dt) % stepSize
      if (stepSize - remainder < 1e-10) remainder = 0
      return
    }
    // Integrate the acceleration over each solver interval. A 240 Hz
    // display can otherwise lose half the impulses before a 120 Hz tick.
    const passes = quality === 'full' ? 2 : 1
    // The app can advance sixteen 240 Hz ticks in one frame. Preserve
    // the existing fractional step even on a frame at that ceiling.
    // This bounds the work at eight 120 Hz or four 60 Hz steps.
    let available = Math.min(dt, 8*STEP)
    let steps = 0
    while (available > 1e-10) {
      const slice = Math.min(stepSize - remainder, available)
      if (slice >= stepSize - 1e-10 && remainder === 0) {
        fabric.step(drive.accelerations, passes, stepSize)
        steps++
      } else {
        const ratio = slice / stepSize
        for (let i = 0; i < average.length; i++) average[i] += ratio * drive.accelerations[i]
        remainder += slice
        if (remainder >= stepSize - 1e-10) {
          fabric.step(average, passes, stepSize)
          average.fill(0)
          remainder = 0
          steps++
        }
      }
      available -= slice
    }
    // Integrate even a partial display interval, but upload positions
    // only when the fabric solver advances. Cuts bypass this lag in reset.
    const response = 1 - Math.exp(-dt / relaxation)
    bend.lerp(drive.bend, response)
    limbs.left.lerp(drive.limbs.left, response)
    limbs.right.lerp(drive.limbs.right, response)
    if (steps) fabric.publish(bend, limbs)
    else if (drive.poseChanged) {
      // A faster display still skins the mesh every frame. Reorient
      // the visible normals without advancing inertia or uploading positions.
      fabric.shade()
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (mesh.geometry === geometry) mesh.geometry = source
    fabric.dispose()
    geometry.dispose()
  }
  return { update, select, reset, dispose, particles: fabric.count }
}

/** Mark a render mesh via userData.cloth, or call bindGarment directly. */
export function createModule(ctx: StudioContext): StudioModule {
  const active = new Map<Mesh, ReturnType<typeof bindGarment>>()
  let mobile = false
  let height = 0
  let rescan = 0
  let lastTick = -1
  const athletes = new Set<Object3D>()
  function discover() {
    const cache: SectionCache = new Map()
    athletes.clear()
    ctx.scene.traverse(object => {
      if (object.name === 'athlete-0' || object.name === 'athlete-1') {
        // On first discovery the elapsed time can be zero. Retarget
        // before visiting the garments so the initial bind sees this pose.
        object.updateMatrixWorld(true)
        athletes.add(object)
      }
      if (!(object instanceof Mesh) || active.has(object)) return
      const tag = object.userData.cloth ?? (object instanceof SkinnedMesh ? object.name : null)
      if (tag !== 'jersey' && tag !== 'shorts' && tag !== 'sleeve') return
      active.set(object, bind(object, tag, cache))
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
    frame(state, dt) {
      const rewind = state.tick < lastTick
      lastTick = state.tick
      rescan -= Number.isFinite(dt) ? dt : 0
      if (rescan <= 0) {
        discover()
        rescan = 0.5
      } else {
        for (const root of athletes) if (root.parent) root.updateMatrixWorld(true)
      }
      for (const fabric of active.values()) {
        if (rewind) {
          fabric.reset()
          continue
        }
        const quality = ctx.camera && height ? fabric.select(ctx.camera, height) : 'full'
        fabric.update(dt, mobile && quality === 'full' ? 'reduced' : quality)
      }
    },
    resize(width, cssHeight) {
      mobile = width < 768
      height = cssHeight
    },
    dispose() {
      for (const fabric of active.values()) fabric.dispose()
      active.clear()
      athletes.clear()
    },
  }
}
