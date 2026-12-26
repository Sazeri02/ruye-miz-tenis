import {
  DataTexture,
  RedFormat,
  LinearFilter,
  LinearMipmapLinearFilter,
  type MeshStandardMaterial,
} from 'three'
import { letters } from './marks'

// Keep one continuous material. Evaluate the small print at a finer pitch
// than the rest of the mat, using a single-channel local coverage mask.
// No decal surface, raised edge, opaque background or extra submission.
export const sideMark = { x: 1.6, width: 1.76, height: 0.54 }

type Stroke = [number, number, number, number, number]
function paths() {
  const strokes: Stroke[] = []
  for (let i = 0; i < 3; i++) {
    const x = -0.83 + i * 0.175
    strokes.push([x, -0.22, 0.153, 0.44, 0.049])
  }
  for (const [i, key] of [...'RMT'].entries()) {
    const x = -0.187 + i * 0.39
    for (const path of letters[key]!) {
      for (let j = 1; j < path.length; j++) {
        const [ax, ay] = path[j - 1]!,
          [bx, by] = path[j]!
        strokes.push([x + 0.36 * ax, 0.437 * (ay - 0.5), 0.36 * (bx - ax), 0.437 * (by - ay), 0.031])
      }
    }
  }
  return strokes
}
const strokes = paths()
// 24 KiB before mipmaps. Leave an unprinted border for filtered samples.
export function applyInk(surface: MeshStandardMaterial, width: number, length: number) {
  const w = 256,
    h = 96
  const sx = 1.84,
    sy = 0.69
  const pixels = new Uint8Array(w * h).fill(255)
  const pitch = sx / w
  // Visit only the texels inside each segment's padded bounds. At a joint
  // use the maximum coverage of either stroke so the print has a single tint.
  for (const [left, bottom, dx, dy, r] of strokes) {
    const pad = r + pitch
    const startX = Math.max(0, Math.floor((left + Math.min(0, dx) - pad + sx * 0.5) / pitch))
    const stopX = Math.min(w, Math.ceil((left + Math.max(0, dx) + pad + sx * 0.5) / pitch))
    const startY = Math.max(0, Math.floor((bottom + Math.min(0, dy) - pad + sy * 0.5) / pitch))
    const stopY = Math.min(h, Math.ceil((bottom + Math.max(0, dy) + pad + sy * 0.5) / pitch))
    const inverse = 1 / (dx * dx + dy * dy)
    for (let i = startY; i < stopY; i++) {
      const b = (i + 0.5) * pitch - sy * 0.5 - bottom
      for (let j = startX; j < stopX; j++) {
        const a = (j + 0.5) * pitch - sx * 0.5 - left
        const t = Math.max(0, Math.min(1, (a * dx + b * dy) * inverse))
        const du = a - t * dx,
          dv = b - t * dy
        const coverage = Math.min(1, Math.max(0, 0.5 + (r - Math.sqrt(du * du + dv * dv)) / pitch))
        const offset = i * w + j
        pixels[offset] = Math.min(pixels[offset]!, Math.round(255 * (1 - 0.46 * coverage)))
      }
    }
  }
  const ink = new DataTexture(pixels, w, h, RedFormat)
  ink.name = 'arena/ink'
  ink.generateMipmaps = true
  ink.minFilter = LinearMipmapLinearFilter
  ink.magFilter = LinearFilter
  ink.needsUpdate = true
  surface.addEventListener('dispose', () => ink.dispose())
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.floorPrint = { value: ink }
    shader.fragmentShader =
      'uniform sampler2D floorPrint;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      float vinylGrain = diffuseColor.a;
      diffuseColor.a = opacity;
      vec2 coords = vec2((vMapUv.y-0.5)*${(length / sx).toFixed(8)},(${(0.5 + sideMark.x / width).toFixed(8)}-vMapUv.x)*${(width / sy).toFixed(8)});
      float pigment=texture2D(floorPrint,coords+0.5).r;
      if(max(abs(coords.x),abs(coords.y))<0.5) diffuseColor.rgb*=pigment;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor += (vinylGrain-0.6)*0.166;
      `,
        )
  }
  return ink
}
