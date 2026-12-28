import { motion } from './sequence'
import {
  Color, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Vector3, Scene, WebGLRenderer, WebGLRenderTarget,
  type Material,
} from 'three'
import { TABLE, type StudioModule } from '../../src/contracts'
import { createModule as render } from '../../src/render'
import { createModule as lights } from '../../src/lighting'
import { createModule as animate } from '../../src/animation'
import { createModule as players } from '../../src/characters'
import { createModule as cloth } from '../../src/cloth'
import { createModule as arena } from '../../src/arena'
import { createModule as surfaces } from '../../src/materials'
import { BroadcastRig, type CameraCue } from '../../src/broadcast'
import { loadEngine } from '../../src/app/engine'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'

const root = document.querySelector('main')!
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
const canvas = renderer.domElement
root.append(canvas)
const scene = new Scene()
const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 120)
const ctx = { root, renderer, canvas, scene, camera }
const director = new BroadcastRig(1, camera)
const presenter = render(ctx)
const material = surfaces(ctx)
const animation = animate(ctx)
const modules: StudioModule[] = [presenter, material, matchBall(ctx, material), arena(ctx), lights(ctx), animation]
const actors = players(ctx)
modules.push(actors, cloth(ctx), paddles(ctx))
for (const m of modules) m.resize?.(innerWidth, innerHeight, 1)
const engine = await loadEngine()
const state = engine.reset(1)
const [near, far] = state.players
const ball = state.ball.position
const cues: Record<string, CameraCue> = {
  sideline: { shot: 'sideline', subjects: state.players },
  near: { shot: 'reaction', player: near.position, elapsed: 1 },
  far: { shot: 'reaction', player: far.position, elapsed: 1 },
  approach: { shot: 'approach', ball, impact: ball, relativeTime: -0.25 },
  follow: { shot: 'follow', ball, impact: ball, relativeTime: 0.25 },
  player: { shot: 'player', player: near.position, opponent: far.position },
}

// Render an unlit ID pass into a separate depth buffer for measurement only.
// Keep the production image on the canvas. Count only interior, visible pixels.
const mask = new WebGLRenderTarget(canvas.width, canvas.height)
const unlit = (id: number) => new MeshBasicMaterial({ color: new Color(id / 255, 0, 0), toneMapped: false })
const black = unlit(0)
const labels = actors.athletes.flatMap(({ meshes }, side) => [
  { mesh: meshes.skin, name: 'skin' + side }, { mesh: meshes.jersey, name: 'jersey' + side },
]).map((tag, i) => ({ ...tag, id: 48 * (i + 1), material: unlit(48 * (i + 1)) }))
// The venue LOD replaces its batches on first presentation. Label the
// active heads by name, stripping per-instance tints only in the ID pass.
const audience = unlit(240)
audience.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '')
}
const arms = unlit(224)
arms.onBeforeCompile = audience.onBeforeCompile
const original = new Map<Mesh, Material | Material[]>()
const pixels = new Uint8Array(canvas.width * canvas.height * 4)
const ids = new Uint8Array(pixels.length)
const gl = renderer.getContext()
let lensDraws = 0
scene.traverse(item => {
  if (item.name.startsWith('Gallery lamp ')) item.onBeforeRender = () => { lensDraws++ }
})
let review: ReturnType<typeof motion> | undefined
function inspect(view: string, gallery = false, moving = false) {
  const cut = moving ? (review ??= motion(engine, modules))(view) : undefined
  lensDraws = 0
  if (cut) director.frame(cut.cue, camera.aspect)
  else if (view === 'end') {
    // Calibration from the playing end, across the net toward the rear seats.
    camera.position.set(0.4, 1.56, 1.8)
    camera.lookAt(0, 2.1, -12)
    camera.fov = 15
    camera.updateProjectionMatrix()
  } else director.frame(cues[view], camera.aspect)
  const snapshot = cut?.state ?? state
  canvas.dataset.tick = String(snapshot.tick)
  for (const m of modules) m.frame?.(snapshot, 0, 0)
  presenter.present()
  canvas.dataset.lensDraws = String(lensDraws)
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const shadows = renderer.shadowMap.enabled
  try {
    scene.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return
      original.set(mesh, mesh.material)
      mesh.material = gallery && (mesh.name === 'gallery-heads' || mesh.name === 'crowd-heads')
        ? audience : gallery && (mesh.name === 'fabric-limb' || mesh.name === 'fabric-forearm')
          ? arms : labels.find(t => t.mesh === mesh)?.material ?? black
    })
    renderer.shadowMap.enabled = false
    renderer.setRenderTarget(mask)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(mask, 0, 0, canvas.width, canvas.height, ids)
  } finally {
    renderer.setRenderTarget(null)
    renderer.shadowMap.enabled = shadows
    original.forEach((m, mesh) => { mesh.material = m })
    original.clear()
  }
  const row = canvas.width * 4
  const regions = gallery ? [{ name: 'crowd', id: 240 }, { name: 'arms', id: 224 }, ...labels] : labels
  return regions.map(({ name, id }) => {
    const samples: number[] = []
    let clipped = 0
    for (let i = row + 4; i < ids.length - row - 4; i += 4) {
      if (ids[i] !== id || ids[i - 4] !== id || ids[i + 4] !== id ||
          ids[i - row] !== id || ids[i + row] !== id) continue
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
      if (Math.max(r, g, b) > 250) clipped++
      samples.push(0.2126 * r + 0.7152 * g + 0.0722 * b)
    }
    samples.sort((a, b) => a - b)
    const y = samples.length ? [0.1, 0.5, 0.9].map(q => Math.round(samples[Math.floor(samples.length * q)])) : []
    const p99 = Math.round(samples[Math.floor(samples.length * 0.99)] ?? 0)
    return { name, n: samples.length, y, clipped, p99 }
  })
}
Object.assign(window, { inspectLighting: inspect })
canvas.dataset.angles = 'ready'

