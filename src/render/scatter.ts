// Linear interpolation joins pairs of adjacent Gaussian samples in one fetch.
// The quarter-resolution radius tracks the short side to survive dynamic
// resolution and orientation changes. Cap at nine fetches per axis.
export function scatterKernel(shortSide: number) {
  // A 4:1 box gather and bilinear reconstruction contribute 1/12 + 1/6
  // of a tile squared, independent of the drawing size.
  const sigma = Math.sqrt(Math.min(9, Math.max(.49, 1.25 * (shortSide / 360) ** 2 - .25)));
  const taps = new Float32Array(8);
  const weight = (d: number) => Math.exp(-.5 * (d / sigma) ** 2);
  let total = 1;
  for (let i = 0; i < taps.length; i += 2) {
    const a = weight(i + 1);
    const b = weight(i + 2);
    if (a + b < .001) break;
    taps[i] = i + 1 + b / (a + b);
    taps[i + 1] = a + b;
    total += 2 * (a + b);
  }
  for (let i = 1; i < taps.length; i += 2) taps[i] /= total;
  return { centre: 1 / total, taps };
}
