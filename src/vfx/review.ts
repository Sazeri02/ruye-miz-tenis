import type { createModule as createDirector, Playback, ReplayClip } from '../broadcast';
import type { Snapshot } from '../contracts';
import type { VisualEffects } from './index';

type Director = Pick<ReturnType<typeof createDirector>, 'selectFrame'>;

/** Match the director's local source speed, even when scrubbing across a cut.
 * Only sample the edit list. Pose selection stays with the director. */
function shutterRate({ clip, elapsed }: Playback, here: ReturnType<ReplayClip['at']>) {
  for (const dt of [0.0001, -0.0001]) {
    const t = elapsed + dt;
    if (t < 0 || t > clip.duration) continue;
    const near = clip.at(t);
    if (near.shot === here.shot) {
      return Math.min(1, Math.max(0, (near.sourceTime - here.sourceTime) / dt));
    }
  }
  return 0;
}

/** Call once before camera and scene updates. Keep scores on live.
 * An expired clip or a resumed native clock restores the live shutter. */
export function selectReviewFrame(
  director: Director, fx: Pick<VisualEffects, 'replay'>, live: Snapshot,
  playback?: Playback, paused = false, dipProgress?: number,
) {
  const pose = director.selectFrame(live, playback);
  if (!playback || pose === live) fx.replay();
  else {
    const edit = playback.clip.at(playback.elapsed);
    fx.replay(paused ? 0 : shutterRate(playback, edit), dipProgress, edit.sourceTime);
  }
  return pose;
}
