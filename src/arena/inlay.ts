import { Color, MeshStandardMaterial } from 'three'

type PaintLayout = { width: number; length: number; centre: number; border: number }

// Maintain the physical inlay boundaries at all distances. Without multisampling,
// a 3 mm stripe on a tilted table can miss most pixel centres. Integrate a tent
// filter over the surface footprint in table-local metres, before PBR lighting.
export function inlaidPaint(field: number, line: number, layout: PaintLayout) {
  const { width, length, centre, border } = layout
  const material = new MeshStandardMaterial({ roughness: 0.82 })
  material.name = 'arena/inlaid-paint'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldPaint = { value: new Color(field) }
    shader.uniforms.linePaint = { value: new Color(line) }
    shader.uniforms.paintLimits = { value: [width / 2, length / 2, centre / 2, border] }
    const panel = 'varying vec3 vPanel;\nuniform vec4 paintLimits;\n'
    shader.vertexShader =
      panel +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vPanel = vec3((instanceMatrix * vec4(position, 1.0)).xz, normal.y);
      // A buried side face can win individual depth samples at a seam.
      // All vertices of each internal box face have the same normal and
      // constant coordinate. Cull only those faces, leaving the rim intact.
      if ((abs(normal.x) > 0.5 && abs(vPanel.x) < paintLimits.x - 0.5 * paintLimits.w) ||
          (abs(normal.z) > 0.5 && abs(vPanel.y) < paintLimits.y - 0.5 * paintLimits.w)) {
        gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      }`,
      )
    shader.fragmentShader =
      panel +
      `
      uniform vec3 fieldPaint;
      uniform vec3 linePaint;

      // A centred unit tent integrated from zero to d, in drawing pixels.
      vec2 paintIntegral(vec2 d) {
        vec2 t = clamp(d, -1.0, 1.0);
        return t * (1.0 - 0.5 * abs(t));
      }
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 dx = dFdx(vPanel.xy);
      vec2 dy = dFdy(vPanel.xy);
      vec2 pixel = max(sqrt(dx * dx + dy * dy), vec2(0.000001));
      if (vPanel.z > 0.5) {
        vec2 edges = paintIntegral((vPanel.x + vec2(-1.0, 1.0) * paintLimits.z) / pixel.x);
        float centre = edges.y - edges.x;
        // The silhouette already clips the outer edge. Normalize the
        // field fraction by the part of the filter on the tabletop.
        vec2 toRim = paintLimits.xy - abs(vPanel.xy);
        vec2 rim = 0.5 + paintIntegral(toRim / pixel);
        vec2 field = 0.5 + paintIntegral((toRim - paintLimits.w) / pixel);
        vec2 inside = field / max(rim, vec2(0.000001));
        float coverage = 1.0 - (1.0 - centre) * inside.x * inside.y;
        diffuseColor.rgb = mix(fieldPaint, linePaint, coverage);
      }`,
      )
  }
  return material
}
