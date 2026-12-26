import { expect, it } from 'vitest';
import {
  Bone, Float32BufferAttribute, Group, PerspectiveCamera, PlaneGeometry, Scene, Skeleton,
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
  const detail = head.getObjectByName('vfx.skinSweat')!;
  expect(detail.visible).toBe(false);
  for (let tick = 1; tick <= 8; tick++)
    fx.event!({ kind: 'paddle', position, side: 0, speed: 15, tick }, state);
  state.phase = 'point';
  render(12);
  expect(detail.visible).toBe(true);
  camera.position.z = 5;
  render(18);
  expect(detail.visible).toBe(false);
  camera.position.z = 0.5;
  render(20);
  expect(detail.visible).toBe(true);
  fx.reset();
  expect(detail.visible).toBe(false);
  fx.dispose!();
  expect(head.children).toHaveLength(0);
  expect(skin.parent).toBe(actor);
  skin.skeleton.dispose();
  geometry.dispose();
});
