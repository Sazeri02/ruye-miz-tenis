export const gripLimit = .02

type Window = {
  first: number
  last: number
  peak: number
  peakMm: number
  samples: number
}

// Count only adjacent failed samples. A phase change or missing tick cannot
// turn two separate observations into one long continuous failure.
export function recordMiss(windows: Window[], tick: number, stride: number, metres: number) {
  if (!Number.isFinite(metres) || metres < 0) throw Error('invalid grip coordinates')
  if (metres < gripLimit) return false
  const prev = windows.at(-1)
  const mm = metres * 1000
  if (prev && prev.last + stride === tick) {
    prev.last = tick
    prev.samples++
    if (prev.peakMm < mm) {
      prev.peak = tick
      prev.peakMm = mm
    }
  } else windows.push({ first: tick, last: tick, peak: tick, peakMm: mm, samples: 1 })
  return true
}

export type Windows = Window[]
