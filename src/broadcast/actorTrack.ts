import { Quaternion, Scene, Vector3, type Object3D } from 'three'
import { DT, HZ, type CreateModule, type InputCommand, type Snapshot, type StudioContext, type StudioEvent } from '../contracts'
import type { ReplayBuffer } from './replay'
import { adjacentPoses } from './pose'

export interface AnimationCues {
  contacts: WeakMap<Snapshot, StudioEvent[]>
  swings: WeakMap<Snapshot, InputCommand>
}

/**
 * Solve the recorded animation cues in chronological order on a detached
 * pair of control rigs. The live solver is stateful (foot plants, service
 * and recovery). Running it backwards would destroy the held live pose.
 * No meshes, gameplay listeners, renderer or extra animation loop here.
 */
export function actorTrack(ctx: StudioContext, create: CreateModule, history: ReplayBuffer<Snapshot>,
  cues: AnimationCues, end: number) {
  const segment = history.segmentAt(end, adjacentPoses)
  if (!segment) return
  const scene = new Scene()
  const solver = create({ ...ctx, scene })
  let linked = false
  try {
    const roots: Object3D[] = []
    const source: Object3D[] = []
    const target: Object3D[] = []
    for (const side of [0, 1]) {
      const name = 'studio.animation.' + side
      const from = scene.getObjectByName(name)
      const to = ctx.scene.getObjectByName(name)
      if (!from || !to) return
      roots.push(to)
      from.traverse(object => {
        const node = to.getObjectByName(object.name)
        if (node) {
          source.push(object)
          target.push(node)
        }
      })
    }

    const first = Math.round(segment.first * HZ)
    const last = segment.frame.tick
    const stride = source.length * 7
    const poses = new Float32Array((last - first + 1) * stride)
    const saved = new Float64Array(stride)
    function store(nodes: Object3D[], out: Float32Array | Float64Array, offset: number) {
      for (const node of nodes) {
        node.position.toArray(out, offset)
        node.quaternion.toArray(out, offset + 3)
        offset += 7
      }
    }
    store(target, saved, 0)
    // Solve only as far as the requested sample. Paying for a complete
    // four-second clip before the first paint stalls the pause menu.
    const tape = history.pin(segment.first, end)
    let solved = first - 1
    function advance(through: number) {
      while (solved < through) {
        const state = tape.sample(++solved / HZ)!.before
        const contacts = cues.contacts.get(state)
        if (contacts) for (const e of contacts) solver.event?.(e, state)
        solver.frame?.(state, DT, 0)
        store(source, poses, (solved - first) * stride)
        const command = cues.swings.get(state)
        if (command) solver.input?.(command, state)
      }
    }

    const position = new Vector3()
    const rotation = new Quaternion()
    function apply(data: Float32Array | Float64Array, offset: number, alpha: number) {
      for (const node of target) {
        node.position.fromArray(data, offset)
        node.quaternion.fromArray(data, offset + 3)
        if (alpha > 0) {
          node.position.lerp(position.fromArray(data, offset + stride), alpha)
          node.quaternion.slerp(rotation.fromArray(data, offset + stride + 3), alpha)
        }
        offset += 7
      }
      for (const root of roots) root.updateMatrixWorld(true)
    }
    linked = true
    return {
      frame(tick: number, alpha: number) {
        advance(alpha > 0 && tick < last ? tick + 1 : tick)
        apply(poses, (tick - first) * stride, tick < last ? alpha : 0)
      },
      restore() {
        apply(saved, 0, 0)
        solver.dispose?.()
      },
    }
  } finally {
    if (!linked) solver.dispose?.()
  }
}
