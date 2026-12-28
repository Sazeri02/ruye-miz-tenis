// After npm run release, run node tests/perf/bridge.mjs. These are separate
// throughput trials with different memory access patterns. For live frame
// timings including input and rendering, run node tests/perf/cpu.mjs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, headers: {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
} } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/chromium' });
  const page = await browser.newPage();
  await page.goto(new URL('tests/perf/control.html', server.resolvedUrls.local[0]).href);
  const report = await page.evaluate(async () => {
    const { default: init } = await import('/wasm/studio.mjs');
    const { decode, loadEngine } = await import('/src/app/engine.ts');
    const { createReplayInput } = await import('/tests/perf/replay.ts');
    const wasm = await init();
    const engine = await loadEngine();
    const seed = 42, ticks = 2400, samples = 15;
    const input = createReplayInput();
    const commands = Array.from({ length: ticks }, (_, i) => ({ ...input(i) }));
    function step(c) {
      return wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve) / 8;
    }

    // Copy the used v1 prefix before the next native call overwrites it.
    // Check independent engines on every tick outside all timing windows.
    const stride = 39 + 7 * 16;
    const packets = new Float64Array(ticks * stride).fill(NaN);
    let rallyTicks = 0, events = 0;
    const replay = i => decode(packets, i * stride * 8);
    wasm._tt_reset(seed);
    engine.reset(seed);
    for (let i = 0; i < ticks; i++) {
      const start = step(commands[i]);
      const count = wasm.HEAPF64[start + 38];
      if (!Number.isInteger(count) || count < 0 || count > 16) throw Error('Invalid event count');
      packets.set(wasm.HEAPF64.subarray(start, start + 39 + count * 7), i * stride);
      const packet = replay(i);
      if (packet.state.tick !== i + 1 || packet.events.length !== count ||
          JSON.stringify(packet) !== JSON.stringify(engine.step(commands[i]))) {
        throw Error('Bridge diverged at tick ' + (i + 1));
      }
      events += packet.events.length;
      if (packet.state.phase === 'rally') rallyTicks++;
    }

    // Keep decoded objects observable across calls without retaining a whole
    // match. Measure whole runs to avoid per-tick timer quantization.
    const held = new Array(16);
    function retain(i, result) {
      held[i % held.length] = result;
      return result.state.tick;
    }
    const trials = [
      {
        name: 'wasmStep', reset: () => wasm._tt_reset(seed),
        run(i) {
          const start = step(commands[i]);
          return wasm.HEAPF64[start + 2];
        },
      },
      { name: 'decodePackets', run: i => retain(i, replay(i)) },
      { name: 'engineStep', reset: () => engine.reset(seed), run: i => retain(i, engine.step(commands[i])) },
    ];
    const timings = Object.fromEntries(trials.map(t => [t.name, []]));
    const passes = 8;
    // Give each path a turn in each position before collecting samples.
    for (let n = -3; n < samples; n++) {
      for (const { name, reset, run } of trials) {
        let elapsed = 0, sum = 0;
        for (let pass = 0; pass < passes; pass++) {
          reset?.();
          const start = performance.now();
          for (let i = 0; i < ticks; i++) sum += run(i);
          elapsed += performance.now() - start;
        }
        if (sum !== passes * ticks * (ticks + 1) / 2 || !(elapsed > 0)) throw Error('Invalid ' + name + ' run');
        if (name !== 'wasmStep') {
          for (let i = ticks - held.length; i < ticks; i++) {
            if (held[i % held.length].state.tick !== i + 1) throw Error('Retained snapshot changed');
          }
        }
        if (n >= 0) timings[name].push(elapsed * 1e6 / (ticks * passes));
      }
      trials.push(trials.shift());
    }
    const medianNsPerTick = {};
    for (const [name, series] of Object.entries(timings)) {
      medianNsPerTick[name] = series.sort((a, b) => a - b)[Math.floor(samples / 2)];
    }
    return { isolated: crossOriginIsolated, seed, ticks, rallyTicks, events, samples, passes, medianNsPerTick };
  });
  console.log({ browser: browser.version(), ...report });
  assert.ok(report.isolated && report.rallyTicks > 0 && report.events > 0);
} finally {
  await browser?.close();
  await server.close();
}
