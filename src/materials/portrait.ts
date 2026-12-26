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
    if (skinIndex.x == headBind.w) {
      vec3 local = position - headBind.xyz;
      vec2 forehead = (local.xy - vec2(0.0, 0.099)) / vec2(0.055, 0.030);
      vec2 nose = (local.xy - vec2(0.0, 0.043)) / vec2(0.020, 0.044);
      float oil = 1.0 - min(dot(forehead, forehead), dot(nose, nose));
      vec2 cheek = (vec2(abs(local.x), local.y) - vec2(0.045, 0.036)) / vec2(0.035, 0.024);
      float flush = 1.0 - dot(cheek, cheek);
      faceZones.xy = smoothstep(vec2(0.0), vec2(1.0), vec2(oil, flush))
                  * smoothstep(0.030, 0.065, local.z);
      vec2 rim = (local.yz - vec2(0.046, -0.015)) / vec2(0.035, 0.023);
      faceZones.z = smoothstep(0.073, 0.083, abs(local.x))
                  * (1.0 - smoothstep(0.7, 1.2, dot(rim, rim)));
      vec2 lips = (local.xy - vec2(0.0, -0.0063)) / vec2(0.023, 0.0066);
      faceZones.w = (1.0 - smoothstep(0.55, 1.0, dot(lips, lips))) * smoothstep(0.067, 0.078, local.z);
    }
  #endif
`;
