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
  // A firmer compression concentrates the shell noise nearer first touch.
  // Give each pulse its own stream as burst consumes a variable number
  // of samples. Sharing one would decorrelate the two velocity layers.
  const pulse = () => noise(random() * 0x7fffffff);
  burst(out, pulse(), 0, hard ? 0.0012 : 0.0019, hard ? 1.04 : 0.54, 0.28);
  burst(out, pulse(), 0.00091 + angle * 0.00024, 0.0016, hard ? 0.56 : 0.29, 0.32);
  burst(out, pulse(), 0.0028, 0.002, 0.15, 0.19);
}

// A band of noise for rubbing tread and groups of spectators. Compensate
// for the changing centre frequency and bandwidth so neither controls
// the layer's volume. Each patch or group owns its own two filter samples.
function resonance(frequency: number, bandwidth: number) {
  const step = TAU * frequency / BANK_RATE;
  const pole = Math.exp(-Math.PI * bandwidth / BANK_RATE);
  const feedback = 2 * pole * Math.cos(step);
  const loss = pole * pole;
  const gain = Math.sin(step) * Math.sqrt(2 * (1 - loss));
  let previous = 0, current = 0;
  return (sample: number) => {
    const next = sample + feedback * current - loss * previous;
    previous = current;
    current = next;
    return next * gain;
  };
}

function slide(out: Float32Array, random: () => number, loaded: boolean) {
  // The sole compresses, rolls to the ball of the foot, then releases.
  const sole = 129 + random() * 20;
  const roll = 0.021 + random() * 0.008;
  const weight = 1 + 0.24 * random();
  mode(out, sole, 0.014, 0.44);
  mode(out, sole * 2.3, 0.008, 0.27);
  mode(out, sole * 4.7, 0.005, 0.13, 0.0017);
  mode(out, sole * 1.7, 0.011, 0.29 * weight, roll);
  burst(out, random, 0, 0.013, 0.43, 0.13);
  burst(out, random, roll, 0.024, 0.36 * weight, 0.19);
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    low += 0.25 * (out[i]! - low);
    out[i] = low;
  }
  if (!loaded) return;

  // A planted sole catches, slides and catches again as the weight rolls
  // across its tread. Give each patch its own duration and pressure curve.
  // Keep the first compression identical in both layers for the load blend.
  const pitch = 1160 + 220 * random();
  const patches = random() < 0 ? 2 : 3;
  const bias = 0.32 * random();
  let start = Math.round((roll + 0.004) * BANK_RATE);
  for (let j = 0; j < patches; j++) {
    const n = Math.round((0.085 + 0.027 * random()) * BANK_RATE / patches);
    const level = 0.115 * (1 + (j === 0 ? bias : -bias));
    const center = pitch * (1 + 0.085 * random());
    const sweep = 140 * random();
    const tread = resonance(center * 1.1, 310);
    let phase = 0, chatter = 0, rub = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const pressure = 4 * u * (1 - u);
      chatter += 0.08 * (random() - chatter);
      const grit = random();
      rub += 0.44 * (grit - rub);
      const hz = center + 150 * pressure + sweep * (2 * u - 1) + 510 * chatter;
      phase += TAU * hz / BANK_RATE;
      const squeak = Math.sin(phase) + 0.51 * Math.sin(2 * phase);
      out[start + i] += level * pressure * (squeak * (0.52 + chatter) + 0.45 * rub + 0.74 * tread(grit));
    }
    start += n + Math.round(0.007 * random() * BANK_RATE);
  }
}

// Let independent pockets of spectators stir and fall quiet. Each is a
// short band of resonant noise, with no pitched oscillator or voice sample.
// Hold the filter steady within a pocket so its motion comes from the
// changing crowd, without an audible sweep between frequencies.
function* row(data: Float32Array, seed: number, band: number, level: number) {
  const random = noise(seed * 13171);
  for (let start = 0; start < data.length;) {
    const n = Math.round((0.285 + 0.145 * random()) * BANK_RATE);
    const group = resonance(band * (1 + 0.31 * random()), band * 0.13);
    const gain = level * (1 + 0.28 * random());
    const end = Math.min(n, data.length - start);
    for (let i = 0; i < end;) {
      yield;
      const stop = Math.min(end, i + 4096);
      for (; i < stop; i++) {
        const u = i / n;
        data[start + i] += group(random()) * gain * 4 * u * (1 - u);
      }
    }
    start += Math.round(n * (0.74 + 0.18 * random()));
  }
}

