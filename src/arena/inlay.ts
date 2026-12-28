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
      ).replace(
        '#include <project_vertex>',
        `#include <project_vertex>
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
        `vec3 coating = diffuseColor.rgb;
      #include <color_fragment>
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
        diffuseColor.rgb = coating * mix(fieldPaint, linePaint, coverage);
      }`,
      )
  }
  return material
}
