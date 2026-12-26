export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}
export function button(label: string, action: () => void, className = '') {
  const control = node('button', label, className)
  control.type = 'button'
  control.onclick = action
  return control
}
