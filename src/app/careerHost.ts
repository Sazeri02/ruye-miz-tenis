import type { StudioModule } from '../contracts'

interface Career extends StudioModule {
  readonly active?: { readonly id: string } | null
}

interface Actions {
  setPaused(value: boolean): void
  restart(seed?: number): void
}

/** Only an installed desk owns this pause. Exhibition play stays unchanged. */
export function attachCareer(root: HTMLElement, career: Career, actions: Actions): StudioModule {
  const desk = root.querySelector<HTMLDialogElement>('dialog.tt-career')
  if (!desk?.open) return {}
  actions.setPaused(true)
  let started = false
  function launch() {
    if (started || !career.active) return
    started = true
    actions.restart()
    actions.setPaused(false)
  }
  root.addEventListener('careerchange', launch)
  return { dispose() { root.removeEventListener('careerchange', launch) } }
}
