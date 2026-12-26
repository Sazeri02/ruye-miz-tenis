import { Group, InstancedMesh, type Material, type BufferGeometry, type Matrix4 } from 'three';

/**
 * Batch repeated static props in local XZ cells for frustum culling.
 * Input matrices are relative to the returned group. Geometry/material remain
 * caller-owned. Use separate groups for different shadow, layer or render states.
 */
export function batchStaticProps(geometry: BufferGeometry, material: Material,
  transforms: readonly Matrix4[], cellSize = 4) {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('Invalid cell size');
  if (material.transparent) throw new Error('Transparent props require explicit sorting');
  const cells = new Map<string, Matrix4[]>();
  for (const m of transforms) {
    const e = m.elements;
    if (!e.every(Number.isFinite) || m.determinant() <= 0 ||
        e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1) {
      throw new RangeError('Expected non-mirrored affine transform');
    }
    const key = Math.floor(e[12]! / cellSize) + ',' + Math.floor(e[14]! / cellSize);
    let list = cells.get(key);
    if (!list) {
      list = [];
      cells.set(key, list);
    }
    list.push(m);
  }
  const group = new Group();
  const batches: InstancedMesh[] = [];
  for (const list of cells.values()) {
    const mesh = new InstancedMesh(geometry, material, list.length);
    for (let i = 0; i < list.length; i++) mesh.setMatrixAt(i, list[i]!);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    batches.push(mesh);
  }
  return {
    group,
    dispose() {
      group.removeFromParent();
      for (const mesh of batches) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      batches.length = 0;
    },
  };
}
