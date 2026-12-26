import type { StudioContext, StudioModule } from '../contracts'
import { fitCourt } from './framing'

export interface Presenter extends StudioModule {
  present?(): void
  stats?(): { tier: string; accumulated?: number }
}

/** Zero samples means the renderer used its single-pass fallback. */
export function stillComplete(render?: Presenter) {
  const samples = render?.stats?.().accumulated ?? 0
  return samples === 0 || samples >= 8
}

export function display(ctx: StudioContext, modules: StudioModule[], render?: Presenter, directed = false) {
  const { canvas, camera, renderer, scene } = ctx
  canvas.dataset.presenter = render?.present ? 'render' : 'three'
  let dirty = true
  return {
    get invalidated() { return dirty },
    invalidate() { dirty = true },
    // First prepare the camera and viewport, then let the directors frame
    // this aspect ratio. Never clear the buffer in a DOM event callback.
    resize() {
      if (!dirty) return
      dirty = false
      const width = Math.max(canvas.clientWidth, 1)
      const height = Math.max(canvas.clientHeight, 1)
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
