import type {
  CylinderGeometry,
  InstancedMesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import type { Snapshot, StudioEvent, StudioModule } from '../../src/contracts'
import { broadside } from './broadcast'

// Replay the same contact with the camera held on a patch of mesh over
// the stationary deck. Only the arena is mounted, no ball or score overlay.
export function netProbe(
  scene: Scene,
  camera: PerspectiveCamera,
  renderer: WebGLRenderer,
  arena: StudioModule,
) {
  // Captured on the pinned WASM build, seed 0. At zero-based step i use
  // (0, 0, .25, -1, .9, 0, +(i%60===59), +(i%240===0)).
  const contact: StudioEvent = {
    kind: 'net',
    tick: 395,
    side: 1,
    speed: 4.019270477331643,
    position: { x: 0.3973026081235224, y: 0.8449220997288134, z: -0.020000001 },
  }
  const sample = contact.tick + 6
  const gl = renderer.getContext()
  const rings = () => {
    const net = scene.getObjectByName('net-threads') as InstancedMesh<CylinderGeometry>
    return net.geometry.parameters.heightSegments
  }
  const draw = (tick: number) => {
    const state = {
      phase: 'rally',
      tick,
      score: [0, 0],
      ball: { position: contact.position },
    } as Snapshot
    arena.frame!(state, 1 / 60, 0)
    renderer.render(scene, camera)
    return state
  }
  const coverage = () => {
    broadside(camera)
    draw(sample)
    // In the fixed 1280x720 broadside, skip posts, borders and centre stripe.
    const pixels = new Uint8Array(6 * 69 * 4)
    gl.readPixels(637, 265, 6, 69, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let visible = 0
    for (let y = 0; y < 69; y++) {
      if (y >= 21 && y < 39) continue
      for (let x = 0; x < 6; x++) {
        if (pixels[4 * (6 * y + x)] > 90) {
          visible++
          break
        }
      }
    }
    return { visible, segments: rings(), triangles: renderer.info.render.triangles }
  }
  const first = coverage()
  camera.fov = 34
  camera.updateProjectionMatrix()
  camera.position.set(contact.position.x + 0.24, contact.position.y + 0.125, 0.22)
  camera.lookAt(contact.position.x, contact.position.y, 0)
  const read = (tick: number) => {
    draw(tick)
    const pixels = new Uint8Array(320 * 120 * 4)
    gl.readPixels(480, 300, 320, 120, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return pixels
  }
  function changed(a: Uint8Array, b: Uint8Array) {
    let count = 0
    for (let i = 2; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) count++
    return count
  }
  const still = read(sample)
  arena.event!(contact, draw(contact.tick))
  const flex = read(sample)
  const displaced = changed(still, flex)
  const held = changed(flex, read(sample))
  const settled = changed(still, read(contact.tick + 120))
  const segments = rings()
  return { first, segments, displaced, held, settled, last: coverage() }
}