function patchLuma(p: Vector3) {
  p.project(camera)
  const x = Math.round((1 + p.x) * canvas.width / 2)
  const y = Math.round((1 + p.y) * canvas.height / 2)
  let total = 0
  for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
    const i = (x + j + (y + k) * canvas.width) * 4
    total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
  }
  return Math.round(total / 25)
}

// Calibration pose on the actual skinned player. Pivot the boot about
// a toe or heel landmark, keeping the bottom of that end at floor level.
function inspectShoe(pitch: number, lift: number, roll = 0) {
  for (const m of modules) m.frame?.(state, 0, 0)
  scene.updateMatrixWorld(true)
  const actor = actors.athletes[1]
  actor.root.follow = undefined
  const foot = actor.bones.leftFoot
  const parent = foot.parent!
  const ankle = foot.getWorldPosition(new Vector3())
  const quat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)
  quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll))
  const pivot = roll ? new Vector3(-Math.sign(roll) * 0.049, -0.092, 0.058)
    : new Vector3(0, -0.092, pitch > 0 ? 0.175 : -0.065)
  pivot.applyQuaternion(quat)
  ankle.y = lift - pivot.y
  actor.bones.hips.position.y += ankle.y - foot.matrixWorld.elements[13]
  foot.quaternion.copy(parent.getWorldQuaternion(new Quaternion()).invert()).multiply(quat)
  camera.position.copy(ankle).add(new Vector3(0.94, 0.38, 0.04))
  camera.lookAt(ankle.x, 0.083, ankle.z + 0.06)
  camera.fov = 18
  camera.updateProjectionMatrix()
  presenter.present()
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  function value(z: number) {
    const p = new Vector3(0.065, -0.092, z).applyMatrix4(foot.matrixWorld)
    p.y = 0
    return patchLuma(p)
  }
  return [value(-0.025), value(0.142)]
}
// Sample the floor just outside the boot after inspectShoe. The x axis
// stays horizontal during a roll, so the probes never rotate into the shoe.
function soleEdge() {
  const foot = actors.athletes[1].bones.leftFoot
  const centre = new Vector3(0, -0.092, 0.058).applyMatrix4(foot.matrixWorld)
  return [0.061, 0.068, 0.085, 0.12].map(dx => patchLuma(new Vector3(centre.x + dx, 0, centre.z)))
}

