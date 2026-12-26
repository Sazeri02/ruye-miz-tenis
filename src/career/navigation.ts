export type Direction = 'next' | 'previous' | 'select' | 'back'
type Pad = Pick<Gamepad, 'id' | 'index' | 'connected' | 'mapping' | 'buttons' | 'axes'>

/** Accept distinct presses only. A held face button must not spend two sessions
 * or carry through a reconnect or the host's match-result modal. */
export function careerController() {
  let prior = ''
  let held = 0
  return (pad?: Pad | null): Direction | undefined => {
    if (!pad?.connected || pad.mapping !== 'standard') {
      prior = ''
      held = 0
      return
    }
    const key = pad.index + ':' + pad.id
    const x = pad.axes[0] ?? 0
    const y = pad.axes[1] ?? 0
    const backwards = held & 1 ? -.36 : -.68
    const forwards = held & 2 ? .36 : .68
    const down = (i: number) => pad.buttons[i]?.pressed
    let mask = 0
    if (down(12) || down(14) || x < backwards || y < backwards) mask |= 1
    if (down(13) || down(15) || x > forwards || y > forwards) mask |= 2
    if (down(0)) mask |= 4
    if (down(1)) mask |= 8
    const edge = key === prior ? mask & ~held : 0
    prior = key
    held = mask
    // Back wins a simultaneous press. Holding B while reaching for A
    // must not launch the fixture exposed after closing the bracket.
    if (mask & 8) return edge & 8 ? 'back' : undefined
    if ((mask & 3) === 3) return
    if (edge & 1) return 'previous'
    if (edge & 2) return 'next'
    if (edge & 4) return 'select'
  }
}

export function bindNavigation(desk: HTMLDialogElement, summary: HTMLElement, back: () => void) {
  const read = careerController()
  const doc = desk.ownerDocument
  const container = () => desk.open ? desk : summary.hidden ? null : summary
  function navigate(direction: Direction) {
    const active = container()
    if (!active) return
    if (direction === 'back') {
      if (active === desk) back()
      return
    }
    const controls = Array.from(active.querySelectorAll<HTMLElement>('button:enabled,input,a[href],.bracket-match[tabindex="0"]')).filter(el => !el.closest('[hidden]'))
    const index = controls.findIndex(el => el === doc.activeElement)
    if (direction === 'select') {
      const focused = controls[index]
      if (focused instanceof HTMLInputElement) {
        if (!focused.value.trim()) focused.value = focused.placeholder
        focused.select()
      } else if (focused) focused.click()
      else controls[0]?.focus()
      return
    }
    const step = direction === 'next' ? 1 : -1
    const target = index === -1 ? 0 : (index + step + controls.length) % controls.length
    controls[target]?.focus()
  }
  desk.addEventListener('keydown', e => {
    e.stopPropagation()
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
    const editable = e.target instanceof HTMLInputElement
    if (editable && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    navigate(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? 'previous' : 'next')
  })
  return () => {
    if (!container() || doc.hidden || !doc.hasFocus() || doc.querySelector('dialog[open]:not(.tt-career)')) {
      read(null)
      return
    }
    let pad
    try {
      pad = navigator.getGamepads?.().find(item => item?.connected && item.mapping === 'standard')
    } catch { /* Permissions policy may disable this input device. */ }
    desk.classList.toggle('has-controller', !!pad)
    const key = read(pad)
    if (key) navigate(key)
  }
}
