import { stampDistance } from './ball';
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGFormat, RGBAFormat, SRGBColorSpace,
} from 'three';

export type Surface = 'skin' | 'hair' | 'eye' | 'rubber' | 'wood' | 'ball' |
  'table' | 'floor' | 'textile' | 'sweat';

const tau = 2 * Math.PI;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const ramp = (min: number, max: number, x: number) =>
  ease(Math.min(1, Math.max(0, (x - min) / (max - min))));
// Texture samples are finite and bounded. Round to nearest on the 8-bit range.
const byte = (x: number) => Math.max(0, Math.min(255, x + 0.5)) | 0;

// Integer hashing keeps texture generation independent of the match RNG and of surface order.
function noise(x: number, y: number, seed: number) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ seed;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Wrapped lattice noise. Periods are integers so adjacent repeats share the same slope.
function field(u: number, v: number, width: number, height: number, seed: number) {
  const x = (u - Math.floor(u)) * width;
  const y = (v - Math.floor(v)) * height;
  const i = Math.floor(x), j = Math.floor(y);
  const right = (i + 1) % width, up = (j + 1) % height;
  const tx = ease(x - i);
  return mix(
    mix(noise(i, j, seed), noise(right, j, seed), tx),
    mix(noise(i, up, seed), noise(right, up, seed), tx),
    ease(y - j),
  );
}

// Sample the same wrapped lattice on regular UV grids. Store the shared
// right/top border so four neighbours are contiguous without modulo per pixel.
// Retain full precision to keep rounding to texture bytes seed-stable.
function gridField(period: number, seed: number, rows = period) {
  const stride = period + 1;
  const lattice = new Float64Array(stride * (rows + 1));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= period; i++) {
    lattice[j * stride + i] = noise(i % period, j % rows, seed);
  }
  return (u: number, v: number) => {
    const x = u * period, y = v * rows;
    const i = Math.floor(x), j = Math.floor(y);
    const k = j * stride + i, tx = ease(x - i);
    return mix(mix(lattice[k], lattice[k + 1], tx),
      mix(lattice[k + stride], lattice[k + stride + 1], tx), ease(y - j));
  };
}

function texture(name: string, pixels: Uint8Array, width: number, height: number,
                 repeat: readonly [number, number], format: typeof RGFormat | typeof RGBAFormat) {
  const map = new DataTexture(pixels, width, height, format);
  map.name = name;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(...repeat);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 2;
  map.needsUpdate = true;
  return map;
}

// SphereGeometry, looking out along local +Z. Work in projected disk space
// to keep the iris circular on the curved eyeball and avoid a second iris behind.
function paintEye(out: Uint8Array, i: number, u: number, v: number, seed: number,
                  x: number, y: number, bloodAt: ReturnType<typeof gridField>) {
  const isIris = u < 0.5 && x * x + y * y < 0.49 ** 2;
  const blush = ramp(0.5, 0.92, Math.abs(x));
  let veins = 0;
  if (blush > 0) {
    const blood = bloodAt(u, v);
    veins = blush * Math.pow(1 - Math.abs(2 * blood - 1), 8);
  }
  let red = 228, green = 218 - 18 * blush - 20 * veins, blue = 206 - 15 * blush - 17 * veins;
  if (isIris) {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) / tau;
    const iris = 1 - ramp(0.455, 0.49, r);
    const twist = 0.008 * Math.sin(24 * r);
    const spoke = field(a + twist, r, 86, 4, seed);
    const crypt = field(a, r, 27, 10, seed + 3);
    const pupilEdge = ramp(0.154, 0.18, r);
    const collarette = 1 - ramp(0.01, 0.055, Math.abs(r - 0.21 - 0.055 * crypt));
    const limbus = 1 - 0.76 * ramp(0.385, 0.457, r);
    const detail = (0.44 + 0.52 * spoke + 0.35 * crypt) * pupilEdge * limbus;
    red = mix(red, 15 + (98 + 19 * collarette) * detail, iris);
    green = mix(green, 13 + (70 + 8 * collarette) * detail, iris);
    blue = mix(blue, 12 + 42 * detail, iris);
  }
  out[i] = byte(red);
  out[i + 1] = byte(green);
  out[i + 2] = byte(blue);
}

