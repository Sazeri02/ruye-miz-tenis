import { audience, noise, synthesize } from './synthesis'

export type Stereo = [Float32Array, Float32Array]
export interface Space {
  ir: Stereo
  bed: Stereo
  reactions: Stereo[]
}

function reflection(rate: number, seed: number) {
  const data = new Float32Array(Math.round(rate * 0.76))
  const random = noise(seed)
  let low = 0
  const pole = Math.exp(-8 / rate)
  const tone = 1 - Math.exp(-19900 / rate)
  const first = Math.round(0.033 * rate)
  let amplitude = 0.027 * Math.exp(-8 * first / rate) * Math.sqrt(48000 / rate)
  for (let i = first; i < data.length; i++) {
    low += (random() - low) * tone
    data[i] = low * amplitude
    amplitude *= pole
  }
  for (const t of [0.014, 0.022, 0.035, 0.051]) {
    const i = Math.round((t + random() * 0.002) * rate)
    data[i] += 0.29 * Math.exp(-28 * t)
  }
  return data
}

// Pure data generation. No Web Audio objects or user gesture required here.
export function renderSpace(rate: number): Space {
  return {
    ir: [reflection(rate, 73), reflection(rate, 95)],
    bed: [audience(425, 3.83, true), audience(109, 3.83, true)],
    reactions: [3659, 7891].map(seed =>
      [synthesize('applause', seed), synthesize('applause', seed + 264)]),
  }
}
