export const defaults = { large: false, contrast: false, announcements: true }
export type Preference = keyof typeof defaults

const key = 'ruye.ui.v1'

export function preferences(hud: HTMLElement) {
  const values = { ...defaults }
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (stored && typeof stored === 'object') {
      for (const k of Object.keys(defaults) as Preference[]) {
        const value = (stored as Record<string, unknown>)[k]
        if (typeof value === 'boolean') values[k] = value
      }
    }
  } catch { /* Private browsing and malformed settings use defaults. */ }

  function apply() {
    hud.classList.toggle('tt-large', values.large)
    hud.classList.toggle('tt-contrast', values.contrast)
    hud.classList.toggle('tt-quiet', !values.announcements)
  }
  apply()
  return {
    values,
    toggle(name: Preference) {
      values[name] = !values[name]
      apply()
      try { localStorage.setItem(key, JSON.stringify(values)) }
      catch { /* Keep preferences for this match when storage is unavailable. */ }
    },
  }
}
