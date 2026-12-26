import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { Snapshot, StudioEvent } from '../../src/contracts'
import { Court } from '../../src/audio/court'
import { CourtView } from '../../src/audio/view'

function lens(x: number, z: number) {
  const camera = new PerspectiveCamera(26, 16 / 9, 0.04, 120)
  camera.position.set(x, 6.2, z)
  camera.lookAt(0, 0.85, 0)
  camera.updateMatrixWorld()
  return camera
}

const strike: StudioEvent = {
  kind: 'paddle', tick: 100, position: { x: -0.19, y: 1.05, z: 1.8 }, speed: 10, side: 0,
}

it('locates live racket contacts on the same side as each active camera', () => {
  for (const camera of [lens(12, -0.47), lens(-1.75, 6.18), lens(-0.3, 3.8)]) {
    const court = new Court()
    court.listen(camera)
    for (const side of [0, 1] as const) {
      const position = { ...strike.position, z: side === 0 ? 1.8 : -1.8 }
      const sound = court.event({ ...strike, position, side, tick: 100 + side * 60 }, {} as Snapshot)!
      const screen = new Vector3().copy(position).project(camera)
      expect(sound.pan).toBeCloseTo(screen.x, 6)
    }
  }
})

it('uses bounded panning and preserves a copied lens through later camera changes', () => {
  const view = new CourtView()
  const point = { x: 0, y: 1, z: 2 }
  expect(view.pan(point, 0.2)).toBe(0.2)
  const camera = lens(12, 0)
  view.follow(camera)
  const original = view.pan(point, 0)
  camera.position.x = -12
  camera.lookAt(0, 0.85, 0)
  camera.updateMatrixWorld()
  expect(view.pan(point, 0)).toBe(original)
  view.follow(camera)
  expect(view.pan(point, 0)).toBeCloseTo(-original)
  expect(view.pan({ ...point, z: 50 }, 0)).toBe(0.82)
  expect(view.pan({ ...point, x: -50 }, 0.2)).toBe(0.2)
})

it('keeps both shoe sources with their athletes when the camera crosses the court', () => {
  const court = new Court()
  const camera = lens(12, -0.47)
  court.listen(camera)
  const collected: number[] = []
  for (let tick = 0; tick < 90; tick++) {
    const players = [2, -2].map(z => ({ position: { x: tick / 240, y: 0, z } }))
    const state = { tick, phase: 'rally', players } as Snapshot
    court.step(state, sound => { if (sound.cue === 'shoe') collected.push(sound.pan) })
  }
  expect(collected).toHaveLength(2)
  expect(collected[0]).toBeLessThan(-0.2)
  expect(collected[1]).toBeGreaterThan(0.2)
})

it('keeps sideline ends equally distant and changes depth only with microphone direction', () => {
  const at = (camera: PerspectiveCamera, x: number, z: number) => {
    const court = new Court()
    court.listen(camera)
    return court.event({ ...strike, position: { x, y: 1, z } }, {} as Snapshot)!
  }
  const side = lens(12, 0)
  expect(at(side, 0, 1.8).gain).toBeCloseTo(at(side, 0, -1.8).gain)
  const near = at(side, 1, 0)
  expect(near.gain).toBeGreaterThan(at(side, -1, 0).gain)
  expect(near.room).toBeLessThan(at(side, -1, 0).room!)
  side.zoom = 3
  side.updateProjectionMatrix()
  expect(at(side, 1, 0).gain).toBe(near.gain)
  expect(at(lens(0, 4), 0, 1.8).gain).toBeGreaterThan(at(lens(0, 4), 0, -1.8).gain)
})

it('gives only a bounded early sector cue towards the scoring end', () => {
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const reaction = (x: number, side: 0 | 1) => {
    const court = new Court()
    court.listen(lens(x, 0))
    const state = { phase: 'point', players, score: [10, 10] } as Snapshot
    return court.event({ ...strike, kind: 'point', side }, state)!
  }
  const left = reaction(12, 0)
  const right = reaction(12, 1)
  expect(left.pan).toBeLessThan(-0.1)
  expect(right.pan).toBeGreaterThan(0.1)
  expect(right.pan).toBeLessThanOrEqual(0.24)
  expect(left.gain).toBe(right.gain)
  expect(reaction(-12, 1).pan).toBeCloseTo(left.pan)
})

it('bounds distance colour and leaves a close strike clear', () => {
  const court = new Court()
  court.listen(lens(12, 0))
  function treble(x: number, tick: number) {
    const position = { x, y: 1, z: 0 }
    return court.event({ ...strike, tick, position }, {} as Snapshot)!.trebleDb!
  }
  expect(treble(2, 20)).toBeCloseTo(0)
  expect(treble(0, 40)).toBeCloseTo(-1.36)
  expect(treble(-50, 60)).toBeCloseTo(-4.08)
})
