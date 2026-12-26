import { test, expect } from 'vitest';
import { attribution } from './attribution.mjs';

const profile = {
  startTime: 1000, endTime: 8400,
  nodes: [
    { id: 1, callFrame: { functionName: 'draw', url: '/src/app/main.ts' }, children: [2] },
    { id: 2, callFrame: { functionName: 'step', url: '/src/cloth/fabric.ts?v=42' }, children: [3] },
    { id: 3, callFrame: { functionName: 'add', url: '/node_modules/three.js' } },
    { id: 4, callFrame: { functionName: '(program)', url: '' } },
  ],
  samples: [1, 2, 3, 4, 2], timeDeltas: [300, 200, 700, 200, 6000],
};

test('charges one nearest studio frame per sample and keeps gaps unattributed', () => {
  const r = attribution(profile, 2, 7.4);
  expect(r.boundaryErrorMs).toBe(0);
  expect(r.dynamic).toEqual({ 'cloth/fabric.ts/step': .45 });
  expect(r.sampledMsPerCallback).toEqual({ app: .15, cloth: .45, '(program)': .1, 'sampling gaps': 3 });
});

test('refuses partial profiles and invalid elapsed times', () => {
  expect(() => attribution({ ...profile, samples: [1] }, 2, 7)).toThrow('Incomplete');
  expect(() => attribution(profile, 0, 7)).toThrow('Incomplete');
  expect(() => attribution(profile, 1, NaN)).toThrow('Incomplete');
});

test('excludes profiler startup even across an interval boundary and never charges the tail', () => {
  const r = attribution(profile, 1, 1, 0.4);
  expect(r.samples).toBe(3);
  expect(r.sampledMsPerCallback).toEqual({ cloth: .8, '(program)': .2 });
  expect(() => attribution(profile, 1, 2, -1)).toThrow('warmup');
});
