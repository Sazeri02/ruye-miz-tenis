import { Vector3, type PerspectiveCamera } from 'three'
import { TABLE } from '../contracts'

// Fallback only. The broadcast director owns its own composition.
export function fitCourt(camera: PerspectiveCamera) {
  camera.position.set(1.25, 2.5, 5.4)
  camera.lookAt(0, .54, 0)
  camera.zoom = 1
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  let extent = 0
  const p = new Vector3()
  function bound(x: number, y: number, z: number) {
    p.set(x, y, z).project(camera)
    extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y))
  }
  for (const side of [-1, 1]) {
    bound(side * (TABLE.width / 2 + TABLE.netHeight), TABLE.height + TABLE.netHeight, 0)
    for (const end of [-1, 1]) {
      bound(side * TABLE.width / 2, TABLE.height, end * TABLE.length / 2)
      bound(side * .65, 0, end * 1.1)
    }
  }
  camera.zoom = .86 / extent
  camera.updateProjectionMatrix()
}
