import { Color, InstancedMesh, MeshStandardMaterial, type Object3D, type Scene } from 'three'
import { TABLE } from '../contracts'

interface Materials {
  materialsFor(scene: Scene): unknown
  tableCoating(library: unknown): Pick<MeshStandardMaterial, 'map' | 'roughnessMap' | 'roughness' | 'bumpMap' | 'bumpScale'>
}

// The host mounts the material library before the venue, but a standalone
// arena has no library. Pigment and all seven panels stay with the venue.
export function applyTableCoating(scene: Scene, fields?: Object3D) {
  if (!(fields instanceof InstancedMesh) || !(fields.material instanceof MeshStandardMaterial)) return
  const peer = Object.values(import.meta.glob<Materials>('../materials/index.ts', { eager: true }))[0]
  if (!peer?.materialsFor || !peer.tableCoating) return
  try {
    Object.assign(fields.material, peer.tableCoating(peer.materialsFor(scene)))
  } catch (error) {
    if (!(error instanceof Error && error.message.startsWith('Initialize the materials module'))) throw error
  }
}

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
      vPanel = vec3((instanceMatrix * vec4(position, 1.0)).xz, normal.y);
      // The original box UVs would compress the entire finish into a
      // 3 mm line. Use one continuous UV island for the play surface.
      if (normal.y > 0.5) {
        vec3 deckUv = vec3(vPanel.xy / vec2(${TABLE.width}, -${TABLE.length}) + 0.5, 1.);
        #ifdef USE_MAP
          vMapUv = (mapTransform * deckUv).xy;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = (roughnessMapTransform * deckUv).xy;
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = (bumpMapTransform * deckUv).xy;
        #endif
      }`,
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
        `vec3 coating = diffuseColor.rgb;
      #include <color_fragment>
      float pixel = max(fwidth(vPanel.x), 0.000001);
      if (vPanel.z > 0.5 && abs(vPanel.x) < paintLimits.x + pixel
                         && abs(vPanel.y) < paintLimits.y) {
        float right = min(vPanel.x + pixel * 0.5, paintLimits.x);
        float left = max(vPanel.x - pixel * 0.5, -paintLimits.x);
        diffuseColor.rgb = coating * mix(fieldPaint, linePaint, clamp((right - left) / pixel, 0.0, 1.0));
      }`,
      )
  }
  return material
}
