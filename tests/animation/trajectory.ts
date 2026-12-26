import { Euler, Quaternion } from 'three'
import { HZ, type PlayerState } from '../../src/contracts'
import { strokes, type Stroke } from '../../src/animation'

// Scripted blade centre positions in metres and roll in radians. Only the
// inspection harness generates these poses. Runtime follows the engine.
type Key = [number, number, number, number]
const ready: Key = [0.25, 1.16, -0.43, 0.32]
const paths: Record<Stroke, [Key, Key, Key]> = {
  forehand: [
    [0.6, 1.05, -0.1, 0.59],
    [0.53, 1.19, -0.58, 0.46],
    [-0.07, 1.49, -0.46, -0.64],
  ],
  backhand: [
    [-0.14, 1.05, -0.29, -0.41],
    [-0.21, 1.15, -0.57, -0.32],
    [0.16, 1.4, -0.58, 0.3],
  ],
  serve: [
    [0.46, 1.21, -0.19, 0.56],
    [0.28, 1.01, -0.48, 0.71],
    [-0.06, 1.1, -0.49, -0.22],
  ],
  chop: [
    [0.48, 1.46, -0.2, 0.33],
    [0.5, 1.01, -0.49, 0.52],
    [0.33, 0.87, -0.48, 0.36],
  ],
  block: [
    [0.19, 1.16, -0.39, -0.15],
    [0.05, 1.21, -0.55, -0.22],
    [0.09, 1.24, -0.61, -0.14],
  ],
  smash: [
    [0.6, 1.67, 0, 0.79],
    [0.58, 1.59, -0.57, 0.55],
    [0.03, 1.05, -0.53, -0.38],
  ],
}

export function swing(player: PlayerState, action: Stroke, tick: number) {
  const [lead, peak, finish, settle] = strokes[action]
  const t = (tick - HZ) / HZ
  const keys = [ready, ...paths[action], ready]
  const times = [-lead, -peak, 0, finish, settle]
  let i = 0
  while (i < 3 && t > times[i + 1]) i++
  let f = Math.max(0, Math.min(1, (t - times[i]) / (times[i + 1] - times[i])))
  // Preserve speed across impact. Ease at direction changes.
  f = i === 1 ? f * f : i === 2 ? f * (2 - f) : f * f * (3 - 2 * f)
  const key = keys[i].map((n, j) => n + (keys[i + 1][j] - n) * f)
  const { position: p } = player
  player.paddle = { x: p.x + key[0], y: p.y + key[1], z: p.z + key[2] }
  const q = new Quaternion().setFromEuler(new Euler(-0.18, Math.PI, key[3], 'YXZ'))
  player.rotation = { x: q.x, y: q.y, z: q.z, w: q.w }
}
