import type { PerspectiveCamera } from 'three'

// Test-only broadside composition. The host retains its own camera rig.
export function broadside(camera: PerspectiveCamera) {
  camera.position.set(9.1, 4.84, 0)
  camera.lookAt(0, 1.25, 0)
  camera.fov = 29.5
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
