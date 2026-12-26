import type { StudioContext, StudioModule } from '../contracts'
import type { CareerMatch, MatchActions } from './fixture'

export interface CareerHost extends MatchActions {
  present(match: CareerMatch): void
}

const hosts = new WeakMap<HTMLElement, CareerHost>()

/** Attach to an existing menu that can rename its own board and result dialog. */
export function attachCareerHost(root: HTMLElement, host: CareerHost) {
  if (hosts.has(root)) throw new Error('Career host already attached')
  hosts.set(root, host)
  return () => {
    if (hosts.get(root) === host) hosts.delete(root)
  }
}

export function careerHost(root: HTMLElement) { return hosts.get(root) }

type HudOptions = { actions: MatchActions, competition: false } & Partial<CareerMatch>

/** Alternative for a host that installs a new HUD per appearance. Use only
 * instead of the standard menu on the career route. One HUD owns all input. */
export function installCareerMenu(ctx: StudioContext, actions: MatchActions,
  install: (ctx: StudioContext, options: HudOptions) => StudioModule): StudioModule {
  const options = { actions, competition: false as const }
  if (careerHost(ctx.root)) throw new Error('Career host already attached')
  let hud = install(ctx, options)
  const detach = attachCareerHost(ctx.root, {
    restart: (seed, skill) => actions.restart(seed, skill),
    setPaused: value => actions.setPaused(value),
    present(match) {
      // Build first so a failed render leaves the old menu intact.
      const next = install(ctx, { ...options, ...match })
      hud.dispose?.()
      hud = next
    }
  })
  return {
    input(command, state) { hud.input?.(command, state) },
    event(event, state) { hud.event?.(event, state) },
    frame(state, dt, alpha) { hud.frame?.(state, dt, alpha) },
    resize(w, h, ratio) { hud.resize?.(w, h, ratio) },
    dispose() {
      detach()
      hud.dispose?.()
    }
  }
}
