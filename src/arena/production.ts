import { Color, type InstancedMesh } from 'three'
import type { Parts } from './batches'
import { boundaries } from './court'

const black = 0x111827,
  steel = 0x586473,
  cyan = 0x328e98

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
    p.span('alloy', black, [0, deck + 0.374, -2.39], [s * 0.4, deck + 0.255, -2.13], 0.021)
  }
  p.span('alloy', steel, [0, deck + 0.93, -2.4], [0, deck + 0.012, -2.93], 0.061)
  p.solid('round', 'lacquer', black, [0, deck + 0.687, -2.412], [0.13, 0.737, 0.13])
  p.solid('round', 'alloy', steel, [0, deck + 1.036, -2.412], [0.289, 0.15, 0.289])
  p.box('lacquer', black, [0, deck + 1.268, -2.372], [0.317, 0.311, 0.61], [0.126, 0, 0])
  for (let i = 0; i < 7; i++) {
    p.solid(
      'round',
      i === 5 ? 'alloy' : 'lacquer',
      i === 5 ? cyan : 0x1b2635,
      [0, deck + 1.23 - i * 0.006, -2.073 + i * 0.046],
      [i % 2 === 0 ? 0.205 : 0.218, 0.051, i % 2 === 0 ? 0.205 : 0.218],
      [Math.PI / 2 + 0.126, 0, 0],
    )
  }
  p.solid(
    'round',
    'alloy',
    0x1d4565,
    [0, deck + 1.188, -1.766],
    [0.17, 0.018, 0.17],
    [Math.PI / 2 + 0.126, 0, 0],
  )
  p.box('lacquer', black, [0, deck + 1.474, -2.498], [0.295, 0.182, 0.069], [-0.16, 0, 0])
  p.box('diode', 0x974033, [0, deck + 1.448, -2.332], [0.067, 0.029, 0.032])
  p.span('alloy', steel, [0.124, deck + 1.026, -2.496], [0.37, deck + 0.984, -2.889], 0.024)
}

function official(p: Parts) {
  const skin = 0x996447,
    suit = 0x222e43
  p.box('lacquer', black, [0, 0.88, 0.19], [0.46, 0.079, 0.386])
  p.box('lacquer', suit, [0, 1.142, 0.031], [0.443, 0.503, 0.058])
  p.box('alloy', steel, [0, 0.456, 0.19], [0.119, 0.84, 0.119])
  p.solid('round', 'lacquer', black, [0, 0.03, 0.251], [0.479, 0.06, 0.479])
  p.solid('shirt', 'fabric', suit, [0, 1.192, 0.186], [0.431, 0.558, 0.28], [0.081, 0, 0])
  p.solid('limb', 'fabric', skin, [0, 1.478, 0.22], [0.121, 0.139, 0.11])
  p.solid('head', 'face', skin, [0, 1.607, 0.228], [0.167, 0.231, 0.201], [0.126, 0, 0])
  p.solid('hair', 'fabric', 0x302726, [0, 1.642, 0.209], [0.198, 0.22, 0.222], [-0.133, 0, 0])
  p.solid('oval', 'fabric', 0x884f3c, [0, 1.542, 0.319], [0.045, 0.009, 0.014])
  p.solid('oval', 'fabric', skin, [0, 1.568, 0.336], [0.028, 0.032, 0.038])
  p.box('fabric', 0xabb8c1, [0, 1.351, 0.342], [0.068, 0.126, 0.012], [0.15, 0, 0])
  p.box('fabric', cyan, [0, 1.341, 0.35], [0.026, 0.127, 0.011], [0.15, 0, 0])
  for (const s of [-1, 1]) {
    p.solid('oval', 'fabric', skin, [s * 0.076, 1.593, 0.227], [0.026, 0.058, 0.034])
    p.solid('oval', 'fabric', 0x301d1c, [s * 0.033, 1.598, 0.313], [0.021, 0.008, 0.013])
    p.span('fabric', 0x3c2420, [s * 0.014, 1.61, 0.324], [s * 0.05, 1.612, 0.303], 0.006, 0.006)
    p.span('fabric', 0x959fa7, [s * 0.052, 1.459, 0.274], [s * 0.029, 1.392, 0.342], 0.043, 0.018)
    p.span('fabric', 0x32415a, [s * 0.081, 1.438, 0.293], [s * 0.02, 1.264, 0.339], 0.036, 0.018)
    p.solid('leg', 'fabric', black, [s * 0.111, 0.455, 0.12], [1, 1, 1])
    p.span('fabric', suit, [s * 0.177, 1.42, 0.202], [s * 0.229, 1.135, 0.266], 0.121, 0.139, 'limb')
    p.span('fabric', suit, [s * 0.229, 1.135, 0.266], [s * 0.13, 1.108, 0.477], 0.096, 0.091, 'limb')
    p.solid('oval', 'fabric', skin, [s * 0.12, 1.11, 0.5], [0.083, 0.066, 0.109])
    for (let finger = 0; finger < 4; finger++)
      p.solid(
        'oval',
        'fabric',
        skin,
        [s * (0.093 + finger * 0.015), 1.092, 0.549 - 0.003 * finger],
        [0.021, 0.022, 0.066],
      )
  }
  p.box('alloy', steel, [0, 0.449, 0.521], [0.463, 0.036, 0.214])
  p.box('alloy', steel, [0, 0.449, 0.342], [0.041, 0.032, 0.284])
}

