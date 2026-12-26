// Original one-shot models. Render off the hot path at 24 kHz and let Web Audio
// resample at playback. Frequencies and envelopes are sound-design parameters.
export const BANK_RATE = 24_000;
export type Cue = 'racket' | 'brush' | 'rim' | 'table' | 'floor' | 'net' | 'shoe' | 'applause' | 'ui';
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
  // A damped sinusoid follows a two-sample recurrence. Seed its first
  // two samples once, avoiding a sine evaluation for every palm mode.
  const gain = 2 * pole * Math.cos(step);
  const loss = pole * pole;
  const count = Math.ceil(Math.log(level / 0.00002) * decay * BANK_RATE);
  const end = Math.min(out.length, start + count);
  let previous = 0;
  let current = level * pole * Math.sin(step);
  for (let i = start + 1; i < end; i++) {
    out[i] = out[i]! + current;
    const next = gain * current - loss * previous;
    previous = current;
    current = next;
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
  const tune = 1 + random() * 0.066;
  const angle = random();
  // A short, noisy shell compression excites the blade / supporting board.
  // Small offsets keep every vibration from peaking on the same sample.
  if (racket) {
    mode(out, 682 * tune, 0.008, 0.32, 0.00038);
    mode(out, 1240 * tune, 0.007, 0.43 + angle * 0.07, 0.00013);
    mode(out, 1905 * tune, 0.0046, hard ? 0.43 : 0.28);
    mode(out, 2645 * tune, 0.0035, 0.28, 0.0006);
  } else {
    mode(out, 216 * tune, 0.016, 0.23, 0.00051);
    mode(out, 495 * tune, 0.012, 0.33 + angle * 0.05, 0.00023);
    mode(out, 932 * tune, 0.009, 0.32, 0.00031);
    mode(out, 1560 * tune, 0.005, 0.22);
    mode(out, 2290 * tune, 0.003, 0.25, 0.00043);
  }
  const shell = 3220 * (1 + random() * 0.033);
  mode(out, shell, 0.0039, hard ? 0.52 : 0.31);
  mode(out, shell * 1.47, 0.0022, hard ? 0.33 : 0.17, 0.0002);
  mode(out, shell * 1.84, 0.0014, 0.18);
  burst(out, random, 0, hard ? 0.0024 : 0.0019, hard ? 0.84 : 0.54, 0.28);
  burst(out, random, 0.00091 + angle * 0.00024, 0.0022, hard ? 0.53 : 0.29, 0.32);
  burst(out, random, 0.0028, 0.003, 0.18, 0.19);
}

function slide(out: Float32Array, random: () => number, loaded: boolean) {
  // The sole compresses, rolls to the ball of the foot, then releases.
  const sole = 129 + random() * 20;
  const roll = 0.019 + random() * 0.007;
  mode(out, sole, 0.018, 0.49);
  mode(out, sole * 2.3, 0.006, 0.28);
  mode(out, sole * 1.4, 0.012, 0.31, roll);
  burst(out, random, 0, 0.018, 0.52, 0.13);
  burst(out, random, roll, 0.022, 0.37, 0.19);
  let low = 0;
  let phase = 0;
  const center = 1210 + random() * 230;
  const length = 0.101 + random() * 0.016;
  const slip = 0.015 + 0.007 * random();
  for (let i = 0; i < out.length; i++) {
    const t = i / BANK_RATE;
    low += 0.39 * (out[i]! - low);
    out[i] = low;
    if (!loaded || t < slip || t > slip + length) continue;
    const u = (t - slip) / length;
    // Only heavier lateral transfers and braking break traction. A series
    // of irregular adhesion pulses breaks up the whistle into rubber chirps.
    phase += TAU * (center + 98 * Math.sin(16 * u) + random() * 158) / BANK_RATE;
    const press = Math.sin(Math.PI * u) ** 2;
    const grip = (0.49 + 0.36 * Math.sin(29 * u + 1.6 * Math.sin(44 * u)));
    out[i] = low + press * grip * (0.21 * Math.sin(phase) + 0.053 * Math.sin(phase * 2.17) + 0.14 * random());
  }
}

