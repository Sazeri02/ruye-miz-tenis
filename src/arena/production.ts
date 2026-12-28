import { overlap } from './digit'
import type { Joint, SignalArm } from './official'
import { Color, type InstancedMesh } from 'three'
import type { Snapshot } from '../contracts'
import type { Parts, Point } from './batches'
import { boundaries } from './court'
import type { Venue } from './venue'

const black = 0x111827,
  steel = 0x586473

function cameraPlatform(p: Parts) {
  const deck = 1.19
  p.box('lacquer', 0x192337, [0, 0.578, -2.52], [1.94, 1.18, 2.22], undefined, 'camera-platforms')
  p.box('alloy', steel, [0, deck - 0.012, -2.52], [2, 0.042, 2.22])
  for (const s of [-1, 1]) {
    for (const z of [-1.45, -2.52, -3.54])
      p.box('alloy', steel, [s * 0.967, deck + 0.48, z], [0.038, 0.96, 0.038])
    for (const h of [0.51, 0.96])
      p.box('alloy', steel, [s * 0.967, deck + h, -2.49], [0.04, 0.039, 2.14])
    p.span('alloy', steel, [s * 0.114, deck + 0.981, -2.37], [s * 0.475, deck + 0.018, -2.064], 0.061)
    p.span('alloy', black, [0, deck + 0.374, -2.39], [s * 0.388, deck + 0.255, -2.14], 0.021)
    p.box('vinyl', black, [s * 0.475, deck + 0.021, -2.064], [0.104, 0.026, 0.13])
  }
  p.span('alloy', steel, [0, deck + 0.93, -2.4], [0, deck + 0.012, -2.93], 0.061)
  p.box('vinyl', black, [0, deck + 0.021, -2.93], [0.104, 0.026, 0.13])
  p.span('alloy', black, [0, deck + 0.374, -2.41], [0, deck + 0.255, -2.79], 0.021)
  p.solid('round', 'lacquer', black, [0, deck + 0.687, -2.412], [0.13, 0.737, 0.13])
  p.solid('round', 'alloy', steel, [0, deck + 1.036, -2.412], [0.289, 0.15, 0.289])
  p.box('lacquer', black, [0, deck + 1.268, -2.372], [0.317, 0.311, 0.61], [0.126, 0, 0])
  p.solid(
    'lens',
    'casing',
    0xffffff,
    [0, deck + 1.23, -2.073],
    [1, 1, 1],
    [Math.PI / 2 + 0.126, 0, 0],
    'camera-lenses',
  )
  p.box('lacquer', black, [0, deck + 1.474, -2.498], [0.295, 0.182, 0.069], [-0.16, 0, 0])
  p.box('lacquer', black, [0, deck + 1.423, -2.332], [0.087, 0.038, 0.056])
  p.box('diode', 0x974033, [0, deck + 1.448, -2.332], [0.067, 0.029, 0.032])
  p.span('alloy', steel, [0.124, deck + 1.026, -2.496], [0.37, deck + 0.984, -2.889], 0.024)
}

