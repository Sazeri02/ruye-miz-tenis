import {
  Bone, BoxGeometry, Color, Group, HalfFloatType, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene,
  SphereGeometry, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { TABLE, type Snapshot } from '../../src/contracts'
import { createModule } from '../../src/lighting'

const root = document.querySelector('main')!
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
const canvas = renderer.domElement
root.append(canvas)
const scene = new Scene()
scene.background = new Color(0x080d16)
const camera = new PerspectiveCamera(32, innerWidth / innerHeight, 0.05, 50)
camera.position.set(1.2, 3.55, 7.6)
camera.lookAt(0, 0.73, 0)
const mode = new URLSearchParams(location.search).get('view')
if (mode === 'wide' || mode === 'penumbra' || mode === 'vertical') {
  // Broadside test framing approximates the reviewed 31–32% table width.
  camera.position.set(10.2, 3.45, 0)
  camera.lookAt(0, 1.18, 0)
  camera.fov = 28
  camera.updateProjectionMatrix()
}
if (mode === 'probe') {
  camera.position.set(0, 1.12, 2.75)
  camera.lookAt(0, 1.08, 0.55)
  camera.fov = 25
  camera.updateProjectionMatrix()
  for (const side of [-1, 1]) {
    const sphere = new Mesh(new SphereGeometry(0.3, 96, 64),
      new MeshStandardMaterial({ color: 0xe9e9e9, roughness: side < 0 ? 0.045 : 0.28, metalness: 1 }))
    sphere.position.set(0.36 * side, TABLE.height + 0.3, 0.55)
    sphere.castShadow = true
    scene.add(sphere)
  }
}
if (mode === 'floor') {
  camera.position.set(0, 0.45, 3.9)
  camera.lookAt(0, 0.3, 0)
}
if (mode === 'side') {
  camera.position.set(4, 5.5, 2.5)
  camera.lookAt(1.65, 7.1, 0)
  camera.fov = 55
  camera.updateProjectionMatrix()
}
if (mode === 'lamp') {
  camera.position.set(3.75, 6.97, 0.56)
  camera.lookAt(2.16, 7.33, 0)
  camera.fov = 29
  camera.updateProjectionMatrix()
}
if (mode === 'ceiling') {
  camera.position.set(0, 1.4, 5)
  camera.lookAt(0, 6.7, 0)
  camera.fov = 80
  camera.updateProjectionMatrix()
}
const palette = new URLSearchParams(location.search).get('court')
const cool = palette === 'cool'
const teal = palette === 'teal'
function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, roughness = 0.64) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color, roughness }))
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
  return mesh
}
const { width: w, length: d, height: top, netHeight: net } = TABLE
box(26, 0.04, 28, 0, -0.02, 0, cool ? 0x35393d : teal ? 0x42605e : 0x9b2339, 0.79).name = 'floor'
box(w, 0.045, d, 0, top - 0.0225, 0, teal ? 0x333941 : 0x16517b, 0.52).name = 'table-fields'
if (new URLSearchParams(location.search).has('boards')) {
  const tint = new Color(teal ? 0xe14026 : 0x308ce9)
  const ribbon = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ toneMapped: false }), 4)
  ribbon.name = 'led-ribbon'
  for (let side = 0; side < 4; side++) {
    const half = side % 2 ? 4 : 6
    const yaw = side * Math.PI / 2
    const transform = new Matrix4().makeRotationY(yaw)
      .scale(new Vector3(side % 2 ? 12 : 8, 0.037, 0.012))
      .setPosition(-half * Math.sin(yaw), 0.75, -half * Math.cos(yaw))
    ribbon.setMatrixAt(side, transform)
    ribbon.setColorAt(side, tint)
  }
  scene.add(ribbon)
}
const lighting = createModule({ scene, renderer, canvas, root, camera })
box(0.003, 0.001, d, 0, top, 0, 0xe4eeff)
for (const sign of [-1, 1]) {
  box(0.02, 0.001, d, sign * (w - 0.02) / 2, top, 0, 0xe4eeff)
  box(w, 0.001, 0.02, 0, top, sign * (d - 0.02) / 2, 0xe4eeff)
  box(0.026, net + 0.09, 0.026, sign * (w / 2 + 0.15), top + net / 2 - 0.045, 0, 0x303642)
  box(0.035, 0.07, d - 0.08, sign * (w / 2 - 0.06), top - 0.08, 0, teal ? 0xd74f29 : 0x181d25)
  box(0.06, 0.72, 12, sign * 4, 0.36, 0, 0x243059)
  box(8, 0.72, 0.06, 0, 0.36, sign * 6, 0x243059)
  for (const side of [-1, 1]) {
    box(0.085, top - 0.05, 0.085, sign * 0.59, top / 2 - 0.025, side, 0x28303b)
    box(0.18, 0.13, 0.31, side * 0.37, 0.065, sign * 2.25, 0xe9e9e9)
  }
}
for (let i = 0; i < 9; i++) box(w + 0.3, 0.005, 0.003, 0, top + i * net / 9, 0, 0x191f25)
box(w + 0.3, 0.014, 0.006, 0, top + net, 0, 0xeff5fc)
const zero = { x: 0, y: 0, z: 0 }
const player = (z: number) => ({ position: { ...zero, z }, rotation: { ...zero, w: 1 }, paddle: zero })
const state: Snapshot = {
  tick: 0, score: [0, 0], games: [0, 0], phase: 'rally', server: 0,
  players: [player(2.25), player(-2.25)],
  ball: { position: { x: 0.22, y: top + TABLE.ballRadius + 0.018, z: 0.85 }, velocity: zero, spin: zero },
}
if (mode === 'wide') {
  state.ball.position = { x: 0, y: top + 0.115, z: 0.65 }
}
if (mode === 'edge') {
  const offsetMM = Number(new URLSearchParams(location.search).get('mm') ?? '0')
  const x = TABLE.width / 2
  state.ball.position = { x: x + offsetMM / 1000, y: top + 0.033, z: 0.85 }
  camera.position.set(x, 1.35, 1.03)
  camera.lookAt(x, top, 0.85)
  camera.fov = 17
  camera.updateProjectionMatrix()
}
const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 32, 16), new MeshStandardMaterial({ color: 0xfaf8f2 }))
ball.position.copy(state.ball.position)
ball.castShadow = true
scene.add(ball)
// Three vertical 18% cards behind each end line, facing the main camera.
// Measure equal poses on opposite sides without skin or kit colour bias.
const lanes = [-1, 0, 1].flatMap(x => [-2.25, 2.25].map(z => ({ x, z })))
if (mode === 'vertical') {
  scene.remove(ball)
  for (const { x, z } of lanes) box(0.01, 0.12, 0.12, x, 1.35, z, 0x767676, 1)
} else if (mode === 'meter') {
  scene.remove(ball)
  for (const x of [-0.6, 0, 0.6]) for (const z of [-1.2, -0.68, 0.68, 1.2]) {
    box(0.16, 0.01, 0.16, x, top + 0.005, z, 0x767676, 1)
  }
} else {
  lighting.frame?.(state, 1 / 60, 0)
}
const hdr = new URLSearchParams(location.search).has('hdr')
const target = hdr ? new WebGLRenderTarget(innerWidth, innerHeight, {
  type: HalfFloatType, samples: 4, resolveDepthBuffer: false,
}) : null
const output = new OutputPass()
output.renderToScreen = true
function present() {
  renderer.setRenderTarget(target)
  renderer.render(scene, camera)
  if (target) {
    renderer.setRenderTarget(null)
    output.render(renderer, target, target, 0, false)
  }
}
present()
const gl = renderer.getContext()
const sample = (x: number, y: number, z: number) => {
  const v = new Vector3(x, y, z).project(camera)
  const rgba = new Uint8Array(4)
  gl.readPixels((v.x + 1) * innerWidth / 2, (v.y + 1) * innerHeight / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
  return Array.from(rgba.slice(0, 3))
}
canvas.dataset.meter = JSON.stringify(mode === 'vertical'
  ? lanes.map(({ x, z }) => sample(x + 0.005, 1.35, z))
  : mode === 'meter'
  ? [-0.6, 0, 0.6].flatMap(x => [-1.2, -0.68, 0.68, 1.2].map(z => sample(x, top + 0.01, z)))
  : { ball: sample(ball.position.x, ball.position.y, ball.position.z), table: sample(0.35, top, 0.85), floor: [0, 0.35, 0.8, 1, 1.3].map(x => sample(x, 0, 0.36)) })
if (mode === 'wide') {
  const left = new Vector3(w / 2, top, -d / 2).project(camera)
  const right = new Vector3(w / 2, top, d / 2).project(camera)
  const fraction = Math.abs(left.x - right.x) * 0.5
  const readings: number[][] = []
  const dips: number[] = []
  for (let i = 0; i < 17; i++) {
    state.ball.position.z = 0.65 + i * 0.004
    ball.position.copy(state.ball.position)
    lighting.frame?.(state, 1 / 240, 0)
    present()
    readings.push(sample(ball.position.x, ball.position.y, ball.position.z))
    const strip = [-0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06]
    const level = (x: number, z: number) => {
      const [r, g, b] = sample(x, top, z)
      return r * 0.2126 + g * 0.7152 + b * 0.0722
    }
    const centre = Math.min(...strip.map(x => level(x, ball.position.z)))
    const adjacent = Math.min(...strip.map(x => level(x, ball.position.z + 0.14)))
    dips.push(Math.round(adjacent - centre))
  }
  canvas.dataset.wide = JSON.stringify({ fraction, readings, dips })
}
if (mode === 'edge') {
  canvas.dataset.stripe = JSON.stringify(sample(TABLE.width / 2 - 0.006, top + 0.0005, 0.865))
}
canvas.dataset.shadow = String(renderer.shadowMap.enabled)
canvas.dataset.probe = String(scene.environment !== null)
canvas.dataset.shadowSize = String((scene.getObjectByName('Court key') as import('three').SpotLight).shadow.map?.width ?? 0)
if (mode === 'switch') {
  const key = scene.getObjectByName('Court key') as import('three').SpotLight
  const frames = [true, false, true, false].map(enabled => {
    renderer.shadowMap.enabled = enabled
    lighting.frame?.(state, 1 / 60, 0)
    present()
    return {
      enabled, casting: key.castShadow, map: key.shadow.map?.width ?? 0,
      floor: sample(0, 0, 0.36), textures: renderer.info.memory.textures,
    }
  })
  canvas.dataset.frames = JSON.stringify(frames)
}
if (mode === 'restore') {
  const ext = gl.getExtension('WEBGL_lose_context')!
  const key = scene.getObjectByName('Court key') as import('three').SpotLight
  const frames: unknown[] = []
  let lostMap = false
  const read = () => ({
    display: sample(0.35, top, 0.85), shadow: key.shadow.map?.width,
    textures: renderer.info.memory.textures, error: gl.getError(), lostMap,
  })
  frames.push(read())
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lostMap = !key.shadow.map
    requestAnimationFrame(() => ext.restoreContext())
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lighting.resize?.(innerWidth, innerHeight, 1)
    lighting.frame?.(state, 1 / 60, 0)
    present()
    frames.push(read())
    if (frames.length < 3) requestAnimationFrame(() => ext.loseContext())
    else {
      lighting.dispose?.()
      canvas.dataset.frames = JSON.stringify({ frames, disposed: gl.getError() })
    }
  })
  ext.loseContext()
}
if (mode === 'torso') {
  const actor = new Group()
  actor.name = 'athlete-0'
  const chest = new Bone()
  chest.name = 'chest'
  chest.position.set(0, 1.4, 2)
  actor.add(chest)
  scene.add(actor)
  const values = [0, 1, 0].map(offset => {
    actor.position.x = offset
    present()
    return sample(-0.4125, 0, 2.5)
  })
  canvas.dataset.torso = JSON.stringify(values)
}
if (mode === 'stream') {
  const context = gl as WebGL2RenderingContext
  const upload = context.bufferSubData
  let bytes = 0
  context.bufferSubData = new Proxy(upload, {
    apply(target, receiver, args) {
      const data = args[2]
      if (data instanceof Float32Array) bytes += args[4] ? args[4] * data.BYTES_PER_ELEMENT : data.byteLength
      return Reflect.apply(target, receiver, args)
    },
  })
  const frames = [0, 0, 0.1, 0.1, 0.2, 0].map(offset => {
    bytes = 0
    state.ball.position.z = 0.85 + offset
    ball.position.copy(state.ball.position)
    lighting.frame?.(state, 1 / 60, 0)
    present()
    return bytes
  })
  context.bufferSubData = upload
  canvas.dataset.frames = JSON.stringify(frames)
}
if (mode === 'penumbra') {
  // Read a vertical cut through the near cast edge, away from legs and net.
  const rgb = new Uint8Array(4 * 32 * 48)
  gl.readPixels(440, 540 - 450, 32, 48, gl.RGBA, gl.UNSIGNED_BYTE, rgb)
  const values = Array.from({ length: 48 }, (_, row) => {
    let total = 0
    for (let column = 0; column < 32; column++) {
      const i = ((47 - row) * 32 + column) * 4
      total += 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2]
    }
    return Math.round(total / 32 * 10) / 10
  })
  canvas.dataset.cut = JSON.stringify(values)
}
if (mode === 'probe' && new URLSearchParams(location.search).has('boards')) {
  // Centre of the polished sphere at 1280×720. Capture the reflected strip
  // before the table image begins, excluding the background emitter.
  const pixels = new Uint8Array(25 * 4)
  gl.readPixels(370, 720 - 403, 1, 25, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const channel = teal ? 0 : 2
  const peak = Math.max(...pixels.filter((_, i) => i % 4 === channel))
  canvas.dataset.band = String(peak)
}
if (mode === 'deck') {
  camera.position.set(0, 0.46, 4.35)
  camera.lookAt(0, 0.27, 0)
  camera.fov = 25
  camera.updateProjectionMatrix()
  const contacts = scene.getObjectByName('Contact shadows')!
  const read = () => {
    present()
    return [-1, 1].map(sign => [0.84, 0.96, 1.08, 1.2, 1.32].map(x => {
      const [r, g, b] = sample(sign * x, 0, 0.12)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }))
  }
  contacts.visible = false
  const clear = read()
  contacts.visible = true
  const cast = read()
  canvas.dataset.deck = JSON.stringify(cast.map((edge, i) =>
    edge.map((v, j) => Math.round((1 - v / clear[i][j]) * 100))))
}
if (mode === 'travel' || mode === 'skip') {
  const floor = mode === 'skip'
  const contactX = floor ? 1.2 : -0.4
  const surface = floor ? 0 : top
  camera.position.set(contactX + 1.5, surface + 0.64, 1)
  camera.lookAt(contactX, surface + 0.11, 1)
  camera.fov = 16
  camera.updateProjectionMatrix()
  const contacts = scene.getObjectByName('Contact shadows')!
  const rows = Array.from({ length: 281 }, (_, i) => i - 140)
  const read = () => {
    present()
    return rows.map(mm => sample(contactX, surface, 1 + mm / 1000)[1])
  }
  const data = [0, 0.04, 0.08, 0.12, 0.16].map(lift => {
    ball.position.set(contactX, surface + TABLE.ballRadius + lift, 1)
    Object.assign(state.ball.position, ball.position)
    lighting.frame?.(state, 0, 0)
    contacts.visible = false
    const clear = read()
    contacts.visible = true
    const dip = read().map((v, i) => Math.max(0, clear[i] - v))
    const total = dip.reduce((a, b) => a + b)
    const mm = dip.reduce((a, b, i) => a + b * rows[i], 0) / total
    return { lift, mm, peak: Math.max(...dip) }
  })
  canvas.dataset.travel = JSON.stringify(data)
}
