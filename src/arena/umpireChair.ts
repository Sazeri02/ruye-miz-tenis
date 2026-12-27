import { BufferGeometry, Color, Float32BufferAttribute } from 'three'

// Sweep the padded surfaces and the legs with the same winding. The
// lumbar pad is concave in front. Only fan caps from the rear centre,
// which has a clear line to each segment of both contours.
function closeSweep(indices: number[], first: number, stride: number, rows: number) {
  const last = first + stride * (rows - 1)
  for (let start = first; start < last; start += stride) {
    for (let i = 0; i < stride; i++) {
      const a = start + i,
        b = start + ((i + 1) % stride)
      indices.push(a, b, a + stride, b, b + stride, a + stride)
    }
  }
  const rear = stride / 2
  for (let i = 1; i < stride - 1; i++) {
    const a = (rear + i) % stride,
      b = (a + 1) % stride
    indices.push(first + rear, first + b, first + a, last + rear, last + a, last + b)
  }
}

// Local desk metres. +Z faces the table. The two pads share one vertex-colour
// draw. Sweep from bottom to top, starting at the centre of the front edge.
export function umpireChair() {
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = []
  const dye = new Color()
  const binding = new Color(0x50768a)
  type Section = [height: number, halfWidth: number, depth: number, loft: number, tint: number]
  type Point = [x: number, z: number, trim?: number]
  function cushion(contour: Point[], sections: Section[]) {
    const stride = 2 * (contour.length - 1)
    const first = xyz.length / 3
    for (const [height, width, depth, loft, tint] of sections) {
      for (let i = 0; i < stride; i++) {
        const [x, z, trim = 0] = contour[Math.min(i, stride - i)]
        xyz.push((i < contour.length ? x : -x) * width, height, depth + z * loft)
        // Run a lighter binding around the shoulder roll.
        rgb.push(...dye.setHex(tint).lerp(binding, trim).toArray())
      }
    }
    closeSweep(indices, first, stride, sections.length)
  }

  // Rolled seat front and a narrow welt above the dark undertray.
  cushion(
    [
      [0, 1],
      [0.84, 0.97],
      [1, 0.76],
      [0.98, -0.75],
      [0.84, -0.96],
      [0, -1],
    ],
    [
      [0.805, 0.196, 0.175, 0.126, 0x121c2b],
      [0.832, 0.236, 0.175, 0.155, 0x182436],
      [0.841, 0.24, 0.175, 0.16, 0x47647a],
      [0.847, 0.24, 0.175, 0.16, 0x24354c],
      [0.879, 0.233, 0.175, 0.153, 0x334660],
      [0.891, 0.207, 0.175, 0.133, 0x1a2637],
    ],
  )
  // A concave back wraps around the lumbar curve and widens at the
  // shoulder blades. The rim tapers back below the signalling arm.
  cushion(
    [
      [0, 0],
      [0.47, 0.012],
      [0.84, 0.039],
      [0.96, 0.044, 0.62],
      [1, 0.027],
      [0.98, -0.006],
      [0.85, -0.02],
      [0, -0.045],
    ],
    [
      [0.956, 0.153, 0.045, 0.86, 0x132338],
      [0.982, 0.187, 0.049, 1, 0x24364d],
      [1.076, 0.207, 0.049, 1, 0x2e4058],
      [1.239, 0.256, 0.049, 1, 0x22344c],
      [1.337, 0.269, 0.051, 1, 0x30465f],
      [1.38, 0.248, 0.056, 0.95, 0x344c63],
      [1.393, 0.221, 0.056, 0.85, 0x526f84],
      [1.402, 0.187, 0.053, 0.7, 0x273c53],
    ],
  )
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}

export const treadHeight = 0.458

export function appendSeatedLegs(xyz: number[], colors: number[], indices: number[]) {
  const dye = new Color()
  // The seated lower body shares the fixed uniform draw. Rotate the
  // section around the knee, from a horizontal sole to a vertical hip.
  // Height, forward centre, half-width, front rise, front reach, dye.
  const rings = [
    [treadHeight, 0.449, 0.06, 0, 0.118, 0x10141b],
    [0.472, 0.449, 0.061, 0, 0.119, 0x232931],
    [0.504, 0.446, 0.057, -0.008, 0.114, 0x151c27],
    [0.542, 0.416, 0.052, -0.015, 0.073, 0x0e141e],
    [0.556, 0.409, 0.063, 0.002, 0.066, 0x263348],
    [0.595, 0.407, 0.057, 0, 0.06, 0x192334],
    [0.751, 0.408, 0.066, 0, 0.066, 0x1e293d],
    [0.9, 0.413, 0.072, 0.037, 0.067, 0x243147],
    [0.946, 0.376, 0.075, 0.064, 0.036, 0x263247],
    [0.953, 0.291, 0.08, 0.064, 0.005, 0x182234],
    [0.953, 0.151, 0.092, 0.064, 0, 0x1b2638],
    [0.956, 0.087, 0.067, 0.054, -0.013, 0x131d2b],
  ] as const
  const steps = 8
  for (const side of [-1, 1]) {
    const first = xyz.length / 3
    for (const [height, z, rx, ry, rz, color] of rings) {
      for (let i = 0; i < steps; i++) {
        const angle = (2 * Math.PI * i) / steps
        const c = Math.cos(angle)
        const lateral = Math.sin(angle)
        xyz.push(side * 0.105 + rx * lateral, height + ry * c, z + rz * c)
        // Less reflected light between the legs and under the thigh.
        const occlusion = 0.32 * Math.max(0, -side * lateral) + 0.25 * Math.max(0, -c)
        colors.push(
          ...dye
            .setHex(color)
            .multiplyScalar(1 - occlusion)
            .toArray(),
        )
      }
    }
    closeSweep(indices, first, steps, rings.length)
  }
}
