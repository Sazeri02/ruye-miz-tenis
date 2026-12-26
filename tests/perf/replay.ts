import { HZ, type InputCommand, type Snapshot, type StudioEvent } from '../../src/contracts';
import { FrameProfiler } from '../../src/perf';

interface Engine {
  reset(seed: number): Snapshot;
  step(command: InputCommand): { state: Snapshot; events: StudioEvent[] };
}

/** Requires a separate engine instance. Never reset the player's match. */
export function measureReplay(engine: Engine, seed = 42) {
  const command: InputCommand = {
    moveX: 0, moveZ: 0, aimX: 0, aimZ: -1, power: 0.6, spin: 0, swing: false, serve: false,
  };
  function advance(i: number) {
    command.moveX = (i % 240) / 120 - 1;
    command.spin = i % 60 < 30 ? -0.5 : 0.5;
    command.swing = i % 60 === 30;
    command.serve = i % 240 === 0;
    const result = engine.step(command);
    if (result.state.tick !== i + 1) throw Error('Non-consecutive tick at ' + i);
    return result;
  }
  const ticks = HZ * 10;
  const batch = HZ / 60;
  const profiler = new FrameProfiler('desktop', ticks / batch);

  // Equality pass outside timed spans includes events, discontinuities and every snapshot.
  const expected: string[] = [];
  let events = 0;
  for (let run = 0; run < 2; run++) {
    if (engine.reset(seed).tick !== 0) throw Error('Reset failed');
    for (let i = 0; i < ticks; i++) {
      const result = advance(i);
      const actual = JSON.stringify(result);
      if (!run) {
        expected.push(actual);
        events += result.events.length;
      } else if (actual !== expected[i]) throw Error('Replay diverged at tick ' + (i + 1));
    }
  }
  engine.reset(seed);
  const started = performance.now();
  for (let i = 0; i < ticks; i += batch) {
    const before = performance.now();
    for (let j = 0; j < batch; j++) advance(i + j);
    profiler.recordSimulation(performance.now() - before);
  }
  const elapsedMs = performance.now() - started;
  const { simulationMs, meetsP95 } = profiler.report();
  return { seed, ticks, events, batch, elapsedMs, simulationMs, meetsBudget: meetsP95.simulation };
}
