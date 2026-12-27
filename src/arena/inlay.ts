import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGFormat,
} from 'three'

// One shared, mip-filtered paint grain across all seven panels. Keep both
// channels linear and centred so the distant surface retains its palette.
function paintGrain() {
  const size = 128
  const data = new Uint8Array(2 * size * size)
  let seed = 197
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  const grain = new DataTexture(data, size, size, RGFormat)
  grain.name = 'arena/paint-grain'
  grain.wrapS = grain.wrapT = RepeatWrapping
  grain.magFilter = LinearFilter
  grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  return grain
}

type Layout = { width: number; length: number; centre: number; border: number }

// Integrate both fields over the pixel footprint in table-local metres.
// Their complement covers all five markings, with a single weight where
// the centre stripe meets each end line.
export function inlaidPaint(
  field: number,
  line: number,
  { width, length, centre, border }: Layout,
) {
  const material = new MeshStandardMaterial({ roughness: 0.82 })
  const grain = paintGrain()
  material.name = 'arena/inlaid-paint'
  material.addEventListener('dispose', () => grain.dispose())
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldPaint = { value: new Color(field) }
    shader.uniforms.linePaint = { value: new Color(line) }
    shader.uniforms.paintLimits = { value: [width / 2, length / 2, centre / 2, border] }
    shader.uniforms.paintGrain = { value: grain }
    shader.vertexShader =
      'varying vec3 vPanel;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vPanel = vec3((instanceMatrix * vec4(position, 1.0)).xz, normal.y);`,
      )
    shader.fragmentShader =
      `
      varying vec3 vPanel;
      uniform vec3 fieldPaint;
      uniform vec3 linePaint;
      uniform vec4 paintLimits;
      uniform sampler2D paintGrain;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `vec2 pixel = max(fwidth(vPanel.xy), vec2(0.000001));
      vec2 edge = (paintLimits.xy - abs(vPanel.xy)) / pixel;
      vec2 border = paintLimits.w / pixel;
      vec2 interior = clamp(0.5 + edge - border, 0.0, 1.0);
      // A subpixel border can fall entirely between the last shaded point
      // and the silhouette. A one-sided tent integrates to the projected
      // line width, keeping its contribution on the table at grazing angles.
      vec2 tent = min(border, 1.0) * clamp(1.0 - 0.5 * edge, 0.0, 1.0);
      interior = mix(1.0 - tent, interior, smoothstep(vec2(0.45), vec2(1.0), border));
      float right = min(vPanel.x + pixel.x * 0.5, paintLimits.z);
      float left = max(vPanel.x - pixel.x * 0.5, -paintLimits.z);
      float stripe = clamp((right - left) / pixel.x, 0.0, 1.0);
      float ink = 1.0 - max(0.0, interior.x - stripe) * interior.y;
      vec2 grain = texture2D(paintGrain, vPanel.xy / 0.16).rg - 0.5;
      if (vPanel.z > 0.5) {
        diffuseColor.rgb *= mix(fieldPaint, linePaint, ink) * (1.0 + 0.12 * grain.r);
      } else {
        #include <color_fragment>
      }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
      if (vPanel.z > 0.5) roughnessFactor += 0.12 * grain.g + 0.025 * ink;`,
        )
  }
  return material
}
