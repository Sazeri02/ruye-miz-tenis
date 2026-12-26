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
  faceOil = 0.0;
  #ifdef USE_SKINNING
    if (skinIndex.x == headBind.w) {
      vec3 local = position - headBind.xyz;
      vec2 forehead = (local.xy - vec2(0.0, 0.099)) / vec2(0.055, 0.030);
      vec2 nose = (local.xy - vec2(0.0, 0.043)) / vec2(0.020, 0.044);
      float oil = 1.0 - min(dot(forehead, forehead), dot(nose, nose));
      faceOil = smoothstep(0.0, 1.0, oil) * smoothstep(0.030, 0.065, local.z);
    }
  #endif
`;
