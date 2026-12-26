import { ArenaLOD } from './visibility'
import { bindApplause } from './applause'
import { bindAudience } from './audience'
import { makeProduction, bindScore } from './production'
import { makeCrowd } from './crowd'
import { makeStands } from './stands'
import { InstancedMesh, type BufferGeometry, type Material } from 'three'
import type { CreateModule } from '../contracts'
import { Parts } from './batches'
import { makeCourt } from './court'
import { makeTable } from './table'

export const createModule: CreateModule = ({ scene, canvas }) => {
  const parts = new Parts()
  makeTable(parts)
  makeCourt(parts)
  makeStands(parts)
  const { locks, arms } = makeCrowd(parts, Boolean(canvas?.clientWidth && canvas.clientWidth < 900))
  makeProduction(parts)
  const root = parts.build()
  const applause = bindApplause(root, arms)
  const animate = bindAudience(root, locks)
  const updateScore = bindScore(root.getObjectByName('score-digits') as InstancedMesh)
  const arena = new ArenaLOD(root)
  scene.add(arena)
  return {
    event: applause?.event,
    frame(state) {
      const { score } = state
      animate?.(state)
      applause?.frame(state)
      updateScore(score[0], score[1])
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
