/** DOM events may use either navigation-relative or Unix-epoch milliseconds.
 * Keep physical age on conversion. An unrelated future clock must never move the
 * stroke ordering watermark. Tolerate sub-microsecond epoch subtraction error. */
export function eventTime(stamp: number, clock: Pick<Performance, 'now' | 'timeOrigin'>): number {
  if (!Number.isFinite(stamp) || stamp < 0) return NaN;
  const now = clock.now();
  if (stamp <= now) return stamp;
  const relative = stamp - clock.timeOrigin;
  return clock.timeOrigin > now && relative >= 0 && relative <= now + 0.001 ? relative : NaN;
}
