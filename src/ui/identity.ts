/** Preserve word boundaries and script direction when the score has little space.
 * Keep a single name intact for the browser's grapheme-aware ellipsis. */
export function fitIdentity(node: HTMLElement, name: string) {
  if (node.textContent !== name) node.textContent = name
  if (!node.clientWidth || node.scrollWidth <= node.clientWidth) return
  const words = name.split(/\s+/u)
  if (words.length < 2) return
  // At most two layout probes, even for a long imported field.
  if (words.length > 2) {
    node.textContent = words[0] + ' ' + words[1] + '…'
    if (node.scrollWidth <= node.clientWidth) return
  }
  node.textContent = words[0] + '…'
}
