import type { StudioContext, StudioModule } from '../contracts'

interface Fixture {
  id: string
  player: { name: string }
  opponent: string
  event: { name: string }
  round: string
  bestOf: number
}
export interface Career extends StudioModule {
  readonly active?: Fixture | null
}

interface Actions {
  setPaused(value: boolean): void
  restart(seed?: number): void
}
export interface CareerAPI {
  attachCareerHost?(root: HTMLElement, host: Actions & { present(match: Fixture): void }): () => void
}
type Install = (ctx: StudioContext, options?: object) => StudioModule

/** The desk owns the pause before launch. A fixture gets a fresh, named HUD. */
export function attachCareer(ctx: StudioContext, career: Career, actions: Actions, install: Install,
  fixtureSeed?: (id: string) => number, api?: CareerAPI, layoutChanged?: () => void): StudioModule {
  const { root } = ctx
  actions.setPaused(true)
  let hud: StudioModule | undefined
  function present(match: Fixture) {
    const next = install(ctx, {
      names: [match.player.name, match.opponent],
      eventTitle: match.event.name + ' · ' + match.round,
      bestOf: match.bestOf, round: match.round, competition: false,
      // Never let a career result open an untracked exhibition rematch.
      actions: {
        setPaused: actions.setPaused,
        ...('review' in actions ? { review: actions.review } : {}),
      }
    })
    hud?.dispose?.()
    hud = next
    layoutChanged?.()
  }
  // New desks supply the seed and can return to training without reloading.
  // Never start the same match from both the callback and the legacy event.
  function release() {
    if (!hud) return
    hud.dispose?.()
    hud = undefined
    layoutChanged?.()
  }
  const detach = api?.attachCareerHost?.(root, {
    ...actions, present,
    setPaused(value) {
      // The match menu uses actions directly. The desk pauses here only when
      // returning from a completed appearance. Retire its controls and score.
      if (value && !career.active) release()
      actions.setPaused(value)
    }
  })
  function launch() {
    const match = career.active
    if (hud || !match) return
    present(match)
    actions.restart(fixtureSeed?.(match.id))
    actions.setPaused(false)
  }
  if (!detach) root.addEventListener('careerchange', launch)
  return {
    input(command, snapshot) { hud?.input?.(command, snapshot) },
    event(event, snapshot) { hud?.event?.(event, snapshot) },
    frame(state, dt, alpha) { hud?.frame?.(state, dt, alpha) },
    resize(width, height, dpr) { hud?.resize?.(width, height, dpr) },
    dispose() {
      if (detach) detach()
      else root.removeEventListener('careerchange', launch)
      release()
    }
  }
}
