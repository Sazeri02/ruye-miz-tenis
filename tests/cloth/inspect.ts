import {
  Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SkinnedMesh, WebGLRenderer,
} from 'three'
import type { Side, StudioContext, StudioModule } from '../../src/contracts'
import { inspectionPose } from './start'
import { HZ } from '../../src/contracts'
import { createModule } from '../../src/cloth'
import { nativeRally } from './native'
import { rally } from './fixture'
import { auditSurface } from './surface'
import { sampleTime, mixedRate } from './cadence'
import { waistband } from './band'
import { legClearance } from './leg'
import { neckline } from './neckline'

// Vite resolves only the optional departments present in the checkout.
interface Peer extends StudioModule {
  cue?(side: Side, stroke: 'forehand', impactTick: number, nowTick: number): void
}
const peers = import.meta.glob<{ createModule(ctx: StudioContext): Peer }>(
  ['../../src/characters/index.ts', '../../src/animation/index.ts', '../../src/materials/index.ts'], { eager: true },
)
const canvas = document.querySelector('canvas')!
const output = document.querySelector('output')!
const renderer = new WebGLRenderer({ canvas, antialias: true })
const camera = new PerspectiveCamera(33, 1, 0.03, 18)
const scene = new Scene()
const ctx = { scene, camera, renderer, canvas, root: document.body }
const args = new URLSearchParams(location.search)
const fixed = args.has('frame')
const mixed = args.has('mixed')
const rate = mixed ? mixedRate : Math.max(15, Math.min(240, Number(args.get('rate')) || 60))
const stop = Math.max(0, Math.min(rate * 4, Number(args.get('frame')) || 0))
const key = new DirectionalLight(0xfff1e2, 2.7)
const rim = new DirectionalLight(0xa5d5ff, 2.2)
key.position.set(-3, 3, -1)
rim.position.set(2, 1, 3)
scene.background = new Color(0x222833)
scene.add(key, rim, new HemisphereLight(0xffffff, 0x8390ab, 1.55))

let state = inspectionPose()
const characters = !args.has('fixture') && peers['../../src/characters/index.ts']
const close = args.has('knit')
const sequence = args.has('sequence') && args.has('native')
const materials = characters && close ? peers['../../src/materials/index.ts']?.createModule(ctx) : undefined
const animation = characters ? peers['../../src/animation/index.ts']?.createModule(ctx) : undefined
const athletes = characters ? characters.createModule(ctx) : undefined
const standIn = athletes ? undefined : rally(scene, true)
const cloth = standIn?.module ?? createModule(ctx)
const side: Side = athletes && args.get('side') === '1' ? 1 : 0
const actor = scene.getObjectByName('athlete-' + side)
const angle = ((Number(args.get('angle')) || 0) + 180*side) * Math.PI / 180
canvas.dataset.side = String(side)
const shirt = standIn?.shirt ?? actor?.getObjectByName('jersey')
if (!(shirt instanceof Mesh)) throw new Error('Missing jersey')
if (close) {
  const map = shirt.material instanceof MeshStandardMaterial ? shirt.material.map : null
  canvas.dataset.knit = map?.name || 'untextured'
}
const shorts = actor?.getObjectByName('shorts')
const belt = args.has('belt') && shirt instanceof SkinnedMesh && shorts instanceof SkinnedMesh
  ? waistband(shirt, shorts) : undefined
const skin = actor?.getObjectByName('skin')
const legs = args.has('legs') && shorts instanceof SkinnedMesh && skin instanceof SkinnedMesh
  ? (['left','right'] as const).map(leg => legClearance(skin, shorts, leg))
  : []
const neck = args.has('collar') && shirt instanceof SkinnedMesh && skin instanceof SkinnedMesh
  ? neckline(shirt, skin) : undefined
const audits = args.has('audit') && athletes
  ? [shirt, shorts].filter((m): m is Mesh => m instanceof Mesh).map(mesh => ({
    name: mesh.name, audit: auditSurface(mesh),
  })) : []
