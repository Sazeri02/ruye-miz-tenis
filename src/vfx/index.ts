import { athleteDetail } from './skin';
import type { Scene } from 'three';
import { DT, type Snapshot, type StudioContext, type StudioModule } from '../contracts';
import { createEffects, type EffectsFrame, type Emission } from './layer';

export { createEffects, type EffectsFrame, type Emission } from './layer';

export interface VisualEffects extends StudioModule {
  /** Arena can sample this once per frame. Zero is the resting crowd. */
  readonly crowd: number;
  emit(event: Emission, tick: number): void;
  /** Optional interpolated source time in seconds. Pass undefined after the replay. */
  replay(rate?: number, dipProgress?: number, sourceTime?: number): void;
  reset(): void;
}

const scenes = new WeakMap<Scene, VisualEffects>();

export function effectsFor(scene: Scene) {
  return scenes.get(scene);
}

export function createModule(ctx: StudioContext): VisualEffects {
  const effects = createEffects();
  const athletes = [athleteDetail(ctx.scene, 0), athleteDetail(ctx.scene, 1)];
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const frame: EffectsFrame = { time: 0 };
  // Remember individual simulation ticks, not rendered frames. A single
  // live update can dispatch several contacts before a review starts.
  const contactTicks = new Float64Array(64).fill(-Infinity);
  let contactCursor = 0;
  let lastContact = -Infinity;
  let preceding: Snapshot | undefined;
  let sourceTime: number | undefined;
  let lastTick = -Infinity;
  let disposed = false;
  ctx.scene.add(effects.root);

  function clearContacts() {
    contactTicks.fill(-Infinity);
    contactCursor = 0;
    lastContact = -Infinity;
  }

  function reset() {
    clearContacts();
    lastTick = -Infinity;
    preceding = frame.preceding = undefined;
    sourceTime = frame.playbackRate = frame.dip = undefined;
    effects.reset();
    for (const athlete of athletes) athlete.reset();
  }

  function observe(tick: number) {
    if (tick < lastTick) {
      // Replay controls describe the incoming shot. Only the previous
      // timeline's simulation-derived effects should disappear on a seek.
      clearContacts();
      effects.reset();
      for (const athlete of athletes) athlete.reset();
    }
    lastTick = tick;
  }

  const module: VisualEffects = {
    get crowd() { return effects.crowd; },
    emit(event, tick) { effects.emit(event, tick * DT); },
    replay(rate, dipProgress, seconds) {
      sourceTime = seconds;
      frame.playbackRate = rate;
      frame.dip = dipProgress;
    },
    reset,
    // The host passes the pre-step snapshot before every native advance,
    // including the last one of a multi-tick catch-up. Observe only.
    input(_command, state) { preceding = state; },
    event(event) {
      observe(event.tick);
      switch (event.kind) {
        case 'point': case 'game': case 'match':
          effects.point(event.tick * DT, event.kind === 'point' ? 0.65 : 1);
          break;
        default:
          if (lastContact !== event.tick) {
            contactTicks[contactCursor] = event.tick;
            contactCursor = (contactCursor + 1) % contactTicks.length;
            lastContact = event.tick;
          }
          if (event.kind === 'paddle') athletes[event.side].strike(event.tick * DT, event.speed);
      }
    },
    frame(state) {
      if (disposed) return;
      // Explicit replay samples borrow the live scene. A backwards source
      // tick here is a camera edit, not a restart of the match.
      const reviewing = frame.playbackRate !== undefined;
      if (!reviewing) observe(state.tick);
      const tickTime = state.tick * DT;
      // Broadcast interpolates between this pose and the next native tick.
      // Ignore a stale clock or a source timestamp from a different pose.
      frame.time = reviewing && sourceTime !== undefined && sourceTime >= tickTime && sourceTime < tickTime + DT
        ? sourceTime : tickTime;
      frame.players = state.players;
      frame.preceding = !reviewing && preceding && preceding.tick + 1 === state.tick
        && preceding.phase === 'rally' ? preceding.players : undefined;
      frame.camera = ctx.camera;
      frame.height = ctx.canvas?.height;
      frame.reducedMotion = motion?.matches;
      // The shutter must not project the post-contact vector into a paddle or table.
      frame.ball = state.phase === 'rally' && (reviewing ? !contactTicks.includes(state.tick) : state.tick > lastContact) ? state.ball : undefined;
      effects.update(frame);
      for (const athlete of athletes) athlete.update(frame);
    },
    resize(width, height) {
      frame.displayHeight = height;
      frame.lowPower = Math.min(width, height) < 480;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (scenes.get(ctx.scene) === module) scenes.delete(ctx.scene);
      for (const athlete of athletes) athlete.dispose();
      effects.dispose();
    },
  };
  scenes.set(ctx.scene, module);
  return module;
}
export { selectReviewFrame } from './review';
