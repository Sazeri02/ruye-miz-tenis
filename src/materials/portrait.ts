import { SkinnedMesh, Vector4, type MeshStandardMaterial } from 'three';

/** Model-space landmark for the procedural athlete. Leave other meshes
 * neutral. No bone channels or live mesh attributes are modified. */
export function trackHead(material: MeshStandardMaterial) {
  const bind = new Vector4(0, 0, 0, -1);
  let bound: SkinnedMesh | undefined;
  material.onBeforeRender = (_renderer, _scene, _camera, _geometry, object) => {
    const mesh = object instanceof SkinnedMesh ? object : undefined;
    if (mesh === bound) return;
    bound = mesh;
    bind.w = -1;
    if (!mesh) return;
    const index = mesh.skeleton.bones.findIndex(bone => bone.name === 'head');
    const inverse = mesh.skeleton.boneInverses[index];
    if (!inverse) return;
    bind.set(0, 0, 0, 1).applyMatrix4(inverse.clone().invert())
      .applyMatrix4(mesh.bindMatrix.clone().invert());
    bind.w = index;
  };
  return bind;
}

// Distances are in metres relative to the head joint of the current rig.
// Evaluate these broad masks on the vertices, before facial animation.
export const portraitVertex = /* glsl */ `
  faceZones = vec4(0.0);
  #ifdef USE_SKINNING
    // The continuous neck and head share two bones. The head is
    // often the second influence even where it carries all the weight.
    float headWeight = dot(skinWeight, vec4(equal(skinIndex, vec4(headBind.w))));
    if (headWeight > 0.0) {
      vec3 local = position - headBind.xyz;
      vec2 forehead = (local.xy - vec2(0.0, 0.099)) / vec2(0.055, 0.030);
      vec2 nose = (local.xy - vec2(0.0, 0.043)) / vec2(0.020, 0.044);
      float oil = 1.0 - min(dot(forehead, forehead), dot(nose, nose));
      vec2 profile = vec2(abs(local.x), local.y);
      vec2 cheek = (profile - vec2(0.045, 0.036)) / vec2(0.035, 0.024);
      float flush = 1.0 - dot(cheek, cheek);
      float facing = smoothstep(0.030, 0.065, local.z);
      faceZones.xy = smoothstep(vec2(0.0), vec2(1.0), vec2(oil, flush)) * facing;
      #ifdef STUDIO_PROJECTED
        // Recessed surfaces see less of the gallery. Match the socket,
        // alar crease and groove under the lower lip on the bind mesh.
        // They do not overlap the ear, so share its negative cavity mask.
        if (facing > 0.0) {
          vec2 orbit = (profile - vec2(0.032, 0.067)) / vec2(0.027, 0.016);
          vec2 alar = (profile - vec2(0.013, 0.021)) / vec2(0.011, 0.008);
          vec2 chin = (profile - vec2(0.0, -0.016)) / vec2(0.023, 0.007);
          vec3 radius = vec3(dot(orbit, orbit), dot(alar, alar), dot(chin, chin));
          faceZones.z = -facing * dot(vec3(0.53, 0.30, 0.48), 1.0 - smoothstep(0.0, 1.0, radius));
        }
      #endif
      // Follow the slanted ear bowl and lobe of the current head.
      // The concha is backed by the skull. Only the projecting rim
      // redistributes the key through the reverse side.
      if (abs(local.x) > 0.073 && abs(local.y - 0.045) < 0.036) {
        float up = (local.y - 0.045) / 0.031;
        float lobe = pow(max(-up, 0.0), 3.0);
        float front = (local.z + 0.014 + 0.006 * up - 0.002 * lobe) / (0.018 * (1.0 + 0.28 * up));
        up += 0.002 * front / 0.031;
        float radius2 = up * up + front * front;
        float extent = smoothstep(0.073, 0.083, abs(local.x)) * (1.0 - smoothstep(0.95, 1.20, radius2));
        // Pack the mutually exclusive masks into a single varying.
        // Negative values represent the recessed bowl.
        float hollow = 1.0 - smoothstep(0.04, 0.25, radius2);
        faceZones.z = extent * (smoothstep(0.18, 0.48, radius2) - hollow);
      }
      vec2 lips = (local.xy - vec2(0.0, -0.0063)) / vec2(0.023, 0.0066);
      faceZones.w = (1.0 - smoothstep(0.55, 1.0, dot(lips, lips))) * smoothstep(0.067, 0.078, local.z);
      faceZones *= headWeight;
    }
  #endif
`;

/** Avoid a texture or a new fragment path on the compact athlete. */
export function applyCompactPortrait(material: MeshStandardMaterial, moisture: { value: number }) {
  const head = trackHead(material);
  material.customProgramCacheKey = () => 'studio.skin.compact.v2';
  material.onBeforeCompile = shader => {
    shader.uniforms.headBind = { value: head };
    shader.uniforms.studioMoisture = moisture;
    shader.vertexShader = 'uniform vec4 headBind; uniform float studioMoisture;\n'
      + shader.vertexShader.replace('#include <color_vertex>', /* glsl */ `
        #include <color_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          vec4 faceZones;
          ${portraitVertex}
          float exertion = smoothstep(0.06, 0.88, studioMoisture);
          vColor.rgb *= 1.0 + vec3(0.048, -0.105, -0.076) * (0.88 * faceZones.y * exertion);
          vColor.rgb *= 1.0 - 0.077 * faceZones.x * studioMoisture * studioMoisture;
        #endif
      `);
  };
}
