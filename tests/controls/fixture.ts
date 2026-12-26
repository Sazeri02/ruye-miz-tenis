import { createModule, readInputTiming } from '../../src/controls';
import type { InputCommand, Snapshot, StudioContext } from '../../src/contracts';
import { HZ } from '../../src/contracts';

const root = document.querySelector<HTMLElement>('#app')!;
const ctx = { root, canvas: root.querySelector('canvas') } as StudioContext;
const params = new URLSearchParams(location.search);
const control = createModule(ctx, {
  touch: params.has('auto') ? 'auto' : params.has('never') ? 'never' : 'always', leftHanded: params.has('left'),
  tuning: { trigger: params.has('press') ? 'press' : 'release' },
});
// Test-only, synchronous snapshots. Reading the UI alone can race the next poll.
export function inspectControls() {
  return { ...control.metrics(), timing: readInputTiming(ctx.canvas), count };
}

const state = { tick: 0, phase: 'rally', server: 0 } as Snapshot;
const command = {} as InputCommand;
let count = 0;
const interval = setInterval(() => {
  state.phase = root.querySelector('select')!.value as Snapshot['phase'];
  control.input!(command, state);
  state.tick++;
  root.querySelector('pre')!.textContent = JSON.stringify(command, null, 2);
  if (command.swing || command.serve) {
    const out = root.querySelector('output')!;
    out.value = ++count + ' strokes';
    out.dataset.last = JSON.stringify(command);
  }
}, 1000 / HZ);
window.addEventListener('pagehide', () => {
  clearInterval(interval);
  control.dispose!();
});
