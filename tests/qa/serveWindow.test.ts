import { expect, onTestFinished, test } from 'vitest'
import type { InputCommand, Phase, Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/controls'

// Exercise the same pre-step and post-step hooks as the host. No WebGL or
// browser clock is needed to distinguish an edge before a frame from one after.
function court(search = '') {
  const bumper = { pressed: false, value: 0 }
  const pad = { connected: true, index: 0, mapping: 'standard', axes: [], buttons: { 5: bumper } }
  const win = Object.assign(new EventTarget(), {
    performance, location: { search }, navigator: { getGamepads: () => [pad] },
  })
  const doc = Object.assign(new EventTarget(), {
    defaultView: win, hasFocus: () => true, createElement: () => ({
      style: {}, classList: { toggle() {} }, setAttribute() {}, append() {}, remove() {},
    }),
  })
  const canvas = new EventTarget()
  const context = { root: { ownerDocument: doc, append() {} }, canvas } as unknown as StudioContext
  const controls = createModule(context, { touch: 'never' })
  onTestFinished(() => controls.dispose!())
  function key(type: 'keydown' | 'keyup', code = 'Space') {
    // The court has no interactive ancestor to consume keyboard shortcuts.
    win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, composedPath: () => [] }))
  }
  function input(tick: number, phase: Phase = 'ready') {
    const command = {} as InputCommand
    controls.input!(command, { tick, phase, server: 0 } as Snapshot)
    return command
  }
  function frame(tick: number, phase: Phase = 'ready') {
    controls.frame!({ tick, phase, server: 0 } as Snapshot, 0, 0)
  }
  return { input, frame, key, bumper, win, canvas }
}

test.each(['point', 'game'] as const)('accepts Space on the first ready frame after a %s', phase => {
  const { input, frame, key } = court()
  input(719, phase)
  frame(720)
  key('keydown')
  expect(input(720).power).toBeGreaterThan(0)
  key('keyup')
  expect(input(721)).toMatchObject({ serve: true, swing: false })
  expect(input(722, 'rally').serve).toBe(false)
})

test.each(['rally', 'match'] as const)('accepts a fresh serve between a %s restart and tick one', phase => {
  const { input, frame, key } = court()
  input(900, phase)
  frame(0)
  key('keydown')
  key('keyup')
  expect(input(0).serve).toBe(true)
  expect(input(1, 'rally').serve).toBe(false)
})

test('does not carry a pending serve, movement or aim into a reset', () => {
  const { input, frame, key } = court()
  input(900)
  key('keydown', 'KeyD')
  key('keydown', 'ArrowRight')
  key('keydown')
  key('keyup')
  frame(0)
  expect(input(0)).toMatchObject({ moveX: 0, aimX: 0, serve: false, power: 0 })
})

test('a second frame at tick zero preserves a new tap and drops the previous selection', () => {
  const { input, frame, key } = court('?controlMode=tap')
  input(800)
  key('keydown', 'ArrowDown')
  key('keyup', 'ArrowDown')
  frame(0)
  key('keydown', 'KeyE')
  key('keyup', 'KeyE')
  key('keydown')
  frame(0)
  expect(input(0)).toMatchObject({ serve: true, spin: 1, aimZ: 0 })
  key('keyup')
  expect(input(1, 'rally').serve).toBe(false)
})

test('distinguishes a held bumper through the break from a new press on the cue', () => {
  const { input, frame, bumper } = court()
  input(239, 'point')
  bumper.pressed = true
  frame(240)
  bumper.pressed = false
  expect(input(240).serve).toBe(false)
  input(959, 'point')
  frame(960)
  bumper.pressed = true
  expect(input(960).power).toBeGreaterThan(0)
  bumper.pressed = false
  expect(input(961).serve).toBe(true)
})

test.each([
  ['win', 'blur', 'focus'],
  ['canvas', 'webglcontextlost', 'webglcontextrestored'],
] as const)('a ready frame respects %s suspension on %s', (target, suspend, restore) => {
  const controls = court()
  const { input, frame, key } = controls
  input(719, 'point')
  controls[target].dispatchEvent(new Event(suspend))
  frame(720)
  key('keydown')
  expect(input(720).power).toBe(0)
  controls[target].dispatchEvent(new Event(restore))
  key('keyup')
  expect(input(721).serve).toBe(false)
  key('keydown')
  key('keyup')
  expect(input(722).serve).toBe(true)
})
