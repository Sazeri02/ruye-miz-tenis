import { expect, test } from 'vitest';
import type { Snapshot } from '../../src/contracts';
import { measureReplay } from './replay';

function stub(diverge: boolean) {
  let tick = 0;
  let run = 0;
  return {
    reset() { run++; tick = 0; return { tick } as Snapshot; },
    step() {
      tick++;
      const server = Number(diverge && run === 2 && tick === 17);
      return { state: { tick, server } as Snapshot, events: [] };
    },
  };
}

test('compares intermediate snapshots even when the final states would match', () => {
  expect(() => measureReplay(stub(true))).toThrow(/tick 17/);
});

test('measures 600 four-tick batches without mixing equality work into timings', () => {
  const r = measureReplay(stub(false));
  expect(r.ticks).toBe(2400);
  expect(r.batch).toBe(4);
  expect(r.simulationMs?.count).toBe(600);
});
