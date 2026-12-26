/** Keep complete words within the available space. Prefer a distinguishing word
 * when players share a first name. Leave single names to the browser's ellipsis. */
export function fitIdentity(node: HTMLElement, name: string, other: string) {
  if (node.textContent !== name) node.textContent = name
  if (!node.clientWidth || node.scrollWidth <= node.clientWidth) return
  const words = name.split(/\s+/u)
  if (words.length < 2) return
  const opponent = other.split(/\s+/u)
  if (words[0] === opponent[0]) {
    const distinct = words.find((word, index) => word !== opponent[index])
    if (distinct) {
      node.textContent = distinct
      return
    }
  }
  if (words.length > 2) {
    node.textContent = words[0] + ' ' + words[1] + '…'
    if (node.scrollWidth <= node.clientWidth) return
  }
  node.textContent = words[0] + '…'
}
