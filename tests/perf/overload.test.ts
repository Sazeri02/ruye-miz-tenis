import { expect, test } from 'vitest';
import { Group, Mesh, Scene, SpotLight } from 'three';
import { QualityController } from '../../src/perf';
import { contactFallback } from '../../src/perf/overload';
import type { StudioContext } from '../../src/contracts';

function system(search = '') {
  const scene = new Scene();
  const rig = new Group();
  const light = new SpotLight();
  light.name = 'Court key';
  light.castShadow = true;
  const contacts = new Mesh();
  contacts.name = 'Contact shadows';
  rig.add(light, contacts);
  scene.add(rig);
  const map = { enabled: true, autoUpdate: true };
  const policy = contactFallback({ scene, renderer: { shadowMap: map },
    canvas: { ownerDocument: { defaultView: { location: { search } } } },
  } as unknown as StudioContext);
  return { map, policy, contacts, scene };
}

test('only selects contact shadows after a second severe run, then restores after recovery', () => {
  const q = new QualityController('high', 60);
  for (let i = 0; i < 15; i++) q.observe(100);
  expect(q.tier).toBe('economy');
  expect(q.preferContacts).toBe(false);
  q.observe(100);
  expect(q.preferContacts).toBe(true);
  for (let i = 0; i < 540; i++) q.observe(1000 / 60);
  expect(q.tier).toBe('balanced');
  expect(q.preferContacts).toBe(false);
});

test('requires a compatible rig, honors explicit tiers and releases the renderer', () => {
  for (const mode of ['low', 'medium', 'high']) {
    const { map, policy } = system('?render=' + mode);
    policy.frame(true, 'ready');
    expect(map.enabled).toBe(true);
  }
  const { map, policy, contacts } = system();
  contacts.visible = false;
  policy.frame(true, 'ready');
  expect(map.enabled).toBe(true);
  policy.restore();
  contacts.visible = true;
  policy.frame(true, 'ready');
  expect(map.enabled).toBe(false);
  policy.frame(false, 'ready');
  expect(map.enabled).toBe(true);
  map.enabled = false;
  policy.frame(true, 'ready');
  policy.restore();
  expect(map.enabled).toBe(false);
});


test('never switch shadows during a rally or drop a second casting light', () => {
  const { map, policy, scene } = system();
  policy.frame(true, 'rally');
  expect(map.enabled).toBe(true);
  policy.frame(true, 'point');
  expect(map.enabled).toBe(false);
  policy.frame(false, 'rally');
  expect(map.enabled).toBe(false);
  policy.frame(false, 'ready');
  expect(map.enabled).toBe(true);
  const other = new SpotLight();
  other.castShadow = true;
  scene.add(other);
  policy.frame(true, 'point');
  expect(map.enabled).toBe(true);
});

test('retains overload across resize without taking ownership of native contact-only settings', () => {
  const { map, policy, scene } = system();
  policy.frame(true, 'ready');
  scene.getObjectByName('Court key')!.castShadow = false;
  policy.resize();
  // Unchanged lighting tier does not touch the shadow switch on resize.
  policy.frame(true, 'rally');
  expect(map.enabled).toBe(false);
  policy.frame(true, 'point');
  expect(map.enabled).toBe(false);
  policy.resize();
  // Independent lighting owner selected a narrow contact-only viewport.
  map.enabled = false;
  policy.frame(true, 'ready');
  policy.frame(false, 'ready');
  expect(map.enabled).toBe(false);
});
