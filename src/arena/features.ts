import { type BufferGeometry, Float32BufferAttribute } from 'three'

// Build each feature into the head mesh so animation, culling and draw calls
// remain shared. Depth is sampled against the actual cheek and brow triangles.
export function faceDetails(mesh: BufferGeometry) {
  const position = mesh.getAttribute('position')
  const base = Array.from(position.array)
  const indices = Array.from(mesh.index!.array)
  const paint: number[] = mesh.hasAttribute('color')
    ? Array.from(mesh.getAttribute('color').array)
    : Array(base.length).fill(1)
  const count = indices.length
  function surface(x: number, y: number) {
    let front = -1
    for (let i = 0; i < count; i += 3) {
      const a = indices[i]!,
        b = indices[i + 1]!,
        c = indices[i + 2]!
      const ux = position.getX(b) - position.getX(a),
        uy = position.getY(b) - position.getY(a)
      const vx = position.getX(c) - position.getX(a),
        vy = position.getY(c) - position.getY(a)
      const det = ux * vy - uy * vx
      if (det <= 1e-9) continue
      const dx = x - position.getX(a),
        dy = y - position.getY(a)
      const u = (dx * vy - dy * vx) / det,
        v = (dy * ux - dx * uy) / det
      if (u >= -1e-5 && v >= -1e-5 && u + v <= 1.00001)
        front = Math.max(
          front,
          position.getZ(a) * (1 - u - v) + position.getZ(b) * u + position.getZ(c) * v,
        )
    }
    if (front === -1) throw new Error('Facial feature outside profile')
    return front
  }
  function vertex(x: number, y: number, lift: number, tone: number, red = 1) {
    paint.push(tone * red, tone, tone)
    return base.push(x, y, surface(x, y) + lift) / 3 - 1
  }
  function ridge(
    cx: number,
    cy: number,
    w: number,
    h: number,
    angle: number,
    tone: number,
    red = 1,
  ) {
    const l = vertex(cx - w, cy - angle, 0.013, tone, red)
    const b = vertex(cx, cy - h, 0.015, tone, red)
    const r = vertex(cx + w, cy + angle, 0.013, tone, red)
    const t = vertex(cx, cy + h, 0.015, tone, red)
    const p = vertex(cx, cy, 0.021, tone * 0.29, red)
    indices.push(l, b, p, b, r, p, r, t, p, t, l, p)
  }
  // An arched lid around a narrow, separately modelled iris keeps the
  // whites from blending into a dark wedge at three-quarter angles.
  function eye(sign: number) {
    const cx = sign * 0.19,
      cy = -0.026
    const l = vertex(cx - 0.084, cy, 0.013, 0.73)
    const bl = vertex(cx - 0.035, cy - 0.017, 0.018, 1.94)
    const br = vertex(cx + 0.035, cy - 0.017, 0.018, 1.94)
    const r = vertex(cx + 0.084, cy, 0.013, 0.73)
    const tr = vertex(cx + 0.033, cy + 0.02, 0.018, 1.53)
    const tl = vertex(cx - 0.033, cy + 0.02, 0.018, 1.53)
    indices.push(l, bl, tl, bl, br, tl, br, tr, tl, br, r, tr)
    const start = base.length / 3
    for (let i = 0; i < 6; i++) {
      const angle = ((i + 0.5) * Math.PI) / 3
      vertex(cx + 0.028 * Math.cos(angle), cy + 0.002 + 0.019 * Math.sin(angle), 0.025, 0.088)
    }
    for (let i = 1; i < 5; i++) indices.push(start, start + i, start + i + 1)
  }
  for (const sign of [-1, 1]) {
    eye(sign)
    ridge(sign * 0.195, 0.039, 0.098, 0.009, -sign * 0.004, 0.36)
    const x = sign * 0.035
    indices.push(
      vertex(x - 0.017, -0.15, 0.011, 0.46),
      vertex(x, -0.163, 0.014, 0.19),
      vertex(x + 0.017, -0.15, 0.011, 0.46),
    )
  }
  ridge(0, -0.269, 0.119, 0.012, 0, 0.34, 1.45)
  const reliefEnd = base.length / 3
  // Each ear is a tapered shell. Bury the rim inside the temple and
  // keep its own lighting normals instead of the cheek approximation.
  for (const sign of [-1, 1]) {
    const start = base.length / 3
    for (const [x, y, z, shade] of [
      [0.423, 0.037, -0.011, 0.96],
      [0.425, -0.078, 0.109, 0.79],
      [0.343, -0.221, 0.034, 0.86],
      [0.405, -0.097, -0.079, 0.76],
      [0.535, -0.02, -0.008, 1],
      [0.516, -0.114, 0.013, 0.9],
    ]) {
      base.push(sign * x, y, z)
      paint.push(shade * 1.05, shade * 0.9, shade * 0.89)
    }
    for (const [a, b, c] of [
      [0, 1, 4],
      [1, 5, 4],
      [1, 2, 5],
      [2, 3, 5],
      [3, 4, 5],
      [3, 0, 4],
    ]) {
      if (sign > 0) indices.push(start + a, start + b, start + c)
      else indices.push(start + b, start + a, start + c)
    }
  }
  mesh.setIndex(indices)
  mesh.setAttribute('position', new Float32BufferAttribute(base, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(paint, 3))
  // Reallocate normals at the new vertex count, including the relief.
  mesh.deleteAttribute('normal')
  mesh.computeVertexNormals()
  // Thin relief must inherit the broad skin normal, otherwise its own
  // triangle normals cast a black wedge in the sidelight.
  const normals = mesh.getAttribute('normal')
  for (let i = position.count; i < reliefEnd; i++) {
    const x = base[i * 3]!,
      y = base[i * 3 + 1]!
    const dx = 1.25 * x,
      dy = 0.8 * y
    const norm = 1 / Math.hypot(dx, dy, 1)
    normals.setXYZ(i, dx * norm, dy * norm, norm)
  }
  return mesh
}
