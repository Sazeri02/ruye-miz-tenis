import { CustomToneMapping, NeutralToneMapping, ShaderChunk, type WebGLRenderer } from 'three';
import type { StillId } from './temporal';

// Scene-linear sRGB in and out. Three applies the display transfer afterwards.
// The fixed gains balance matte gray cards under the venue's mixed banks.
// Never adapt exposure or colour to the current crop during a rally.
const broadcast = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = max(color, vec3(0.)) * (toneMappingExposure * vec3(1.024, .997, .966));

  // Keep the two seating palettes distinct in shadow. Scaling chroma about
  // luminance preserves Y. The weakest channel limits how much can be added.
  float y = dot(c, vec3(.2126, .7152, .0722));
  float low = min(min(c.r, c.g), c.b);
  float saturation = .46 * (low / (y + .002)) * (1. - smoothstep(.025, .10, y));
  c += saturation * (c - vec3(y));

  // Common gain keeps skin hue through the toe. A slope of .52 at black
  // separates shadow detail without adding a pedestal to true black.
  const float pivot = .19 * .19;
  c *= 1. - (.48 * pivot) / (pivot + y * y);

  // The peak rolls off with unit slope at the knee. Scaling all channels
  // together avoids independent clipping on bright coloured fabrics.
  const float knee = .72;
  float peak = max(max(c.r, c.g), c.b);
  if (peak <= knee) return c;
  const float headroom = 1. - knee;
  float shoulder = 1. - headroom * headroom / (peak - knee + headroom);
  float ratio = shoulder / peak;

  // Ball and tape glints converge to white faster than coloured LEDs.
  float neutral = smoothstep(.45, .88, min(min(c.r, c.g), c.b) / peak);
  float wash = .16 * (1. - ratio) + .78 * neutral * smoothstep(knee, 1.34, peak);
  return mix(c * ratio, vec3(shoulder), wash);
}`;

// Three r180 exposes a shared GLSL slot for CustomToneMapping. Compile with
// a distinct program cache key from Neutral, without wrapping venue materials
// or adding an offscreen buffer on the direct path.
const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const original = ShaderChunk.tonemapping_pars_fragment;
const graded = original.replace(slot, broadcast);

/** Scope the slot to the synchronous draw. Leave other host curves and custom slots alone. */
export function withBroadcastGrade(
  renderer: Pick<WebGLRenderer, 'toneMapping'>, submit: (id?: StillId) => void, id?: StillId,
) {
  const previous = ShaderChunk.tonemapping_pars_fragment;
  if (renderer.toneMapping !== NeutralToneMapping || original === graded ||
      (previous !== original && previous !== graded)) {
    submit(id);
    return;
  }
  try {
    ShaderChunk.tonemapping_pars_fragment = graded;
    renderer.toneMapping = CustomToneMapping;
    submit(id);
  } finally {
    renderer.toneMapping = NeutralToneMapping;
    ShaderChunk.tonemapping_pars_fragment = previous;
  }
}
