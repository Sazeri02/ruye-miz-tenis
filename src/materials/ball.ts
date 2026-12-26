// A small unbranded size stamp. Coordinates are in ball radii, with local +Z
// facing the observer. Each segment is an original straight pen stroke.
const strokes = [
  [-0.087, -0.05, -0.087, -0.171], [-0.087, -0.05, -0.16, -0.13],
  [-0.16, -0.13, -0.068, -0.13],
  [-0.014, -0.05, 0.012, -0.05], [0.012, -0.05, 0.032, -0.07],
  [0.032, -0.07, 0.032, -0.151], [0.032, -0.151, 0.012, -0.171],
  [0.012, -0.171, -0.014, -0.171], [-0.014, -0.171, -0.034, -0.151],
  [-0.034, -0.151, -0.034, -0.07], [-0.034, -0.07, -0.014, -0.05],
  [0.07, -0.11, 0.15, -0.11], [0.11, -0.07, 0.11, -0.15],
] as const;

export function stampDistance(x: number, y: number): number {
  if (Math.abs(x) > 0.26 || Math.abs(y) > 0.26) return 1;
  let distance = 1;
  for (const [ax, ay, bx, by] of strokes) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    distance = Math.min(distance, Math.hypot(x - ax - t * dx, y - ay - t * dy) - 0.011);
  }
  // Two broken arcs and a dot give slow-motion rotation a directional cue.
  const radius = Math.hypot(x, y + 0.066);
  // Intersect each annulus with a half plane so arc tips also retain a
  // continuous distance across texels.
  distance = Math.min(distance, Math.max(Math.abs(radius - 0.236) - 0.014, (0.014 - 0.28 * x - y) / 1.03846));
  distance = Math.min(distance, Math.max(Math.abs(radius - 0.17) - 0.011, (0.051 + 0.2 * x - y) / 1.0198));
  distance = Math.min(distance, Math.hypot(x + 0.171, y - 0.063) - 0.03);
  return distance;
}
