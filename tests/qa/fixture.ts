import {
  BoxGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, WebGLRenderer
} from 'three'
import { TABLE, type StudioContext } from '../../src/contracts'

const root = document.querySelector<HTMLElement>('#app')!
const renderer = new WebGLRenderer()
const canvas = renderer.domElement
root.append(canvas)
const camera = new PerspectiveCamera(46, innerWidth / innerHeight, .05, 50)
camera.position.set(0, 2.8, 3.5)
camera.lookAt(0, TABLE.height, 0)
const scene = new Scene()
const context: StudioContext = { root, canvas, renderer, camera, scene }
renderer.setSize(innerWidth, innerHeight)
scene.background = new Color(0x10151e)
const light = new DirectionalLight(0xffffff, 3)
light.position.set(1, 5, 3)
scene.add(light)
const board = new Mesh(new BoxGeometry(TABLE.width, .05, TABLE.length),
  new MeshStandardMaterial({ color: 0x3479aa }))
board.position.y = TABLE.height - .025
scene.add(board)
const marker = new Mesh(new BoxGeometry(.32, .32, .32), new MeshStandardMaterial({ color: 0xffefcd }))
marker.position.y = TABLE.height + .16
scene.add(marker)

const mode = new URLSearchParams(location.search).get('mode')
let active = false
window.addEventListener('keydown', e => {
  if (e.code === 'Space') active = true
})
function frame(time: number) {
  if (active && mode !== 'frozen') marker.position.x = .5 * Math.sin(time * .005)
  if (mode === 'blank') context.renderer.clear()
  else context.renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
