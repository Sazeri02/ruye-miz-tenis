import { bindBlink } from './portrait'
import { bindTension } from './thread'
import { filterThread } from './screw'
import { bindHead, bindSignal } from './official'
import { venueFor, type ArenaOptions } from './venue'
export type { ArenaOptions } from './venue'
import { ArenaLOD } from './visibility'
import { bindApplause } from './applause'
import { bindAudience } from './audience'
import { makeProduction, bindScore } from './production'
import { makeCrowd } from './crowd'
import { makeStands } from './stands'
import { InstancedMesh, type BufferGeometry, type Material } from 'three'
import type { StudioContext, StudioModule } from '../contracts'
import { Parts } from './batches'
import { makeCourt } from './court'
import { makeTable } from './table'

export function createModule(
  { scene, canvas, renderer }: StudioContext,
  options: ArenaOptions = {},
): StudioModule {
  const venue = venueFor(canvas, options)
  const parts = new Parts()
  makeTable(parts, venue)
  makeCourt(parts, venue)
  makeStands(parts, venue)
  const { locks, arms, scalps, gallery, gaze } = makeCrowd(
    parts,
    Boolean(canvas?.clientWidth && canvas.clientWidth < 900),
    venue,
  )
  const { head, arms: signals } = makeProduction(parts)
  const root = parts.build()
  filterThread(root.getObjectByName('alloy-screw') as InstancedMesh)
  filterThread(root.getObjectByName('alloy-eyelet') as InstancedMesh, 0.006)
  const tension = bindTension(root.getObjectByName('net-threads') as InstancedMesh)
  const signal = bindSignal(root, signals)
  const blink = bindBlink(root.getObjectByName('face-head') as InstancedMesh)
  const watch = bindHead(root, head)
  const applause = bindApplause(root, arms)
  const galleryApplause = bindApplause(root, gallery, true)
  const animate = bindAudience(root, locks, scalps, gaze)
  const updateScore = bindScore(root.getObjectByName('score-digits') as InstancedMesh)
  const arena = new ArenaLOD(root, renderer)
  arena.userData.venue = venue.name
  scene.add(arena)
  return {
    event(e) {
      tension.event(e)
      signal.event(e)
      applause?.event(e)
      galleryApplause?.event(e)
    },
    frame(state) {
      tension.frame(state.tick)
      blink(state.tick)
      animate?.(state)
      watch(state, signal.frame(state))
      applause?.frame(state)
      galleryApplause?.frame(state)
      updateScore(state)
    },
    dispose() {
      arena.removeFromParent()
      arena.disposeBuffers()
      const geometries = new Set<BufferGeometry>()
      const materials = new Set<Material>()
      for (const mesh of arena.children) {
        if (!(mesh instanceof InstancedMesh)) continue
        geometries.add(mesh.geometry)
        materials.add(mesh.material)
        mesh.dispose()
      }
      arena.clear()
      geometries.forEach((item) => item.dispose())
      materials.forEach((item) => item.dispose())
    },
  }
}
