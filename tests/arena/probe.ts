import { Vector3 } from 'three'
import { TABLE } from '../../src/contracts'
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
  const shots = ['broadcast', 'portrait', 'end', 'audience', 'fist', 'broadcast']
  function draw(shot: string, i: number) {
    camera.fov = 34
    camera.updateProjectionMatrix()
    switch (shot) {
      case 'broadcast':
        broadside(camera)
        break
      case 'fist':
        camera.position.set(-2.92, 1.674, 0.48)
        camera.lookAt(-3.73, 1.674, 0.48)
        venue.event?.(
          { kind: 'point', side: 0, tick: i * 63 } as import('../../src/contracts').StudioEvent,
          {} as Snapshot,
        )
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
        phase: shot === 'fist' ? 'point' : 'rally',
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

// Sample all columns of the projected centre stripe, excluding the net and
// end lines. A row of fully unpainted field indicates a subpixel dropout.
export function stripeCoverage(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer) {
  camera.position.set(1.73, 4.3, 6.4)
  camera.lookAt(0, 0.73, 0)
  renderer.setSize(640, 360, false)
  renderer.render(scene, camera)
  const gl = renderer.getContext()
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
  const data = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
  let sampled = 0,
    visible = 0
  for (const sign of [-1, 1]) {
    const a = new Vector3(0, TABLE.height, sign * 0.34).project(camera)
    const b = new Vector3(0, TABLE.height, sign * 1.22).project(camera)
    const first = Math.ceil(((1 + Math.min(a.y, b.y)) / 2) * h)
    const last = Math.floor(((1 + Math.max(a.y, b.y)) / 2) * h)
    for (let y = first; y < last; y++) {
      const t = ((2 * (y + 0.5)) / h - 1 - a.y) / (b.y - a.y)
      const x = Math.floor(((1 + a.x + t * (b.x - a.x)) * w) / 2)
      const red = (i: number) => data[4 * (y * w + x + i)]!
      const peak = Math.max(red(-1), red(0), red(1))
      if (peak > (red(-4) + red(4)) / 2 + 15) visible++
      sampled++
    }
  }
  return { sampled, visible }
}

// Interior samples must be unchanged when rails beneath an opaque tabletop
// are hidden. Omit the net and screen boundary. Use the studio sideline pose.
export function apronOcclusion(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer) {
  renderer.setSize(640, 360, false)
  camera.position.set(12, 7.2, 0)
  camera.lookAt(0, 1.31, 0)
  camera.fov = 21.435
  camera.near = 0.04
  camera.far = 120
  camera.updateProjectionMatrix()
  const gl = renderer.getContext()
  const apron = scene.getObjectByName('apron-block-shadow')!
  function capture(visible: boolean) {
    apron.visible = visible
    renderer.render(scene, camera)
    const data = new Uint8Array(640 * 360 * 4)
    gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, data)
    return data
  }
  const absent = capture(false)
  const present = capture(true)
  let sampled = 0,
    leaked = 0
  for (let y = 194; y < 237; y++) {
    if (Math.abs(214 - y) < 2) continue
    const edge = Math.round(229 - 0.2 * (y - 191))
    for (let dx = 3; dx < 16; dx++) {
      for (const x of [edge + dx, 639 - edge - dx]) {
        const base = 4 * (x + (359 - y) * 640)
        sampled++
        for (let c = 0; c < 3; c++) {
          if (Math.abs(absent[base + c]! - present[base + c]!) > 2) {
            leaked++
            break
          }
        }
      }
    }
  }
  return { sampled, leaked }
}
