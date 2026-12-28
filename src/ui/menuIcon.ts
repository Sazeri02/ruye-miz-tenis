// Original 24-unit glyphs. The adjacent button text supplies the accessible name.
const paths = {
  play: 'M6 4 20 12 6 20Z',
  guide: 'M12 6Q8 3 2 5V19Q8 17 12 20Q16 17 22 19V5Q16 3 12 6V20',
  display: 'M3 6H7M11 6H21M3 18H13M17 18H21M9 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4M15 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  restart: 'M3 4V10H9M3 10A9 9 0 1 1 5 18',
  stats: 'M4 20V13H7V20ZM11 20V4H14V20ZM18 20V9H21V20Z',
  career: 'M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21Q4 14 12 14T20 21Z',
  cup: 'M7 3H17V9A5 5 0 0 1 7 9ZM7 5H2Q2 11 8 12M17 5H22Q22 11 16 12M12 14V20M8 21H16',
  leave: 'M11 4H4V20H11M10 12H21M17 8L21 12 17 16',
  court: 'M3 5H21V19H3ZM12 3V21M3 12H21',
}

export type MenuIcon = keyof typeof paths

export function menuIcon(name: MenuIcon) {
  const ns = 'http://www.w3.org/2000/svg'
  const icon = document.createElementNS(ns, 'svg')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  if (name === 'play') path.setAttribute('fill', 'currentColor')
  icon.append(path)
  return icon
}
