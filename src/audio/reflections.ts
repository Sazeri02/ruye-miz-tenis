import type { Vec3 } from '../contracts'

interface ReturnPath {
  delay: number
  gain: number
}
export type SideReturns = [ReturnPath, ReturnPath]

// Approximate the two lateral banks of surrounds with image sources.
// Interpolate between the 8.4 m width and 15.4 m length in arena/court
// without importing the renderer. The mic rotates with yaw, never zoom.
// These are effective reflectors, not measured room acoustics.
export function sideReturns(p: Vec3, distance: number, mic = { x: 0, z: 4 }): SideReturns {
  const rightX = mic.z / 4, rightZ = -mic.x / 4
  const span = 1 / Math.hypot(rightX / 8.4, rightZ / 15.4)
  const lateral = p.x * rightX + p.z * rightZ
  const depth = 4 - (p.z * rightX - p.x * rightZ)
  function path(image: number) {
    const length = Math.hypot(image, depth, p.y - 1)
    // Apply only excess travel time. Bound out-of-court floor contacts
    // and keep the initial 10 ms of each transient free of reflections.
    return {
      delay: Math.max(0.011, Math.min(0.048, (length - distance) / 343)),
      gain: 1.95 / Math.max(7, length),
    }
  }
  return [path(span + lateral), path(span - lateral)]
}

// Share the two return directions and wall absorption across all voices.
// Only short delay lines and their attenuation belong to each contact.
export function createSurrounds(ctx: BaseAudioContext, court: AudioNode) {
  const absorption = ctx.createBiquadFilter()
  absorption.type = 'lowpass'
  absorption.frequency.value = Math.min(4300, ctx.sampleRate * 0.45)
  absorption.Q.value = -3
  absorption.connect(court)
  const banks = [-0.58, 0.58].map(pan => {
    const bank = ctx.createStereoPanner()
    bank.channelCount = 1
    bank.channelCountMode = 'explicit'
    bank.pan.value = pan
    bank.connect(absorption)
    return bank
  })

  function connect(send: AudioNode, paths: SideReturns) {
    const taps = paths.map(({ delay, gain }, i) => {
      const line = ctx.createDelay(0.05)
      line.delayTime.value = delay
      const level = ctx.createGain()
      level.gain.value = gain
      send.connect(line).connect(level).connect(banks[i])
      return { line, level }
    })
    return () => {
      for (const { line, level } of taps) {
        line.disconnect()
        level.disconnect()
      }
    }
  }

  function dispose() {
    for (const bank of banks) bank.disconnect()
    absorption.disconnect()
  }

  return { connect, dispose }
}
