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
export function floorInk(x: number, z: number, pitch = 0.017) {
  const u = -z,
    v = sideMark.x - x
  if (Math.abs(u) > sideMark.width / 2 || Math.abs(v) > sideMark.height / 2) return 1
  let ink = 0
  for (const [left, bottom, dx, dy, r] of strokes) {
    const a = u - left,
      b = v - bottom
    const t = Math.max(0, Math.min(1, (a * dx + b * dy) / (dx * dx + dy * dy)))
    const du = a - t * dx,
      dv = b - t * dy
    ink = Math.max(ink, Math.min(1, 0.5 + (r - Math.sqrt(du * du + dv * dv)) / pitch))
    if (ink === 1) break
  }
  return 1 - 0.46 * ink
}

// 24 KiB before mipmaps. Leave an unprinted border for filtered samples.
export function applyInk(surface: MeshStandardMaterial, width: number, length: number) {
  const w = 256,
    h = 96
  const sx = 1.84,
    sy = 0.69
  const pixels = new Uint8Array(w * h)
  for (let i = 0; i < h; i++) {
    const x = sideMark.x + (0.5 - (i + 0.5) / h) * sy
    for (let j = 0; j < w; j++) {
      const z = (0.5 - (j + 0.5) / w) * sx
      pixels[i * w + j] = Math.round(floorInk(x, z, sx / w) * 255)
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
