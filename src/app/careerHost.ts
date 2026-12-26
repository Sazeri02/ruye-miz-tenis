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
type Install = (ctx: StudioContext, options?: object) => StudioModule

/** The desk owns the pause before launch. A fixture gets a fresh, named HUD. */
export function attachCareer(ctx: StudioContext, career: Career, actions: Actions, install: Install,
  fixtureSeed?: (id: string) => number): StudioModule {
  const { root } = ctx
  actions.setPaused(true)
  let hud: StudioModule | undefined
  function launch() {
    const match = career.active
    if (hud || !match) return
    hud = install(ctx, {
      names: [match.player.name, match.opponent],
      eventTitle: match.event.name + ' · ' + match.round,
      bestOf: match.bestOf, round: match.round, competition: false,
      // Never let a career result open an untracked exhibition rematch.
      actions: { setPaused: actions.setPaused }
    })
    actions.restart(fixtureSeed?.(match.id))
    actions.setPaused(false)
  }
  root.addEventListener('careerchange', launch)
  return {
    input(command, snapshot) { hud?.input?.(command, snapshot) },
    event(event, snapshot) { hud?.event?.(event, snapshot) },
    frame(state, dt, alpha) { hud?.frame?.(state, dt, alpha) },
    resize(width, height, dpr) { hud?.resize?.(width, height, dpr) },
    dispose() {
      root.removeEventListener('careerchange', launch)
      hud?.dispose?.()
    }
  }
}
