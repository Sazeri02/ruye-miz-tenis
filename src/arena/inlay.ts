import { Color, MeshStandardMaterial } from 'three'

// Maintain the physical inlay boundaries at all distances. Without multisampling,
// a 3 mm stripe on a tilted table can miss most pixel centres. Integrate a box
// filter over the surface footprint in table-local metres, before PBR lighting.
export function inlaidPaint(field: number, line: number, centre: number, insideLength: number) {
  const material = new MeshStandardMaterial({ roughness: 0.82 })
  material.name = 'arena/inlaid-paint'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldPaint = { value: new Color(field) }
    shader.uniforms.linePaint = { value: new Color(line) }
    shader.uniforms.paintLimits = { value: [centre / 2, insideLength / 2] }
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
      uniform vec2 paintLimits;
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float pixel = max(fwidth(vPanel.x), 0.000001);
      if (vPanel.z > 0.5 && abs(vPanel.x) < paintLimits.x + pixel
                         && abs(vPanel.y) < paintLimits.y) {
        float right = min(vPanel.x + pixel * 0.5, paintLimits.x);
        float left = max(vPanel.x - pixel * 0.5, -paintLimits.x);
        diffuseColor.rgb = mix(fieldPaint, linePaint, clamp((right - left) / pixel, 0.0, 1.0));
      }`,
      )
  }
  return material
}
