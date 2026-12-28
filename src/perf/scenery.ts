import { Box3, BoxGeometry, BufferAttribute, CylinderGeometry, Frustum, InstancedMesh,
  Material, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Scene, StaticDrawUsage, VSMShadowMap } from 'three';
import type { StudioContext } from '../contracts';

// Only static, non-banked scenery. The arena owns visibility for its large
// dynamic batches and the lighting department owns the lights themselves.
const ceiling = new Set(['Lighting truss', 'Strip diffusers']);
const perimeter = new Set([
  'camera-platforms', 'concourse-doors', 'section-plates', 'aisle-guides',
  'surrounds', 'glass-block', 'alloy-round', 'lacquer-round', 'led-ribbon', 'display-block',
]);

// A sphere covering the whole overhead grid reaches the court. Test the much
// thinner local box before Three allocates or updates the instance buffers.
function staticBatch(mesh: InstancedMesh, boundsMode: 'grid' | 'individual') {
  const { geometry, instanceMatrix, count, material, parent } = mesh;
  const individual = boundsMode === 'individual';
  const position = geometry.getAttribute('position');
  if (!(geometry instanceof BoxGeometry || geometry instanceof CylinderGeometry) ||
      !(material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial) ||
      !(position instanceof BufferAttribute) || position.itemSize !== 3 ||
      instanceMatrix.usage !== StaticDrawUsage || instanceMatrix.itemSize !== 16 ||
      !count || count !== instanceMatrix.count ||
      // Larger arena batches are compacted by the arena's own LOD system.
      (individual && count >= 128)) return;
  const version = instanceMatrix.version;
  const vertices = position.version;
  const shape = new Box3().setFromBufferAttribute(position);
  const matrix = new Matrix4();
  const box = new Box3();
  const bounds = new Box3();
  // Opposite banks can straddle a narrow shot without any visible members.
  // Store six scalar bounds per piece without retaining hundreds of objects.
  const pieces = individual ? new Float64Array(count * 6) : undefined;
  for (let i = 0; i < count; i++) {
    mesh.getMatrixAt(i, matrix);
    // 0.1 mm margin for float32 transforms at the edge of the shot.
    box.copy(shape).applyMatrix4(matrix).expandByScalar(.0001);
    if (pieces) {
      box.min.toArray(pieces, 6 * i);
      box.max.toArray(pieces, 6 * i + 3);
    } else bounds.union(box);
  }
  function lastVisible(frustum: Frustum) {
    if (!pieces) return frustum.intersectsBox(bounds) ? count : 0;
    for (let i = count - 1; i >= 0; i--) {
      box.min.fromArray(pieces, 6 * i);
      box.max.fromArray(pieces, 6 * i + 3);
      if (frustum.intersectsBox(box)) return i + 1;
    }
    return 0;
  }
  let visible = -1;
  const prefix = (clip: Matrix4, frustum: Frustum) => {
    if (mesh.parent !== parent || mesh.material !== material ||
        material.onBeforeCompile !== Material.prototype.onBeforeCompile ||
        material.onBeforeRender !== Material.prototype.onBeforeRender ||
        (material instanceof MeshStandardMaterial && material.displacementMap) ||
        mesh.onBeforeRender !== InstancedMesh.prototype.onBeforeRender ||
        mesh.onAfterRender !== InstancedMesh.prototype.onAfterRender ||
        !mesh.visible || !mesh.frustumCulled || mesh.castShadow || mesh.children.length ||
        mesh.instanceMatrix !== instanceMatrix || instanceMatrix.version !== version || mesh.count !== count ||
        mesh.geometry !== geometry || geometry.morphAttributes.position || mesh.morphTexture ||
        geometry.attributes.position !== position || position.version !== vertices) return count;
    // Include view offset, lens jitter and parent motion in the cache key.
    if (visible < 0 || !matrix.equals(clip)) {
      matrix.copy(clip);
      visible = lastVisible(frustum.setFromProjectionMatrix(clip));
    }
    // Draw through the last possibly visible piece. Keep original indices,
    // colours and order with no compaction or per-cut uploads. Three must
    // compute the original full sphere before we can shorten the draw.
    return visible > 0 && !mesh.boundingSphere ? count : visible;
  };
  return { mesh, count, prefix, submitted: count };
}

/** Limit visibility edits to the actual camera traversal, after the broadcast
 * cut and matrix updates. Do not alter the light rig, probe or shadow casters.
 */
export function cullScenery({ scene, camera }: StudioContext) {
  if (!scene?.isScene || !Object.isExtensible(scene) || Object.hasOwn(scene, 'onBeforeRender') ||
      Object.hasOwn(scene, 'onAfterRender') || scene.onBeforeRender !== Scene.prototype.onBeforeRender ||
      scene.onAfterRender !== Scene.prototype.onAfterRender) return;
  type Batch = NonNullable<ReturnType<typeof staticBatch>>;
  const checks: Batch[] = [];
  function collect(root: string, names: Set<string>, mode: 'grid' | 'individual') {
    for (const child of scene.getObjectByName(root)?.children ?? []) {
      if (!(child instanceof InstancedMesh) || !names.has(child.name)) continue;
      const check = staticBatch(child, mode);
      if (check) checks.push(check);
    }
  }
  collect('Tournament lighting', ceiling, 'grid');
  collect('Arena', perimeter, 'individual');
  if (!checks.length) return;
  const view = new Matrix4();
  const clip = new Matrix4();
  const frustum = new Frustum();
  const changed: Batch[] = [];
  function restore() {
    for (const { mesh, count, submitted } of changed) {
      if (submitted === 0) mesh.visible = true;
      else if (mesh.count === submitted) mesh.count = count;
    }
    changed.length = 0;
  }
  const select: Scene['onBeforeRender'] = (renderer, target, lens) => {
    restore();
    // Variance shadow maps draw receivers even when they do not cast.
    if (target !== scene || lens !== camera || lens.reversedDepth || scene.overrideMaterial ||
        scene.onBeforeRender !== select || scene.onAfterRender !== restore ||
        (renderer.shadowMap.enabled && renderer.shadowMap.type === VSMShadowMap)) return;
    view.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse);
    for (const batch of checks) {
      clip.multiplyMatrices(view, batch.mesh.matrixWorld);
      const n = batch.prefix(clip, frustum);
      if (n === batch.count) continue;
      if (n === 0) batch.mesh.visible = false;
      else batch.mesh.count = n;
      batch.submitted = n;
      changed.push(batch);
    }
  };
  scene.onBeforeRender = select;
  scene.onAfterRender = restore;
  return () => {
    restore();
    checks.length = 0;
    if (scene.onBeforeRender === select) Reflect.deleteProperty(scene, 'onBeforeRender');
    if (scene.onAfterRender === restore) Reflect.deleteProperty(scene, 'onAfterRender');
  };
}
