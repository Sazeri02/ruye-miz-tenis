import { describe, expect, it } from 'vitest';
import { Scene, ShaderLib } from 'three';
import { HZ, type Snapshot, type StudioContext, type StudioEvent } from '../../src/contracts';
import { createModule } from '../../src/materials';
import { createMoistureResponse } from '../../src/materials/moisture';

const contact = (tick: number) => ({ tick, kind: 'paddle' } as StudioEvent);

describe('skin film', () => {
  it('responds only to exchanges, stays bounded and respects a paused or reset clock', () => {
    const activity = createMoistureResponse();
    activity.contact({ kind: 'table', tick: 0 } as StudioEvent);
    expect(activity.sample(0)).toBe(0);
    for (let i = 1; i <= 60; i++) activity.contact(contact(i * HZ));
    const peak = activity.sample(60 * HZ);
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThan(1);
    expect(activity.sample(60 * HZ)).toBe(peak);
    expect(activity.sample(240 * HZ)).toBeCloseTo(peak / Math.E);
    expect(activity.sample(0)).toBe(0);
  });

  it('gives the same result across different frame rates', () => {
    const at = (step: number) => {
      const activity = createMoistureResponse();
      for (let tick = 1; tick <= 6000; tick++) {
        if (tick % 90 === 0) activity.contact(contact(tick));
        if (tick % step === 0) activity.sample(tick);
      }
      return activity.sample(6000);
    };
    expect(at(8)).toBeCloseTo(at(2), 10);
  });

  it.each(['skin', 'hair', 'combed'] as const)('updates %s uniforms through the studio hooks without a program change', kind => {
    const module = createModule({
      scene: new Scene(), renderer: { capabilities: { maxTextureSize: 8192 } },
    } as StudioContext);
    const finish = module.instantiate(kind === 'combed' ? 'hair' : kind, {
      uv: false, vertexColors: true, hairTangents: kind === 'combed',
    });
    const shader = { ...ShaderLib.physical, uniforms: {} as Record<string, { value: number }> };
    finish.onBeforeCompile(shader as Parameters<typeof finish.onBeforeCompile>[0], {} as StudioContext['renderer']);
    const version = finish.version;
    module.event!(contact(4), {} as Snapshot);
    module.frame!({ tick: 4 } as Snapshot, 0, 0);
    expect(shader.uniforms.studioMoisture.value).toBeGreaterThan(0);
    module.setMoisture(10);
    expect(shader.uniforms.studioMoisture.value).toBe(1);
    expect(() => module.setMoisture(NaN)).toThrow(RangeError);
    expect(finish.version).toBe(version);
    finish.dispose();
    module.dispose();
  });
});
