import { Quaternion } from 'three'
import type { PlayerState, Quat, Snapshot, Vec3 } from '../contracts'
import type { ReplayFrame } from './replay'

function mix(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  }
}

function rotation(a: Quat, b: Quat, t: number): Quat {
  const start = new Quaternion().copy(a).normalize()
  const end = new Quaternion().copy(b).normalize()
  const { x, y, z, w } = start.slerp(end, t)
  return { x, y, z, w }
}

function interpolatePlayer(a: PlayerState, b: PlayerState, t: number): PlayerState {
  return {
    position: mix(a.position, b.position, t),
    paddle: mix(a.paddle, b.paddle, t),
    rotation: rotation(a.rotation, b.rotation, t),
  }
}

export function adjacentPoses(a: Snapshot, b: Snapshot) {
  return a.tick + 1 === b.tick && a.phase === b.phase && a.server === b.server &&
    a.score[0] === b.score[0] && a.score[1] === b.score[1] &&
    a.games[0] === b.games[0] && a.games[1] === b.games[1]
}

/** Build a detached, display-only pose. Never feed this back to the engine. */
export function replayPose({ before, after, mix: fraction }: ReplayFrame<Snapshot>): Snapshot {
  // Subtracting the lead-in can place an exact camera cut a few ULPs
  // before its native tick. Keep the displayed tick and pose together.
  const a = fraction >= 1 || (fraction > 1 - 1e-8 && adjacentPoses(before, after)) ? after : before
  const b = after
  // No interpolation across point boundaries or gaps in a per-tick recording.
  const t = adjacentPoses(a, b) ? fraction : 0
  return {
    tick: a.tick, phase: a.phase, server: a.server, games: [...a.games], score: [...a.score],
    ball: {
      position: mix(a.ball.position, b.ball.position, t),
      velocity: mix(a.ball.velocity, b.ball.velocity, t),
      spin: mix(a.ball.spin, b.ball.spin, t),
    },
    players: [interpolatePlayer(a.players[0], b.players[0], t), interpolatePlayer(a.players[1], b.players[1], t)],
  }
}
