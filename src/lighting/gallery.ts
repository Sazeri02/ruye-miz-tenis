import { Color, InstancedMesh, MeshStandardMaterial, type Scene } from 'three'
import { warmWash, washLens } from './ceiling'

// Evaluate the wash at spectator vertices. Each row is lit from
// the closest rail or end crossbar, directed away from the athletes.
// Use diffuse irradiance for these rough distant surfaces.
function illuminated(source: MeshStandardMaterial, gain: number, color: number) {
  const tint = new Color(color).toArray().map(c => c.toFixed(4)).join(', ')
  const material = source.clone()
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '/gallery/' + gain + '/' + color
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    const shared = 'varying vec2 galleryLight;\n'
    shader.vertexShader = shared + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec3 seat = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      // Both rows use the same rake. Blend through the corner so a head
      // turning along the aisle cannot jump between two separate beams.
      float rear = smoothstep(2.8, 4.2, abs(seat.z) - abs(seat.x));
      vec3 axis = vec3(sign(seat.x) * (1. - rear), 0., sign(seat.z) * rear);
      vec3 lamp = vec3(axis.x * ${washLens.x.toFixed(4)}, ${washLens.y.toFixed(4)}, axis.z * ${washLens.z.toFixed(4)});
      vec3 lightRay = seat - lamp;
      float dist2 = max(1., dot(lightRay, lightRay));
      lightRay *= inversesqrt(dist2);
      vec3 aim = normalize(axis - vec3(0., ${Math.tan(washLens.pitch).toFixed(5)}, 0.));
      float beam = .13 + .87 * smoothstep(cos(1.24), cos(.88), dot(aim, lightRay));
      vec3 worldNormal = inverseTransformDirection(transformedNormal, viewMatrix);
      float end = max(0., 1. - pow(dist2 / 400., 2.));
      // A broad, diffuse return from the seats keeps cheeks at grazing
      // incidence from dropping into the black end of the transfer curve.
      float diffuse = .30 + .70 * max(0., dot(worldNormal, -lightRay));
      // Limbs share a draw with the umpire. The court opening excludes
      // the official and microphone from the spill on the tiered seats.
      float aisle = max(abs(seat.x), abs(seat.z) - 3.5);
      float seating = smoothstep(5.4, 6.1, aisle);
      // The court probe sees both entire banks. From under the
      // gallery canopy the upper hemisphere is partly occluded.
      galleryLight.y = 1. - .36 * seating;
      galleryLight.x = ${gain.toFixed(4)} * seating * diffuse * beam * mix(168., 214., rear) * end * end / dist2;
    `)
    shader.fragmentShader = shared + shader.fragmentShader.replace('#include <lights_fragment_maps>', `
      #include <lights_fragment_maps>
      #if defined(RE_IndirectDiffuse)
        irradiance *= galleryLight.y;
        iblIrradiance *= galleryLight.y;
        irradiance += vec3(${tint}) * galleryLight.x;
      #endif
    `)
  }
  return material
}

export function lightGallery(scene: Scene, gain = 1, color = warmWash) {
  const modified = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  const mounted: InstancedMesh[] = []
  const arena = scene.getObjectByName('Arena')
  for (const mesh of arena?.children ?? []) {
    if (!(mesh instanceof InstancedMesh) || !(mesh.material instanceof MeshStandardMaterial)) continue
    if (![
      'gallery-heads', 'crowd-heads', 'wardrobe-jacket', 'wardrobe-shirt',
      'fabric-limb', 'fabric-oval', 'fabric-forearm', 'fabric-lap', 'fabric-hair',
    ].includes(mesh.name)) continue
    if (!modified.has(mesh.material)) modified.set(mesh.material, illuminated(mesh.material, gain, color))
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
