import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  Color,
  Mesh,
  PlaneGeometry,
  MeshStandardMaterial,
  ACESFilmicToneMapping,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createModule } from '../../src/characters'
import type { Snapshot } from '../../src/contracts'

const query = new URLSearchParams(location.search)
const canvas = document.querySelector('canvas')!
const scene = new Scene()
scene.background = new Color(0x414953)
const camera = new PerspectiveCamera(27, 1, 0.01, 25)
const renderer = new WebGLRenderer({ canvas, antialias: true })
renderer.toneMapping = ACESFilmicToneMapping
renderer.shadowMap.enabled = true
const module = createModule({
  scene,
  renderer,
  camera,
  canvas,
  root: document.body,
})
const players = [0, 1].map((i) => ({
  position: { x: 0, y: 0, z: i === 0 ? 1.95 : -1.95 },
  paddle: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
}))
module.frame!({ players } as Snapshot, 0, 0)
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
const side = query.get('side') === '0' ? 0 : 1
const athlete = module.athletes[side]
const controls = new OrbitControls(camera, canvas)
const face = query.has('face')
const match = query.has('match')
const angle =
  (Number(query.get('angle') ?? 0) * Math.PI) / 180 + (side === 0 ? Math.PI : 0)
const radius = face ? 0.84 : 3.82
if (match) {
  camera.position.set(0.55, 3.1, 6.8)
  controls.target.set(0, 1, 0)
} else {
  module.athletes[1 - side].root.visible = false
  if (face) athlete.bones.head.getWorldPosition(controls.target).y += 0.065
  else controls.target.copy(athlete.root.position).y = 0.84
  camera.position.copy(controls.target)
  camera.position.x += radius * Math.sin(angle)
  camera.position.z += radius * Math.cos(angle)
  camera.position.y += face ? 0 : 0.14
}
function render() {
  renderer.render(scene, camera)
  canvas.dataset.stats = JSON.stringify(renderer.info.render)
}
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  render()
}
controls.update()
controls.addEventListener('change', render)
window.addEventListener('resize', resize)
resize()
