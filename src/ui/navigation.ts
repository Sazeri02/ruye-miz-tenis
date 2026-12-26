export type MenuKey = 'toggle' | 'back' | 'select' | 'previous' | 'next'
type Pad = Pick<Gamepad, 'index' | 'id' | 'mapping' | 'connected' | 'buttons' | 'axes'>

/** Poll once per host frame, including paused frames. Ignore held buttons on connection. */
export function navigation() {
  let device: string | null = null
  let held = 0
  return (pad?: Pad | null): MenuKey | undefined => {
    if (!pad?.connected || pad.mapping !== 'standard') {
      device = null
      held = 0
      return
    }
    const id = pad.index + ':' + pad.id
    const y = pad.axes[1] ?? 0
    let mask = 0
    if (pad.buttons[9]?.pressed) mask |= 1
    if (pad.buttons[1]?.pressed) mask |= 2
    if (pad.buttons[0]?.pressed) mask |= 4
    if (pad.buttons[12]?.pressed || y < (held & 8 ? -.36 : -.68)) mask |= 8
    if (pad.buttons[13]?.pressed || y > (held & 16 ? .36 : .68)) mask |= 16
    const edge = device === id ? mask & ~held : 0
    held = mask
    device = id
    if (edge & 1) return 'toggle'
    if (edge & 2) return 'back'
    if (edge & 4) return 'select'
    if (edge & 8) return 'previous'
    if (edge & 16) return 'next'
  }
}
