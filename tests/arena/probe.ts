import type { LOD, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { Snapshot, StudioModule } from '../../src/contracts'
import { broadside } from './broadcast'

// Compare full and culled draws through the same WebGL context across an
// actual camera cut. Read only synthetic fixture pixels, never save captures.
export function compareCuts(
  scene: Scene,
  camera: PerspectiveCamera,
  renderer: WebGLRenderer,
  venue: StudioModule,
) {
  const gl = renderer.getContext()
  const root = scene.getObjectByName('Arena') as LOD
  const shots = ['broadcast', 'portrait', 'end', 'audience', 'broadcast']
  function draw(shot: string, i: number) {
    camera.fov = 34
    camera.updateProjectionMatrix()
    switch (shot) {
      case 'broadcast':
        broadside(camera)
        break
      case 'end':
        camera.position.set(0, 3, 6)
        camera.lookAt(0, 0.67, 0)
        break
      case 'portrait':
        camera.position.set(-1.2, 1.4, 0.04)
        camera.lookAt(-3.68, 1.3, 0)
        break
      case 'audience':
        camera.position.set(3.1, 1.8, 0)
        camera.lookAt(7, 1.73, 0.35)
        break
    }
    venue.frame?.(
      {
        score: [5 + i, 8],
        phase: 'rally',
        tick: 110 + i * 63,
        ball: { position: { x: 0.28, y: 1, z: i % 2 ? -1.2 : 1.2 } },
      } as Snapshot,
      1 / 60,
      0,
    )
    renderer.render(scene, camera)
    const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data)
    return { data, triangles: renderer.info.render.triangles }
  }
  root.autoUpdate = false
  const full = shots.map(draw)
  root.autoUpdate = true
  return shots.map((shot, i) => {
    const { data, triangles } = draw(shot, i)
    const reference = full[i]!
    let changed = 0
    for (let j = 0; j < data.length; j++) if (Math.abs(data[j]! - reference.data[j]!) > 1) changed++
    return { shot, triangles, total: reference.triangles, changed }
  })
}
