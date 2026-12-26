import type { InputCommand, Snapshot } from '../contracts';
import type { Intent, Shot } from './input';

type Profile = { spin: number; power: number };
export const profiles: Record<Shot, Profile> = {
  drive: { spin: 0.26, power: 0.85 },
  loop: { spin: 0.82, power: 0.8 },
  push: { spin: -0.72, power: 0.52 },
  block: { spin: -0.04, power: 0.42 },
  smash: { spin: 0.08, power: 1 },
  serve: { spin: 0, power: 0.76 },
};

type Turn = Pick<Snapshot, 'server' | 'phase'>;
const rally = (shot: Shot) => shot !== 'serve';
const service = (shot: Shot) => shot === 'serve';
const stopped = () => false;
export function allowedShots(state: Turn): (shot: Shot) => boolean {
  if (state.phase === 'rally') return rally;
  return state.phase === 'ready' && state.server === 0 ? service : stopped;
}

export function commandFor(intent: Intent, state: Turn): InputCommand {
  const { move } = intent;
  const allowed = allowedShots(state);
  const strike = intent.strike && allowed(intent.strike.shot) ? intent.strike : null;
  const shot = strike?.shot ?? (intent.preparing && allowed(intent.preparing) ? intent.preparing : null);
  const profile = shot && profiles[shot];
  const target = strike ?? intent;
  const spin = (profile?.spin ?? 0) + target.trim * (shot === 'serve' ? 1 : 0.4);
  return {
    moveX: move.x, moveZ: move.y ? -move.y : 0,
    aimX: target.aim.x, aimZ: target.aim.y ? -target.aim.y : 0,
    power: (profile?.power ?? 0) * (strike?.power ?? intent.charge),
    spin: Math.max(-1, Math.min(1, spin)),
    swing: !!strike && shot !== 'serve',
    serve: !!strike && shot === 'serve',
  };
}
