import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  MeshStandardMaterial,
  Shape,
  Vector2,
} from 'three'

// Moulded rubber, in metres. The underside contacts the opaque floor, and
// the small opening in the top is filled by the levelling stud.
export function rubberPad() {
  return new LatheGeometry(
    [
      new Vector2(0.046, 0),
      new Vector2(0.046, 0.009),
      new Vector2(0.041, 0.015),
      new Vector2(0.012, 0.019),
    ],
    12,
  )
}

// A flanged six-sided head with a bevel, wrench flats and a blind socket.
// +Y is the fastener axis. The flange runs slightly into its mounting face,
// so the only cap needed is the floor of the recessed drive.
export function socketHead() {
  const position: number[] = [],
    color: number[] = [],
    indices: number[] = []
  const rings = [
    // radius, height, light retention
    [1, -0.08, 0.37],
    [0.77, 0.2, 0.67],
    [0.77, 0.83, 0.88],
    [0.68, 1, 1],
    [0.32, 1, 0.95],
    [0.32, 0.36, 0.05],
  ]
  for (const [r, height, shade] of rings) {
    const start = position.length / 3
    for (let i = 0; i < 6; ++i) {
      const angle = (Math.PI * i) / 3
      position.push(r * Math.sin(angle), height, r * Math.cos(angle))
      color.push(shade, shade, shade)
      if (start) {
        const a = start + i,
          b = start + ((i + 1) % 6)
        indices.push(a - 6, b - 6, a, a, b - 6, b)
      }
    }
  }
  const last = position.length / 3 - 6
  for (let i = 1; i < 5; ++i) indices.push(last, last + i, last + i + 1)
  const head = new BufferGeometry()
  head.setAttribute('position', new Float32BufferAttribute(position, 3))
  head.setAttribute('color', new Float32BufferAttribute(color, 3))
  head.setIndex(indices)
  const flats = head.toNonIndexed()
  flats.computeVertexNormals()
  return flats
}

// Direction of the roll along a BoxGeometry face follows its local UVs.
// Resolve the 3 mm edge radius in metres before projection. An oblique
// pixel sees only part of the edge, so attenuate the normal change with
// coverage. This keeps the structural boxes and their shadows coincident.
export function powderCoat() {
  // Like the apron, the transom edges can win individual MSAA samples
  // through the top in the sideline camera. Bias only the colour pass.
  const coat = new MeshStandardMaterial({
    roughness: 0.47,
    metalness: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: 0.5,
    polygonOffsetUnits: 1,
  })
  coat.name = 'arena/powder-coat'
  coat.onBeforeCompile = (shader) => {
    const varyings = 'varying vec4 vFaceSize;\nvarying vec3 vAlong;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vec3 u = vec3(normal.z + abs(normal.y), 0.0, -normal.x);
      vec3 edge = mat3(instanceMatrix) * u;
      vec2 size = vec2(length(edge), length(mat3(instanceMatrix) * cross(normal, u)));
      vFaceSize = vec4(size * (uv - 0.5), size * 0.5);
      vAlong = normalize(normalMatrix * edge);`,
      )
    shader.fragmentShader =
      varyings +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      vec2 gap = vFaceSize.zw - abs(vFaceSize.xy);
      vec2 footprint = max(fwidth(vFaceSize.xy), vec2(0.003));
      vec2 roll = sign(vFaceSize.xy) * (0.003 / footprint)
                * (1.0 - smoothstep(vec2(0.0), footprint, gap));
      normal = normalize(normal + vAlong * roll.x + cross(normal, vAlong) * roll.y);`,
      )
  }
  return coat
}

// Rail section in millimetres measured inward and down from the outside
// face at the playing plane. The 2 mm rebate houses the coloured insert.
// Extrusion is local X after rotation, so only its length changes per side.
export function apronRail() {
  const section = [
    [33, 28],
    [3, 28],
    [0, 31],
    [0, 77],
    [2, 79],
    [2, 86],
    [0, 88],
    [4, 92],
    [30, 92],
    [33, 89],
  ]
  const shape = new Shape(section.map(([x, y]) => new Vector2(x / 1000, -y / 1000)))
  return new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
    .translate(0, 0, -0.5)
    .rotateY(Math.PI / 2)
}
