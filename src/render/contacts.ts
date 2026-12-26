import { offsets } from './temporal';

// Each radius is sampled along four perpendicular directions. Spread the
// locked camera's samples across one quadrant and one radial stratum.
// Visit near and far offsets in pairs so the first pair is already centred.
export const stillSectors = offsets.map((_, index) => {
  const phase = [3, 4, 1, 6, 7, 0, 5, 2][index]!;
  const angle = Math.PI * ((phase * 5) % 8) / 16;
  return [Math.cos(angle), Math.sin(angle), .04 + (phase + .5) * .86 / 24, .86 / 3];
});
export const liveSector = [1, 0, .13, .29];

// Metric screen-space contact occlusion for a perspective camera.
// Positions lifted from single-sample resolved depth remain in view metres.
export const contactPass = /* glsl */ `
  #ifdef USE_CONTACT_DEPTH
  uniform highp sampler2D surfaceDepth;
  uniform mat4 inverseLens;
  uniform float occlusion;
  uniform vec4 sector;
  uniform float focalLengthPx;

  vec3 pointAt(ivec2 coord, ivec2 size) {
    ivec2 xy = clamp(coord, ivec2(0), size - 1);
    vec2 uv = (vec2(xy) + .5) / vec2(size);
    float z = texelFetch(surfaceDepth, xy, 0).r;
    vec4 p = inverseLens * vec4(uv * 2. - 1., z * 2. - 1., 1.);
    return p.xyz / p.w;
  }

  // Preserve real creases. Avoid estimating a slope across a depth edge.
  vec3 tangentAt(ivec2 q, ivec2 stepXY, ivec2 size, vec3 p) {
    vec3 a = pointAt(q + stepXY, size) - p;
    vec3 b = p - pointAt(q - stepXY, size);
    return abs(a.z) < abs(b.z) ? a : b;
  }

  float visibility() {
    if (occlusion <= 0.) return 1.;
    ivec2 size = textureSize(surfaceDepth, 0);
    ivec2 q = ivec2(gl_FragCoord.xy);
    vec3 p = pointAt(q, size);
    float radius = .16;
    float screenRadius = min(28., radius * focalLengthPx / max(.01, -p.z));
    if (screenRadius < 1.5) return 1.;
    vec3 normal = cross(tangentAt(q, ivec2(1,0), size, p), tangentAt(q, ivec2(0,1), size, p));
    float len = length(normal);
    if (len < 1e-10) return 1.;
    normal /= len;
    float sum = 0.;
    vec2 ray = sector.xy;
    for (int i = 0; i < 12; ++i) {
      float radiusPx = max(1., screenRadius * (sector.z + float(i % 3) * sector.w));
      ivec2 offset = ivec2(round(ray * radiusPx));
      vec3 v = pointAt(q + offset, size) - p;
      float dist = max(length(v), .00001);
      float angle = max(0., dot(normal, v) / dist - .075 - .001 / dist);
      sum += angle * (1. - smoothstep(.1, 1., dist / radius));
      ray = mat2(.8660254, .5, -.5, .8660254) * ray;
    }
    return 1. - occlusion * min(.65, sum * (2. / 12.));
  }
  #else
  float visibility() { return 1.; }
  #endif
`;
