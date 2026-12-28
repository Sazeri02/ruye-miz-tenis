interface Design {
  designFor(root: HTMLElement): {
    read(): { match: { misses: number; returns: number; fullMatch: { played: number } } | null }
  } | undefined
}

/** The design observer runs before the HUD. A lost point alone doesn't imply
 * a missed return. Its match review is absent in practice and with guidance off. */
export function openingHint(root: HTMLElement, tap: boolean, touch: boolean, controller: boolean) {
  const design = import.meta.glob<Design>('../design/index.ts', { eager: true })['../design/index.ts']
  const match = design?.designFor?.(root)?.read().match
  if (!match || match.fullMatch.played !== 1 || !match.misses || match.returns) return
  const key = touch ? 'Drive' : controller ? 'A' : 'J'
  const action = tap ? touch ? 'Tap' : 'Press' : 'Hold'
  return {
    cue: touch ? action + ' Drive' : 'Drive · ' + action + ' ' + key,
    spoken: 'To drive, ' + action.toLowerCase() + ' ' + key +
      (tap ? ' after the bounce.' : ' and release after the bounce.'),
  }
}
