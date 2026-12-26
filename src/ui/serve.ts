interface Timing {
  shot: string
  outcome: string
  dispatchMs: number
  pollMs: number
}
interface Controls {
  controlOptions(search: string): { tuning?: { trigger?: string } }
  readInputTiming?(canvas: HTMLCanvasElement): Timing | null
}

/** Expired inputs never reach the engine. Only acknowledge a new failed serve.
 * The controls report can outlive a restart or even the previous match HUD. */
export function serveFeedback(canvas: HTMLCanvasElement) {
  const controls = import.meta.glob<Controls>('../controls/index.ts', { eager: true })['../controls/index.ts']
  const read = () => controls?.readInputTiming?.(canvas)
  let observed = read()
  let retry = false
  return {
    tap: controls?.controlOptions?.(canvas.ownerDocument.defaultView?.location.search ?? '')
      .tuning?.trigger === 'press',
    retry(canServe: boolean, reset: boolean) {
      if (!canServe || reset) {
        if (reset) observed = read()
        retry = false
        return false
      }
      const latest = read()
      if (latest?.shot !== 'serve' || latest.outcome !== 'expired') retry = false
      else if (observed?.shot !== latest.shot || observed.outcome !== latest.outcome ||
          observed.dispatchMs !== latest.dispatchMs || observed.pollMs !== latest.pollMs) retry = true
      observed = latest
      return retry
    },
  }
}
