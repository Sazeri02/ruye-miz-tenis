// Run after compiling tests/project.cpp. Only mathematical world points are used.
import { cameraParameters } from '../calibration/camera.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { PerspectiveCamera, Vector3 } from 'three'

const width = 640, height = 360
const points = []
for (const x of [-.7625, 0, .7625]) for (const y of [.76, .78, .9125, 1.4]) {
  for (const z of [-1.37, 0, 1.37, 1.65]) points.push(new Vector3(x, y, z))
}
const cameras = [
  [22, [11.708, 7.029, 0], [0, 1.313, 0]],
  [32, [1.2, 3.5, 7.1], [0, .8, 0]],
  [39, [-1.8, 1.6, -4.6], [0, 1, 0]]
]
let peak = 0
const zooms = [.8, 1, 1.25]
for (const [fov, eye, target] of cameras) for (const zoom of zooms) {
  const camera = new PerspectiveCamera(fov, width / height, .02, 100)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.position.set(...eye)
  camera.lookAt(...target)
  camera.updateMatrixWorld()
  const values = [...cameraParameters(camera, width, height), ...points.flatMap(p => p.toArray())]
  const pairs = execFileSync('build/ball-project', { input: values.join(' '), encoding: 'utf8' })
    .trim().split('\n').map(line => line.split(' ').map(Number))
  assert.equal(pairs.length, points.length)
  for (const [i, point] of points.entries()) {
    const p = point.clone().project(camera)
    const [u, v] = pairs[i]
    peak = Math.max(peak, Math.hypot((p.x+1)*width/2-u, (1-p.y)*height/2-v))
  }
}
assert(peak < 1e-8)
const invalid = new PerspectiveCamera(22, width/height, .02, 100)
assert.throws(() => cameraParameters(invalid, width, height*2))
invalid.setViewOffset(width, height, 0, 0, width/2, height)
assert.throws(() => cameraParameters(invalid, width, height))
invalid.clearViewOffset()
invalid.filmOffset = 2
assert.throws(() => cameraParameters(invalid, width, height))
console.log({ projected: points.length * cameras.length * zooms.length, peakPx: peak })
