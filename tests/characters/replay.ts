import { cases } from './cases'
import { Matrix4, Vector3, type Object3D } from 'three'
import type { Athlete, CharacterModule } from '../../src/characters'
import {
  HZ,
  type InputCommand,
  type Snapshot,
  type StudioEvent,
  type StudioContext,
  type CreateModule,
} from '../../src/contracts'

/** Check rigidly weighted skin vertices against the live handle, independently
 * of the wrist node. This catches a misplaced bind or a stale mesh update. */
export function measureGrip(athlete: Athlete, paddle: Object3D) {
  const {
    skeleton,
    bones,
    meshes: { skin },
  } = athlete
  const index = skeleton.bones.indexOf(bones.rightHand)
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const handle = new Matrix4()
    .makeTranslation(0, -0.13, 0)
    .premultiply(paddle.matrixWorld)
  // Independent athlete bind landmark. Do not derive this from the
  // skeleton inverse being tested, or an erroneous inverse cancels out.
  const desired = handle
    .clone()
    .multiply(new Matrix4().makeTranslation(0.305, -0.887, -0.02))
  const vertex = new Vector3(),
    target = new Vector3()
  let count = 0,
    max = 0
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== index || skinWeight.getX(i) !== 1) continue
    target.fromBufferAttribute(position, i).applyMatrix4(desired)
    skin.getVertexPosition(i, vertex).applyMatrix4(skin.matrixWorld)
    max = Math.max(max, vertex.distanceTo(target))
    count++
  }
  if (!count || !Number.isFinite(max)) throw new Error('Missing grip surface')
  return { count, max }
}

interface Engine {
  reset(seed: number): Snapshot
  step(input: InputCommand): { state: Snapshot; events: StudioEvent[] }
}

/** Reproduce a QA service in the browser with the real WASM,
 * animation and match paddles. Fail if any required department is absent. */
export async function replay(
  ctx: StudioContext,
  characters: CharacterModule,
  tick: number,
  cloth = false,
  scenario = 'opening',
  stride: 1 | 4 = 4,
  draw?: (snapshot: Snapshot) => Promise<void>,
) {
  const bridge = import.meta.glob<{ loadEngine: () => Promise<Engine> }>(
    '../../src/app/engine.ts',
  )
  const grips = import.meta.glob<{ paddles: CreateModule }>(
    '../../src/app/paddles.ts',
  )
  const rigs = import.meta.glob<{ createModule: CreateModule }>(
    '../../src/animation/index.ts',
  )
  if (!Number.isInteger(tick) || tick < 0 || tick > 720 || tick % stride)
    throw new Error('Invalid stop tick for the selected frame rate')
  const engine = await (await bridge['../../src/app/engine.ts']()).loadEngine()
  const animation = (await rigs['../../src/animation/index.ts']()).createModule(
    ctx,
  )
  const paddles = (await grips['../../src/app/paddles.ts']()).paddles(ctx)
  const active = [characters, animation, paddles]
  if (cloth) {
    const fabric = await import('../../src/cloth')
    active.push(fabric.createModule(ctx))
  }
  for (const part of active) part.resize?.(innerWidth, innerHeight, 1)
  const choice = cases.find((c) => c.name === scenario)
  if (!choice) throw Error('Unknown service replay')
  let state = engine.reset(choice.seed)
  const handles = characters.athletes.map((_, i) =>
    ctx.scene.getObjectByName('Match paddle ' + i)!,
  )
  ctx.canvas.dataset.cloth = String(cloth)
  let maximum = 0,
    worst = 0,
    samples = 0
  for (let i = 0; i <= tick; i++) {
    if (i > 0) {
      const command = {
        moveX: 0,
        moveZ: 0,
        aimX: choice.x,
        aimZ: choice.z,
        power: choice.power,
        spin: 0.1,
        swing: (i - 1) % 80 === 66 + choice.delay,
        serve: i === 1,
      }
      for (const part of active) part.input?.(command, state)
      const packet = engine.step(command)
      state = packet.state
      for (const event of packet.events)
        for (const part of active) part.event?.(event, state)
    }
    if (i % stride) continue
    for (const part of active) part.frame?.(state, stride / HZ, 0)
    ctx.scene.updateMatrixWorld(true)
    if (draw) await draw(state)
    if (state.phase !== 'rally') continue
    for (const [side, athlete] of characters.athletes.entries()) {
      const { max } = measureGrip(athlete, handles[side])
      if (max > maximum) {
        maximum = max
        worst = i
      }
      samples++
    }
  }
  ctx.canvas.dataset.trace = JSON.stringify({
    maximum,
    worst,
    samples,
    tick,
    phase: state.phase,
    grips: characters.athletes.map((a, i) => measureGrip(a, handles[i])),
  })
  return state
}
