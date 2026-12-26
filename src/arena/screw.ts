import {
  BufferGeometry,
  Float32BufferAttribute,
  type InstancedMesh,
  Matrix4,
  Vector3,
  Vector4,
} from 'three'

const pitch = 0.0016

// Two helical flanks with their roots buried in the 8 mm adjuster core.
// Duplicate the crest to keep a hard specular line between the flanks.
export function screwThread() {
  const xyz: number[] = [],
    indices: number[] = []
  const turns = 14,
    samples = 10
  for (let i = 0; i <= turns * samples; i++) {
    const theta = (i * 2 * Math.PI) / samples
    const y = (i / samples - turns / 2) * pitch
    for (const [r, d] of [
      [0.00376, -0.00061],
      [0.00463, 0],
      [0.00463, 0],
      [0.00376, 0.00061],
    ]) {
      xyz.push(Math.sin(theta) * r, y + d, Math.cos(theta) * r)
    }
    if (i > 0) {
      for (const j of [0, 2]) {
        const a = (i - 1) * 4 + j
        indices.push(a, a + 4, a + 1, a + 4, a + 5, a + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Only the two helices use this batch. Keep both shaft cores in the visible
// alloy batch. Camera and target size may change between draws of one frame.
export function filterThread(mesh: InstancedMesh) {
  const count = mesh.count
  const viewport = new Vector4(),
    m = new Matrix4(),
    a = new Vector3(),
    b = new Vector3()
  mesh.onBeforeRender = (renderer, scene, camera) => {
    renderer.getCurrentViewport(viewport)
    mesh.count = 0
    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(i, m)
      m.premultiply(mesh.matrixWorld)
      a.set(0, 0, 0).applyMatrix4(m).project(camera)
      if (a.z > 1 || a.z < -1) continue
      b.set(0, pitch, 0).applyMatrix4(m).project(camera)
      const dx = ((a.x - b.x) * viewport.z) / 2,
        dy = ((a.y - b.y) * viewport.w) / 2
      if (dx * dx + dy * dy >= 1) {
        mesh.count = count
        break
      }
    }
  }
  mesh.onAfterRender = () => {
    mesh.count = count
  }
}
