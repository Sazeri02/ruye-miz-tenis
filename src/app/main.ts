import type { createHighlights } from '../broadcast'
import { attachCareer, type Career, type CareerAPI } from './careerHost'
import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { CreateModule, StudioContext, StudioModule } from '../contracts'
import { installMatchMenu, restartSeed, type TournamentAPI } from './tournamentHost'
import { loadEngine } from './engine'
import { startupPanel } from './startup'
import { createLoop } from './loop'
import { connectPresentation, type Monitor } from './adaptive'
import { framePacer } from './pacing'
import { display, stillPhase, type Presenter } from './display'
import { paddles } from './paddles'
import { matchBall } from './matchBall'
import { calibration, fallbackLights } from './calibration'

const root = document.querySelector<HTMLElement>('#app')!
const startup = startupPanel(root)
const factories = import.meta.glob<TournamentAPI & CareerAPI & {
  createModule?: CreateModule
  handlesTournament?: boolean
  createHighlights?: typeof createHighlights
}>(
  ['../*/index.ts', '!../contracts/index.ts', '!../app/index.ts'], { eager: true }
)
const order = ['design', 'perf', 'render', 'materials', 'arena', 'lighting',
  'controls', 'ai', 'animation', 'characters', 'cloth', 'broadcast', 'vfx', 'audio', 'tournament', 'career', 'ui']

