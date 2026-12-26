export function projectionData(edges: Float32Array, coordinates: number) {
  // Trim fitting needs the full cut. Retain only constraints with a
  // free endpoint, preserving projection order and the exact gains.
  // Offsets address xyz triples, so test the coordinate count.
  let active = 0
  for (let e = 0; e < edges.length; e += 5) {
    if (edges[e+3] + edges[e+4] > 0) active++
  }
  const endpoints = coordinates <= 65536 ? new Uint16Array(2*active) : new Uint32Array(2*active)
  const properties = new Float32Array(3*active)
  for (let e = 0, j = 0; e < edges.length; e += 5) {
    if (edges[e+3] + edges[e+4] === 0) continue
    endpoints[2*j] = edges[e]
    endpoints[2*j+1] = edges[e+1]
    properties[3*j] = edges[e+2]
    properties[3*j+1] = edges[e+3]
    properties[3*j+2] = edges[e+4]
    j++
  }
  return { endpoints, properties }
}
