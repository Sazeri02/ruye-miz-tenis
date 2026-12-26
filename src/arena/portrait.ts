import { HZ } from '../contracts'
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, type InstancedMesh } from 'three'

// Original head model for the courtside official. Units are fractions of a
// 167 × 231 × 201 mm head. The positive Z meridian is the bridge of the nose.
export function portrait() {
  const shifts: number[] = []
  const positions: number[] = [],
    colors: number[] = [],
    triangles: number[] = []
  function vertex(x: number, y: number, z: number, r = 1, g = r, b = r) {
    colors.push(r, g, b)
    shifts.push(0, 0)
    return positions.push(x, y, z) / 3 - 1
  }
  function stitch(base: number, count: number, rows: number) {
    for (let row = 0; row < rows - 1; row++) {
      for (let i = 0; i < count; i++) {
        const a = base + row * count + i,
          b = base + row * count + ((i + 1) % count)
        triangles.push(a, b, a + count, b, b + count, a + count)
      }
    }
  }
  // Height, half-width, rear and front meridian limits, nasal relief.
  const profile = [
    [-0.48, 0.134, 0.137, 0.314, 0],
    [-0.456, 0.237, 0.055, 0.385, 0],
    [-0.401, 0.336, -0.059, 0.409, 0],
    [-0.348, 0.361, -0.143, 0.407, 0],
    [-0.294, 0.397, -0.216, 0.433, 0],
    [-0.254, 0.415, -0.27, 0.426, 0],
    [-0.198, 0.433, -0.304, 0.43, 0.005],
    [-0.152, 0.457, -0.356, 0.436, 0.057],
    [-0.124, 0.472, -0.387, 0.444, 0.108],
    [-0.087, 0.481, -0.399, 0.452, 0.098],
    [-0.055, 0.481, -0.439, 0.457, 0.082],
    [-0.012, 0.48, -0.456, 0.461, 0.061],
    [0.035, 0.48, -0.473, 0.472, 0.029],
    [0.084, 0.482, -0.49, 0.476, 0.011],
    [0.159, 0.481, -0.5, 0.471, 0],
    [0.274, 0.465, -0.474, 0.439, 0],
    [0.374, 0.388, -0.407, 0.373, 0],
    [0.451, 0.271, -0.28, 0.24, 0],
    [0.497, 0.063, -0.086, 0.047, 0],
  ]
  const angles = [
    0,
    0.108,
    0.203,
    0.302,
    0.413,
    0.519,
    0.627,
    0.769,
    0.961,
    1.193,
    1.463,
    1.77,
    2.116,
    2.458,
    2.797,
    Math.PI,
  ]
  const n = (angles.length - 1) * 2
  for (const [y, w, back, front, nose] of profile) {
    for (let i = 0; i < n; i++) {
      const t = angles[Math.min(i, n - i)]! * (i > n / 2 ? -1 : 1)
      const x = w * Math.sin(t)
      const cheek = Math.exp(-(((Math.abs(x) - 0.204) / 0.109) ** 2))
      const eye = Math.exp(-(((y + 0.013) / 0.054) ** 2)) * cheek
      const face = Math.max(0, Math.cos(t))
      const radius = y < -0.14 ? 0.135 : 0.093
      const wing = Math.exp(-(((Math.abs(x) - 0.065) / 0.047) ** 2 + ((y + 0.145) / 0.034) ** 2))
      const fold = Math.exp(
        -(((Math.abs(x) - 0.157 + 0.41 * (y + 0.251)) / 0.029) ** 2 + ((y + 0.224) / 0.07) ** 2),
      )
      const z =
        back +
        ((front - back) * (1 + Math.cos(t))) / 2 +
        face *
          (nose * Math.exp(-((x / radius) ** 2)) -
            eye * 0.032 +
            0.035 * wing -
            0.009 * fold +
            cheek * 0.024 * Math.exp(-(((y + 0.116) / 0.058) ** 2)))
      const shade = 1 - 0.29 * eye * face - (y < -0.34 ? 0.084 : 0)
      const tint = 1 - 0.16 * wing * face - 0.13 * fold * face
      vertex(
        x,
        y,
        z,
        shade * tint,
        shade * tint * (1 - 0.067 * cheek * face),
        shade * tint * (1 - 0.036 * cheek * face),
      )
    }
  }
  stitch(0, n, profile.length)
  // Curved upper and lower lids with a recessed dark iris. Each strip
  // follows the lateral recession of the corresponding cheek.
  function oval(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    slant: number,
    slope: number,
    tint: number[],
  ) {
    const start = positions.length / 3
    for (let j = 0; j < 10; j++) {
      const t = (j * Math.PI) / 5
      const dx = Math.cos(t) * rx,
        dy = Math.sin(t) * ry
      vertex(cx + dx, cy + dy + slant * dx, cz + dx * slope - 0.005, tint[0], tint[1], tint[2])
    }
    const mid = vertex(cx, cy, cz + 0.003, tint[0], tint[1], tint[2])
    for (let i = 0; i < 10; i++) triangles.push(start + i, start + ((i + 1) % 10), mid)
  }
  for (const side of [-1, 1]) {
    // Ring the sclera with lower and upper lids. The outer corners recede
    // into the cheek and the brow arcs over the socket.
    const cx = side * 0.198
    const start = positions.length / 3
    const lid = [
      [-0.046, -0.006, 0.73, 0.67, 0.69],
      [-0.033, 0.002, 0.93, 0.9, 0.88],
      [-0.021, 0.008, 0.38, 0.32, 0.34],
      [-0.018, 0.009, 1.47, 2.76, 4.29],
      [0.004, 0.013, 1.82, 3.72, 5.88],
      [0.017, 0.008, 1.25, 2.51, 3.55],
      [0.02, 0.014, 0.145, 0.099, 0.092],
      [0.032, 0.013, 0.37, 0.29, 0.29],
      [0.041, 0.004, 0.96, 0.85, 0.87],
      [0.052, -0.002, 0.72, 0.51, 0.47],
    ] as const
    for (const [dy, lift, r, g, b] of lid) {
      for (let i = 0; i <= 10; i++) {
        const u = i / 5 - 1,
          arc = 1 - 0.957 * u * u,
          dx = 0.087 * u
        const x = cx + dx,
          y = -0.028 + dy * arc + 0.003 * side * u
        const z = 0.421 - side * dx * 0.45 - 0.008 * u * u + lift * arc
        vertex(x, y, z, r, g, b)
        const row = Math.floor((positions.length / 3 - 1 - start) / 11)
        // Retract the visible sclera as the upper lid travels across the
        // convex cornea. Keep the lid roots and both pupils stationary.
        if (row >= 4 && row <= 8) {
          const [end, advance] = [
            [-0.018, 0.009],
            [-0.018, 0.009],
            [-0.021, 0.022],
            [-0.013, 0.039],
            [0.013, 0.039],
          ][row - 4]!
          shifts[shifts.length - 2] = (end - dy) * arc
          shifts[shifts.length - 1] = (advance - lift) * arc
        }
        const at = positions.length / 3 - 1
        if (i && at > start + 10) triangles.push(at - 12, at - 11, at - 1, at - 11, at, at - 1)
      }
    }
    // One convex cap with shared concentric edges. Each iris sits just
    // ahead of the sclera throughout the visible aperture.
    const iris = positions.length / 3
    for (const [radius, lift, tone] of [
      [1, 0.437, 0.042],
      [0.78, 0.44, 0.212],
      [0.49, 0.442, 0.085],
      [0.4, 0.4425, 0.019],
    ] as const) {
      for (let j = 0; j < 12; j++) {
        const angle = (Math.PI * j) / 6
        const dx = 0.032 * radius * Math.cos(angle)
        vertex(
          cx + dx,
          -0.029 + 0.017 * radius * Math.sin(angle) + side * 0.032 * dx,
          lift - side * dx * 0.45,
          tone,
          tone * 0.74,
          tone * 0.63,
        )
      }
    }
    stitch(iris, 12, 4)
    const centre = vertex(cx, -0.029, 0.444, 0.014, 0.013, 0.012)
    for (let i = 0; i < 12; i++) triangles.push(centre, iris + 36 + i, iris + 36 + ((i + 1) % 12))
    oval(cx - 0.009, -0.022, 0.451 + 0.009 * side * 0.45, 0.0041, 0.0032, 0, -side * 0.45, [4, 8, 12])
    const brow = positions.length / 3
    for (let i = 0; i <= 10; i++) {
      const u = i / 5 - 1,
        dx = u * 0.113
      const y = 0.044 + 0.015 * (1 - u * u) + 0.005 * side * u
      const z = 0.451 - side * dx * 0.448 - 0.008 * u * u
      const d = 0.009 * (1 - 0.58 * u * u - 0.28 * u * side)
      const a = vertex(cx + dx, y - d, z, 0.071, 0.064, 0.078)
      vertex(cx + dx, y + d, z, 0.19, 0.17, 0.21)
      if (a > brow) triangles.push(a - 2, a, a - 1, a - 1, a, a + 1)
    }
    oval(side * 0.056, -0.154, 0.519, 0.024, 0.009, side * 0.12, -side * 0.5, [0.145, 0.105, 0.105])
  }
  // Taper the lips into the cheeks. The upper vermilion has two
  // shallow peaks. A narrow recessed mouth line separates both rolls.
  const mouth = positions.length / 3
  for (const [level, lift, tone] of [
    [-1, -0.003, 0.75],
    [-0.52, 0.018, 1.09],
    [-0.08, 0.009, 0.31],
    [0.05, 0.009, 0.23],
    [0.56, 0.022, 0.86],
    [1, 0.001, 0.87],
  ] as const) {
    for (let i = 0; i <= 14; i++) {
      const u = i / 7 - 1
      const taper = 1 - 0.935 * u * u
      const bow = Math.exp(-(((Math.abs(u) - 0.247) / 0.19) ** 2))
      const line = -0.278 + 0.005 * u * u - 0.003 * Math.cos(8 * u)
      const y = line + level * taper * (level > 0 ? 0.017 + 0.008 * bow : 0.026)
      vertex(u * 0.141, y, 0.435 - 0.022 * u * u + lift * taper, tone, tone * 0.49, tone * 0.57)
      const at = positions.length / 3 - 1
      if (i && at > mouth + 14) triangles.push(at - 16, at - 15, at - 1, at - 15, at, at - 1)
    }
  }
  // Swept crown with temples extending below the hairline.
  const hair = positions.length / 3
  for (let j = 0; j < 6; j++) {
    for (let i = 0; i < n; i++) {
      const t = (i * 2 * Math.PI) / n
      const fringe =
        0.184 * Math.cos(t) +
        0.031 * Math.sin(3 * t) -
        0.116 * Math.exp(-(((Math.cos(t) - 0.08) / 0.21) ** 2))
      const y = [fringe, fringe * 0.65 + 0.143, 0.33, 0.433, 0.505, 0.535][j]!
      const w = [0.49, 0.523, 0.493, 0.409, 0.283, 0.137][j]!
      const z = [0.486, 0.522, 0.49, 0.393, 0.262, 0.127][j]!
      const tone = 0.069 + 0.03 * Math.sin(t * 6 + j * 0.9)
      vertex(
        w * Math.sin(t) - (0.025 * j) / 4,
        y + 0.035 * w * Math.sin(t),
        z * Math.cos(t) - 0.017,
        tone,
        tone * 1.1,
        tone * 1.33,
      )
    }
  }
  stitch(hair, n, 6)
  const pole = vertex(-0.034, 0.544, -0.023, 0.083, 0.093, 0.104)
  for (let i = 0; i < n; i++) triangles.push(hair + 5 * n + i, hair + 5 * n + ((i + 1) % n), pole)
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(positions, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(colors, 3))
  mesh.setAttribute('lidShift', new Float32BufferAttribute(shifts, 2))
  const scalp = new Float32Array(pole + 1)
  scalp.fill(1, hair)
  mesh.setAttribute('scalp', new Float32BufferAttribute(scalp, 1))
  mesh.setIndex(triangles)
  mesh.computeVertexNormals()
  return mesh
}

