// Original one-shot models. Render off the hot path at 24 kHz and let Web Audio
// resample at playback. Frequencies and envelopes are sound-design parameters.
export const BANK_RATE = 24_000;
export type Cue = 'racket' | 'table' | 'net' | 'shoe' | 'applause' | 'ui';
const TAU = 2 * Math.PI;

export function noise(seed: number): () => number {
  let state = seed | 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2147483648 - 1;
  };
}

// An exponentially damped mode excited by a short compression impulse.
function mode(out: Float32Array, frequency: number, decay: number, level: number, offset = 0) {
  const step = TAU * frequency / BANK_RATE;
  const pole = Math.exp(-1 / (decay * BANK_RATE));
  const start = Math.round(offset * BANK_RATE);
  for (let i = start; i < out.length && level > 0.00002; i++) {
    out[i] = out[i]! + level * Math.sin(step * (i - start));
    level *= pole;
  }
}

function burst(out: Float32Array, random: () => number, seconds: number,
               decay: number, level: number, color: number) {
  let low = 0;
  const start = Math.round(seconds * BANK_RATE);
  const pole = Math.exp(-1 / (decay * BANK_RATE));
  for (let i = start; i < out.length && level > 0.00002; i++) {
    const white = random();
    low += color * (white - low);
    out[i] = out[i]! + level * (white - low);
    level *= pole;
  }
}

function impact(out: Float32Array, random: () => number, racket: boolean, hard: boolean) {
  const tune = 1 + random() * 0.055;
  // Blade flex and hollow board modes are deliberately inharmonic. The common
  // higher shell mode and transient become more prominent on fast contacts.
  if (racket) {
    mode(out, 744 * tune, 0.011, 0.42);
    mode(out, 1258 * tune, 0.008, 0.54);
    mode(out, 1867 * tune, 0.004, hard ? 0.32 : 0.15);
  } else {
    mode(out, 237 * tune, 0.019, 0.28);
    mode(out, 495 * tune, 0.014, 0.48);
    mode(out, 932 * tune, 0.009, 0.36);
    mode(out, 1521 * tune, 0.006, 0.14);
  }
  mode(out, 3160 * (1 + random() * 0.024), 0.0042, hard ? 0.45 : 0.17);
  mode(out, 4926, 0.002, hard ? 0.19 : 0.05);
  burst(out, random, 0, hard ? 0.0028 : 0.0017, hard ? 0.54 : 0.27, 0.35);
}

function slide(out: Float32Array, random: () => number) {
  // Rubber alternates sticking and slipping with a downward pitch bend.
  mode(out, 119, 0.022, 0.38);
  burst(out, random, 0, 0.032, 0.33, 0.17);
  const center = 1430 + random() * 320;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / BANK_RATE;
    const press = Math.max(0, 1 - Math.abs(t - 0.085) / 0.075);
    phase += TAU * (center - t * 2410 + Math.sin(95 * t) * 101 + random() * 79) / BANK_RATE;
    const grip = press * (0.55 + 0.38 * Math.sin(192 * t));
    out[i] = out[i]! + grip * (0.26 * Math.sin(phase) + 0.09 * Math.sin(phase * 2.06));
  }
}

// Diffuse, speech-free spectator wash. Use independent seeds for each ear.
// Crossfade the loop end into the preceding noise history at the start.
export function audience(seed: number, seconds: number, loop: boolean) {
  const overlap = loop ? BANK_RATE / 8 : 0;
  const count = Math.round(seconds * BANK_RATE);
  const data = new Float32Array(count + overlap);
  const random = noise(seed);
  let low = 0;
  let mid = 0;
  let air = 0;
  let swell = 0;
  for (let i = 0; i < data.length; i++) {
    const white = random();
    low += 0.044 * (white - low);
    mid += 0.24 * (white - mid);
    air += 0.55 * (white - air);
    swell += 0.00015 * (random() - swell);
    data[i] = (mid - low + 0.12 * (air - mid)) * (0.72 + swell * 19);
  }
  for (let i = 0; i < overlap; i++) {
    const weight = i / overlap;
    data[count + i] = data[count + i]! * (1 - weight) + data[i]! * weight;
  }
  return data.subarray(overlap);
}

export function synthesize(cue: Cue, seed: number, hard = false): Float32Array {
  const random = noise(seed);
  const duration = { racket: 0.11, table: 0.16, net: 0.15, shoe: 0.2, applause: 2.35, ui: 0.05 };
  const out = new Float32Array(Math.round(duration[cue] * BANK_RATE));
  switch (cue) {
    case 'table':
    case 'racket':
      impact(out, random, cue === 'racket', hard);
      break;
    case 'net':
      mode(out, 178 + random() * 18, 0.024, 0.29);
      mode(out, 566, 0.008, 0.22);
      for (let i = 0; i < 6; i++) {
        burst(out, random, i * (0.006 + random() * 0.002), 0.003, 0.52 / (1 + i), 0.16);
      }
      break;
    case 'shoe':
      slide(out, random);
      break;
    case 'ui':
      mode(out, 820, 0.005, 0.49);
      mode(out, 2180, 0.003, 0.18);
      burst(out, random, 0, 0.002, 0.12, 0.38);
      break;
    case 'applause': {
      out.set(audience(seed + 12, duration.applause, false));
      for (let k = 0; k < 290; k++) {
        const t = (1 + random()) * 1.11;
        burst(out, random, t, 0.009, 0.34 + random() * 0.17, 0.19);
        mode(out, 1000 + random() * 550, 0.008, 0.18, t);
      }
      for (let i = 0; i < out.length; i++) {
        const t = i / BANK_RATE;
        out[i] = out[i]! * Math.min(1, t / 0.21) * Math.exp(-Math.max(0, t - 0.47) * 1.8);
      }
    }
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const fade = Math.min(1, i / 5, (out.length - 1 - i) / 300);
    out[i] = out[i]! * fade;
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = out[i]! / peak;
  return out;
}
