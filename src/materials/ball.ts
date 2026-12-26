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
].map(([x, y, endX, endY]) => {
  const dx = endX - x, dy = endY - y;
  return { x, y, dx, dy, inverse: 1 / (dx * dx + dy * dy) };
});

export function stampDistance(x: number, y: number): number {
  if (Math.abs(x) > 0.26 || Math.abs(y) > 0.26) return 1;
  // Only the closest segment needs a square root. Segment lengths and
  // directions are fixed across every texel, seed and quality tier.
  let nearest = 1;
  for (const stroke of strokes) {
    const px = x - stroke.x, py = y - stroke.y;
    const t = Math.max(0, Math.min(1, (px * stroke.dx + py * stroke.dy) * stroke.inverse));
    const rx = px - t * stroke.dx, ry = py - t * stroke.dy;
    nearest = Math.min(nearest, rx * rx + ry * ry);
  }
  let distance = Math.sqrt(nearest) - 0.011;
  // Two broken arcs and a dot give slow-motion rotation a directional cue.
  const radius = Math.hypot(x, y + 0.066);
  // Intersect each annulus with a half plane so arc tips also retain a
  // continuous distance across texels.
  distance = Math.min(distance, Math.max(Math.abs(radius - 0.236) - 0.014, (0.014 - 0.28 * x - y) / 1.03846));
  distance = Math.min(distance, Math.max(Math.abs(radius - 0.17) - 0.011, (0.051 + 0.2 * x - y) / 1.0198));
  distance = Math.min(distance, Math.hypot(x + 0.171, y - 0.063) - 0.03);
  return distance;
}

// Share the original pen strokes with the map-free match shader. Static
// constants avoid a uniform array and runtime indexing on compact GPUs.
export function compactStampGLSL() {
  const segment = strokes.map(({ x, y, dx, dy, inverse }) => `
    {
      vec2 v = p - vec2(${x}, ${y});
      vec2 delta = vec2(${dx}, ${dy});
      v -= delta * clamp(dot(v, delta) * ${inverse.toFixed(6)}, 0.0, 1.0);
      nearest = min(nearest, dot(v, v));
    }`).join('');
  return /* glsl */ `
    float compactStamp(vec2 p, float width) {
      float nearest = 1.0;
      ${segment}
      float edge = sqrt(nearest) - 0.011;
      float r = length(p + vec2(0.0, 0.066));
      edge = min(edge, max(abs(r - 0.236) - 0.014, (0.014 - 0.28*p.x - p.y) / 1.03846));
      edge = min(edge, max(abs(r - 0.17) - 0.011, (0.051 + 0.2*p.x - p.y) / 1.0198));
      edge = min(edge, length(p + vec2(0.171, -0.063)) - 0.03);
      return clamp(0.5 - edge / width, 0.0, 1.0);
    }
  `;
}