function official(p: Parts, head: Joint[], arms: SignalArm[]) {
  const skin = 0x996447,
    suit = 0x222e43
  p.box('lacquer', black, [0, 0.88, 0.19], [0.46, 0.079, 0.386])
  p.box('lacquer', suit, [0, 1.142, 0.031], [0.443, 0.503, 0.058])
  p.box('alloy', steel, [0, 0.456, 0.19], [0.119, 0.84, 0.119])
  p.solid('round', 'lacquer', black, [0, 0.03, 0.251], [0.479, 0.06, 0.479])
  p.solid('blazer', 'face', 0xffffff, [0, 0, 0], [1, 1, 1], undefined, 'official-coat')
  p.solid('limb', 'fabric', skin, [0, 1.478, 0.22], [0.121, 0.139, 0.11])
  head.push([
    'face-head',
    p.solid(
      'portrait',
      'umpire',
      skin,
      [0, 1.607, 0.228],
      [0.167, 0.231, 0.201],
      [0.126, 0, 0],
      'face-head',
    ),
  ])
  for (const s of [-1, 1]) {
    head.push([
      'fabric-oval',
      p.solid('oval', 'fabric', skin, [s * 0.076, 1.593, 0.227], [0.026, 0.058, 0.034]),
    ])
  }
  // Keep both ear matrices adjacent for gaze-only updates between claps.
  for (const s of [-1, 1]) {
    p.solid('leg', 'fabric', black, [s * 0.111, 0.455, 0.12], [1, 1, 1])
    const upper = p.span(
      'fabric',
      suit,
      [s * 0.177, 1.42, 0.202],
      [s * 0.229, 1.135, 0.266],
      0.121,
      0.139,
      'limb',
    )
    const lower = p.span(
      'fabric',
      suit,
      [s * 0.229, 1.135, 0.266],
      [s * 0.13, 1.108, 0.477],
      0.096,
      0.091,
      'limb',
    )
    const fingers = [p.solid('digit', 'hand', skin, [s * 0.127, 1.105, 0.5], [0.084, 0.048, 0.103])]
    const lengths = [
      [0.032, 0.022, 0.017],
      [0.036, 0.024, 0.018],
      [0.033, 0.022, 0.017],
      [0.025, 0.017, 0.015],
    ]
    for (let finger = 0; finger < 4; finger++) {
      let depth = 0.528 - 0.001 * finger
      const x = s * (0.1 + 0.018 * finger)
      for (let part = 0; part < 3; part++) {
        const length = lengths[finger]![part]!
        const width = 0.02 - 0.001 * part - (finger === 3 ? 0.002 : 0)
        fingers.push(
          p.solid(
            'digit',
            'hand',
            skin,
            [x, 1.093, depth + length / 2],
            [width, width, overlap * length],
          ),
        )
        depth += length
      }
    }
    // Two thumb sections share a hinge outside the index finger.
    fingers.push(
      p.solid('digit', 'hand', skin, [s * 0.088, 1.096, 0.516], [0.027, 0.027, overlap * 0.042]),
    )
    fingers.push(
      p.solid('digit', 'hand', skin, [s * 0.088, 1.096, 0.553], [0.022, 0.022, overlap * 0.032]),
    )
    arms.push({ upper, lower, fingers })
  }
  p.box('alloy', steel, [0, 0.449, 0.521], [0.463, 0.036, 0.214])
  p.box('alloy', steel, [0, 0.449, 0.342], [0.041, 0.032, 0.284])
}

const segments = [
  [0, 1],
  [1, 0.5],
  [1, -0.5],
  [0, -1],
  [-1, -0.5],
  [-1, 0.5],
  [0, 0],
] as const

// Keep all 74 lenses in bindScore's existing order. The same extrusion
// faces the audience (+Z) or the official (the tilted console's local +Y).
function segment(p: Parts, centre: Point, size: Point, tilt = 0) {
  const [w, h, d] = size
  const vertical = w < h
  p.solid(
    'segment',
    'display',
    0x0d141c,
    centre,
    vertical ? [h, w, d] : size,
    [tilt, 0, vertical ? Math.PI / 2 : 0],
    'score-digits',
  )
}

