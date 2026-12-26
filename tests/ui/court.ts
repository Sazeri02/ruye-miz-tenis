import * as THREE from 'three'
import { TABLE, type StudioContext } from '../../src/contracts'

// Isolated occlusion test for the overlay. The game owns its actual venue and camera.
export function court(root: HTMLElement) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x111c30)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 30)
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const canvas = renderer.domElement
  root.append(canvas)
  const ctx: StudioContext = { root, canvas, camera, scene, renderer }
  const light = new THREE.DirectionalLight(0xfff7ec, 2)
  light.position.set(3, 5, 2)
  scene.add(light, new THREE.HemisphereLight(0xddeeff, 0x434869, 1.8))

  function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }))
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }

  const { width, height, length, netHeight } = TABLE
  box(16, .1, 20, 0, -.05, 0, 0x8e283e)
  for (const sign of [-1, 1]) {
    box(10, .82, .1, 0, .41, sign * 4.5, 0x0f2648)
    box(.1, .82, 9, sign * 5, .41, 0, 0x0f2648)
    box(.02, .002, length, sign * (width - .02) / 2, height, 0, 0xffffff)
    box(width, .002, .02, 0, height, sign * (length - .02) / 2, 0xffffff)
    for (const end of [-1, 1]) box(.05, height, .05, sign * .59, height / 2, end, 0x141921)
    box(.022, netHeight + .08, .025, sign * .89, height + .04, 0, 0x0d1119)
  }
  box(width, .05, length, 0, height - .025, 0, 0x064273)
  box(.004, .002, length, 0, height, 0, 0xffffff)
  box(1.8, netHeight, .003, 0, height + netHeight / 2, 0, 0x111625)
  box(1.8, .015, .005, 0, height + netHeight, 0, 0xffffff)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.02), new THREE.MeshStandardMaterial())
  ball.position.set(.34, 1.04, .9)
  scene.add(ball)
  const corners = [new THREE.Vector3(-width/2, height, -length/2), new THREE.Vector3(width/2, height - .05, length/2)]
  const render = () => {
    camera.aspect = root.clientWidth / root.clientHeight
    camera.position.set(0, 2.3, 4.4)
    camera.lookAt(0, .75, 0)
    camera.zoom = Math.min(1, camera.aspect / .82)
    camera.updateProjectionMatrix()
    renderer.setSize(root.clientWidth, root.clientHeight)
    renderer.render(scene, camera)
    canvas.dataset.table = JSON.stringify(corners.map(point => {
      const v = point.clone().project(camera)
      return (1 - v.y) * root.clientHeight / 2
    }))
  }
  render()
  new ResizeObserver(render).observe(root)
  return ctx
}