// Ball rows have constant seam, latitude and print bounds. Most of the
// sphere only needs the base grain, with no distance or trigonometry work.
function paintBallRow(color: Uint8Array, relief: Uint8Array, width: number, y: number, v: number, seed: number) {
  const size = width / 2;
  const lat = Math.PI * (v - 0.5);
  const seam = 1 - ramp(0, 0.014, Math.abs(lat));
  const row = y * width;
  // Base ranges stay strictly inside a byte (RGB 243..255, height
  // 49..247, roughness 235..254). Uint8 writes truncate after the offset.
  for (let x = 0; x < width; x++) {
    const grain = noise(x, y, seed) - 0.5;
    const i = (row + x) * 4;
    const gray = 252 + 5 * grain - 6 * seam + 0.5;
    color[i] = color[i + 1] = color[i + 2] = gray;
    color[i + 3] = 255;
    relief[i / 2] = 255 * (0.61 * grain + 0.16 * seam + 0.5) + 0.5;
    relief[i / 2 + 1] = 255 * (0.96 + 0.07 * grain) + 0.5;
  }
  if (size === 128 && y < 64) {
    // Medium has fewer than one texel across a stroke. Pack a separate
    // magnified cap in alpha for the macro shader.
    const py = ((y + 0.5) / 64 - 0.5) * 0.60;
    for (let x = 0; x < 64; x++) {
      const px = ((x + 0.5) / 64 - 0.5) * 0.60;
      color[4 * (row + x) + 3] = byte(255 * (0.5 + stampDistance(px, py) / 0.06));
    }
  }
  if (Math.abs(lat) > 0.28) return;
  const cos = Math.cos(lat), sin = Math.sin(lat);
  for (let x = Math.ceil(width * 0.2 - 0.5); x + 0.5 <= width * 0.3; x++) {
    const i = 4 * (row + x);
    const distance = stampDistance(Math.sin(tau * ((x + 0.5) / width - 0.25)) * cos, sin);
    // The ball is opaque. Encode signed distance (±0.03 radii) in alpha.
    if (size >= 256) color[i + 3] = byte(255 * (0.5 + distance / 0.06));
    const ink = Math.max(0, Math.min(1, 0.5 - distance * size / Math.PI));
    if (!ink) continue;
    const grain = noise(x, y, seed) - 0.5;
    const value = 252 + 5 * grain - 6 * seam - 194 * ink;
    color[i] = byte(value - 7 * ink);
    color[i + 1] = byte(value);
    color[i + 2] = byte(value + 7 * ink);
    relief[i / 2 + 1] = byte(255 * (0.96 + 0.07 * grain - 0.12 * ink));
  }
}

// A half-tile shift exchanges the two dye samples. Reuse their difference
// with opposite signs so the mean stays neutral regardless of the seed.
function paintKnitRow(color: Uint8Array, relief: Uint8Array, size: number, y: number, v: number,
                      seed: number, patchAt: ReturnType<typeof gridField>, yarnAt: ReturnType<typeof gridField>) {
  const span = size % 2 ? size : size / 2;
  for (let x = 0; x < span; x++) {
    const u = (x + 0.5) / size;
    const opposite = u < 0.5 ? u + 0.5 : u - 0.5;
    const slub = patchAt(u, v) - patchAt(opposite, v);
    const yarn = yarnAt(u, v) - yarnAt(opposite, v);
    for (let i = x; i < size; i += span) {
      const sign = i === x ? 1 : -1;
      const index = y * size + i;
      const grain = noise(i, y, seed) - 0.5;
      // 16 wales × 21 courses per 42 mm cloth tile. The legs spread
      // as each loop rises, then tuck underneath the next course.
      const column = 16 * u + sign * 0.1 * slub;
      const offset = Math.abs(column - Math.round(column));
      const row = tau * (21 * v + sign * 0.085 * yarn);
      const crossing = 0.5 + 0.5 * Math.cos(row);
      const radius = 0.25 - 0.115 * Math.sin(row);
      const strand = 1 - ramp(0.025, 0.221, Math.abs(offset - radius));
      const loop = strand * (1 - 0.43 * crossing);
      const height = 0.67 * loop - 0.25 - 0.08 * crossing + 0.13 * grain;
      const value = 234.7 + 35 * height + sign * (11 * slub + 13 * yarn);
      const rough = 0.955 - 0.17 * loop + 0.024 * grain - sign * 0.05 * yarn;
      color[4 * index] = color[4 * index + 1] = color[4 * index + 2] = byte(value);
      color[4 * index + 3] = 255;
      relief[2 * index] = byte(255 * (height + 0.5));
      relief[2 * index + 1] = byte(255 * rough);
    }
  }
}