// Uncorrelated loop heads and tails need a constant-power splice.
export function spliceLoop(data: Float32Array, overlap: number) {
  const count = data.length - overlap;
  for (let i = 0; i < overlap; i++) {
    const angle = Math.PI * i / (2 * overlap);
    data[count + i] = data[count + i] * Math.cos(angle) + data[i] * Math.sin(angle);
  }
  return data.subarray(overlap);
}

// Diffuse, speech-free spectator wash. Use independent seeds for each ear.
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
    if (loop) {
      distant += 0.26 * (wash - distant);
      seats += 0.15 * (distant - seats);
      data[i] = (1.14 * seats + 0.55 * distant + 0.082 * wash) * (0.51 + swell * 7);
    } else data[i] = wash * (0.72 + swell * 19);
  }
  if (!loop) return data;
  // A common low band anchors the stands when folded down to mono.
  // The higher rustle and nearby groups remain independent in stereo.
  yield* row(data, 7151, 295, 0.089);
  yield* row(data, seed + 1834, 520, 0.092);
  yield* row(data, seed + 7932, 945, 0.071);
  yield* row(data, seed + 4560, 1680, 0.04);
  return spliceLoop(data, overlap);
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
      for (let i = 0; i < out.length; i++) {
        if ((i & 4095) === 4095) yield;
        body += 0.19 * (out[i]! - body);
        // A slow swell in the lower speech band behind the clapping.
        const t = i / BANK_RATE;
        upper += 0.24 * (body - upper);
        lower += 0.073 * (upper - lower);
        out[i] = (upper - lower) * (0.96 + 0.22 * Math.sin(6 * t)) + 0.12 * body;
      }
      yield* row(out, seed + 5336, 425, 0.057);
      yield* row(out, seed + 1022, 795, 0.047);
      // Keep hand timing independent of the number of noise samples
      // in each impact. random() is signed, so offset the first clap.
      const texture = noise(seed + 17173);
      for (let person = 0; person < 39; person++) {
        yield;
        const step = 0.248 + 0.079 * random();
        const near = person < 5;
        const level = near ? 0.46 : 0.24 + 0.056 * random();
        const palm = 1360 + 630 * random();
        const end = 1.59 + 0.58 * random();
        const first = near ? 0.15 + 0.095 * random() : 0.31 + 0.2 * random();
        for (let t = first; t < end; t += step + 0.041 * random()) {
          const volume = level * (0.9 + 0.15 * random());
          // A short hand closure and staggered finger contact excite a
          // lower cupped palm. More distant impacts spread in the room.
          burst(out, texture, t, near ? 0.0028 : 0.0044, volume, 0.09);
          burst(out, texture, t + 0.003 + 0.0017 * texture(), 0.0064, 0.49 * volume, 0.11);
          mode(out, palm * (1 + texture() * 0.065), 0.005, 0.51 * volume, t);
          mode(out, palm * 1.72, 0.003, 0.44 * volume, t + 0.001);
        }
      }
      // Distance rolls off the top end and softens the individual transients.
      let near = 0;
      let far = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / BANK_RATE;
        if ((i & 4095) === 4095) yield;
        near += 0.65 * (out[i]! - near);
        far += 0.51 * (near - far);
        const level = far * Math.min(1, t / 0.23) * Math.exp(-Math.max(0, t - 0.57) * 1.44);
        // Keep a coincident group of palms from setting the level of
        // the entire stand during the sustained-energy match below.
        out[i] = level / Math.sqrt(1 + 1.8 * level * level);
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
