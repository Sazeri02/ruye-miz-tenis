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
  readonly lastResult?: { winner: string; ids: readonly [string, string] } | null
  readonly saveError?: 'invalid' | 'unavailable' | 'conflict' | null
  readonly tour?: object | null
  checkHost?(signal: AbortSignal): Promise<void>
  retrySave?(): void
  start(name: string): Promise<Match | null>
  resume(): Promise<Match | null>
  nextEvent(): Promise<Match | null>
  leave(): void
  dispose(): void
}
export type TournamentFactory = (root: HTMLElement, actions: Actions) => Session

export interface TournamentAPI {
  openTournament?: TournamentFactory
  tournamentModule?(root: HTMLElement): { readonly activeMatchId: string | null } | undefined
  fixtureSeed?(id: string): number
}

// An explicit launch seed takes precedence. A UI retry during a match must
// reuse that draw's opening. After leave(), there is no observer binding.
export function restartSeed(api: TournamentAPI | undefined, root: HTMLElement, requested?: number) {
  if (requested !== undefined) return requested
  const id = api?.tournamentModule?.(root)?.activeMatchId
  return id ? api?.fixtureSeed?.(id) : undefined
}

export function installMatchMenu(ctx: StudioContext, actions: Actions,
  install: (ctx: StudioContext, options?: object) => StudioModule,
  open?: TournamentFactory): StudioModule {
  if (!open) return install(ctx, { actions })
  const { root } = ctx
  const session = open(root, actions)
  let hud = install(ctx, { actions })
  let appearance: Match | null = null
  let disposed = false
  let launching = false
  let failed = false
  const lifecycle = new AbortController()
  let worker: 'cold' | 'checking' | 'available' | 'failed' = session.checkHost ? 'cold' : 'available'
  async function prepare() {
    if (disposed || !session.checkHost || worker === 'checking') return
    worker = 'checking'
    try {
      await session.checkHost(lifecycle.signal)
      worker = 'available'
    } catch {
      worker = 'failed'
    }
    update()
  }
  const retryable = () => session.saveError === 'unavailable' && !!session.tour && !!session.retrySave
  const button = document.createElement('button')
  button.type = 'button'
  let dialog: HTMLDialogElement | null = null
  const update = () => {
    if (disposed) return
    const list = dialog?.querySelector('.tt-actions')
    if (!list || dialog?.dataset.page !== 'match') return
    // A corrupt or conflicting save needs attention before any worker starts.
    if (worker === 'cold' && dialog.open && session.phase !== 'blocked') void prepare()
    const title = dialog.querySelector('.tt-kicker')
    if (appearance && title && title.textContent !== appearance.eventTitle) {
      title.textContent = appearance.eventTitle
    }
    const settled = appearance && session.lastResult
    const caption = worker === 'checking' ? 'Checking tournament tables…' :
      worker === 'failed' ? 'Retry tournament tables' : failed && session.phase !== 'blocked' ? 'Retry tournament' : {
      empty: 'Start tournament', ready: !settled ? 'Resume tournament' :
        settled.winner === settled.ids[0] ? 'Next fixture' : 'Finish event', preparing: 'Preparing fixture…',
      playing: 'Leave tournament', results: 'Next tournament', complete: 'Circuit complete',
      blocked: retryable() ? 'Retry tournament save' :
        session.saveError === 'invalid' ? 'Invalid tournament save' :
        session.saveError === 'conflict' ? 'Save changed · reload' : 'Storage unavailable',
    }[session.phase]
    if (button.textContent !== caption) button.textContent = caption
    // Keep the action focusable in the UI's cyclic gamepad/keyboard list.
    const unavailable = worker === 'checking' || launching || session.phase === 'complete' || session.phase === 'preparing' ||
      (session.phase === 'blocked' && !retryable())
    button.setAttribute('aria-disabled', String(unavailable))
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
    appearance = match
    // Match results belong to a single fixture. Only exhibitions allow a restart.
    hud = install(ctx, match ? { names: match.names, eventTitle: match.eventTitle,
      bestOf: match.bestOf, actions: { setPaused: actions.setPaused } } : { actions })
    watch()
  }
  button.onclick = async () => {
    if (launching || disposed || button.getAttribute('aria-disabled') === 'true') return
    failed = false
    launching = true
    update()
    try {
      if (worker === 'failed') return await prepare()
      if (session.phase === 'blocked') {
        session.retrySave?.()
        return
      }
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
    } catch {
      if (!disposed) failed = true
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
      lifecycle.abort()
      root.removeEventListener('tournamentchange', update)
      observer.disconnect()
      session.dispose()
      hud.dispose?.()
    }
  }
}
