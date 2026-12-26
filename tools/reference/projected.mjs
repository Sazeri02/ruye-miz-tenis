// Invoked after the app marks a canvas presentation, with matrices from that draw.
// Geometry extents can include obscured vertices. They do not prove pixel visibility.
export function projected(tick, { camera, scene, canvas }) {
  const results = window.framing ??= []
  const viewport = canvas.getBoundingClientRect()
  const board = document.querySelector('.tt-board')?.getBoundingClientRect()
  const score = board && board.width && board.height ? {
    left: (board.left - viewport.left) / viewport.width,
    top: (board.top - viewport.top) / viewport.height,
    right: (board.right - viewport.left) / viewport.width,
    bottom: (board.bottom - viewport.top) / viewport.height,
  } : null
  const v = camera.position.clone()
  function subject(side) {
    const root = scene.getObjectByName('athlete-' + side)
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    let count = 0, underScore = 0, outside = 0
    root.traverseVisible(mesh => {
      if (!mesh.isSkinnedMesh) return
      const n = mesh.geometry.attributes.position.count
      for (let i = 0; i < n; ++i) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera)
        const x = .5 + .5*v.x, y = .5 - .5*v.y
        if (![x, y, v.z].every(Number.isFinite)) throw Error('Nonfinite vertex')
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
        if (x < 0 || x > 1 || y < 0 || y > 1 || Math.abs(v.z) > 1) outside++
        if (score && x >= score.left && x <= score.right && y >= score.top && y <= score.bottom)
          underScore++
        count++
      }
    })
    if (!count) throw Error('No athlete geometry')
    const joints = {}
    for (const name of ['hips','chest','head','leftFoot','rightFoot','rightHand',
      'leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg']) {
      const joint = root.getObjectByName(name)
      if (!joint?.isBone) throw Error('Missing joint ' + name)
      const p = v.setFromMatrixPosition(joint.matrixWorld).toArray()
      if (!p.every(Number.isFinite)) throw Error('Nonfinite joint')
      joints[name] = p
    }
    return { left, right, top, bottom, count, underScore, outside, joints }
  }
  const corners = []
  for (const x of [.7625, -.7625]) for (const z of [1.37, -1.37]) {
    v.set(x,.76,z).project(camera)
    corners.push([.5 + .5*v.x, .5 - .5*v.y])
  }
  results.push({ tick, score, corners, fov: camera.fov, players: [subject(0), subject(1)] })
}
