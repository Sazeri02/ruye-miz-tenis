// Offline round-trip fixture. No renderer, browser hooks or shared state required.
import { readFileSync } from 'node:fs'
import { Matrix4, PerspectiveCamera, Vector3 } from 'three'

const [input, output, tolerance = '3'] = process.argv.slice(2)
const annotations = JSON.parse(readFileSync(input, 'utf8'))
const pose = JSON.parse(readFileSync(output, 'utf8'))
const [width, height] = annotations.size
if (!annotations.net || width !== pose.size[0] || height !== pose.size[1]) {
  throw new Error('Supply both independent net observations at the fitted resolution')
}
const camera = new PerspectiveCamera(pose.vertical_fov_deg, width / height, 0.01, 1000)
new Matrix4().fromArray(pose.matrix_world_column_major)
  .decompose(camera.position, camera.quaternion, camera.scale)
camera.updateMatrixWorld(true)

const world = [
  [-.7625, .76, 1.37], [.7625, .76, 1.37], [.7625, .76, -1.37], [-.7625, .76, -1.37],
  [-.7625, .9125, 0], [.7625, .9125, 0],
]
const observed = [...annotations.corners, ...annotations.net]
const errors = world.map((xyz, i) => {
  const { x, y, z } = new Vector3(...xyz).project(camera)
  if (!(z >= -1 && z <= 1)) throw new Error('Landmark outside camera depth range')
  const [u, v] = observed[i]
  return Math.hypot((1 + x) * width / 2 - u, (1 - y) * height / 2 - v)
})
if (!errors.every(px => Number.isFinite(px) && px <= Number(tolerance))) {
  throw new Error('Reprojection exceeds pixel tolerance')
}
console.log(JSON.stringify({ corner_px: errors.slice(0, 4), independent_net_px: errors.slice(4) }))
