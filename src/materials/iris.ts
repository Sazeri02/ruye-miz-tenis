import { Matrix4, SkinnedMesh, Vector3, type MeshStandardMaterial, type Skeleton } from 'three';

// The gaze rig moves iris geometry separately from the lids. Use its two
// bind-pose joints as landmarks. Never edit skeletons or artist geometry.
// z carries the joint index, with -1 for a missing or unsupported rig.
export function trackIrises(material: MeshStandardMaterial) {
  const left = new Vector3(0, 0, -1);
  const right = left.clone();
  const transform = new Matrix4();
  let previous: Skeleton | undefined;
  material.onBeforeRender = (_renderer, _scene, _camera, _geometry, object) => {
    const mesh = object instanceof SkinnedMesh ? object : undefined;
    const skeleton = mesh?.skeleton;
    if (previous === skeleton) return;
    previous = skeleton;
    left.z = right.z = -1;
    if (!mesh || !skeleton) return;
    const toLocal = transform.copy(mesh.bindMatrix).invert();
    for (const [index, bone] of skeleton.bones.entries()) {
      const target = bone.name === 'leftIris' ? left : bone.name === 'rightIris' ? right : undefined;
      const inverse = skeleton.boneInverses[index];
      if (!target || !inverse) continue;
      target.setFromMatrixPosition(inverse.clone().invert()).applyMatrix4(toLocal);
      target.z = index;
    }
  };
  return { left, right };
}
