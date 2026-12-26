/** Use the same character limit as the mounted career desk. Preserve script
 * direction with bdi in the score and keep markup as plain text. */
export function entryName(display: string, occupied: readonly string[]) {
  const name = display.normalize('NFC').trim().replace(/ +/g, ' ')
  if (!name) return { problem: 'Enter a player name.' }
  if (Array.from(name).length > 28) return { problem: 'Use 28 characters or fewer.' }
  if (/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/u.test(name)) {
    return { problem: 'Remove hidden control characters from your name.' }
  }
  if (occupied.some(other => other.normalize('NFC').toLowerCase() === name.toLowerCase())) {
    return { problem: 'That name is in the draw. Add an initial to distinguish your player.' }
  }
  return { name }
}
