import type { StudioModule } from '../contracts'

interface PixelBudget { maxPixels: number; resolutionScale: number }
interface Port { configure(budget: PixelBudget): void }
export interface Monitor extends StudioModule {
  bindPresentation?(port: Port | null): void
}
export interface Adjustable extends StudioModule {
  configure?(budget: PixelBudget): void
  stats?(): { tier: string }
}

// Optional peers. A standalone build still renders the calibration fixture.
// Keep explicit low/medium profiles below their original allocation ceilings.
export function connectPresentation(monitor?: Monitor, presenter?: Adjustable) {
  if (!monitor?.bindPresentation || !presenter?.configure) return
  const profile = presenter.stats?.().tier
  const ceiling = profile === 'low' ? 1280 * 720 :
    profile === 'high' ? 2560 * 1440 : 1920 * 1080
  let pending: PixelBudget | undefined
  monitor.bindPresentation({
    configure({ maxPixels, resolutionScale }) {
      pending = { maxPixels: Math.min(maxPixels, ceiling), resolutionScale }
    }
  })
  // setDrawingBufferSize clears the canvas. Never resize during update-only
  // callbacks, while a prior frame is still in flight.
  return () => {
    if (!pending) return
    presenter.configure?.(pending)
    pending = undefined
  }
}
