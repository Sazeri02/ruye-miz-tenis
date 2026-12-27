import { CylinderGeometry, LatheGeometry, MeshStandardMaterial, Vector2 } from 'three'
import type { Parts } from './batches'
import { TABLE } from '../contracts'

// SI. The table plane, net height and outside post limit are fixed. The
// cable, fabric and fittings are authored dimensions, not video measurements.
const overhang = 0.1525
const postRadius = 0.009
const bindingWidth = 0.014
const tapeHeight = 0.015
const sleeve = TABLE.width / 2 + overhang - 2 * postRadius - 0.005
const meshHalfWidth = sleeve - bindingWidth
const stayHeights = [0.019, TABLE.netHeight - tapeHeight - 0.011] as const

const meshBottom = TABLE.height + 0.002
export const NET = Object.freeze({
  overhang,
  postRadius,
  bindingWidth,
  tapeHeight,
  sleeve,
  meshHalfWidth,
  stayHeights,
  meshBottom,
  meshHeight: TABLE.height + TABLE.netHeight - tapeHeight - meshBottom,
  columns: 192,
  rows: 15,
  diameter: 0.00088,
})

// Preserve the full post envelope. Turn down only the two end rings, including
// the matching lid vertices, so the shoulder catches the overhead lights.
export function postGeometry() {
  const geometry = new CylinderGeometry(0.5, 0.5, 1, 16, 3)
  const { position, normal } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    if (Math.abs(y) < 0.5) {
      position.setY(i, Math.sign(y) * 0.486)
    } else {
      position.setX(i, position.getX(i) * 0.92)
      position.setZ(i, position.getZ(i) * 0.92)
      if (normal.getY(i) === 0) {
        normal.setXYZ(i, normal.getX(i) * 0.6, Math.sign(y) * 0.8, normal.getZ(i) * 0.6)
      }
    }
  }
  return geometry
}

// Rolled lips on both faces of the binding, recessed around the cord.
// Profile in millimetres, spun around Y then installed along Z.
export function eyeletGeometry() {
  const geometry = new LatheGeometry(
    [
      [3, 0.7],
      [2.68, 1.52],
      [1.18, 1.32],
      [1.18, -1.32],
      [2.68, -1.52],
      [3, -0.7],
    ].map(([r, y]) => new Vector2(r * 0.001, y * 0.001)),
    20,
  )
  geometry.normalizeNormals()
  return geometry
}

export function lacePost(p: Parts, axis: number, height: number) {
  const side = Math.sign(axis)
  const x = side * (sleeve - 0.0044)
  p.solid('eyelet', 'alloy', 0xc4c9c6, [x, height, 0], [1, 1, 1], [Math.PI / 2, 0, 0])
  // A return on each face. Bury the free ends in the post and the tight
  // bends in the eyelet so neither can protrude past the outside limit.
  for (const face of [-1, 1]) {
    p.span(
      'vinyl',
      0x596576,
      [x, height, face * 0.0004],
      [x + side * 0.0013, height, face * 0.0031],
      0.00165,
      0.00165,
      'wire',
      false,
      'net-cords',
    )
    p.span(
      'vinyl',
      0x596576,
      [x + side * 0.0005, height, face * 0.00234],
      [axis - side * 0.004, height, face * 0.0065],
      0.00165,
      0.00165,
      'wire',
      false,
      'net-cords',
    )
  }
}

// Separate from the chairs and table legs. The cap, shaft and adjuster share
// one draw, with the finish selected from the part height in millimetres.
export function postFinish() {
  const material = new MeshStandardMaterial({ metalness: 0.5, roughness: 0.34 })
  material.name = 'arena/net-post'
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 turned;\n'
    const [lower, upper] = stayHeights.map((height) => (1000 * height).toFixed(1))
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float height = 1000.0 * length(instanceMatrix[1].xyz);
        turned = vec3(position.x * sign(instanceMatrix[3].x), (position.y+0.5)*height, height);
      `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float partHeight = turned.z;
        float h = turned.y;
        float pixel = max(0.01, fwidth(h));
        float fine = 1.0 - smoothstep(0.18, 0.59, pixel);
        float distanceToEnd = min(h, partHeight - h);
        float ao = smoothstep(0.0, 3.5, distanceToEnd);
        float grain = sin(h*13.4) * sin(h*5.14 + turned.x*6.0);
        float shade = (0.63 + 0.37*ao) * (1.0 + fine*0.065*grain);
        if (partHeight > 100.0) {
          // Recesses at the two cord entries and a short engraved scale.
          vec2 slot = vec2((turned.x+0.35)*22.0, min(abs(h-${lower}),abs(h-${upper})));
          float radius = length(slot);
          float socket = 1.0-smoothstep(1.5,2.0,radius);
          float lip = 1.0-smoothstep(0.0,0.42,abs(radius-2.1));
          float mark = abs(fract(h/2.0)-0.5)*2.0;
          float span = mod(floor(h/2.0),5.0)<0.5 ? 0.21 : 0.11;
          float rule = (1.0-smoothstep(0.08,0.25,mark))
                     * (1.0-smoothstep(span,span+0.05,abs(turned.x-0.12)));
          float detail = 1.0-smoothstep(0.55,1.85,pixel);
          shade *= 1.0 + detail*(0.55*lip - 0.89*socket);
          if (h > 9.5 && h < 32.0) shade *= 1.0 - 0.76*rule*fine;
        } else {
          float groove = abs(distanceToEnd - 2.0);
          shade *= 1.0 - 0.68*(1.0-smoothstep(0.12,0.55,groove))*fine;
        }
        diffuseColor.rgb *= shade;
      `,
      )
  }
  return material
}
