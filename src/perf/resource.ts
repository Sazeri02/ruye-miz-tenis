import type { BufferAttribute, InterleavedBufferAttribute, InstancedMesh, Material, Scene } from 'three';

/**
 * Off-frame census of mesh attribute backing stores, including hidden objects.
 * Distinct views sharing the same allocation count once. Excludes driver memory,
 * textures, render targets, non-mesh objects, CPU bookkeeping and GPU copies.
 */
export function meshResources(scene: Scene) {
  const buffers = new Set<ArrayBufferLike>();
  const geometryIds = new Set<number>();
  const materials = new Set<Material>();
  let bytes = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let instances = 0;
  let skinned = 0;
  const groups: { name: string; meshes: number; instances: number; triangles: number }[] = [];

  function include(attribute?: BufferAttribute | InterleavedBufferAttribute | null) {
    const buffer = attribute?.array?.buffer;
    if (buffer && !buffers.has(buffer)) {
      buffers.add(buffer);
      bytes += buffer.byteLength;
    }
  }

  for (const root of scene.children) {
    const group = { name: root.name || root.type, meshes: 0, instances: 0, triangles: 0 };
    root.traverse(node => {
      const mesh = node as InstancedMesh;
      if (!mesh.isMesh) return;
      meshes++;
      group.meshes++;
      if (node.type === 'SkinnedMesh') skinned++;
      const geometry = mesh.geometry;
      const copies = mesh.isInstancedMesh ? mesh.count : 1;
      if (mesh.isInstancedMesh) {
        instancedMeshes++;
        instances += copies;
        group.instances += copies;
        include(mesh.instanceMatrix);
        include(mesh.instanceColor);
      }
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        materials.add(m);
      }
      const count = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
      const range = geometry.drawRange;
      const drawn = Math.max(0, Math.min(count - range.start, range.count));
      group.triangles += Math.floor(drawn / 3) * copies;
      if (geometryIds.has(geometry.id)) return;
      geometryIds.add(geometry.id);
      include(geometry.index);
      for (const attribute of Object.values(geometry.attributes)) include(attribute);
      for (const attributes of Object.values(geometry.morphAttributes)) {
        if (attributes) for (const attribute of attributes) include(attribute);
      }
    });
    if (group.meshes) groups.push(group);
  }
  return {
    bytes, buffers: buffers.size, geometries: geometryIds.size, materials: materials.size,
    meshes, skinned, instancedMeshes, instances,
    // Single-pass primitive estimates before visibility and frustum culling.
    largestRoots: groups.sort((a, b) => b.triangles - a.triangles).slice(0, 8),
  };
}