// Panel pitched towards the official, between the two hand contact patches.
// Local z increases from the seat towards the playing surface.
function consoleTop(p: Parts) {
  const pitch = 0.24
  const along = Math.cos(pitch),
    rise = Math.sin(pitch)
  const panel = (x: number, z: number, y: number): [number, number, number] => [
    x,
    1.121 + z * rise + y * along,
    0.485 + z * along - y * rise,
  ]
  p.box('lacquer', black, [0, 1.1, 0.542], [0.124, 0.043, 0.076])
  p.box('alloy', steel, panel(0, 0, 0), [0.146, 0.018, 0.228], [-pitch, 0, 0], 'console-frame')
  p.box('lacquer', black, panel(0, 0, 0.01), [0.139, 0.004, 0.22], [-pitch, 0, 0])
  p.box('display', 0x12283b, panel(0, 0.013, 0.013), [0.123, 0.003, 0.162], [-pitch, 0, 0])
  for (const s of [-1, 1]) {
    p.box(
      'display',
      s < 0 ? 0x6eb1bd : 0xbf915c,
      panel(s * 0.03, 0.074, 0.015),
      [0.049, 0.002, 0.012],
      [-pitch, 0, 0],
    )
    p.box(
      'lacquer',
      s < 0 ? 0x22758f : 0xb4703e,
      panel(s * 0.031, -0.088, 0.016),
      [0.046, 0.008, 0.024],
      [-pitch, 0, 0],
    )
  }
  // Same hardware masks as the audience display. The operator sees the
  // opposite face of the desk, so increasing screen X goes towards -X.
  for (let digit = 0; digit < 4; digit++) {
    const x = (digit < 2 ? -0.031 : 0.031) + (digit % 2 === 0 ? 0.011 : -0.011)
    for (const [dx, dy] of segments) {
      segment(
        p,
        panel(x - dx * 0.0078, 0.014 + dy * 0.017, 0.0153),
        dx === 0 ? [0.0149, 0.003, 0.002] : [0.003, 0.0163, 0.002],
        -Math.PI / 2 - pitch,
      )
    }
  }
  for (const sign of [-1, 1])
    segment(
      p,
      panel(sign * 0.031, -0.036, 0.0153),
      [0.037, 0.007, 0.002],
      -Math.PI / 2 - pitch,
    )
  p.box('lacquer', black, [0.363, 1.095, 0.608], [0.082, 0.026, 0.108])
  p.box('display', 0x689b8a, [0.363, 1.109, 0.572], [0.016, 0.003, 0.004])
  p.solid('round', 'alloy', steel, [0.363, 1.12, 0.629], [0.026, 0.032, 0.026])
  const bend: [number, number, number] = [0.335, 1.37, 0.621]
  const sweep: [number, number, number] = [0.205, 1.413, 0.615]
  const tip: [number, number, number] = [0.165, 1.425, 0.385]
  p.span('lacquer', black, [0.363, 1.128, 0.629], bend, 0.009, 0.009, 'wire')
  p.span('lacquer', black, bend, sweep, 0.009, 0.009, 'wire')
  p.span('lacquer', black, sweep, tip, 0.009, 0.009, 'wire')
  p.solid('oval', 'fabric', black, sweep, [0.013, 0.013, 0.013])
  p.solid('oval', 'fabric', black, bend, [0.013, 0.013, 0.013])
  p.solid('oval', 'fabric', 0x141821, tip, [0.036, 0.075, 0.037], [-0.62, 0, 0.665], 'desk-mic')
}

function desk(p: Parts, head: Joint[], arms: SignalArm[], venue: Venue) {
  official(p, head, arms)
  p.box('lacquer', black, [0, 1.06, 0.493], [0.921, 0.044, 0.355])
  p.solid('cabinet', 'casing', 0xffffff, [0, 0, 0], [1, 1, 1], undefined, 'umpire-desk')
  p.box('alloy', steel, [0, 1.036, 0.665], [0.912, 0.012, 0.015])
  // A raised, unlit badge leaves the service indicator as the brightest
  // element. Seat the open backs inside the opaque fascia, like the apron.
  p.solid(
    'RUYE MIZ',
    'lacquer',
    0x97aab8,
    [0, 0.385, 0.654],
    [0.084, 0.076, 0.005],
    undefined,
    'cabinet-badge',
  )
  p.box('lacquer', venue.accent, [0, 0.492, 0.654], [0.78, 0.015, 0.006])
  // Paired louvres above the kick plate.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      p.box('lacquer', black, [side * 0.162, 0.194 + i * 0.023, 0.654], [0.269, 0.016, 0.01], [0.39, 0, 0])
    }
  }
  for (const s of [-1, 1]) {
    p.box('alloy', steel, [s * 0.431, 0.526, 0.472], [0.034, 1.05, 0.317])
    p.box('lacquer', black, [s * 0.431, 0.032, 0.479], [0.075, 0.064, 0.385])
  }
  // Recessed instrument surround with a narrow shadow gap.
  p.box('alloy', 0x65758b, [0, 0.786, 0.656], [0.772, 0.431, 0.019])
  p.box('lacquer', black, [0, 0.792, 0.664], [0.742, 0.402, 0.028])
  p.box('lacquer', black, [0, 1.002, 0.669], [0.795, 0.016, 0.053])
  p.box('alloy', steel, [0, 0.825, 0.679], [0.005, 0.255, 0.004])
  p.box('alloy', steel, [0, 0.707, 0.679], [0.647, 0.004, 0.004])
  // Looking into the desk from the table, player 0 (+Z) is on the left.
  // Four large point digits followed by two half-height game counters.
  for (let d = 0; d < 6; d++) {
    const small = d >= 4
    const scale = small ? 0.45 : 1
    const x = small ? (d === 4 ? -0.064 : 0.064) : (d - 1.5) * 0.141 + (d < 2 ? -0.035 : 0.035)
    const y = small ? 0.65 : 0.845
    for (const [dx, dy] of segments) {
      segment(
        p,
        [x + dx * 0.044 * scale, y + dy * 0.092 * scale, 0.6805],
        dx === 0 ? [0.084 * scale, 0.019 * scale, 0.006] : [0.019 * scale, 0.088 * scale, 0.006],
      )
    }
  }
  // The next two lamps are a separate, persistent cue for the server.
  for (const sign of [-1, 1]) {
    p.box('lacquer', 0x1b2733, [sign * 0.232, 0.649, 0.679], [0.165, 0.045, 0.003])
    segment(p, [sign * 0.232, 0.649, 0.682], [0.14, 0.025, 0.004])
  }
  consoleTop(p)
}

