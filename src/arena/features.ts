import { type BufferGeometry, Float32BufferAttribute } from 'three'

// Build each feature into the head mesh so animation, culling and draw calls
// remain shared. Depth is sampled against the actual cheek and brow triangles.
export function faceDetails(mesh: BufferGeometry, compact: boolean) {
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
  function ridge(cx: number, cy: number, w: number, h: number, angle: number, tone: number, red = 1) {
    const l = vertex(cx - w, cy - angle, 0.013, tone, red)
    const b = vertex(cx, cy - h, 0.015, tone, red)
    const r = vertex(cx + w, cy + angle, 0.013, tone, red)
    const t = vertex(cx, cy + h, 0.015, tone, red)
    if (compact) {
      indices.push(l, b, r, r, t, l)
    } else {
      const p = vertex(cx, cy, 0.021, tone * 0.29, red)
      indices.push(l, b, p, b, r, p, r, t, p, t, l, p)
    }
  }
  for (const sign of [-1, 1]) {
    ridge(sign * 0.19, -0.026, 0.083, 0.024, sign * 0.002, compact ? 0.45 : 0.78)
    if (!compact) ridge(sign * 0.195, 0.045, 0.095, 0.017, sign * 0.003, 0.32)
  }
  ridge(0, -0.269, 0.115, 0.016, 0, 0.28, 1.45)
  mesh.setIndex(indices)
  mesh.setAttribute('position', new Float32BufferAttribute(base, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(paint, 3))
  // Reallocate normals at the new vertex count, including the relief.
  mesh.deleteAttribute('normal')
  mesh.computeVertexNormals()
  // Thin relief must inherit the broad skin normal, otherwise its own
  // triangle normals cast a black wedge in the sidelight.
  const normals = mesh.getAttribute('normal')
  for (let i = position.count; i < base.length / 3; i++) {
    const x = base[i * 3]!,
      y = base[i * 3 + 1]!
    const dx = 1.25 * x,
      dy = 0.8 * y
    const norm = 1 / Math.hypot(dx, dy, 1)
    normals.setXYZ(i, dx * norm, dy * norm, norm)
  }
  return mesh
}
