import type { StudioContext, StudioModule } from '../contracts'
import { fitCourt } from './framing'

export interface Presenter extends StudioModule {
  present?(): void
  invalidateStill?(): void
  stats?(): { tier: string; accumulated?: number; fallback?: string | null; calls?: number }
}

/** Let HDR present the completed history once without any scene passes.
 * A refused history target may still cache a single centred exposure. */
export function stillPhase(render?: Presenter) {
  const stats = render?.stats?.()
  const samples = stats?.accumulated ?? 0
  if (samples > 0 && samples < 8) return 'sampling'
  if ((samples >= 8 || stats?.fallback === 'no-history') && (stats?.calls ?? 0) > 1) return 'resolve'
  return 'held'
}

export function display(ctx: StudioContext, modules: StudioModule[], render?: Presenter, directed = false) {
  const { canvas, camera, renderer, scene } = ctx
  canvas.dataset.presenter = render?.present ? 'render' : 'three'
  let dirty = true
  let lastWidth = 0, lastHeight = 0
  return {
    get invalidated() { return dirty },
    invalidate() { dirty = true },
    // Dynamic viewport units can change the CSS box without window.resize.
    // Coalesce these signals. Only the animation frame may resize the buffer.
    observe(signal: AbortSignal) {
      if (signal.aborted || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(() => {
        if (Math.max(canvas.clientWidth, 1) !== lastWidth ||
            Math.max(canvas.clientHeight, 1) !== lastHeight) dirty = true
      })
      observer.observe(canvas)
      signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    },
    // First prepare the camera and viewport, then let the directors frame
    // this aspect ratio. Never clear the buffer in a DOM event callback.
    resize() {
      if (!dirty) return
      dirty = false
      const width = Math.max(canvas.clientWidth, 1)
      const height = Math.max(canvas.clientHeight, 1)
      lastWidth = width
      lastHeight = height
      const ratio = Math.min(devicePixelRatio, width < 768 ? 1.25 : 2)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      if (!directed) fitCourt(camera)
      // Only one owner resizes the drawing buffer. CSS supplies the viewport.
      if (!render?.resize) renderer.setDrawingBufferSize(width, height, ratio)
      for (const m of modules) m.resize?.(width, height, ratio)
    },
    present() {
      if (render?.present) render.present()
      else renderer.render(scene, camera)
    }
  }
}
