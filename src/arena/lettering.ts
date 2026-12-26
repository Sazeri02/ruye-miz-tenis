import {
  BufferGeometry,
  Float32BufferAttribute,
  ExtrudeGeometry,
  MeshStandardMaterial,
  Path,
  Shape,
  Vector2,
} from 'three'

// Dimensionless outlines of the physical channel letters. The R has a
// punched counter. A common cap and baseline keep the distant strip legible.
type Contour = [number, number][]
const contour: Record<string, Contour> = {
  M: [
    [0, 0],
    [0, 1],
    [0.165, 1],
    [0.424, 0.59],
    [0.682, 1],
    [0.847, 1],
    [0.847, 0],
    [0.668, 0],
    [0.668, 0.662],
    [0.449, 0.315],
    [0.398, 0.315],
    [0.179, 0.662],
    [0.179, 0],
  ],
  I: [
    [0, 0],
    [0, 1],
    [0.182, 1],
    [0.182, 0],
  ],
  Z: [
    [0, 0],
    [0, 0.151],
    [0.511, 0.825],
    [0.018, 0.825],
    [0.018, 1],
    [0.76, 1],
    [0.76, 0.849],
    [0.249, 0.175],
    [0.762, 0.175],
    [0.762, 0],
  ],
  R: [
    [0, 0],
    [0, 1],
    [0.621, 1],
    [0.781, 0.855],
    [0.781, 0.534],
    [0.609, 0.388],
    [0.557, 0.388],
    [0.818, 0],
    [0.593, 0],
    [0.341, 0.388],
    [0.184, 0.388],
    [0.184, 0],
  ],
  U: [
    [0, 0.189],
    [0, 1],
    [0.186, 1],
    [0.186, 0.257],
    [0.271, 0.173],
    [0.524, 0.173],
    [0.609, 0.257],
    [0.609, 1],
    [0.795, 1],
    [0.795, 0.189],
    [0.606, 0],
    [0.189, 0],
  ],
  Y: [
    [0, 1],
    [0.211, 1],
    [0.437, 0.589],
    [0.663, 1],
    [0.874, 1],
    [0.53, 0.406],
    [0.53, 0],
    [0.344, 0],
    [0.344, 0.406],
  ],
  E: [
    [0, 0],
    [0, 1],
    [0.721, 1],
    [0.721, 0.828],
    [0.183, 0.828],
    [0.183, 0.598],
    [0.637, 0.598],
    [0.637, 0.429],
    [0.183, 0.429],
    [0.183, 0.17],
    [0.721, 0.17],
    [0.721, 0],
  ],
}
const counter: Contour = [
  [0.184, 0.559],
  [0.529, 0.559],
  [0.596, 0.619],
  [0.596, 0.766],
  [0.529, 0.826],
  [0.184, 0.826],
]

export function channelLetters(word: 'MIZ' | 'RUYE' | 'RUYE MIZ') {
  let offset = 0
  const outlines: Shape[] = []
  for (const letter of word) {
    if (letter === ' ') {
      offset += 0.412
      continue
    }
    const ring = contour[letter]!
    const points = (path: Contour) => path.map(([x, y]) => new Vector2(offset + x, y - 0.5))
    const outline = new Shape(points(ring))
    if (letter === 'R') outline.holes.push(new Path(points(counter)))
    offset += Math.max(...ring.map(([x]) => x)) + (letter === 'Y' ? 0.106 : 0.192)
    outlines.push(outline)
  }
  // The rear cap is recessed into the opaque supporting panel on every
  // instance. Retain the faces and the full depth of the channel returns.
  const solid = new ExtrudeGeometry(outlines, { bevelEnabled: false, depth: 1 }).center()
  const position = solid.getAttribute('position')
  const normal = solid.getAttribute('normal')
  const xyz: number[] = [],
    normals: number[] = []
  for (let i = 0; i < position.count; i++) {
    if (normal.getZ(i) < -0.99) continue
    xyz.push(position.getX(i), position.getY(i), position.getZ(i))
    normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
  }
  const shell = new BufferGeometry()
  shell.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  shell.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  return shell
}

// Anchor the module pitch to the arena axes, independent of the word width.
// A distant dot contributes its average output once the lens is subpixel.
export function channelLens() {
  const material = new MeshStandardMaterial({ roughness: 0.62, emissive: 0x2c465c })
  material.name = 'arena/channel'
  material.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 cell;\n'
    shader.vertexShader =
      shared +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     vec3 site=(instanceMatrix*vec4(position,1.)).xyz;
     cell=vec3((site.x+site.z)/0.006,site.y/0.006,normal.z);
   `,
      )
    shader.fragmentShader =
      shared +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
     #include <emissivemap_fragment>
     vec2 pitch=fwidth(cell.xy);
     float pixels=max(pitch.x,pitch.y);
     float aa=clamp(0.46*pixels,0.025,0.36);
     float dotLens=1.0-smoothstep(0.403-aa,0.403+aa,length(fract(cell.xy)-0.5));
     float emission=mix(0.16+1.64*dotLens,1.0,smoothstep(0.23,0.58,pixels));
     // The returns are solid anodized channels. Only the front emits.
     float front=step(0.5,cell.z);
     diffuseColor.rgb*=mix(0.142,emission,front);
     totalEmissiveRadiance*=emission*front;
   `,
      )
  }
  return material
}
