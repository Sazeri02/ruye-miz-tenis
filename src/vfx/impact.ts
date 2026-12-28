import { MathUtils } from 'three';
import { DT, TABLE, type Snapshot, type StudioEvent } from '../contracts';

const diameter = 2 * TABLE.ballRadius;

/** A bounded history of native contact ticks, including contacts skipped by
 * presentation. Store only scalar shutter controls, never borrowed poses. */
export function createImpactHistory() {
  const contacts = Array.from({ length: 64 }, () => ({ tick: -Infinity, strength: 0, duration: 0 }));
  let cursor = 0;

  function reset() {
    for (const contact of contacts) contact.tick = -Infinity;
    cursor = 0;
  }

  function record(event: StudioEvent, state: Snapshot, preceding?: Snapshot) {
    if (contacts[cursor].tick !== event.tick) {
      cursor = (cursor + 1) % contacts.length;
      contacts[cursor].tick = event.tick;
      contacts[cursor].strength = 0;
    }
    // Only estimate an impulse across a confirmed, adjacent pair. Event
    // speed is incoming at the table and outgoing at the blade.
    if (event.kind !== 'paddle' && event.kind !== 'table' && event.kind !== 'net') return;
    if (!preceding || preceding.phase !== 'rally' || preceding.tick + 1 !== event.tick || state.tick !== event.tick) return;
    const a = preceding.ball.velocity, b = state.ball.velocity;
    const change = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const speed = Math.hypot(b.x, b.y, b.z);
    const contact = contacts[cursor];
    // A velocity change of one diameter per tick receives the full visual
    // response. Reopen over at most two diameters or four simulation ticks.
    contact.strength = MathUtils.smoothstep(change * DT, 0, diameter);
    contact.duration = Math.min(4 * DT, 2 * diameter / Math.max(1, speed));
  }

  function release(tick: number, time: number) {
    // Live packets use the latest contact. A replay can seek either way.
    let index = cursor;
    for (let i = 0; i < contacts.length && contacts[index].tick > tick; ++i) {
      // A fractional replay pose spanning an impulse can mix opposing
      // velocities. Keep that pose sharp, preserving the last real sample.
      if (contacts[index].tick === tick + 1 && time - tick * DT > 1e-8 * DT) return 0;
      index = (index + contacts.length - 1) % contacts.length;
    }
    const contact = contacts[index];
    if (tick === contact.tick) return 0;
    const elapsed = time - contact.tick * DT;
    if (elapsed < 0 || !contact.strength || elapsed >= contact.duration) return 1;
    return 1 - contact.strength * (1 - MathUtils.smoothstep(elapsed, 0, contact.duration));
  }

  return { record, release, reset };
}