/** Yields between short row groups, before creating any Three resources. */
export function* bakeSurface(kind: Surface, size: number, seed: number, repeat: readonly [number, number],
                             projected = false, existingRelief?: DataTexture | null) {
  // UV-free athletes need only the slope/roughness texture. A subsequent
  // UV request can fill the colour map without replacing a live relief map.
  const reliefOnly = kind === 'skin' && projected;
  // Equirectangular eye UVs cover twice as much longitude as latitude.
  const width = kind === 'eye' || kind === 'ball' ? size * 2 : size;
  const color = new Uint8Array(reliefOnly ? 0 : width * size * 4);
  const slopes = kind === 'skin' && size >= 128;
  const channels = slopes ? 4 : 2;
  // Each column shares a longitude and each row a latitude. The field
  // coordinates and noise still use full precision before byte conversion.
  const eye = kind === 'eye' ? {
    sine: Float64Array.from({ length: width }, (_, x) => Math.sin(tau * ((x + 0.5) / width - 0.25))),
    bloodAt: gridField(20, seed + 9, 10),
  } : null;
  const patchAt = kind === 'eye' || kind === 'ball' ? null : gridField(5, seed + 1);
  const yarnAt = kind === 'textile' ? gridField(3, seed + 11, 17) : null;
  // At 28 repeats/m, the high tier resolves a finer pore pattern (~0.76 mm
  // lattice pitch) while keeping more than two texels per lattice cell.
  const poreAt = kind === 'skin' ? gridField(slopes ? 47 : 33, seed + 2) : null;
  const relief = kind === 'eye' ? null : new Uint8Array(existingRelief ? 0 : width * size * channels);
  for (let y = 0; y < size; y++) {
    if (y && y % 4 === 0) yield;
    const v = (y + 0.5) / size;
    if (!relief) {
      if (!eye) throw new Error('Missing eye geometry');
      const angle = Math.PI * (v - 0.5);
      const cos = Math.cos(angle), sin = Math.sin(angle);
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        color[i + 3] = 255;
        paintEye(color, i, (x + 0.5) / width, v, seed, eye.sine[x] * cos, sin, eye.bloodAt);
      }
      continue;
    }
    if (kind === 'ball') {
      paintBallRow(color, relief, width, y, v, seed);
      continue;
    }
    if (kind === 'textile') {
      paintKnitRow(color, relief, size, y, v, seed, patchAt!, yarnAt!);
      continue;
    }
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width, i = (y * width + x) * 4;
      const grain = noise(x, y, seed) - 0.5;
      const patch = patchAt!(u, v) - 0.5;
      let value = 248, warmth = 0, height = grain, rough = 0.9 + grain * 0.14;
      switch (kind) {
        case 'skin': {
          const pore = ramp(0.68, 0.96, poreAt!(u, v));
          warmth = 10 * patch;
          // High skin already resolves the pore slopes. Keep independent
          // single-texel noise low to avoid shimmer on subpixel motion.
          height = grain * (slopes ? 0.12 : 0.30) - 0.42 * pore;
          value = 246 + 6 * grain - 9 * pore;
          rough = 0.86 + 0.15 * patch + 0.08 * pore;
          break;
        }
        case 'hair': {
          const strand = field(u + 0.022 * patch, v, 50, 3, seed + 3) - 0.5;
          height = 0.72 * strand + 0.22 * grain;
          value = 202 + 92 * strand + 22 * patch;
          rough = 0.82 - strand * 0.27;
          break;
        }
        case 'wood': {
          // A wandering growth front plus elongated vessels. Low-frequency
          // phase noise breaks up the telltale comb of evenly spaced rings.
          const drift = field(u, v, 3, 2, seed + 8) - 0.5;
          const s = u + 0.048 * drift + 0.014 * patch;
          const phase = 7 * s + 0.75 * field(s, v, 6, 2, seed + 3);
          const ring = Math.pow(0.5 + 0.5 * Math.sin(tau * phase), 5);
          const fiber = field(s, v, 56, 3, seed + 5) - 0.5;
          const vessel = ramp(0.67, 0.96, field(s, v, 74, 9, seed + 6));
          value = 235 + 23 * drift - (22 + 21 * patch) * ring + 45 * fiber - 37 * vessel + 8 * grain;
          warmth = 8 * ring + 5 * vessel;
          height = 0.45 * fiber - 0.12 * ring - 0.17 * vessel;
          rough = 0.86 - fiber * 0.16 + 0.06 * vessel;
          break;
        }
        case 'rubber': {
          // A pressed sheet is one UV island. Repeated strikes polish the
          // central oval more than the outer margin. Keep the edge matte.
          const x = (u - 0.49) * 2.55, y = (v - 0.52) * 2.3;
          const polish = 1 - ramp(0.06, 1, x * x + y * y + 0.24 * patch);
          const dust = field(u, v, 37, 43, seed + 18) - 0.5;
          value = 246 + 10 * grain + 12 * patch + 9 * dust - 4 * polish;
          height = grain * 0.26 + dust * 0.43;
          rough = 0.95 + grain * 0.06 + dust * 0.08 - 0.18 * polish;
          break;
        }
        case 'floor': {
          // Keep embossing in the normal response. Large albedo differences
          // produce obvious tiles when viewed across a full court.
          const dimple = field(u + 0.011 * patch, v, 37, 41, seed + 7) - 0.5;
          height = grain * 0.34 + dimple * 0.62;
          value = 246 + 7 * grain + 3 * dimple + 2 * patch;
          rough = 0.94 + patch * 0.045 + dimple * 0.055 + grain * 0.02;
          break;
        }
        case 'table':
          value = 253 + 3 * grain + patch;
          rough = 0.92 + 0.08 * grain + 0.05 * patch;
          break;
      }
      if (!reliefOnly) {
        color[i] = byte(value + warmth);
        color[i + 1] = byte(value);
        color[i + 2] = byte(value - warmth);
        color[i + 3] = 255;
      }
      if (existingRelief) continue;
      // Three samples red for height and green for perceptual roughness.
      const offset = (y * width + x) * channels;
      relief[offset] = byte(255 * (height + 0.5));
      relief[offset + 1] = byte(255 * rough);
    }
  }
  if (slopes && relief && !existingRelief) {
    // Store wrapped central height differences in BA. Unlike a derivative
    // across screen quads, the same skin point keeps the same normal in motion.
    for (let y = 0; y < size; y++) {
      if (y % 16 === 0) yield;
      const stride = 4 * width;
      const row = y * stride;
      const down = ((y + size - 1) % size) * stride;
      const up = ((y + 1) % size) * stride;
      for (let x = 0; x < stride; x += 4) {
        const i = row + x;
        const left = x === 0 ? i + stride - 4 : i - 4;
        const right = x + 4 === stride ? row : i + 4;
        // round(127.5 + delta / 2), with integer delta in [-255, 255].
        relief[i + 2] = (256 + relief[right] - relief[left]) >> 1;
        relief[i + 3] = (256 + relief[up + x] - relief[down + x]) >> 1;
      }
    }
  }
  const map = reliefOnly ? null : texture(kind + '/albedo', color, width, size, repeat, RGBAFormat);
  if (map) map.colorSpace = SRGBColorSpace;
  const packed = existingRelief ?? (relief && texture(kind + '/relief', relief, width, size, repeat,
    slopes ? RGBAFormat : RGFormat));
  return { map, relief: packed };
}