function inspectPad(offset: number) {
  for (const m of modules) m.frame?.(state, 0, 0)
  camera.position.set(1.65, 0.15, 1.5 + offset)
  camera.lookAt(0.47, 0.07, 0.74)
  camera.fov = 15
  camera.updateProjectionMatrix()
  presenter.present()
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  // The nearest levelling foot ends at x=.568. Follow identical world
  // landmarks as the lens moves, away from the oblique edge of the bar.
  return [0.575, 0.582, 0.59, 0.6, 0.61, 0.65].map(x => patchLuma(new Vector3(x, 0, 0.745)))
}
Object.assign(window, { inspectShoe, soleEdge, inspectPad })

// Hold the same real blade at three heights. Aim across the surface to
// measure the contact without looking through the rubber or edge band.
function inspectBlade(z: number, lift: number, angle: number) {
  const blade = state.players[0]
  const top = TABLE.height
  // Drive the free hand from a controlled service pose. A normal reset
  // can place it beyond the end line, outside the sampled receiver.
  // Only animation sees the target so the ball cannot shade the patch.
  const position = { x: -0.23, y: top + lift + 0.015, z: 1.16 }
  Object.assign(blade.paddle, { x: 0.15, y: top + lift, z })
  Object.assign(blade.rotation, { x: -Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) })
  for (const m of modules) {
    m.frame?.(m === animation ? { ...state, server: 0, phase: 'ready', ball: { ...state.ball, position } } : state, 0, 0)
  }
  camera.position.set(0.98, 1.085, 1.4)
  camera.lookAt(0.15, 0.86, 1.22)
  camera.fov = 20
  camera.updateProjectionMatrix()
  presenter.present()
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const { leftHand, rightHand } = actors.athletes[0].bones
  const open = new Vector3(0, -0.068, 0.002).applyMatrix4(leftHand.matrixWorld)
  const grip = new Vector3(-0.008, 0, 0).applyMatrix4(rightHand.matrixWorld)
  return [patchLuma(new Vector3(0.15, top, 1.19)), patchLuma(new Vector3(0.15, top, 1.43)),
    patchLuma(new Vector3(grip.x, top, grip.z)), patchLuma(new Vector3(open.x, top, open.z))]
}
Object.assign(window, { inspectBlade })

// Sample fixed clear and penumbra rectangles in the 800×450 sideline shot.
// The two inner regions sit behind the planted players, clear of their shoes.
function shadowContrast() {
  function median(x: number, y: number, w: number, h: number) {
    const values = []
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
      const i = 4 * (col + (canvas.height - row - 1) * canvas.width)
      values.push(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2])
    }
    values.sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  }
  return [
    median(167, 298, 23, 21) - median(204, 299, 18, 20),
    median(614, 301, 20, 18) - median(575, 302, 21, 17),
  ]
}
Object.assign(window, { shadowContrast })

Object.assign(window, {
  shadowMode: (enabled: boolean) => {
    renderer.shadowMap.enabled = enabled
    inspect('wide', false, true)
    return shadowContrast()
  },
})

// Re-present the same pose without the near-field pass. This leaves
// the camera, material, depth buffer policy and source packet unchanged.
function measureImpact() {
  const receiver = scene.getObjectByName('Ball on rubber')!
  const visible = receiver.visible
  const unshaded = new Uint8Array(pixels.length)
  try {
    receiver.visible = false
    presenter.present()
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, unshaded)
  } finally {
    receiver.visible = visible
  }
  let loss = 0, peak = 0, count = 0, brightened = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const r = unshaded[i], g = unshaded[i + 1], b = unshaded[i + 2]
    const delta = 0.2126 * (r - pixels[i]) + 0.7152 * (g - pixels[i + 1]) + 0.0722 * (b - pixels[i + 2])
    // Exclude highlights on the white ball and mixed samples at its edge.
    if (r <= 95 || g >= 40 || b >= 80) continue
    if (delta < -1) brightened++
    loss += delta
    peak = Math.max(peak, delta)
    if (delta > 0.9) count++
  }
  return { peak, loss: loss / (canvas.width * canvas.height), count, brightened }
}
Object.assign(window, { measureImpact })