// A per-venue uniform leaves the mesh and its instance matrix untouched.
// The authored timing uses a fast closure followed by a slower reopening.
export function officialSkin() {
  const skin = new MeshStandardMaterial({ roughness: 0.85, vertexColors: true })
  const lid = { value: 0 }
  skin.name = 'arena/umpire'
  skin.userData.lid = lid
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.closure = lid
    shader.vertexShader =
      'uniform float closure;\nattribute vec2 lidShift;\nattribute float scalp;\nvarying vec4 crown;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.yz+=closure*lidShift;\ncrown=vec4(position,scalp);',
      )
    shader.fragmentShader =
      'varying vec4 crown;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      // Local strand direction bends with the sweep, independent of gaze.
      float u=crown.x+0.51*crown.y*crown.y-0.22*crown.z+0.045*sin(11.0*crown.y-2.0*crown.z);
      float px=fwidth(u);
      float flow=0.59*sin(17.0*crown.y+13.0*u)+0.45*sin(23.0*crown.z+5.3*u);
      float strand=sin(597.0*u+4.72*sin(121.0*u+flow)+3.24*sin(31.0*u));
      float waves=0.64*sin(75.0*u+2.24*flow)+0.36*cos(132.0*u-0.7*sin(83.0*u));
      float locks=0.15*waves*(1.0-smoothstep(0.012,0.04,px));
      locks+=0.145*strand*(1.0-smoothstep(0.003,0.009,px));
      diffuseColor.rgb*=1.0+crown.w*(0.26+locks);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor-=crown.w*(0.115+0.132*locks);
    `,
        )
  }
  return skin
}
const timings = [2, 5.67, 10.18, 13.34]
export function bindBlink(head: InstancedMesh) {
  const lid = (head.material as MeshStandardMaterial).userData.lid as { value: number }
  return (tick: number) => {
    if (!Number.isFinite(tick)) return
    const now = (tick / HZ) % 16
    lid.value = 0
    for (const onset of timings) {
      const t = now - onset
      if (t < 0 || t > 0.185) continue
      const f = Math.min(1, t / 0.064, (0.185 - t) / 0.105)
      lid.value = f * f * (3 - 2 * f)
      break
    }
  }
}
