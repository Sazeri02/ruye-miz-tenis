import { HZ, type InputCommand, type Snapshot, type StudioEvent } from '../../src/contracts';
import { FrameProfiler } from '../../src/perf';

interface Engine {
  reset(seed: number): Snapshot;
  step(command: InputCommand): { state: Snapshot; events: StudioEvent[] };
}

/** The returned sampler reuses its command. Copy it to retain a trace. */
export function createReplayInput() {
  const command: InputCommand = {
    moveX: 0, moveZ: 0, aimX: 0, aimZ: -1, power: 0.6, spin: 0, swing: false, serve: false,
  };
  return (i: number) => {
    command.moveX = (i % 240) / 120 - 1;
    command.spin = i % 60 < 30 ? -0.5 : 0.5;
    command.swing = i % 60 === 30;
    command.serve = i % 240 === 0;
    return command;
  };
}

/** Requires a separate engine instance. Never reset the player's match. */
export function measureReplay(engine: Engine, seed = 42) {
  const input = createReplayInput();
  function advance(i: number) {
    const result = engine.step(input(i));
    if (result.state.tick !== i + 1) throw Error('Non-consecutive tick at ' + i);
    return result;
  }
  const ticks = HZ * 10;
  const batch = HZ / 60;
  const profiler = new FrameProfiler('desktop', ticks / batch);

  // Equality pass outside timed spans includes events, discontinuities and every snapshot.
  const expected: string[] = [];
  let events = 0;
  let rallyTicks = 0;
  const kinds: Partial<Record<StudioEvent['kind'], number>> = {};
  for (let run = 0; run < 2; run++) {
    if (engine.reset(seed).tick !== 0) throw Error('Reset failed');
    for (let i = 0; i < ticks; i++) {
      const result = advance(i);
      const actual = JSON.stringify(result);
      if (!run) {
        expected.push(actual);
        events += result.events.length;
        if (result.state.phase === 'rally') rallyTicks++;
        for (const event of result.events) kinds[event.kind] = (kinds[event.kind] ?? 0) + 1;
      } else if (actual !== expected[i]) throw Error('Replay diverged at tick ' + (i + 1));
    }
  }
  engine.reset(seed);
  let unresolved = 0;
  const started = performance.now();
  for (let i = 0; i < ticks; i += batch) {
    const before = performance.now();
    for (let j = 0; j < batch; j++) advance(i + j);
    const duration = performance.now() - before;
    if (duration === 0) unresolved++;
    profiler.recordSimulation(duration);
  }
  const elapsedMs = performance.now() - started;
  const { simulationMs, meetsP95 } = profiler.report();
  // A timer quantum may be longer than an entire batch. Time whole replays as
  // a second metric. Divide after measurement, never substitute this for p95.
  const passes = 24;
  let totalMs = 0;
  for (let pass = 0; pass < passes; pass++) {
    engine.reset(seed);
    const before = performance.now();
    for (let i = 0; i < ticks; i++) advance(i);
    totalMs += performance.now() - before;
  }
  const meanUsPerTick = totalMs > 0 ? totalMs * 1000 / (passes * ticks) : null;
  const coveredRally = rallyTicks > 0 && !!kinds.serve && !!kinds.paddle && !!kinds.table;
  const measured = simulationMs && simulationMs.p95 > 0;
  return {
    seed, ticks, events, kinds, rallyTicks, coveredRally, batch, elapsedMs, simulationMs, unresolved,
    meetsBudget: measured ? meetsP95.simulation : null,
    throughput: { ticks: passes * ticks, totalMs, meanUsPerTick },
  };
}
