export type Direction = 'previous' | 'next' | 'left' | 'right'
export type MenuKey = 'toggle' | 'back' | 'select' | Direction

/** The compact menu's last action can span both columns. */
export function neighbor(index: number, count: number, direction: Direction, paired: boolean) {
  if (direction === 'left' || direction === 'right') {
    if (!paired) return index
    const other = index ^ 1
    return other < count ? other : index
  }
  const step = direction === 'next' ? 1 : -1
  if (!paired) return (index + step + count) % count
  const rows = Math.ceil(count / 2)
  const target = (Math.floor(index / 2) + step + rows) % rows
  return Math.min(count - 1, target * 2 + index % 2)
}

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
    const x = pad.axes[0] ?? 0
    const y = pad.axes[1] ?? 0
    let mask = 0
    if (pad.buttons[9]?.pressed) mask |= 1
    if (pad.buttons[1]?.pressed) mask |= 2
    if (pad.buttons[0]?.pressed) mask |= 4
    if (pad.buttons[12]?.pressed || y < (held & 8 ? -.36 : -.68)) mask |= 8
    if (pad.buttons[13]?.pressed || y > (held & 16 ? .36 : .68)) mask |= 16
    if (pad.buttons[14]?.pressed || x < (held & 32 ? -.36 : -.68)) mask |= 32
    if (pad.buttons[15]?.pressed || x > (held & 64 ? .36 : .68)) mask |= 64
    const edge = device === id ? mask & ~held : 0
    held = mask
    device = id
    if (edge & 1) return 'toggle'
    if (edge & 2) return 'back'
    if (edge & 4) return 'select'
    if (edge & 8) return 'previous'
    if (edge & 16) return 'next'
    if (edge & 32) return 'left'
    if (edge & 64) return 'right'
  }
}
