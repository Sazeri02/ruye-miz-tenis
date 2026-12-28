import { type InstancedMesh, Matrix4, Vector3 } from 'three'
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
  compact = false,
) {
  const gl = renderer.getContext()
  const root = scene.getObjectByName('Arena') as LOD
  const shots = [
    'broadcast',
    'portrait',
    'end',
    compact ? 'celebration' : 'audience',
    'fist',
    'broadcast',
  ]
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
      case 'celebration':
        venue.event?.(
          { kind: 'point', side: 1, tick: i * 63 } as import('../../src/contracts').StudioEvent,
          {} as Snapshot,
        )
      // fall through to gallery
      case 'audience':
        camera.position.set(3.1, 1.8, 0)
        camera.lookAt(7, 1.73, 0.35)
        break
    }
    venue.frame?.(
      {
        score: [5 + i, 8],
        phase: shot === 'fist' || shot === 'celebration' ? 'point' : 'rally',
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

// Sample physical points along all three stripes and each vertical letter
// stem. A missing mark, swapped UVs, or reversed map would fail this probe.
export function printCoverage(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer) {
  camera.position.set(1.601, 2, 0)
  camera.lookAt(1.6, 0, 0)
  renderer.setSize(640, 360, false)
  renderer.render(scene, camera)
  const gl = renderer.getContext()
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
  const pixels = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const point = new Vector3()
  function grey(u: number, v: number) {
    point.set(1.6 - v, 0, -u).project(camera)
    const x = Math.floor(((point.x + 1) * w) / 2),
      y = Math.floor(((point.y + 1) * h) / 2)
    const i = 4 * (y * w + x)
    // Average across a small patch to reject individual grit texels.
    let sum = 0
    for (const row of [-1, 0, 1])
      for (const col of [-1, 0, 1]) {
        const j = i + 4 * (row * w + col)
        sum += pixels[j]! + pixels[j + 1]! + pixels[j + 2]!
      }
    return sum / 27
  }
  let samples = 0,
    worst = Infinity
  for (let i = -5; i <= 5; i++) {
    const v = i * 0.032
    const outside = (grey(-0.986, v) + grey(0.986, v)) * 0.5
    const u = -0.83 + 0.153 * (0.5 + v / 0.44)
    for (const stroke of [u, u + 0.175, u + 0.35, -0.187, 0.203, 0.719]) {
      samples++
      worst = Math.min(worst, outside - grey(stroke, v))
    }
  }
  return { samples, worst }
}

// Count matrix bytes passed to the WebGL API after initial allocation.
// Instrument only the isolated fixture context and restore its methods
// before any following frame, including on a failed render.
export function matrixUploads(
  scene: Scene,
  camera: PerspectiveCamera,
  renderer: WebGLRenderer,
  arena: StudioModule,
) {
  broadside(camera)
  renderer.setSize(640, 360, false)
  function draw(tick: number, phase: 'rally' | 'point') {
    arena.frame?.(
      { tick, phase, score: [0, 0], ball: { position: { x: 0.12, y: 1, z: 0.79 } } } as Snapshot,
      1 / 60,
      0,
    )
    renderer.render(scene, camera)
  }
  draw(0, 'rally')
  const matrices = new Set<unknown>()
  for (const child of scene.getObjectByName('Arena')!.children)
    matrices.add((child as import('three').InstancedMesh).instanceMatrix.array)
  const gl = renderer.getContext()
  const original = gl.bufferSubData
  let calls = 0,
    bytes = 0
  gl.bufferSubData = new Proxy(original, {
    apply(fn, ctx, args) {
      const data = args[2]
      if (matrices.has(data)) {
        calls++
        bytes += (args[4] ?? data.length) * data.BYTES_PER_ELEMENT
      }
      return Reflect.apply(fn, ctx, args)
    },
  })
  function sample(tick: number, phase: 'rally' | 'point') {
    calls = 0
    bytes = 0
    draw(tick, phase)
    return { calls, bytes }
  }
  try {
    const gaze = sample(8, 'rally'),
      track = sample(10, 'rally'),
      held = sample(10, 'rally')
    arena.event?.(
      { kind: 'point', side: 1, tick: 120 } as import('../../src/contracts').StudioEvent,
      {} as Snapshot,
    )
    const celebrate = sample(324, 'point'),
      paused = sample(324, 'point')
    return { gaze, track, held, celebrate, paused }
  } finally {
    gl.bufferSubData = original
  }
}

// Peak red/blue separation around the projected centreline of the far rail.
// Exclude the umpire and stay above the physical letters. A small camera
// offset changes the subpixel phase of the 15 mm graphite light source.
export function ribbonCoverage(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer) {
  const gl = renderer.getContext()
  const graphite = scene.getObjectByName('Arena')!.userData.venue === 'graphite'
  const width = 640,
    height = 360
  renderer.setSize(width, height, false)
  const data = new Uint8Array(4 * width * height)
  const rail = new Vector3()
  const digits = scene.getObjectByName('score-digits') as InstancedMesh
  const matrix = new Matrix4()
  const stroke = new Vector3()
  let strokes = 0,
    weakestStroke = 255
  let sampled = 0,
    visible = 0,
    worst = 255
  for (const shift of [-0.21, 0, 0.21]) {
    broadside(camera)
    camera.position.z += shift
    camera.lookAt(0, 1.25, 0)
    camera.updateMatrixWorld()
    renderer.render(scene, camera)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
    // Also inspect the six lit segments in each zero on the physical
    // scoreboard. A correct mask can still disappear behind its backing
    // when the bevel projects to less than one multisample.
    for (const first of [7, 21]) {
      for (let j = first; j < first + 6; j++) {
        digits.getMatrixAt(j, matrix)
        stroke.setFromMatrixPosition(matrix).project(camera)
        const x = Math.floor(((stroke.x + 1) * width) / 2)
        const y = Math.floor(((stroke.y + 1) * height) / 2)
        let peak = 0
        for (let v = y - 1; v <= y + 1; v++)
          for (let u = x - 1; u <= x + 1; u++) {
            const i = 4 * (v * width + u)
            peak = Math.max(peak, (data[i] + data[i + 1] + data[i + 2]) / 3)
          }
        weakestStroke = Math.min(weakestStroke, peak)
        strokes++
      }
    }
    for (const sign of [-1, 1])
      for (let j = 0; j < 96; j++) {
        rail.set(-4.275, 0.781, sign * (0.72 + j * 0.05)).project(camera)
        const x = Math.floor(((rail.x + 1) * width) / 2)
        const y = Math.floor(((rail.y + 1) * height) / 2)
        if (x < 0 || x >= width || y < 2 || y >= height - 2) throw Error('Rail outside test view')
        let peak = -255
        for (let sy = y - 2; sy <= y + 2; sy++) {
          const i = 4 * (sy * width + x)
          peak = Math.max(peak, (data[i]! - data[i + 2]!) * (graphite ? 1 : -1))
        }
        worst = Math.min(worst, peak)
        sampled++
        if (peak > 80) visible++
      }
  }
  return { sampled, visible, worst, strokes, weakestStroke }
}

// At compact resolution the far line is narrower than one pixel. Move the
// camera through nine subpixel phases without MSAA. Stay away from the net,
// centre line and corners so other white features cannot fill a missing line.
export function borderCoverage(scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer) {
  const gl = renderer.getContext()
  const width = 640,
    height = 360
  renderer.setSize(width, height, false)
  const data = new Uint8Array(width * height * 4)
  const point = new Vector3()
  function capture() {
    renderer.render(scene, camera)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
  }
  // First resolve the paint at 2 pixels/mm, looking straight down at a
  // 320 × 180 mm patch. This also catches inlays widened to mask dropouts.
  const elevation = 0.09 / Math.tan((camera.fov * Math.PI) / 360)
  const redAt = (x: number, y: number) => data[4 * (y * width + x)]!
  const widths = []
  camera.up.set(0, 0, -1)
  for (const sign of [-1, 1]) {
    const z = sign * (TABLE.length / 2 - 0.06)
    for (const x of [0, sign * (TABLE.width / 2 - 0.06)]) {
      camera.position.set(x, TABLE.height + elevation, z)
      camera.lookAt(x, TABLE.height, z)
      capture()
      let across = 0,
        along = 0
      for (let i = -140; i < 140; ++i) {
        if (redAt(320 + i, 180) > 150) across++
        if (redAt(260, 180 + i) > 150) along++
      }
      widths.push(across)
      if (x === 0) widths.push(along)
    }
  }
  camera.up.set(0, 1, 0)
  let sampled = 0,
    visible = 0,
    weakest = 255
  for (let phase = -4; phase <= 4; phase++) {
    camera.position.set(0.41, 2.9 + phase * 0.011, 6.05)
    camera.lookAt(0, 0.66, 0)
    capture()
    for (const end of [true, false]) {
      for (const sign of [-1, 1]) {
        for (let j = -48; j <= 48; j++) {
          if (Math.abs(j) < 7) continue
          const x = end ? j * 0.013 : sign * (TABLE.width / 2 - 0.01)
          // The tape projects about 0.45 m onto the far half from this
          // low angle. Start the sideline sweep beyond that projection.
          const z = end ? sign * (TABLE.length / 2 - 0.01) : Math.sign(j) * 0.51 + j * 0.015
          point.set(x, TABLE.height, z).project(camera)
          const col = Math.floor(((point.x + 1) * width) / 2)
          const row = Math.floor(((point.y + 1) * height) / 2)
          const red = (delta: number) => data[4 * (row * width + col + delta * (end ? width : 1))]!
          const peak = Math.max(red(-1), red(0), red(1))
          const contrast = peak - red((end ? 4 : -4) * sign)
          sampled++
          weakest = Math.min(weakest, contrast)
          if (contrast > 40) visible++
        }
      }
    }
  }
  return { sampled, visible, weakest, widths }
}