// Diffuse, speech-free spectator wash. Use independent seeds for each ear.
// Crossfade the loop end into the preceding noise history at the start.
export function* audience(seed: number, seconds: number, loop: boolean): Generator<void, Float32Array> {
  const overlap = loop ? BANK_RATE / 8 : 0;
  const count = Math.round(seconds * BANK_RATE);
  const data = new Float32Array(count + overlap);
  const random = noise(seed);
  let low = 0;
  let mid = 0;
  let air = 0;
  let swell = 0;
  let distant = 0;
  let seats = 0;
  for (let i = 0; i < data.length; i++) {
    if ((i & 4095) === 4095) yield;
    const white = random();
    low += 0.044 * (white - low);
    mid += 0.24 * (white - mid);
    air += 0.55 * (white - air);
    swell += 0.00015 * (random() - swell);
    // Distant spectators lose high frequencies behind the front rows.
    // A small direct component retains air above the low murmur.
    const wash = mid - low + 0.12 * (air - mid);
    distant += 0.26 * (wash - distant);
    seats += 0.15 * (distant - seats);
    const murmur = loop ? 1.14 * seats + 0.55 * distant + 0.082 * wash : wash;
    data[i] = murmur * (0.72 + swell * 19);
  }
  for (let i = 0; i < overlap; i++) {
    const weight = i / overlap;
    data[count + i] = data[count + i]! * (1 - weight) + data[i]! * weight;
  }
  return data.subarray(overlap);
}

export function finish<T>(job: Generator<void, T>): T {
  let part = job.next()
  while (!part.done) part = job.next()
  return part.value
}

export function synthesize(cue: Cue, seed: number, hard = false): Float32Array {
  return finish(renderCue(cue, seed, hard))
}

