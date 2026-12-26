import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { batchStaticProps } from '../../src/perf';

test('cullable groups preserve transforms and only dispose owned instance buffers', () => {
  const g = new BoxGeometry();
  const m = new MeshStandardMaterial();
  const sharedDisposal = vi.fn();
  g.addEventListener('dispose', sharedDisposal);
  m.addEventListener('dispose', sharedDisposal);
  const matrices = [-1, 0, 1, 4].map(x => new Matrix4().makeTranslation(x, 0, 0));
  const batch = batchStaticProps(g, m, matrices);
  const scene = new Scene();
  scene.add(batch.group);
  const disposed = vi.fn();
  const positions: number[] = [];
  for (const child of batch.group.children) {
    const mesh = child as InstancedMesh;
    mesh.addEventListener('dispose', disposed);
    for (let i = 0; i < mesh.count; i++) {
      const matrix = new Matrix4();
      mesh.getMatrixAt(i, matrix);
      const p = new Vector3().setFromMatrixPosition(matrix);
      positions.push(p.x);
      expect(mesh.boundingSphere?.containsPoint(p)).toBe(true);
    }
  }
  expect(positions).toEqual([-1, 0, 1, 4]);
  expect(batch.group.children).toHaveLength(3);
  batch.dispose();
  batch.dispose();
  expect(scene.children).toHaveLength(0);
  expect(disposed).toHaveBeenCalledTimes(3);
  expect(sharedDisposal).not.toHaveBeenCalled();
});

test('rejects mirrored geometry and transparent sorting changes', () => {
  const g = new BoxGeometry();
  const m = new MeshStandardMaterial();
  expect(() => batchStaticProps(g, m, [new Matrix4().makeScale(-1, 1, 1)])).toThrow();
  m.transparent = true;
  expect(() => batchStaticProps(g, m, [new Matrix4()])).toThrow();
});
