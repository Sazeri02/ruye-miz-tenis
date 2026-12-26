import { MathUtils } from 'three'
import type { StudioContext } from '../contracts'

export interface ScoreRect {
  top: number
  bottom: number
  right: number
}

// The UI reveals the board only after the first camera pass. Use its
// computed typography for that one frame, then take actual measurements.
export function initialScore(width: number, height: number, font: number, lower: boolean): ScoreRect | undefined {
  if (!(width > 0 && height > 0 && font > 0)) return
  // Compact desktop scores use a narrower footer on short landscapes.
  const compact = lower && height <= 430 && font <= 12
  const inset = compact ? 10 / height : Math.max(12, 0.04 * height) / height
  const span = (compact ? 5.92 : 6.12) * font / height
  const top = lower ? 1 - inset - span : inset
  return { top, bottom: top + span, right: Math.min(1, 0.035 + 17 * font / width) }
}

/** Read overlay geometry only after layout changes. Never move or style the UI. */
export function observeScore({ root, canvas }: StudioContext) {
  let rect: ScoreRect | undefined
  let titleBottom = 0
  let observer: ResizeObserver | undefined
  let readLayout: (() => void) | undefined
  function connect() {
    readLayout = undefined
    observer?.disconnect()
    rect = undefined
    titleBottom = 0
    const title = root?.querySelector?.('.tt-flash')
    const board = root?.querySelector?.('.tt-board')
    if (!board || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const viewport = canvas.getBoundingClientRect()
      const panel = board.getBoundingClientRect()
      const label = title?.getBoundingClientRect()
      titleBottom = label?.height && viewport.height && label.top - viewport.top < viewport.height / 2
        ? (label.bottom - viewport.top) / viewport.height : 0
      if (!(viewport.width && viewport.height && panel.width && panel.height)) {
        const style = board.ownerDocument.defaultView?.getComputedStyle(board)
        rect = style ? initialScore(viewport.width, viewport.height,
          parseFloat(style.fontSize), style.bottom !== 'auto') : undefined
        return
      }
      rect = {
        top: (panel.top - viewport.top) / viewport.height,
        bottom: (panel.bottom - viewport.top) / viewport.height,
        right: (panel.right - viewport.left) / viewport.width,
      }
    }
    readLayout = measure
    observer = new ResizeObserver(measure)
    observer.observe(board)
    if (title) observer.observe(title)
    observer.observe(canvas)
    measure()
  }
  return {
    connect,
    // UI events run before the upcoming frame, but the ResizeObserver
    // callback can land after the camera has already been set for it.
    refresh() { readLayout?.() },
    get rect() { return rect },
    get titleBottom() { return titleBottom },
    dispose() { observer?.disconnect(); readLayout = undefined },
  }
}

/** Allow the normal shot to hold when the score is entirely clear of play. */
export function shoeLimit(score: ScoreRect | undefined, left: number) {
  if (!score) return 0.77
  if (score.bottom < 0.5) return 0.875
  const margin = 0.018 - 0.013 * MathUtils.smoothstep(score.top, 0.73, 0.775)
  const protectedY = MathUtils.clamp(score.top - margin, 0.6, 0.77)
  return MathUtils.lerp(protectedY, 0.875, MathUtils.smoothstep(left - score.right, 0.02, 0.10))
}