function towelBoxes(p: Parts, venue: Venue) {
  for (const s of [-1, 1]) {
    const x = s * 1.069
    p.box('vinyl', black, [x, 0.024, 0.315], [0.39, 0.048, 0.404])
    p.box('lacquer', 0x1e2b3e, [x, 0.271, 0.315], [0.417, 0.446, 0.43])
    p.box('lacquer', black, [x, 0.415, 0.532], [0.188, 0.057, 0.007])
    p.box('alloy', steel, [x, 0.441, 0.536], [0.188, 0.011, 0.014])
    p.box('vinyl', black, [x, 0.495, 0.315], [0.395, 0.014, 0.412])
    for (const r of [-1, 1]) {
      p.box('lacquer', venue.accent, [x + r * 0.204, 0.514, 0.315], [0.017, 0.055, 0.427])
      p.box('lacquer', venue.accent, [x, 0.514, 0.315 + r * 0.206], [0.402, 0.055, 0.016])
    }
    for (let i = 0; i < 3; i++)
      p.solid(
        'towel',
        'terry',
        i === 1 ? (s > 0 ? 0x4b8e93 : 0xb07c51) : 0xa4adb2,
        [x + 0.005 * i, 0.521 + i * 0.038, 0.322 - 0.006 * i],
        [1, 1, 1],
        [0, (i === 1 ? 0 : Math.PI) + s * 0.037 * i, 0],
        'folded-towels',
      )
  }
}

export function makeProduction(p: Parts, venue: Venue) {
  const head: Joint[] = [],
    arms: SignalArm[] = []
  boundaries(p, (_, side) => {
    if (side % 2 === 0) cameraPlatform(p)
    else if (side === 1) desk(p, head, arms, venue)
    else towelBoxes(p, venue)
  })
  return { head, arms }
}

// Each bit is one physical segment, clockwise from the top, then the middle.
const masks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
export function bindScore(mesh: InstancedMesh) {
  const color = new Color()
  const current = new Int16Array(6).fill(-1)
  let previousServer = -2
  function update({
    score,
    games,
    server,
    phase,
  }: Pick<Snapshot, 'score' | 'games' | 'server' | 'phase'>) {
    let changed = false
    for (let d = 0; d < 6; d++) {
      const side = d >= 4 ? d - 4 : d >> 1
      const value = d >= 4 ? (games?.[side] ?? 0) : score[side]!
      const blank =
        !Number.isInteger(value) ||
        value < 0 ||
        value > (d >= 4 ? 9 : 99) ||
        (d < 4 && d % 2 === 0 && value < 10)
      const digit = d < 4 && d % 2 === 0 ? Math.floor(value / 10) : value % 10
      const mask = blank ? 0 : masks[digit]!
      if (mask === current[d]) continue
      current[d] = mask
      changed = true
      for (let i = 0; i < 7; i++) {
        const tint = mask & (1 << i) ? (side === 0 ? 0x94e3de : 0xe6ae75) : 0x0d141c
        mesh.setColorAt(d * 7 + i, color.setHex(tint))
        if (d < 4) mesh.setColorAt(44 + d * 7 + i, color)
      }
    }
    const active = phase === 'game' || phase === 'match' || (server !== 0 && server !== 1) ? -1 : server
    if (active !== previousServer) {
      previousServer = active
      changed = true
      for (let i = 0; i < 2; i++) {
        mesh.setColorAt(42 + i, color.setHex(active === i ? 0xe1ee94 : 0x17212d))
        mesh.setColorAt(72 + i, color)
      }
    }
    if (changed) mesh.instanceColor!.needsUpdate = true
  }
  update({ score: [0, 0], games: [0, 0], server: 0, phase: 'ready' })
  return update
}
