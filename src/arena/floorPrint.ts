import {
  DataTexture,
  RedFormat,
  LinearFilter,
  LinearMipmapLinearFilter,
  type MeshStandardMaterial,
} from 'three'
import { letters } from './marks'
import { embossedGrain, grainPeriod } from './floorWear'

// Keep one continuous material. Evaluate the small print at a finer pitch
// than the rest of the mat, using a single-channel local coverage mask.
// No decal surface, raised edge, opaque background or extra submission.
export const sideMark = { x: 1.6, width: 1.76, height: 0.54 }

type Stroke = [x: number, y: number, dx: number, dy: number, radius: number, flat: boolean]
function paths() {
  const strokes: Stroke[] = []
  for (let i = 0; i < 3; i++) {
    const x = -0.819 + i * 0.175
    strokes.push([x, -0.196, 0.131, 0.392, 0.051, true])
  }
  for (const [i, key] of [...'RMT'].entries()) {
    const x = -0.187 + i * 0.39
    for (const path of letters[key]!) {
      for (let j = 1; j < path.length; j++) {
        const [ax, ay] = path[j - 1]!,
          [bx, by] = path[j]!
        // Keep corners of the R bowl and M chevron round at the joins.
        const flat = key === 'T' || Math.abs(by - ay) === 1
        strokes.push([
          x + 0.36 * ax, 0.437 * (ay - 0.5), 0.36 * (bx - ax), 0.437 * (by - ay), 0.035, flat,
        ])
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
  const inkRange = 117 // Unprinted 255, fully covered 138.
  const pitch = sx / w
  // Visit only the texels inside each segment's padded bounds. At a joint
  // use the maximum coverage of either stroke so the print has a single tint.
  for (const [left, bottom, dx, dy, r, flat] of strokes) {
    const pad = Math.SQRT2 * r + pitch
    const startX = Math.max(0, Math.floor((left + Math.min(0, dx) - pad + sx * 0.5) / pitch))
    const stopX = Math.min(w, Math.ceil((left + Math.max(0, dx) + pad + sx * 0.5) / pitch))
    const startY = Math.max(0, Math.floor((bottom + Math.min(0, dy) - pad + sy * 0.5) / pitch))
    const stopY = Math.min(h, Math.ceil((bottom + Math.max(0, dy) + pad + sy * 0.5) / pitch))
    const span = Math.hypot(dx, dy)
    const cos = dx / span
    const sin = dy / span
    for (let i = startY; i < stopY; i++) {
      const b = (i + 0.5) * pitch - sy * 0.5 - bottom
      for (let j = startX; j < stopX; j++) {
        const a = (j + 0.5) * pitch - sx * 0.5 - left
        // A flat stencil end and clipped corners match the channel lettering.
        const end = Math.abs(a * cos + b * sin - span / 2) - span / 2
        const edge = Math.abs(b * cos - a * sin)
        const distance = flat
          ? Math.max(end, edge, (end + edge) / 1.86)
          : Math.sqrt(edge * edge + Math.max(0, end) ** 2)
        const coverage = Math.min(1, Math.max(0, 0.5 + (r - distance) / pitch))
        const offset = i * w + j
        pixels[offset] = Math.min(pixels[offset]!, Math.round(255 - inkRange * coverage))
      }
    }
  }
  const ink = new DataTexture(pixels, w, h, RedFormat)
  ink.name = 'arena/ink'
  ink.generateMipmaps = true
  ink.anisotropy = 4
  ink.minFilter = LinearMipmapLinearFilter
  ink.magFilter = LinearFilter
  ink.needsUpdate = true
  const grain = embossedGrain()
  surface.addEventListener('dispose', () => {
    ink.dispose()
    grain.dispose()
  })
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.floorPrint = { value: ink }
    shader.uniforms.floorGrain = { value: grain }
    shader.fragmentShader =
      'uniform sampler2D floorPrint;\nuniform sampler2D floorGrain;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 vinyl = texture2D(map, vMapUv).rg;
        vec3 floorUp = viewMatrix[1].xyz;
        float topFace = step(0.5, dot(vNormal, floorUp));
        vec2 coords = vec2(
          (vMapUv.y - 0.5) * ${(length / sx).toFixed(8)},
          (${(0.5 + sideMark.x / width).toFixed(8)} - vMapUv.x) * ${(width / sy).toFixed(8)}
        );
        // Take derivatives before branching to keep edge mip levels stable.
        vec2 inkDx = dFdx(coords), inkDy = dFdy(coords);
        float painted = 0.0;
        if (topFace > 0.0 && max(abs(coords.x), abs(coords.y)) < 0.5) {
          float mask = textureGrad(floorPrint, coords + 0.5, inkDx, inkDy).r;
          painted = (1.0 - mask) * (255.0 / ${inkRange.toFixed(1)});
        }
        diffuseColor.rgb *= vinyl.r * mix(1.0, 0.39, painted);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor += (vinyl.g - 0.6) * 0.166;
        roughnessFactor = mix(roughnessFactor, 0.664, painted);
      `,
        )
        // The 3 mm sloping facets can occupy a fraction of a pixel. Fade
        // their opposed normals to the mean before Three differentiates
        // them for specular AA. Keep the filtered dye and physical depth.
        .replace(
          '#include <normal_fragment_begin>',
          `
        #include <normal_fragment_begin>
        float footprint = fwidth(vMapUv.x) * ${width.toFixed(8)};
        float merge = smoothstep(0.0015, 0.006, footprint);
        normal = normalize(mix(normal, floorUp, topFace * merge));
        nonPerturbedNormal = normal;

        // The mat lies in world X and -Z. Shallow embossing softens at
        // polished plants and under the paint, without brightening the dye.
        vec2 grainUV = vMapUv * vec2(${(width / grainPeriod).toFixed(8)}, ${(length / grainPeriod).toFixed(8)});
        vec2 grainDx = dFdx(grainUV), grainDy = dFdy(grainUV);
        if (topFace > 0.0 && merge < 1.0) {
          vec2 slope = textureGrad(floorGrain, grainUV, grainDx, grainDy).rg * 2.0 - 1.0;
          float relief = mix(0.55, 1.0, smoothstep(0.1, 0.6, vinyl.g)) * (1.0 - 0.6 * painted);
          vec3 tilt = viewMatrix[0].xyz * slope.x - viewMatrix[2].xyz * slope.y;
          normal = normalize(normal + tilt * (0.18 * relief * (1.0 - merge)));
        }
      `,
        )
  }
  return ink
}
