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
  makeCrowd(parts, Boolean(canvas?.clientWidth && canvas.clientWidth < 900))
  const root = parts.build()
  scene.add(root)
  return {
    dispose() {
      root.removeFromParent()
      const geometries = new Set<BufferGeometry>()
      const materials = new Set<Material>()
      for (const mesh of root.children) {
        if (!(mesh instanceof InstancedMesh)) continue
        geometries.add(mesh.geometry)
        materials.add(mesh.material)
        mesh.dispose()
      }
      root.clear()
      geometries.forEach((item) => item.dispose())
      materials.forEach((item) => item.dispose())
    },
  }
}