export function* renderCue(cue: Cue, seed: number, hard = false): Generator<void, Float32Array> {
  const random = noise(seed);
  const duration = { racket: 0.11, brush: 0.044, rim: 0.11, table: 0.16, floor: 0.09, net: 0.15, shoe: 0.2, applause: 2.35, ui: 0.05 };
  // The generated wash is consumed once from left to right. Filter it in
  // place before adding individual palms, avoiding a second 2.35 s slab.
  const out = cue === 'applause'
    ? yield* audience(seed + 12, duration.applause, false)
    : new Float32Array(Math.round(duration[cue] * BANK_RATE));
  switch (cue) {
    case 'table':
    case 'racket':
      impact(out, random, cue === 'racket', hard);
      break;
    case 'brush': {
      // Short random slip pulses, softened to avoid a broadband click.
      for (let i = 0; i < 5; i++) {
        burst(out, random, 0.0005 + i * (0.0012 + random() * 0.00022),
              0.0023, 0.49 - i * 0.057, 0.27);
      }
      let smooth = 0;
      for (let i = 0; i < out.length; i++) {
        smooth += 0.58 * (out[i]! - smooth);
        out[i] = smooth;
      }
      break;
    }
    case 'rim': {
      // A lighter, sharper component for wood near the rubber perimeter.
      const tune = 1 + random() * 0.038;
      mode(out, 1820 * tune, 0.0031, 0.28);
      mode(out, 3860 * tune, 0.0037, 0.48, 0.00017);
      mode(out, 5580 * tune, 0.0019, 0.34, 0.00021);
      burst(out, random, 0, 0.0024, 0.73, 0.19);
      break;
    }
    case 'floor': {
      // A compliant court mat damps the shell quickly and lacks the
      // board's supporting panel. Keep a short, low compression sound.
      const tune = 1 + 0.048 * random();
      mode(out, 166 * tune, 0.0074, 0.34, 0.0006);
      mode(out, 533 * tune, 0.0045, 0.15);
      mode(out, 1180 * tune, 0.0027, 0.21);
      mode(out, 3160 * tune, 0.0023, hard ? 0.38 : 0.26);
      burst(out, random, 0.00012, 0.002, hard ? 0.47 : 0.29, 0.12);
      break;
    }
    case 'net':
      // The bound top edge carries a taut snap and a short shell tick.
      // Match the low panel mode to the mesh layer for intermediate hits.
      if (hard) {
        mode(out, 178 + random() * 18, 0.012, 0.13);
        mode(out, 745 + random() * 60, 0.0081, 0.28);
        mode(out, 1630 + random() * 70, 0.0055, 0.24, 0.00022);
        mode(out, 3220 + random() * 80, 0.0029, 0.41);
        burst(out, random, 0, 0.0026, 0.81, 0.25);
        burst(out, random, 0.0036, 0.0046, 0.27, 0.17);
        break;
      }
      mode(out, 178 + random() * 18, 0.0145, 0.29);
      mode(out, 566, 0.008, 0.22);
      for (let i = 0; i < 6; i++) {
        burst(out, random, i * (0.006 + random() * 0.002), 0.003, 0.52 / (1 + i), 0.16);
      }
      break;
    case 'shoe':
      slide(out, random, hard);
      break;
    case 'ui':
      mode(out, 820, 0.005, 0.49);
      mode(out, 2180, 0.003, 0.18);
      burst(out, random, 0, 0.002, 0.12, 0.38);
      break;
    case 'applause': {
      // Separate spectators settle into different clap intervals. A minority
      // of close claps sit over a darker, more distant non-verbal wash.
      let body = 0;
      let upper = 0;
      let lower = 0;
      // A loose, nonverbal group swell behind the hands. Excite two
      // broad, moving formant bands with the existing diffuse noise.
      // Update the resonances in short blocks, never at game frame rate.
      const lowPole = Math.exp(-Math.PI * 165 / BANK_RATE);
      const highPole = Math.exp(-Math.PI * 310 / BANK_RATE);
      let a = 0, a1 = 0, b = 0, b1 = 0;
      let lowGain = 0, highGain = 0, swell = 0;
      for (let i = 0; i < out.length; i++) {
        if ((i & 4095) === 4095) yield;
        body += 0.19 * (out[i]! - body);
        // A slow swell in the lower speech band behind the clapping.
        const t = i / BANK_RATE;
        upper += 0.24 * (body - upper);
        lower += 0.073 * (upper - lower);
        if ((i & 127) === 0) {
          swell = Math.min(1, t / 0.39) * Math.exp(-1.6 * Math.max(0, t - 0.49));
          lowGain = 2 * lowPole * Math.cos(TAU * (385 + 160 * swell) / BANK_RATE);
          highGain = 2 * highPole * Math.cos(TAU * (1040 + 235 * swell) / BANK_RATE);
        }
        const voice = lowGain * a - lowPole * lowPole * a1 + (1 - lowPole) * out[i]!;
        const air = highGain * b - highPole * highPole * b1 + (1 - highPole) * out[i]!;
        a1 = a;
        a = voice;
        b1 = b;
        b = air;
        out[i] = 1.12 * (upper - lower) + 0.19 * body + swell * (0.47 * voice + 0.32 * air);
      }
      for (let person = 0; person < 39; person++) {
        yield;
        const step = 0.248 + 0.079 * random();
        const level = person < 4 ? 0.52 : 0.265 + 0.09 * random();
        const palm = 1160 + 620 * random();
        const end = 1.55 + 0.56 * random();
        // noise() is bipolar. Start after the reaction cue, with the
        // closest hands leading a broader group of distant spectators.
        const first = person < 4 ? 0.08 + 0.052 * random() : 0.24 + 0.18 * random();
        for (let t = first; t < end; t += step + 0.041 * random()) {
          const volume = level * (0.9 + 0.15 * random());
          burst(out, random, t, 0.0063, volume, 0.09);
          burst(out, random, t + 0.0031, 0.011, 0.63 * volume, 0.11);
          mode(out, palm * (1 + random() * 0.065), 0.0056, 0.49 * volume, t);
          mode(out, palm * 1.72, 0.004, 0.31 * volume, t + 0.001);
          // In the front rows the broad palm cavity closes an instant
          // after finger contact. Distinct doublets emerge as the more
          // distant crowd settles. Keep the other claps diffuse.
          if (person < 4) {
            const closure = t + 0.0025 + 0.00062 * person;
            const detail = volume * Math.min(0.85, Math.max(0.12, (t - 0.86) * 2.8));
            mode(out, 1350 + 0.46 * palm, 0.0024, 1.35 * detail, t);
            mode(out, 650 + 0.41 * palm, 0.0042, 1.1 * detail, closure);
            mode(out, 2330 + 0.38 * palm, 0.0015, 0.57 * detail, closure + 0.00045);
          }
        }
      }
      // The hand bank represents a whole stand. Two low-pass
      // stages keep the dozens of small palm attacks from forming
      // a continuous hiss above the speech band.
      let near = 0;
      let far = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / BANK_RATE;
        if ((i & 4095) === 4095) yield;
        near += 0.51 * (out[i]! - near);
        far += 0.38 * (near - far);
        // Coincident near claps can otherwise set the gain of an
        // entire side. Round their peaks before the overall envelope.
        const pressure = far / (1 + Math.abs(far) * 0.42);
        out[i] = pressure * Math.min(1, t / 0.23) * Math.exp(-Math.max(0, t - 0.57) * 1.44);
      }
    }
  }
  let peak = 0;
  let power = 0;
  for (let i = 0; i < out.length; i++) {
    if ((i & 4095) === 4095) yield;
    const fade = Math.min(1, i / 5, (out.length - 1 - i) / 300);
    out[i] = out[i]! * fade;
    peak = Math.max(peak, Math.abs(out[i]!));
    if (cue === 'applause') power += out[i]! ** 2;
  }
  // Different hand timings can put a single unusually loud clap in one
  // ear. Match sustained energy between channels with a hard peak bound.
  const scale = cue === 'applause' ? Math.max(peak, Math.sqrt(power / out.length) / 0.094) : peak;
  if (scale > 0) for (let i = 0; i < out.length; i++) {
    if ((i & 4095) === 4095) yield;
    out[i] = out[i]! / scale;
  }
  return out;
}