async function boot(retry?: number) {
  const engine = await loadEngine(retry)
  const modules: StudioModule[] = []
  const loop = createLoop(engine, modules, 0)
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  } catch (error) {
    startup.showError('graphics', error)
    return
  }
  const pacer = framePacer(renderer.getContext() as WebGL2RenderingContext)
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100vw;height:100dvh'
  canvas.setAttribute('aria-label', 'Table tennis court')
  canvas.setAttribute('aria-busy', 'true')
  root.replaceChildren(canvas, startup.panel)
  const camera = new PerspectiveCamera(34, 1, 0.04, 120)
  camera.position.set(1.25, 2.35, 5.4)
  camera.lookAt(0, .72, 0)
  const ctx: StudioContext = { scene: new Scene(), camera, renderer, root, canvas }
  const sceneOnly = new Set<StudioModule>()
  const review = factories['../broadcast/index.ts']?.createHighlights?.(ctx, factories['../animation/index.ts']?.createModule)
  let animation: StudioModule | undefined
  let director: StudioModule | undefined
  let effects: (StudioModule & { replay?(rate?: number, dip?: number, sourceTime?: number): void }) | undefined
  let career: Career | undefined
  let monitor: Monitor | undefined
  let presenter: Presenter | undefined
  const tournament = factories['../tournament/index.ts']
  let still: 'live' | ReturnType<typeof stillPhase> = 'live'
  const actions = {
    review,
    setPaused(paused: boolean) {
      still = 'live'
      if (!paused) review?.stop()
      loop.setPaused(paused)
      canvas.dataset.paused = String(paused)
    },
    restart(seed?: number) {
      still = 'live'
      review?.stop()
      loop.restart(restartSeed(tournament, root, seed))
    }
  }
  let raf = 0
  const controller = new AbortController()
  const options = { signal: controller.signal }
  function stop() {
    if (controller.signal.aborted) return
    cancelAnimationFrame(raf)
    controller.abort()
    // A broken disposer must not hide the original error or strand other
    // modules with live listeners and an unresponsive canvas.
    function cleanup(release: () => void) {
      try { release() }
      catch (error) { console.error('Match cleanup failed', error) }
    }
    for (const m of modules.reverse()) cleanup(() => m.dispose?.())
    cleanup(pacer.clear)
    cleanup(() => renderer.dispose())
  }
  try {
    for (const name of order) {
      const create = factories['../' + name + '/index.ts']?.createModule
      if (create) {
        const install: (ctx: StudioContext, options?: object) => StudioModule = create
        if (name === 'ui') {
          if (review) modules.push({
            input: (command, state) => review.input(state, command),
            event: review.event,
            frame: review.observe,
            resize: review.resize,
          })

          if (career && root.querySelector('dialog.tt-career[open]')) {
            modules.push(attachCareer(ctx, career, actions, install,
              // Reconnect the broadcast's score measurement on each new
              // appearance, even if the viewport dimensions never changed.
              tournament?.fixtureSeed, factories['../career/index.ts'], () => screen.invalidate()))
            continue
          }
          // A single controller owns the slot. Leave it dormant in the career desk.
          const eligible = engine.competition && !!tournament?.createModule && !!tournament.openTournament
            && !root.querySelector('dialog.tt-career')
          if (factories['../ui/index.ts'].handlesTournament) {
            // The integrated v1 singles engine plays best of five. Partial
            // hosts have no format to advertise to the exhibition scoreboard.
            modules.push(install(ctx, { actions, competition: eligible, bestOf: engine.competition ? 5 : undefined }))
          } else {
            modules.push(installMatchMenu(ctx, actions, install, eligible ? tournament.openTournament : undefined))
          }
          continue
        }
        const extra =
          name === 'controls' ? { tuning: { serveBufferMs: 400 } } :
          name === 'perf' ? { target: canvas.clientWidth < 768 ? 'mobile' : 'desktop' } : undefined
        const module = install(ctx, extra)
        modules.push(module)
        if (['arena', 'render', 'lighting', 'animation', 'characters', 'cloth', 'broadcast', 'vfx'].includes(name)) {
          sceneOnly.add(module)
        }
        if (name === 'broadcast') director = module
        if (name === 'animation') animation = module
        if (name === 'vfx') effects = module
        if (name === 'career') career = module
        if (name === 'perf') monitor = module
        if (name === 'render') presenter = module
      }
      else if (name === 'arena') modules.push(calibration(ctx))
      else if (name === 'lighting') modules.push(fallbackLights(ctx))
      if (name === 'materials') {
        const ball = matchBall(ctx, create ? modules.at(-1) : undefined)
        modules.push(ball)
        sceneOnly.add(ball)
      }
    }
    const applyBudget = connectPresentation(monitor, presenter)
    const blades = paddles(ctx)
    modules.push(blades)
    sceneOnly.add(blades)
    // Keep career, UI, audio and controller servicing live at rest. Do not
    // rerun the pose solve and cloth deformation for an unchanged still.
    const idle = modules.filter(module => !sceneOnly.has(module))
    const screen = display(ctx, modules, presenter, !!factories['../broadcast/index.ts']?.createModule)
    const desk = root.querySelector<HTMLDialogElement>('dialog.tt-career')
    function present() {
      applyBudget?.()
      screen.present()
    }
    function presentReview(now: number) {
      const edit = review?.draw(now)
      if (!edit) return
      effects?.replay?.(edit.rate, undefined, edit.sourceTime)
      for (const layer of sceneOnly) {
        // The replay supplies its own camera and, when available, a
        // detached pose track. All non-visual hooks still see live state.
        if (layer === director || (edit.animated && layer === animation)) continue
        layer.frame?.(edit.state, edit.dt, edit.alpha)
      }
      present()
    }
    let reviewing = false
    let lost = false
    function resume() {
      cancelAnimationFrame(raf)
      loop.pause()
      review?.suspend()
      if (!document.hidden && !lost) raf = requestAnimationFrame(draw)
    }
    function draw(now: number) {
      try {
        // Poll input and menus even when the paused court needs no GPU work.
        const paused = canvas.dataset.paused === 'true'
        const watch = paused && !!review?.active
        if (watch !== reviewing || review?.dirty) {
          if (!watch) effects?.replay?.()
          presenter?.invalidateStill?.()
          reviewing = watch
          still = 'live'
        }
        if (screen.invalidated || review?.playing) still = 'live'
        const hold = paused && still === 'held'
        const ready = !hold && pacer.ready()
        if (ready) screen.resize()
        const result = loop.advance(now, hold || watch ? idle : undefined)
        // Controller navigation can enter or leave review inside advance().
        // Let the next frame take ownership before submitting a different cut.
        if (ready && watch === !!review?.active && pacer.present(watch ? () => presentReview(now) : present)) {
          // A controller can open a menu inside advance(). Submit the first
          // zero-delta frame before holding a still. High quality needs a
          // complete accumulation sequence when the renderer supports it.
          const next = review?.playing || !paused || canvas.dataset.paused !== 'true' ? 'live' :
            desk?.open ? 'held' : stillPhase(presenter)
          // Bound the final display-only pass even on a multipass presenter.
          still = next === 'resolve' && still === 'resolve' ? 'held' : next
          canvas.dataset.presented = String(result.tick)
          if (canvas.hasAttribute('aria-busy')) {
            canvas.removeAttribute('aria-busy')
            startup.panel.remove()
          }
        }
        canvas.dataset.tick = String(result.tick)
        raf = requestAnimationFrame(draw)
      } catch (error) {
        stop()
        startup.showError(startup.panel.isConnected ? 'setup' : 'runtime', error)
      }
    }
    // Diagnostics and explicit lighting edits can request a fresh image.
    // Keep it asynchronous and coalesce requests while the GPU is busy.
    canvas.addEventListener('studio:request-frame', () => {
      still = 'live'
      presenter?.invalidateStill?.()
    }, options)
    screen.observe(controller.signal)
    window.addEventListener('resize', screen.invalidate, options)
    document.addEventListener('visibilitychange', resume, options)
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault()
      pacer.clear()
      delete canvas.dataset.presented
      canvas.setAttribute('aria-busy', 'true')
      lost = true
      resume()
    }, options)
    canvas.addEventListener('webglcontextrestored', () => {
      lost = false
      screen.invalidate()
      resume()
    }, options)
    import.meta.hot?.dispose(stop)
    resume()
  } catch (error) {
    stop()
    throw error
  }
}

startup.start(boot)
