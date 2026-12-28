import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  Color,
  Mesh,
  PlaneGeometry,
  CylinderGeometry,
  SphereGeometry,
  MeshStandardMaterial,
  ACESFilmicToneMapping,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createModule } from '../../src/characters'
import type { Snapshot, StudioModule, CreateModule } from '../../src/contracts'

import { replay } from './replay'
const query = new URLSearchParams(location.search)
const canvas = document.querySelector('canvas')!
const scene = new Scene()
scene.background = new Color(0x414953)
const camera = new PerspectiveCamera(27, 1, 0.01, 25)
const renderer = new WebGLRenderer({ canvas, antialias: true })
renderer.toneMapping = ACESFilmicToneMapping
renderer.shadowMap.enabled = true
const context = {
  scene,
  renderer,
  camera,
  canvas,
  root: document.body,
}
canvas.style.width = '100vw'
if (query.has('materials')) {
  const providers = import.meta.glob<{ createModule: CreateModule }>(
    '../../src/materials/index.ts',
    { eager: true },
  )
  for (const provider of Object.values(providers))
    provider.createModule(context)
}
const module = createModule(context)
canvas.dataset.material = module.athletes[0].meshes.jersey.material.type
module.resize?.(query.has('compact') ? 390 : 1100, innerHeight, 1)
const trace = query.get('trace')
const palm = query.has('palm')
const free = query.has('free')
const side = query.get('side') === '0' ? 0 : 1
const players = [0, 1].map((i) => ({
  position: { x: 0, y: 0, z: i === 0 ? 1.95 : -1.95 },
  paddle: { x: i === 0 ? 0.35 : -0.35, y: 1.18, z: i === 0 ? 1.48 : -1.48 },
  rotation: { x: 0, y: 1 - i, z: 0, w: i },
}))
const state = {
  players,
  tick: 0,
  phase: 'rally',
  ball: {
    position: { x: 0, y: 1, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    spin: { x: 0, y: 0, z: 0 },
  },
} as Snapshot
if (query.has('blink')) {
  state.phase = 'point'
  state.tick = (side === 0 ? 592 : 881) + Number(query.get('blink'))
}
if (query.has('look')) state.ball.position.x = Number(query.get('look'))
if (palm) {
  state.phase = 'ready'
  state.server = side
  state.ball.position = {
    x: side === 0 ? -0.16 : 0.16,
    y: 1.02,
    z: side === 0 ? 1.57 : -1.57,
  }
  const ball = new Mesh(
    new SphereGeometry(0.02, 24, 16),
    new MeshStandardMaterial({ color: 0xfdfaf1 }),
  )
  ball.position.copy(state.ball.position)
  ball.castShadow = true
  scene.add(ball)
}
const plugins = import.meta.glob<{ createModule: CreateModule }>(
  ['../../src/animation/index.ts', '../../src/cloth/index.ts'],
  { eager: true },
)
const modules: StudioModule[] = [module]
if (trace === null && query.has('rig')) {
  for (const plugin of Object.values(plugins))
    modules.push(plugin.createModule(context))
}
const key = new DirectionalLight(0xfff4ea, 2.35)
key.position.set(2, 4, 3)
key.castShadow = true
key.shadow.mapSize.setScalar(2048)
key.shadow.normalBias = 0.002
const rim = new DirectionalLight(0xc5deff, 1.9)
rim.position.set(-2, 3, -3)
const ground = new Mesh(
  new PlaneGeometry(15, 15),
  new MeshStandardMaterial({ color: 0x374352, roughness: 0.8 }),
)
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground, key, rim, new HemisphereLight(0xf4f8ff, 0xaf9385, 1.6))
const athlete = module.athletes[side]
const controls = new OrbitControls(camera, canvas)
const elbow = query.get('elbow')
const collar = query.has('collar') || elbow !== null
const foot = query.has('foot')
const face = query.has('face')
const grip = query.has('grip')
const gripMacro = grip && query.has('macro') && trace !== null
if (gripMacro) {
  // Resolve contacts at hand scale instead of using a 10 m shadow map.
  // Moving the light and its target together preserves the key angle.
  const shadow = key.shadow.camera
  shadow.left = shadow.bottom = -0.45
  shadow.right = shadow.top = 0.45
  shadow.updateProjectionMatrix()
  key.shadow.normalBias = 0.00035
  scene.add(key.target)
}
if (grip && trace === null) {
  const blade = new Mesh(
    new CylinderGeometry(0.076, 0.076, 0.013, 48),
    new MeshStandardMaterial({ color: 0x952634 }),
  )
  const shaft = new Mesh(
    new CylinderGeometry(0.013, 0.014, 0.106, 24),
    new MeshStandardMaterial({ color: 0xc48c59 }),
  )
  blade.rotation.x = Math.PI / 2
  blade.position.y = 0.13
  for (const m of [blade, shaft]) {
    m.castShadow = m.receiveShadow = true
    athlete.bones.rightHand.add(m)
  }
}
const match = query.has('match')
const angle =
  (Number(query.get('angle') ?? 0) * Math.PI) / 180 + (side === 0 ? Math.PI : 0)