function desk(p: Parts) {
  official(p)
  p.box('lacquer', black, [0, 1.06, 0.493], [0.921, 0.044, 0.355])
  p.box('lacquer', 0x192d42, [0, 0.519, 0.616], [0.898, 1.038, 0.072], undefined, 'umpire-desk')
  p.box('lacquer', cyan, [0, 0.148, 0.656], [0.893, 0.019, 0.013])
  for (const s of [-1, 1]) {
    p.box('alloy', steel, [s * 0.431, 0.526, 0.472], [0.034, 1.05, 0.317])
    p.box('lacquer', black, [s * 0.431, 0.032, 0.479], [0.075, 0.064, 0.385])
  }
  p.box('lacquer', black, [0, 0.834, 0.664], [0.677, 0.264, 0.028])
  // Looking into the desk from the table, player 0 (+Z) is on the left.
  for (let d = 0; d < 4; d++) {
    const x = (d - 1.5) * 0.134 + (d < 2 ? -0.028 : 0.028)
    for (const [dx, dy] of [
      [0, 1],
      [1, 0.5],
      [1, -0.5],
      [0, -1],
      [-1, -0.5],
      [-1, 0.5],
      [0, 0],
    ]) {
      p.box(
        'display',
        0x121b28,
        [x + dx * 0.044, 0.834 + dy * 0.092, 0.681],
        dx === 0 ? [0.081, 0.013, 0.006] : [0.012, 0.076, 0.006],
        undefined,
        'score-digits',
      )
    }
  }
}

function towelBoxes(p: Parts) {
  for (const s of [-1, 1]) {
    const x = s * 1.069
    p.box('lacquer', 0x1e2b3e, [x, 0.247, 0.315], [0.417, 0.494, 0.43])
    p.box('vinyl', black, [x, 0.495, 0.315], [0.395, 0.014, 0.412])
    for (const r of [-1, 1]) {
      p.box('lacquer', cyan, [x + r * 0.204, 0.514, 0.315], [0.017, 0.055, 0.427])
      p.box('lacquer', cyan, [x, 0.514, 0.315 + r * 0.206], [0.402, 0.055, 0.016])
    }
    for (let i = 0; i < 3; i++)
      p.box(
        'fabric',
        i === 1 ? 0x47708b : 0x70818c,
        [x, 0.521 + i * 0.037, 0.322],
        [0.328, 0.042, 0.194],
        [0, 0.023 * i, 0],
      )
  }
}

export function makeProduction(p: Parts) {
  boundaries(p, (_, side) => {
    if (side % 2 === 0) cameraPlatform(p)
    else if (side === 1) desk(p)
    else towelBoxes(p)
  })
}

// Each bit is one physical segment, clockwise from the top, then the middle.
const masks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
export function bindScore(mesh: InstancedMesh) {
  let near = -1,
    far = -1
  const color = new Color()
  function update(a: number, b: number) {
    if (near === a && far === b) return
    near = a
    far = b
    for (let d = 0; d < 4; d++) {
      const value = d < 2 ? a : b
      const digit = d % 2 === 0 ? Math.floor(value / 10) : value % 10
      const blank = value > 99 || value < 0 || (d % 2 === 0 && digit === 0)
      const mask = blank ? 0 : masks[digit]!
      for (let i = 0; i < 7; i++) {
        const tint = mask & (1 << i) ? (d < 2 ? 0x94e3de : 0xe6ae75) : 0x101723
        mesh.setColorAt(d * 7 + i, color.setHex(tint))
      }
    }
    mesh.instanceColor!.needsUpdate = true
  }
  update(0, 0)
  return update
}
