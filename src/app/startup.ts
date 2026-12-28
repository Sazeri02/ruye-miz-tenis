import { EngineLoadError } from './engineAssets'

const messages = {
  download: 'The match files couldn’t be downloaded. Check your connection and try again.',
  timeout: 'The match files took too long to load. Check your connection and try again.',
  incompatible: 'The match files are damaged or out of date. Try again to download a fresh copy.',
  unsupported: 'This game requires WebAssembly. Enable it or try a different browser.',
  graphics: 'The court requires WebGL 2. Enable hardware acceleration or try a different browser.',
  setup: 'The court couldn’t be prepared. Reload the page to try again.',
  runtime: 'The match ended unexpectedly. Reload the page to play again.'
}

export function startupPanel(root: HTMLElement) {
  const panel = root.querySelector<HTMLElement>('.tt-startup')!
  const title = panel.querySelector('h1')!
  panel.querySelector('a')!.remove()
  const detail = document.createElement('p')
  detail.id = 'tt-startup-detail'
  detail.setAttribute('role', 'alert')
  const button = document.createElement('button')
  button.setAttribute('aria-describedby', detail.id)

  function showError(reason: keyof typeof messages, error: unknown, retry?: () => void) {
    console.error(error)
    title.textContent = reason === 'runtime' ? 'Match interrupted' : 'Unable to start the match'
    detail.textContent = messages[reason]
    button.textContent = retry ? 'Try again' : 'Reload page'
    button.onclick = retry ?? (() => location.reload())
    title.after(detail, button)
    root.replaceChildren(panel)
    button.focus()
  }

  return {
    panel,
    showError,
    start(boot: (retry?: number) => Promise<void>) {
      let version = Date.now()
      function attempt(retry?: number) {
        button.onclick = null
        detail.remove()
        button.remove()
        title.textContent = 'Preparing the court…'
        void boot(retry).catch(error => {
          if (error instanceof EngineLoadError) {
            const again = error.reason === 'unsupported' ? undefined : () => attempt(++version)
            showError(error.reason, error, again)
          } else showError('setup', error)
        })
      }
      attempt()
    }
  }
}
