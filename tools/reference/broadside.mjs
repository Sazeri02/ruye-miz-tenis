// Feasible cameras constrained by approximate framing, with an assumed lens.
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'

const data = JSON.parse(readFileSync(new URL('../../docs/reference/observations.json', import.meta.url), 'utf8'))
const obs = data.broadside
const [width, height] = data.sources.find(row => row.view === obs.view).size
const span = (obs.width_fraction[0] + obs.width_fraction[1]) / 2
const table = { length: 2.74, width: 1.525, height: .76 }

function solve(vfov) {
  const focal = height / (2 * Math.tan(vfov * Math.PI / 360))
  const qFar = (obs.top_v - .5) * height / focal
  const qNear = (obs.bottom_v - .5) * height / focal
  const depth = focal * table.length / (width * span)
  // Near and far edges differ by one table width in world X.
  const pitch = Math.asin((qNear - qFar) * depth / (table.width * Math.hypot(1, qFar))) - Math.atan(qFar)
  const sin = Math.sin(pitch), cos = Math.cos(pitch)
  const camera = new PerspectiveCamera(vfov, width / height, .01, 1000)
  camera.position.set(
    table.width / 2 + depth * (cos - qNear * sin),
    table.height + depth * (sin + qNear * cos), 0,
  )
  const target = new Vector3(0, camera.position.y - camera.position.x * Math.tan(pitch), 0)
  camera.lookAt(target)
  camera.updateMatrixWorld(true)
  function uv(x, y, z) {
    const point = new Vector3(x, y, z).project(camera)
    if (!(point.z >= -1 && point.z <= 1)) throw new Error('Plane outside depth range')
    return [(point.x + 1) / 2, (1 - point.y) / 2]
  }
  const [left, bottom] = uv(table.width / 2, table.height, table.length / 2)
  const [right] = uv(table.width / 2, table.height, -table.length / 2)
  const [, top] = uv(-table.width / 2, table.height, 0)
  const foot = uv(0, 0, 2.4)
  const head = uv(0, 1.6, 2.4)
  return {
    vertical_fov_deg: vfov, position_m: camera.position.toArray(),
    target_m: target.toArray(), width_fraction: right - left, center_u: (left + right) / 2,
    top_v: top, bottom_v: bottom, proxy_height_fraction: foot[1] - head[1],
    proxy_foot_uv: foot, proxy_head_uv: head,
  }
}

console.log(JSON.stringify([15, 22, 30].map(solve), null, 2))
