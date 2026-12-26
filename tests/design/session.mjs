// Can also run in the Vite app using a private engine instance. Only the
// human player's controls are scripted. The CPU and score are native.
export function trainingSession(engine, design, controls, seed = 1) {
  const { createModule } = design
  const { keyboardLayout, PlayerInput, commandFor } = controls
  const api = createModule({ root: {} })
  const input = new PlayerInput()
  const settings = { handedness: 'left', guidance: 'practice' }
  api.configure(settings, 'depth')
  const check = (ok, detail) => { if (!ok) throw Error(detail) }
  let state = engine.reset(seed)
  let due = Infinity
  let incoming = false
  let points = 0
  let staleReady = 0
  const blocks = []
  for (let i = 1; i <= 200000; i++) {
    const time = i * 1000 / 240
    const key = (code, down) => input.button('keyboard', code, keyboardLayout[code], down, time)
    if (state.phase === 'ready' && state.server === 0) {
      key('Space', true)
      key('Space', false)
    }
    if (i === due - 14) key('KeyU', true)
    if (i === due) key('KeyU', false)
    const next = engine.step(commandFor(input.sample(time), state))
    state = next.state
    for (const event of next.events) {
      api.event(event, state)
      if (event.kind === 'paddle') incoming = event.side === 1
      if (event.kind === 'table' && event.position.z > 0 && incoming) {
        due = i + 15
        incoming = false
      }
      if (event.kind === 'point' || event.kind === 'let') {
        due = Infinity
        incoming = false
        input.cancel()
        if (event.kind === 'point') points++
      }
    }
    api.frame(state)
    if (!next.events.length && state.phase !== 'ready') continue
    const { practice, review, progress } = api.read()
    if (state.phase === 'rally') check(!api.coaching()?.progress, 'Progress interrupted a live rally')
    if (practice.complete && (state.phase === 'ready' || state.phase === 'match')) {
      check(review && api.coaching()?.kind === 'review', 'Missing completed review')
      check(progress[0].blocks === blocks.length + 1, 'Duplicate block credit')
      blocks.push({ hits: practice.hits, atPoint: points, goal: practice.milestone?.goal })
      if (blocks.length === 3 || state.phase === 'match') break
      check(api.continuePractice(), 'Cannot continue at ready')
      check(!api.continuePractice(), 'Repeated command advanced twice')
      if (api.read().practice.canServe !== (state.server === 0)) staleReady++
    }
    if (state.phase === 'match') break
  }
  const restored = createModule({ root: {} })
  check(restored.restoreProgress(api.exportProgress()), 'Cannot restore completed blocks')
  check(restored.read().progress[0].blocks === blocks.length, 'Block count changed across restore')
  check(restored.read().practice === null, 'Restored a stale drill')
  api.dispose()
  restored.dispose()
  return { blocks, staleReady, points }
}
