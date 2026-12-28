export type Direction = 'previous' | 'next' | 'left' | 'right'
export type MenuKey = 'toggle' | 'back' | 'select' | Direction

/** The compact menu's last action can span both columns. */
export function neighbor(index: number, count: number, direction: Direction, paired: boolean, lastColumn = 0) {
  if (direction === 'left' || direction === 'right') {
    if (!paired) return index
    const other = index ^ 1
    return other < count ? other : index
  }
  const step = direction === 'next' ? 1 : -1
  if (!paired) return (index + step + count) % count
  const rows = Math.ceil(count / 2)
  const target = (Math.floor(index / 2) + step + rows) % rows
  const column = count % 2 && index === count - 1 ? lastColumn : index % 2
  return Math.min(count - 1, target * 2 + column)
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
    // Match gameplay's press/release thresholds for pressure-only buttons.
    const pressed = (index: number, bit: number) => {
      const button = pad.buttons[index]
      return button && (button.pressed || button.value > (held & bit ? .4 : .6))
    }
    let mask = 0
    if (pressed(9, 1)) mask |= 1
    if (pressed(1, 2)) mask |= 2
    if (pressed(0, 4)) mask |= 4
    if (pressed(12, 8) || y < (held & 8 ? -.36 : -.68)) mask |= 8
    if (pressed(13, 16) || y > (held & 16 ? .36 : .68)) mask |= 16
    if (pressed(14, 32) || x < (held & 32 ? -.36 : -.68)) mask |= 32
    if (pressed(15, 64) || x > (held & 64 ? .36 : .68)) mask |= 64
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

/** Each slot has its own held state. Sample every edge, but act only once per frame. */
export function menuPads() {
  const slots: ReturnType<typeof navigation>[] = []
  let connected = false

  function reset() {
    slots.length = 0
    connected = false
  }

  function poll(pads?: readonly (Pad | null)[]) {
    let key: MenuKey | undefined
    connected = false
    slots.length = pads?.length ?? 0
    for (let i = 0; i < slots.length; ++i) {
      const pad = pads?.[i]
      if (pad?.connected && pad.mapping === 'standard') connected = true
      const read = slots[i] ??= navigation()
      const edge = read(pad)
      key ??= edge
    }
    return key
  }

  return { poll, reset, get connected() { return connected } }
}
