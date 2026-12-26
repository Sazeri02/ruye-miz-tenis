import {
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  SphereGeometry,
  Group,
  WebGLRenderer,
} from 'three'
import type { CreateModule, InputCommand, Snapshot, StudioEvent } from '../../src/contracts'
import { strokes, type Stroke } from '../../src/animation'
import { swing } from './trajectory'
import { fixture } from './fixture'
import { attempt } from './sweep'
import { retreat, serveVariant } from './serve'
import { lateReturn } from './late'
import { findLowReplay, lowReplay } from './lowReplay'

// Optional replay of a real release from the architecture WASM entry.
interface Engine {
  reset(seed: number): Snapshot
  step(command: InputCommand): { state: Snapshot; events: StudioEvent[] }
}
const query = new URLSearchParams(location.search)
const useWasm = query.has('wasm')
const depth = query.has('depth')
const reversal = query.has('move') || depth
const series = query.has('series')
const sweep = query.has('sweep')
const serviceTrace = query.has('qa')
const pole = query.has('pole')
const bridge = Object.values(
  import.meta.glob<{ loadEngine: () => Promise<Engine> }>('../../src/app/engine.ts'),
)[0]
const engine = useWasm && bridge ? await (await bridge()).loadEngine() : undefined
const low = engine && query.has('low') ? findLowReplay(engine) : undefined
const seed = low?.seed ?? Number(query.get('sweep') ?? 0)
const characters = Object.values(
  import.meta.glob<{ createModule: CreateModule }>('../../src/characters/index.ts', { eager: true }),
)[0]
const { scene, animation, state, frame } = fixture(characters?.createModule)
if (characters) scene.getObjectByName('athlete-1')!.visible = false
const rig = animation.rigs[0]
const renderer = new WebGLRenderer({ antialias: true })
document.body.append(renderer.domElement)
renderer.setSize(960, 650, false)
const camera = new PerspectiveCamera(40, 960 / 650, 0.1, 10)
const key = new DirectionalLight(0xfff6e1, 2.3)
key.position.set(2, 3, -3)
scene.background = new Color(0x192635)
scene.add(
  key,
  new HemisphereLight(0xe1f1ff, 0x8491aa, 1.65),
  new GridHelper(10, 40, 0x6699bb, 0x455566),
)
if (!characters) {
  const skin = new MeshStandardMaterial({ color: 0xe09e76 })
  const kit = new MeshStandardMaterial({ color: 0x448dda })
  const shoe = new MeshStandardMaterial({ color: 0xeeeeee })
  const shorts = new MeshStandardMaterial({ color: 0x303857 })
  for (const limb of [rig.leftLeg, rig.rightLeg, rig.leftArm, rig.rightArm]) {
    const leg = limb === rig.leftLeg || limb === rig.rightLeg
    const upper = new Mesh(
      new CapsuleGeometry(leg ? 0.085 : 0.057, limb.solve.upper - 0.08),
      leg ? shorts : kit,
    )
    upper.position.y = -limb.solve.upper / 2
    limb.top.add(upper)
    const lower = new Mesh(new CapsuleGeometry(leg ? 0.062 : 0.046, limb.solve.lower - 0.06), skin)
    lower.position.y = -limb.solve.lower / 2
    limb.middle.add(lower)
    const end = new Mesh(new CapsuleGeometry(leg ? 0.065 : 0.05, leg ? 0.145 : 0.03), leg ? shoe : skin)
    if (leg) {
      end.rotation.x = Math.PI / 2
      end.position.set(0, -0.018, -0.055)
    }
    limb.end.add(end)
  }
  const body = new Mesh(new CapsuleGeometry(0.185, 0.265), kit)
  body.scale.z = 0.66
  body.position.y = 0.03
  rig.spine.add(body)
  rig.head.add(new Mesh(new CapsuleGeometry(0.105, 0.05), skin))
}
const paddle = new Mesh(
  new CylinderGeometry(0.084, 0.084, 0.014, 36),
  new MeshStandardMaterial({ color: 0xe44c46 }),
)
paddle.rotation.x = Math.PI / 2
const handle = new Mesh(
  new CylinderGeometry(0.019, 0.019, 0.13, 12),
  new MeshStandardMaterial({ color: 0xc68855 }),
)
handle.rotation.x = Math.PI / 2
handle.position.z = 0.13
paddle.add(handle)
const ball = new Mesh(new SphereGeometry(0.02), new MeshStandardMaterial({ color: 0xffffff }))
scene.add(ball)
const blade = new Group()
blade.add(paddle)
scene.add(blade)
if (!characters) {
  const kit = new MeshStandardMaterial({ color: 0x448dda })
  const skin = new MeshStandardMaterial({ color: 0xe09e76 })
  const shoulders = new Mesh(new CapsuleGeometry(0.072, 0.35), kit)
  shoulders.rotation.z = Math.PI / 2
  rig.chest.add(shoulders)
  rig.neck.add(new Mesh(new CapsuleGeometry(0.056, 0.105), skin))
}
const stroke = document.querySelector<HTMLSelectElement>('#stroke')!
const view = document.querySelector<HTMLSelectElement>('#view')!
const travel = document.querySelector<HTMLSelectElement>('#travel')!
const tick = document.querySelector<HTMLInputElement>('#tick')!
const output = document.querySelector('output')!
for (const key of Object.keys(strokes)) stroke.add(new Option(key, key))
if (useWasm) {
  stroke.value = 'serve'
  travel.disabled = stroke.disabled = true
  tick.max = series ? '16000' : '1000'
  if (low) tick.value = String(low.tick)
  if (!engine) throw Error('This checkout has no architecture engine adapter')
}
function draw() {
  const f = Number(tick.value)
  const action = stroke.value as Stroke
  for (const player of animation.rigs) player.reset()
  if (query.has('interrupt')) {
    ball.visible = false
    stroke.disabled = travel.disabled = true
    for (let i = 0; i <= f; i++) {
      if (i === 5) {
        state.tick = i
        animation.event!(
          { tick: i, kind: 'paddle', position: state.ball.position, speed: 8, side: 1 },
          state,
        )
      }
      if (i === 14)
        animation.input!(
          { moveX: 0, moveZ: 0, power: 0.8, spin: 0.1, aimX: 0, aimZ: -0.1, swing: true, serve: false },
          state,
        )
      frame(i)
    }
  } else if (pole) {
    ball.visible = false
    stroke.disabled = travel.disabled = true
    const p = state.players[0]
    state.ball.velocity.z = 0
    p.rotation = { x: 0, y: 1, z: 0, w: 0 }
    for (let i = 0; i <= f; i++) {
      const k = 0.4 / Math.hypot(0.63, 1, 0.48)
      p.paddle.x = 0.192 + 0.63 * k + (Math.min(100, i) - 50) * 0.001
      p.paddle.y = 0.815 + 0.004 * Math.sin((i / 240) * 4.8) + 0.22 + 0.3 * Math.cos(0.34) - k + 0.13
      p.paddle.z = 2 + 0.055 - 0.3 * Math.sin(0.34) + 0.48 * k
      frame(i)
    }
  } else if (engine) {
    Object.assign(state, engine.reset(seed))
    const command = {
      moveX: 0,
      moveZ: 0,
      aimX: 0,
      aimZ: 0,
      power: 0.55,
      spin: 0,
      swing: false,
      serve: false,
    }
    let ready = 0,
      points = 0,
      last = 0
    if (serviceTrace || sweep) frame(0)
    for (let i = 1; i <= f; i++) {
      command.serve = !reversal && i === 30
      if (depth) command.moveZ = i < 280 ? 0.13 : i < 450 ? 1 : i < 700 ? -1 : 0
      else if (reversal) command.moveX = i < 136 ? 1 : i < 440 ? -1 : i < 532 ? 1 : i < 712 ? -1 : 0
      if (series) {
        ready = state.phase === 'ready' ? ready + 1 : 0
        command.serve = ready === 55 && state.server === 0
        command.swing =
          state.phase === 'rally' &&
          state.ball.velocity.z > 0 &&
          Math.abs(state.ball.position.z - 1.25) < 0.19 &&
          i - last > 60
        if (command.swing) last = i
        command.power = 0.45 + 0.3 * Math.cos(points)
        command.spin = 0.6 * Math.sin(points)
        command.aimX = Math.sin(points)
      }
      if (serviceTrace) {
        command.serve = i === 1
        command.swing = (i - 1) % 80 === 66
        command.aimZ = -0.5
        command.power = 0.7
        command.spin = 0.1
      }
      if (sweep) Object.assign(command, attempt(seed, i, query.has('travel')))
      if (query.has('serve')) Object.assign(command, serveVariant(Number(query.get('serve')), i))
      if (query.has('retreat')) Object.assign(command, retreat(i))
      if (query.has('late')) Object.assign(command, lateReturn(i, query.has('repeat')))
      if (low) Object.assign(command, lowReplay(i, low))
      animation.input!(command, state)
      const packet = engine.step(command)
      Object.assign(state, packet.state)
      for (const e of packet.events) {
        if (e.kind === 'point') points++
        animation.event!(e, state)
      }
      if (serviceTrace ? i % 4 === 0 : !reversal || query.has('tickrate') || i % 16 === 0) frame(i)
    }
    ball.visible = true
    ball.position.copy(state.ball.position)
  } else {
    ball.visible = travel.value === 'receive'
    if (!ball.visible) animation.cue(0, action, 240, 0)
    state.ball.velocity.z = 0
    state.ball.position = { x: 0, y: 1, z: 0 }
    rig.feet.reset()
    const p = state.players[0]
    p.position.x = 0
    p.position.z = 2
    if (travel.value === 'shuffle') {
      // Replay from the same start for deterministic scrubbing and reverse seeks.
      for (let i = 0; i <= f; i++) {
        p.position.x = 0.68 * Math.sin((Math.PI * i) / 240)
        p.position.z = 2 + 0.18 * Math.sin((Math.PI * i) / 120)
        rig.feet.update(p.position, 1, i)
      }
    }
    if (ball.visible) {
      swing(p, action, 240)
      const { x, y, z } = p.paddle
      for (let i = 0; i <= f; i++) {
        swing(p, action, i)
        state.ball.position = { x, y, z: z - 0.04 - (Math.abs(i - 240) * 9) / 240 }
        state.ball.velocity.z = i < 240 ? 9 : -9
        state.tick = i
        if (i === 240)
          animation.event!(
            { kind: 'paddle', tick: i, side: 0, position: state.ball.position, speed: 9 },
            state,
          )
        frame(i)
      }
      ball.position.copy(state.ball.position)
    }
    swing(p, action, f)
  }
  const p = state.players[0]
  blade.position.copy(state.players[0].paddle)
  blade.quaternion.copy(state.players[0].rotation)
  frame(f)
  const a = view.value === 'side' ? Math.PI / 2 : view.value === 'rear' ? Math.PI - 0.32 : 0.23
  camera.position.set(p.position.x + Math.sin(a) * 2.9, 1.26, p.position.z - Math.cos(a) * 2.9)
  camera.lookAt(p.position.x, 0.83, p.position.z)
  if (query.has('feet')) {
    camera.position.set(p.position.x + Math.sin(a) * 1.22, 0.18, p.position.z - Math.cos(a) * 1.22)
    camera.lookAt(p.position.x, 0.31, p.position.z)
  }
  output.value = f + ' · ' + rig.motion.stage + ' · ' + (rig.gripError * 1000).toFixed(1) + ' mm'
  renderer.render(scene, camera)
}
document.querySelector('form')!.oninput = draw
draw()
