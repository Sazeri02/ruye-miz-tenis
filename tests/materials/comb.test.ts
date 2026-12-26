import { BufferGeometry, Float32BufferAttribute, Group, PerspectiveCamera, Scene, ShaderLib, Vector3, type WebGLRenderer } from 'three';
import { it, expect } from 'vitest';
import { combTwist } from '../../src/materials/groom';

it.each([-3, 0, 4])('recovers a %i rad/m groom independent of the tangent sign', rate => {
  const g = new BufferGeometry();
  const p: number[] = [], t: number[] = [];
  for (let i = 0; i < 48; i++) {
    const x = Math.sin(i) * 0.08, z = Math.cos(i) * 0.08;
    const d = new Vector3(rate * z, 1, -rate * x).normalize();
    if (i % 2) d.negate();
    p.push(x, 1.7, z);
    t.push(...d.toArray(), 1);
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  expect(combTwist(g)).toBeCloseTo(-214 / 173);
  g.setAttribute('tangent', new Float32BufferAttribute(t, 4));
  expect(combTwist(g)).toBeCloseTo(rate, 5);
  g.dispose();
});

it('reads opposing comb directions on both meshes of the integrated rig', async () => {
  const { createAthlete } = await import('../../src/characters');
  const { createMaterialLibrary } = await import('../../src/materials');
  const finishes = createMaterialLibrary({ quality: 'high' });
  for (const side of [0, 1] as const) {
    const actor = createAthlete(side, 'match', finishes);
    const mesh = actor.meshes.hair;
    const shader = { ...ShaderLib.physical, uniforms: {} as Record<string, { value: number }> };
    const renderer = {} as WebGLRenderer;
    mesh.material.onBeforeCompile(shader as Parameters<typeof mesh.material.onBeforeCompile>[0], renderer);
    finishes.setMoisture(0.75);
    expect(shader.uniforms.studioMoisture.value).toBe(0.75);
    for (const detail of ['match', 'compact', 'match'] as const) {
      actor.setDetail(detail);
      const rate = combTwist(actor.meshes.hair.geometry);
      mesh.material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), mesh.geometry, mesh, new Group());
      expect(shader.uniforms.combTwist.value).toBeCloseTo(rate, 5);
      expect(rate * (side ? 1 : -1)).toBeGreaterThan(0);
    }
    actor.dispose();
  }
  finishes.dispose();
});
