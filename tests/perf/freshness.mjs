// Samples are taken after the app's rAF work. A repeated tick with no simulation
// progress is not a stale picture. Ages are observed lower bounds, since the
// frame preceding the capture may already have been waiting for presentation.
export function freshness() {
  let previousTick = -1;
  let previousSubmission = -1;
  let previousTime = -Infinity;
  let currentSince = 0;
  let staleUpdates = 0;
  let maxAgeMs = 0;
  let maxBehindTicks = 0;
  let changes = 0;
  let behind = 0;
  return {
    sample(now, tick, submitted) {
      if (!Number.isFinite(now) || now < previousTime || !Number.isSafeInteger(tick) ||
          !Number.isSafeInteger(submitted) || submitted < 0 || tick < previousTick ||
          submitted < previousSubmission || submitted > tick) {
        throw Error('Invalid or discontinuous presentation timeline');
      }
      if (submitted !== previousSubmission || tick === submitted) {
        if (previousSubmission >= 0 && submitted !== previousSubmission) changes++;
        currentSince = now;
      } else {
        if (tick > previousTick) staleUpdates++;
        maxAgeMs = Math.max(maxAgeMs, now - currentSince);
      }
      behind = tick - submitted;
      maxBehindTicks = Math.max(maxBehindTicks, behind);
      previousSubmission = submitted;
      previousTime = now;
      previousTick = tick;
    },
    report() {
      if (previousTick < 0) return null;
      return {
        changes, staleUpdates, maxAgeMs, maxBehindTicks, trailingTicks: behind,
        trailingMs: behind ? previousTime - currentSince : 0,
      };
    },
  };
}
