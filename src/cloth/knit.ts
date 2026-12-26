import { MeshStandardMaterial, RepeatWrapping, Vector3, type BufferGeometry, type Mesh } from 'three'

/**
 * Match the procedural knit to physical length on the studio's lofted panels.
 * Operate on the garment clone only. Never adjust a shared texture transform
 * or change the UV placement of a painted decal or a third-party garment.
 */
export function fitKnit(mesh: Mesh, geometry: BufferGeometry, scale: Vector3) {
  const { material } = mesh
  if (!(material instanceof MeshStandardMaterial) || !material.vertexColors) return
  const map = material.map
  if (!map || map.name !== 'textile/albedo' || map.wrapT !== RepeatWrapping || map.wrapS !== RepeatWrapping ||
    Math.min(map.repeat.x, map.repeat.y) <= 0) return
  const { uv, position } = geometry.attributes
  if (!uv || uv.count !== position.count) return

  const a = new Vector3(), b = new Vector3()
  const coincident = (x: number, y: number) =>
    a.fromBufferAttribute(position,x).distanceToSquared(b.fromBufferAttribute(position,y)) < 1e-12
  const equal = (x: number, y: number) => Math.abs(x-y) < 1e-6
  // One vertical tile covers 21 courses at an authored 2 mm pitch.
  const pitch = map.repeat.y * 0.042
  let i = 0
  while (i < uv.count) {
    const start = i++
    if (uv.getX(start) !== 0 || uv.getY(start) !== 0) continue
    while (i < uv.count && uv.getY(i) === 0 && uv.getX(i) > uv.getX(i-1)) i++
    const stride = i-start
    if (stride < 9 || uv.getX(i-1) !== 1) continue
    const heights = [0]
    let valid = coincident(start, i-1)
    for (let col = 0; col < stride; col++) {
      if (!equal(uv.getX(start+col), col/(stride-1))) valid = false
    }
    while (i + stride <= uv.count && uv.getY(i) > uv.getY(i-1) && uv.getY(i) <= 1) {
      if (!coincident(i, i+stride-1)) valid = false
      let distance = 0
      for (let col = 0; col < stride; col++) {
        const v = i + col
        if (uv.getY(v) !== uv.getY(i) || uv.getX(v) !== uv.getX(v-stride)) valid = false
        if (col === stride-1) continue // The last point repeats the seam.
        a.fromBufferAttribute(position,v)
        b.fromBufferAttribute(position,v-stride)
        distance += a.sub(b).multiply(scale).length()
      }
      heights.push(heights[heights.length-1] + distance / (stride-1))
      i += stride
    }
    if (!valid || heights.length < 3 || uv.getY(i-1) !== 1) continue
    for (let j = 0; j < heights.length; j++) {
      if (!equal(uv.getY(start+j*stride), j/(heights.length-1))) valid = false
    }
    // Only recognize a fan if every duplicate centre has the expected
    // midpoint U. Do not consume unrelated islands outside the unit tile.
    const cap = i
    if (cap < uv.count && uv.getY(cap) > 1) {
      if (cap + stride-1 > uv.count) continue
      for (let j = 0; j < stride-1; j++) {
        const v = cap+j
        if (!coincident(v, cap) || !equal(uv.getX(v), (j+0.5)/(stride-1)) ||
          !equal(uv.getY(v), uv.getY(cap))) valid = false
      }
      if (valid) i += stride-1
    }
    if (!valid) continue
    // Keep a whole number of repeats around the panel. The opposing
    // seam vertices must sample the same yarn, including the bump map.
    // A median excludes tiny cap rings and flared hems from the gauge.
    const lengths: number[] = []
    // Keep the same U down a column. Independent per-row remaps would
    // introduce abrupt diagonal yarns where two trim rows almost touch.
    const arcs = new Float64Array(stride)
    for (let row = start; row < cap; row += stride) {
      let length = 0
      for (let v = row; v < row+stride-1; v++) {
        a.fromBufferAttribute(position,v)
        b.fromBufferAttribute(position,v+1)
        const span = a.sub(b).multiply(scale).length()
        length += span
        arcs[v-row+1] += span
      }
      lengths.push(length)
    }
    lengths.sort((x,y) => x-y)
    const turns = Math.max(1, Math.round(lengths[Math.floor(lengths.length/2)] / 0.042))
    const width = turns / map.repeat.x
    for (let col = 1; col < stride; col++) arcs[col] += arcs[col-1]
    if (!arcs[stride-1]) continue
    const factor = width/arcs[stride-1]
    for (let v = start; v < cap; v++) {
      uv.setX(v, arcs[(v-start)%stride] * factor)
      uv.setY(v, heights[Math.floor((v-start)/stride)] / pitch)
    }
    // A capped sleeve has one centre UV per wedge above the final row.
    const top = heights[heights.length-1] / pitch
    for (let v = cap; v < i; v++) {
      uv.setX(v, 0.5*(arcs[v-cap] + arcs[v-cap+1])*factor)
      uv.setY(v, top + uv.getY(v) - 1)
    }
  }
}
