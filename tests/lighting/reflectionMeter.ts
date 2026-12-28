import {
  InstancedMesh, Light, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three'
import { createModule as arena } from '../../src/arena'
import { createLighting } from '../../src/lighting'
import { height, railX } from '../../src/lighting/ceiling'

// Isolate just the reflected banks on the production floor shader. A
// deliberately polished test surface makes even a small offset measurable.
export function readBanks() {
  const renderer = new WebGLRenderer()
  renderer.setSize(960, 540)
  const scene = new Scene()
  const camera = new PerspectiveCamera(80, 16 / 9, .05, 60)
  camera.up.set(0, 0, -1)
  const ctx = { scene, camera, renderer, canvas: renderer.domElement, root: document.body }
  const venue = arena(ctx)
  const rig = createLighting(ctx, 'high')
  try {
    const floor = scene.getObjectByName('floor') as InstancedMesh
    const deck = scene.getObjectByName('table-fields')!
    const finish = floor.material as MeshStandardMaterial
    finish.metalness = 1
    finish.roughness = .09
    scene.traverse(item => {
      if (item instanceof Light || item instanceof Mesh && item !== floor) item.layers.disableAll()
    })
    const gl = renderer.getContext()
    const pixels = new Uint8Array(5 * 5 * 4)
    function sample(x: number, z: number, blocker: boolean) {
      camera.position.set(x, 5, z)
      camera.lookAt(x, 0, z)
      // The deck stays off the camera layer even when it blocks a reflection.
      deck.visible = blocker
      renderer.render(scene, camera)
      const readings = []
      for (const a of [-railX, railX]) for (const b of [-3.8, -1.9, 0, 1.9, 3.8]) {
        // The camera-to-virtual-light segment crosses y = 0 here.
        const point = camera.position.clone().lerp(new Vector3(a, -height, b), 5 / (5 + height))
        const p = point.project(camera)
        gl.readPixels(Math.round(480 * (1 + p.x)) - 2, Math.round(270 * (1 + p.y)) - 2,
          5, 5, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        let green = 0
        for (let i = 1; i < pixels.length; i += 4) green += pixels[i]
        readings.push(Math.round(green / 25))
      }
      return readings
    }
    return [-1, 1].map(s => ({
      open: sample(2 * s, 5 * s, false), covered: sample(2 * s, 5 * s, true),
      blocked: s === 1 ? 0 : 9, error: gl.getError(),
    }))
  } finally {
    rig.dispose?.()
    venue.dispose?.()
    renderer.dispose()
  }
}
