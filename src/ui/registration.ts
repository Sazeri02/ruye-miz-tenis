/** Use the same character limit as the mounted career desk. Preserve script
 * direction with bdi in the score and keep markup as plain text. */
export function entryName(display: string, occupied: readonly string[]) {
  const name = display.normalize('NFC').trim().replace(/\p{Zs}+/gu, ' ')
  if (!/[^\p{Default_Ignorable_Code_Point}\s]/u.test(name)) return { problem: 'Enter a player name.' }
  if (Array.from(name).length > 28) return { problem: 'Use 28 characters or fewer.' }
  if (/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(name)) {
    return { problem: 'Remove hidden control characters from your name.' }
  }
  // Preserve joiners when displaying a name. Ignore them for comparisons
  // so an invisible mark cannot make both score rows look identical.
  const key = (value: string) => value.normalize('NFKC')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '').trim().replace(/ +/g, ' ').toLowerCase()
  const candidate = key(name)
  if (occupied.some(other => key(other) === candidate)) {
    return { problem: 'That name is in the draw. Add an initial to distinguish your player.' }
  }
  return { name }
}