const hidden = scene.getObjectByName('athlete-' + (1-side))
if (hidden) hidden.visible = false
let native: Awaited<ReturnType<typeof nativeRally>> | undefined
if (args.has('native')) {
  if (!fixed || !athletes || !animation) {
    output.textContent = 'Native inspection requires a frame number, characters and animation.'
    throw Error(output.textContent)
  }
  native = await nativeRally(ctx, [...(materials ? [materials] : []), animation, athletes, cloth])
}
const impacts = [0.52, 1.2, 1.64, 2.08]
let step = 0
let next = 0
let peak = 0
let initial: Float32Array | undefined
function advance() {
  const { dt, time: t } = sampleTime(step, rate, mixed)
  if (!native) state.tick = Math.round(HZ*t)
  if (native) state = native(t)
  else if (standIn) standIn.drive(t, dt)
  else {
    if (next < impacts.length && t >= impacts[next] - 0.3) {
      animation?.cue?.((next%2) as Side, 'forehand', Math.round(impacts[next]*HZ), state.tick)
      next++
    }
    const travel = 0.14 * Math.sin(7*t)
    state.players[0].position.x = travel
    state.players[0].paddle.x = 0.35 + travel
    materials?.frame?.(state, dt, 0)
    animation?.frame?.(state, dt, 0)
    athletes?.frame?.(state, dt, 0)
    cloth.frame!(state, dt, 0)
  }
  neck?.sample()
  for (const leg of legs) leg.sample()
  belt?.sample()
  for (const { audit } of audits) audit.sample()
  const v = (shirt as Mesh).geometry.getAttribute('position').array
  initial ??= Float32Array.from(v)
  for (let i = 0; i < v.length; i += 3) {
    peak = Math.max(peak, Math.hypot(v[i]-initial[i], v[i+1]-initial[i+1], v[i+2]-initial[i+2]))
  }
  step++
}
function draw() {
  const z = native ? state.players[side].position.z : athletes ? (side ? -1.93 : 1.93) : 0
  const y = sequence ? 0.873 : athletes ? (close ? 1.10 : 1.05) : 1.25
  const x = standIn?.root.position.x ?? state.players[side].position.x
  const distance = sequence ? 1.29 : athletes ? (close ? 1.13 : 1.95) : 1.46
  const radius = distance / Math.min(1, camera.aspect*1.25)
  camera.position.set(x + radius*Math.sin(angle), y+0.1, z - radius*Math.cos(angle))
  camera.lookAt(x, y, z)
  if (belt && step) {
    const { origin } = belt
    const distance = 0.84 / Math.min(1, camera.aspect*1.2)
    camera.position.set(origin.x + distance*Math.sin(angle), origin.y+0.05, origin.z-distance*Math.cos(angle))
    camera.lookAt(origin)
  }
  if (neck && step) {
    const { origin } = neck
    const distance = 0.57 / Math.min(1, camera.aspect*1.4)
    camera.position.set(origin.x + distance*Math.sin(angle), origin.y+0.16, origin.z-distance*Math.cos(angle))
    camera.lookAt(origin)
    canvas.dataset.neck = JSON.stringify(neck.report())
  }
  renderer.render(scene, camera)
  const source = native ? 'Native rally' : athletes ? (animation ? 'Athlete + animation' : 'Athlete') : 'Test garment'
  output.textContent = source + ' · frame ' + (step-1) + ' · peak ' + (1000*peak).toFixed(2) + ' mm'
  if (native) output.textContent += ' · tick ' + state.tick + ' · dropped ' + (canvas.dataset.dropped ?? 0)
  if (close) output.textContent += ' · ' + canvas.dataset.knit
  if (audits.length) {
    const reports = audits.map(({ name, audit }) => ({ name, ...audit.report() }))
    canvas.dataset.audit = JSON.stringify(reports)
    output.textContent += ' · reversed ' + reports.reduce((n,r) => n+r.reversed, 0)
  }
  if (legs.length) canvas.dataset.legs = JSON.stringify(legs.map(leg => leg.report))
  if (belt) canvas.dataset.belt = JSON.stringify(belt.report())
  canvas.dataset.tick = String(state.tick)
  canvas.dataset.frame = String(step-1)
}
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight, false)
  cloth.resize!(innerWidth, innerHeight, 1)
  athletes?.resize?.(innerWidth, innerHeight, 1)
  draw()
}
resize()
window.addEventListener('resize', resize)
if (fixed) {
  while (step <= stop) advance()
  draw()
  // Capture consecutive native frames with the same camera and simulation
  // history, independently of the host browser's rendering speed.
  if (sequence) canvas.addEventListener('cloth:step', () => {
    advance()
    draw()
  })
} else {
  let then = performance.now()
  renderer.setAnimationLoop(now => {
    if (now - then < 1000*sampleTime(step, rate, mixed).dt) return
    then = now
    if (sampleTime(step, rate, mixed).time > 3.2) step = next = 0
    advance()
    draw()
  })
}
