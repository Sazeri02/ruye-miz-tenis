import type { StudioContext, StudioModule } from '../contracts'

interface Actions {
  setPaused(value: boolean): void
  restart(engineSeed?: number): void
}
interface Match {
  id: string
  bestOf: number
  names: readonly [string, string]
  eventTitle: string
}
interface Session {
  readonly phase: 'empty' | 'ready' | 'playing' | 'preparing' | 'results' | 'complete' | 'blocked'
  readonly active: Match | null
  start(name: string): Promise<Match | null>
  resume(): Promise<Match | null>
  nextEvent(): Promise<Match | null>
  leave(): void
  dispose(): void
}
export type TournamentFactory = (root: HTMLElement, actions: Actions) => Session

export function installMatchMenu(ctx: StudioContext, actions: Actions,
  install: (ctx: StudioContext, options?: object) => StudioModule,
  open?: TournamentFactory): StudioModule {
  if (!open) return install(ctx, { actions })
  const { root } = ctx
  const session = open(root, actions)
  let hud = install(ctx, { actions })
  let disposed = false
  let launching = false
  const button = document.createElement('button')
  button.type = 'button'
  let dialog: HTMLDialogElement | null = null
  const update = () => {
    if (disposed) return
    const list = dialog?.querySelector('.tt-actions')
    if (!list || dialog?.dataset.page !== 'match') return
    const caption = {
      empty: 'Start tournament', ready: 'Resume tournament', preparing: 'Preparing fixture…',
      playing: 'Leave tournament', results: 'Next tournament', complete: 'Circuit complete',
      blocked: 'Save unavailable',
    }[session.phase]
    if (button.textContent !== caption) button.textContent = caption
    button.disabled = launching || ['preparing', 'blocked', 'complete'].includes(session.phase)
    if (!list.contains(button)) list.append(button)
  }
  const observer = new MutationObserver(update)
  function watch() {
    observer.disconnect()
    dialog = root.querySelector<HTMLDialogElement>('dialog.tt-menu')
    if (dialog) observer.observe(dialog, { childList: true, subtree: true, attributeFilter: ['data-page'] })
    update()
  }
  function replace(match: Match | null) {
    observer.disconnect()
    hud.dispose?.()
    hud = install(ctx, { actions, ...(match ?? {}) })
    watch()
  }
  button.onclick = async () => {
    if (launching || disposed) return
    launching = true
    update()
    try {
      if (session.active) {
        session.leave()
        replace(null)
        actions.restart()
        actions.setPaused(false)
        return
      }
      const match = session.phase === 'empty' ? await session.start('Player 1') :
        session.phase === 'results' ? await session.nextEvent() : await session.resume()
      if (match && !disposed) replace(match)
    } catch (error) {
      if (!disposed) console.warn('Tournament launch failed', error)
    } finally {
      launching = false
      update()
    }
  }
  watch()
  root.addEventListener('tournamentchange', update)
  return {
    input(c, s) { hud.input?.(c, s) },
    event(e, s) { hud.event?.(e, s) },
    frame(s, dt, alpha) { hud.frame?.(s, dt, alpha) },
    resize(w, h, ratio) { hud.resize?.(w, h, ratio) },
    dispose() {
      disposed = true
      root.removeEventListener('tournamentchange', update)
      observer.disconnect()
      session.dispose()
      hud.dispose?.()
    }
  }
}
