import { InstancedMesh, MeshStandardMaterial, type Scene } from 'three'
import { height, railX } from './ceiling'

// Evaluate the wash at spectator vertices. The two banks point out of
// the court, so only the bank on the same side can illuminate a seat.
// Use diffuse irradiance for these rough distant surfaces.
function illuminated(source: MeshStandardMaterial, gain: number) {
  const material = source.clone()
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '/gallery/' + gain
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    const shared = 'varying float galleryLight;\n'
    shader.vertexShader = shared + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec3 seat = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      float side = sign(seat.x);
      vec3 lightRay = seat - vec3(side * ${railX.toFixed(3)}, ${height.toFixed(3)}, 0.);
      float dist2 = max(1., dot(lightRay, lightRay));
      lightRay *= inversesqrt(dist2);
      vec3 aim = normalize(vec3(side * 7.35, -2.4, 0.));
      float beam = .13 + .87 * smoothstep(cos(1.24), cos(.88), dot(aim, lightRay));
      vec3 worldNormal = inverseTransformDirection(transformedNormal, viewMatrix);
      float end = max(0., 1. - pow(dist2 / 400., 2.));
      // A broad, diffuse return from the seats keeps cheeks at grazing
      // incidence from dropping into the black end of the transfer curve.
      float diffuse = .30 + .70 * max(0., dot(worldNormal, -lightRay));
      galleryLight = ${gain.toFixed(4)} * diffuse * beam * 159. * end * end / dist2;
    `)
    shader.fragmentShader = shared + shader.fragmentShader.replace('#include <lights_fragment_maps>', `
      #include <lights_fragment_maps>
      #if defined(RE_IndirectDiffuse)
        irradiance += vec3(1., .863, .701) * galleryLight;
      #endif
    `)
  }
  return material
}

export function lightGallery(scene: Scene, gain = 1) {
  const modified = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  const mounted: InstancedMesh[] = []
  const arena = scene.getObjectByName('Arena')
  for (const mesh of arena?.children ?? []) {
    if (!(mesh instanceof InstancedMesh) || !(mesh.material instanceof MeshStandardMaterial)) continue
    if (!['gallery-heads', 'crowd-heads', 'wardrobe-jacket', 'wardrobe-shirt'].includes(mesh.name)) continue
    if (!modified.has(mesh.material)) modified.set(mesh.material, illuminated(mesh.material, gain))
    mesh.material = modified.get(mesh.material)!
    mounted.push(mesh)
  }
  return () => {
    // Arena LOD may have replaced the original meshes with compact draws.
    for (const [source, material] of modified) {
      for (const mesh of [...mounted, ...(arena?.children ?? [])]) {
        if (mesh instanceof InstancedMesh && mesh.material === material) mesh.material = source
      }
      material.dispose()
    }
  }
}