export function clipKey(cue: Cue, hard: boolean, variation: number) {
  const layers = cue === 'racket' || cue === 'table' || cue === 'floor' || cue === 'shoe' || cue === 'net'
  return cue + (layers && hard ? '+' : '') + variation
}

export function renderBank() {
  const bank = new Map<string, Float32Array>()
  for (const cue of ['racket', 'rim', 'brush', 'table', 'floor', 'net', 'shoe', 'ui'] as const) {
    for (let variant = 0; variant < (cue === 'ui' ? 1 : 5); variant++) {
      for (const hard of [false, true]) {
        const key = clipKey(cue, hard, variant)
        if (!bank.has(key)) bank.set(key, synthesize(cue, 3659 + 4232 * variant, hard))
      }
    }
  }
  return bank
}

// The two net layers share a panel mode but have different spectra and
// envelope durations. Match the energy of the actual sum to its mesh seed.
// Leave depth and striking force to the event fader. Its maximum gain is
// below 0.5, allowing a short-term peak above unity inside the voice.
export function blendNet(mesh: Float32Array, tape: Float32Array, amount: number, out: Float32Array) {
  let reference = 0
  let energy = 0
  for (let i = 0; i < out.length; i++) {
    const v = mesh[i] + amount * (tape[i] - mesh[i])
    out[i] = v
    reference += mesh[i] ** 2
    energy += v * v
  }
  if (energy === 0) return
  const scale = Math.min(2.1, Math.sqrt(reference / energy))
  for (let i = 0; i < out.length; i++) out[i] *= scale
}
