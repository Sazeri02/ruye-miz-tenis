import { HZ, type StudioEvent } from '../contracts';

/** Visual response to court activity. Reads authoritative ticks and events only.
 * Both athletes share rally exposure. This is not a stamina or scoring model. */
export function createMoistureResponse() {
  let tick = 0;
  let amount = 0;

  function sample(next: number) {
    if (next < tick) amount = 0; // restart or a replay seek
    else if (next > tick && amount > 0) amount *= Math.exp((tick - next) / (180 * HZ));
    tick = next;
    return amount;
  }

  function contact(event: StudioEvent) {
    if (event.kind !== 'paddle') return;
    sample(event.tick);
    // Avoid a visible jump after any single shot. Long exchanges accumulate
    // more of the reflective film, and long breaks allow it to fade.
    amount += (1 - amount) * 0.018;
  }

  return { contact, sample };
}
