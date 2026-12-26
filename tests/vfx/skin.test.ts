import { createAthlete } from '../../src/characters';
import { expect, it, vi } from 'vitest';
import {
  Bone, Float32BufferAttribute, InstancedMesh, Matrix4, Vector3, Mesh, MeshPhysicalMaterial, Group, PerspectiveCamera, PlaneGeometry, Scene, Skeleton,
  SkinnedMesh, Uint16BufferAttribute,
} from 'three';
import { fixture } from './fixture';

it('attaches sweat detail to weighted skin after exertion and releases it safely', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(25, 1, 0.01, 20);
  camera.position.z = 0.5;
  const actor = new Group();
  actor.name = 'athlete-0';
  scene.add(actor);
  const head = new Bone();
  head.name = 'head';
  actor.add(head);
  const geometry = new PlaneGeometry(0.06, 0.01, 12, 3).translate(0, 0.105, 0.08);
  const size = geometry.getAttribute('position').count * 4;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(size), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(
    Float32Array.from({ length: size }, (_, i) => i % 4 === 0 ? 1 : 0), 4));
  const skin = new SkinnedMesh(geometry);
  skin.name = 'skin';
  actor.add(skin);
  skin.bind(new Skeleton([head]));
  const { fx, state, render, position } = fixture(scene, camera, { height: 600 } as HTMLCanvasElement);
  fx.resize!(390, 844, 1);
  render(0);
  expect(head.children).toHaveLength(0);
  fx.resize!(1280, 720, 1);
  render(0);
  expect(head.children).toHaveLength(0);
  camera.position.z = 12;
  for (let tick = 1; tick <= 2; tick++) {
    fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick }, state);
    render(tick);
    expect(head.children).toHaveLength(0);
  }
  camera.position.z = 0.5;
  actor.position.x = 3;
  render(2);
  expect(head.children).toHaveLength(0);
  actor.position.x = 0;
  render(2);
  const detail = head.getObjectByName('vfx.skinSweat') as InstancedMesh;
  const sites: Vector3[] = [];
  for (let i = 0; i < detail.count; i++) {
    const matrix = new Matrix4();
    detail.getMatrixAt(i, matrix);
    const point = new Vector3().setFromMatrixPosition(matrix);
    expect(point.z).toBeCloseTo(0.08, 6);
    for (const other of sites) expect(point.distanceTo(other)).toBeGreaterThanOrEqual(0.003);
    sites.push(point);
  }
  expect(new Set(sites.map(p => p.y.toFixed(4))).size).toBeGreaterThan(6);
  expect(detail.visible).toBe(false);
  for (let tick = 3; tick <= 8; tick++)
    fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick }, state);
  state.phase = 'point';
  render(8);
  expect(detail.visible).toBe(false);
  render(12);
  expect(detail.visible).toBe(false);
  render(240);
  expect(detail.visible).toBe(true);
  const opacity = () => Array.isArray(detail.material) ? 0 : detail.material.opacity;
  const full = opacity();
  camera.position.z = 600 * camera.projectionMatrix.elements[5] / (2 * 925);
  render(241);
  expect(opacity()).toBeCloseTo(full * 0.5);
  camera.position.z = 600 * camera.projectionMatrix.elements[5] / (2 * 651);
  render(242);
  expect(opacity()).toBeLessThan(0.00001);
  camera.position.z = 5;
  render(246);
  expect(detail.visible).toBe(false);
  camera.position.z = 0.5;
  render(248);
  expect(detail.visible).toBe(true);
  const compact = geometry.clone().translate(0, 0, -0.002);
  // Reorder faces as a compact mesh generator would, preserving winding.
  const indices = Array.from(compact.index!.array);
  compact.setIndex([...indices.slice(21), ...indices.slice(0, 21)]);
  skin.geometry = compact;
  render(249);
  const replacement = head.getObjectByName('vfx.skinSweat') as InstancedMesh;
  const shifted = new Matrix4();
  for (let i = 0; i < replacement.count; i++) {
    replacement.getMatrixAt(i, shifted);
    expect(shifted.elements[12]).toBeCloseTo(sites[i].x, 7);
    expect(shifted.elements[13]).toBeCloseTo(sites[i].y, 7);
    expect(shifted.elements[14]).toBeCloseTo(0.078, 6);
  }
  expect(head.children).toHaveLength(2);
  const film = head.getObjectByName('vfx.skinFilm') as Mesh;
  expect(film.geometry.index!.count).toBe(geometry.index!.count);
  expect(film.geometry.getAttribute('position').count).toBeLessThanOrEqual(size / 4);
  expect(film.visible).toBe(true);
  head.rotation.y = Math.PI;
  render(250);
  expect(film.visible).toBe(false);
  expect(replacement.visible).toBe(false);
  head.rotation.y = Math.PI / 2;
  render(251);
  expect(film.visible).toBe(true);
  expect(replacement.visible).toBe(true);
  const before = replacement.count;
  fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick: 251 }, state);
  render(251);
  expect(replacement.count).toBe(before);
  fx.resize!(390, 844, 1);
  render(252);
  expect(head.children).toHaveLength(0);
  fx.resize!(1280, 720, 1);
  render(253);
  expect(head.getObjectByName('vfx.skinFilm')?.visible).toBe(true);
  expect(head.getObjectByName('vfx.skinSweat')?.visible).toBe(true);
  fx.reset();
  expect(head.getObjectByName('vfx.skinFilm')).toBeUndefined();
  expect(head.getObjectByName('vfx.skinSweat')).toBeUndefined();
  for (let n = 1; n <= 7; n++)
    fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick: n * 120 }, state);
  render(934);
  const drops = head.getObjectByName('vfx.skinSweat') as InstancedMesh;
  const radius = (id: number) => {
    drops.getMatrixAt(id, shifted);
    return new Vector3().setFromMatrixScale(shifted).x;
  };
  expect(drops.count).toBe(6);
  render(935);
  expect(drops.count).toBe(7);
  expect(radius(6)).toBeLessThan(0.00001);
  render(1100);
  expect(radius(6)).toBeGreaterThan(0.0001);
  const growth = radius(6);
  const version = drops.instanceMatrix.version;
  for (let i = 0; i < 12; i++) render(1100);
  expect(drops.instanceMatrix.version).toBe(version);
  expect(radius(6)).toBe(growth);
  fx.replay(0.1);
  render(934);
  expect(drops.count).toBe(6);
  render(180);
  expect(drops.visible).toBe(false);
  fx.replay();
  render(1100);
  expect(drops.visible).toBe(true);
  expect(radius(6)).toBe(growth);
  fx.resize!(390, 844, 1);
  render(1101);
  const coated = new MeshPhysicalMaterial({ clearcoat: 0.09 });
  skin.material = coated;
  fx.resize!(1280, 720, 1);
  render(1102);
  expect(head.getObjectByName('vfx.skinFilm')).toBeUndefined();
  const glints = head.getObjectByName('vfx.skinSweat') as InstancedMesh;
  expect(glints).toBeDefined();
  camera.position.z = 600 * camera.projectionMatrix.elements[5] / (2 * 700);
  render(1103);
  expect(glints.visible).toBe(false);
  camera.position.z = 600 * camera.projectionMatrix.elements[5] / (2 * 925);
  render(1104);
  expect(glints.visible).toBe(true);
  expect((glints.material as MeshPhysicalMaterial).roughness).toBeGreaterThan(0.26);
  camera.position.z = 0.5;
  render(1105);
  expect((glints.material as MeshPhysicalMaterial).roughness).toBe(0.26);
  // Changing material quality in place must not leave a duplicate film
  // or allocate a second layer for a subpixel clearcoated face.
  camera.position.z = 600 * camera.projectionMatrix.elements[5] / (2 * 530);
  coated.clearcoat = 0;
  render(1106);
  expect(head.getObjectByName('vfx.skinFilm')?.visible).toBe(true);
  coated.clearcoat = 0.09;
  render(1107);
  expect(head.children).toHaveLength(0);
  camera.position.z = 0.5;
  const readIndex = vi.spyOn(compact.index!, 'getX');
  render(1108);
  expect(readIndex).not.toHaveBeenCalled();
  expect(head.getObjectByName('vfx.skinFilm')).toBeUndefined();
  expect(head.getObjectByName('vfx.skinSweat')?.visible).toBe(true);
  // Cooling frees the overlay. Residual effort still counts on the next
  // strike, which by itself would not cross the activation threshold.
  render(33600);
  expect(head.children).toHaveLength(0);
  fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick: 33601 }, state);
  render(33841);
  expect(head.getObjectByName('vfx.skinSweat')?.visible).toBe(true);
  // The mesh may be edited in place while compact mode has no overlays.
  // Rebinding must notice attribute versions as well as geometry identity.
  fx.resize!(390, 844, 1);
  render(33842);
  compact.translate(0, 0, -0.002);
  fx.resize!(1280, 720, 1);
  render(33843);
  expect(readIndex).toHaveBeenCalled();
  readIndex.mockRestore();
  const rebound = head.getObjectByName('vfx.skinSweat') as InstancedMesh;
  rebound.getMatrixAt(0, shifted);
  expect(shifted.elements[14]).toBeCloseTo(0.076, 6);
  coated.dispose();
  compact.dispose();
  fx.dispose!();
  expect(head.children).toHaveLength(0);
  expect(skin.parent).toBe(actor);
  skin.skeleton.dispose();
  geometry.dispose();
});

it('tracks forehead vertices in secondary head slots on the production rig', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1.6, .01, 30);
  camera.position.set(0, 1.665, .55);
  camera.lookAt(0, 1.665, .065);
  const actor = createAthlete(1, 'match');
  scene.add(actor.root);
  const { fx, state, position, render } = fixture(scene, camera, { height: 400 } as HTMLCanvasElement);
  try {
    for (let i = 1; i <= 12; ++i)
      fx.event!({ kind: 'paddle', side: 1, position, speed: 16, tick: i * 240 }, state);
    for (const detail of ['match', 'compact', 'match'] as const) {
      actor.setDetail(detail);
      render(3000);
      const drops = scene.getObjectByName('vfx.skinSweat') as InstancedMesh;
      expect(drops?.visible).toBe(true);
      expect(drops.count).toBe(12);
      expect(drops.parent).toBe(actor.bones.head);
    }
  } finally {
    fx.dispose!();
    actor.dispose();
  }
});
