import { InstancedMesh, Matrix4, type Object3D, Vector3 } from 'three'
import { TABLE } from '../contracts'

// The arena builds four round levelling pads from unit cylinders. Read
// their mounted footprint once, independently of the camera. Fold only a
// symmetric layout into one shader distance test. A partial venue or a
// raised assembly should keep the broad deck shadow alone.
export function tablePads(scene: Object3D) {
  const pads = scene.getObjectByName('vinyl-round')
  const empty = new Vector3()
  if (!(pads instanceof InstancedMesh) || !pads.visible || pads.count !== 4) return empty
  pads.updateWorldMatrix(true, false)
  const matrix = new Matrix4()
  const footprint = new Vector3()
  let quadrants = 0
  for (let i = 0; i < 4; i++) {
    pads.getMatrixAt(i, matrix)
    const m = matrix.premultiply(pads.matrixWorld).elements
    const x = Math.abs(m[12]), z = Math.abs(m[14])
    const radius = Math.hypot(m[0], m[2]) / 2
    if (radius <= 0 || x <= radius || z <= radius ||
        x + radius > TABLE.width / 2 || z + radius > TABLE.length / 2 ||
        Math.abs(m[13] - m[5] / 2) > 0.001 || Math.abs(m[1]) + Math.abs(m[9]) > 0.001 ||
        Math.abs(Math.hypot(m[8], m[10]) / 2 - radius) > 0.001) return empty
    if (i === 0) footprint.set(x, z, radius)
    if (Math.abs(footprint.x - x) + Math.abs(footprint.y - z) + Math.abs(footprint.z - radius) > 0.001) return empty
    quadrants |= 1 << ((m[12] > 0 ? 1 : 0) + (m[14] > 0 ? 2 : 0))
  }
  return quadrants === 15 ? footprint : empty
}