const radius = elbow
  ? 0.76
  : collar
    ? 1.24
    : palm || free
      ? 0.64
      : foot
        ? 1.15
        : grip
          ? 0.72
          : face
            ? query.has('macro')
              ? 0.5
              : 0.84
            : 4.1
function trackSubject() {
  if (match) {
    camera.position.set(0.55, 3.1, 6.8)
    controls.target.set(0, 1, 0)
  } else {
    module.athletes[1 - side].root.visible = false
    const otherPaddle = scene.getObjectByName('Match paddle ' + (1 - side))
    if (otherPaddle) otherPaddle.visible = false
    if (gripMacro) {
      // Keep the match paddle upright through either player's stroke.
      // 0° looks onto the red rubber, 180° onto the black rubber.
      const paddle = scene.getObjectByName('Match paddle ' + side)!
      const azimuth = (Number(query.get('angle')) * Math.PI) / 180
      const distance = 0.34 / Math.min(1, camera.aspect)
      paddle.localToWorld(controls.target.set(0, -0.116, 0))
      key.target.position.copy(controls.target)
      key.position.set(2, 4, 3).add(controls.target)
      camera.up.set(0, 1, 0).transformDirection(paddle.matrixWorld)
      camera.position
        .set(Math.sin(azimuth), 0.08, Math.cos(azimuth))
        .transformDirection(paddle.matrixWorld)
        .multiplyScalar(distance)
        .add(controls.target)
      controls.update()
      return
    }
    if (elbow)
      athlete.bones[
        elbow === 'right' ? 'rightLowerArm' : 'leftLowerArm'
      ].getWorldPosition(controls.target)
    else if (collar)
      athlete.bones.neck.getWorldPosition(controls.target).y -= 0.025
    else if (palm) controls.target.copy(state.ball.position)
    else if (free)
      athlete.bones.leftHand.localToWorld(controls.target.set(0, -0.07, 0))
    else if (foot) athlete.bones.leftFoot.getWorldPosition(controls.target)
    else if (grip)
      athlete.bones.rightHand.getWorldPosition(controls.target).y += 0.05
    else if (face)
      athlete.bones.head.getWorldPosition(controls.target).y += 0.065
    else controls.target.copy(athlete.root.position).y = 0.87
    if (
      trace !== null &&
      !grip &&
      !free &&
      !palm &&
      !foot &&
      !face &&
      !collar
    ) {
      athlete.bones.hips.getWorldPosition(controls.target)
      const head = athlete.bones.head.getWorldPosition(controls.target.clone())
      controls.target.lerp(head, 0.27)
      controls.target.y = (head.y + 0.235) * 0.5
    }
    camera.position.copy(controls.target)
    const framing =
      trace !== null && !grip && !collar && innerWidth < innerHeight
        ? radius * 1.7
        : radius
    camera.position.x += framing * Math.sin(angle)
    camera.position.z += framing * Math.cos(angle)
    camera.position.y += palm
      ? 0.04
      : foot
        ? 0.32
        : face || grip || collar
          ? 0
          : 0.14
  }
  controls.update()
}
function render() {
  renderer.render(scene, camera)
  if (trace === null || canvas.dataset.complete)
    canvas.dataset.stats = JSON.stringify(renderer.info.render)
}
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
}
resize()
if (trace !== null) {
  const start = query.has('from') ? Number(query.get('from')) : Number(trace)
  const stride = query.get('hz') === '240' ? 1 : 4
  if (
    !Number.isInteger(start) ||
    start < 0 ||
    start > Number(trace) ||
    start % stride
  )
    throw Error('Invalid start tick for the selected frame rate')
  // Advance on presented frames instead of dropping phases on slow GPUs.
  // This fixture plays for inspection and does not drive the match clock.
  const draw = async (snapshot: Snapshot) => {
    if (snapshot.tick < start) return
    Object.assign(state, snapshot)
    trackSubject()
    render()
    canvas.dataset.sample = String(snapshot.tick)
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  }
  await replay(
    context,
    module,
    Number(trace),
    query.has('cloth'),
    query.get('scenario') ?? 'opening',
    stride,
    draw,
  )
} else {
  for (const mod of modules) mod.frame?.(state, 1 / 60, 0)
  scene.updateMatrixWorld(true)
  trackSubject()
  render()
}
canvas.dataset.rig = String(!!athlete.root.follow)
canvas.dataset.complete = 'true'
canvas.dataset.stats = JSON.stringify(renderer.info.render)
controls.addEventListener('change', render)
window.addEventListener('resize', () => {
  resize()
  trackSubject()
  render()
})
