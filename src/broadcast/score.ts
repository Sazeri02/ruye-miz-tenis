import type { StudioContext } from '../contracts'

export interface ScoreRect {
  top: number
  bottom: number
  right: number
}

/** Read overlay geometry only after layout changes. Never move or style the UI. */
export function observeScore({ root, canvas }: StudioContext) {
  let rect: ScoreRect | undefined
  let observer: ResizeObserver | undefined
  function connect() {
    observer?.disconnect()
    rect = undefined
    const board = root?.querySelector?.('.tt-board')
    if (!board || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const viewport = canvas.getBoundingClientRect()
      const panel = board.getBoundingClientRect()
      if (!(viewport.width && viewport.height && panel.width && panel.height)) {
        rect = undefined
        return
      }
      rect = {
        top: (panel.top - viewport.top) / viewport.height,
        bottom: (panel.bottom - viewport.top) / viewport.height,
        right: (panel.right - viewport.left) / viewport.width,
      }
    }
    observer = new ResizeObserver(measure)
    observer.observe(board)
    observer.observe(canvas)
    measure()
  }
  return { connect, get rect() { return rect }, dispose() { observer?.disconnect() } }
}
