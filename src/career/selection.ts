import type { Career } from './progression'

// Before a first-round win there is no tournament result to save. Remember
// only the selection in this tab. The tournament still creates the bracket
// from verified career data and owns every opponent and score.
const key = 'ruye-miz-tenis.career.selection.v1'
function selection(state: Career) {
  return JSON.stringify([state.player, state.season, state.week, state.points,
    state.energy, state.attributes, state.lastPractice])
}

export function drawSelection(view: Window | null) {
  return {
    shouldResume(state: Career | null) {
      if (!state || state.sessions || state.round) return false
      try { return view?.sessionStorage.getItem(key) === selection(state) }
      catch { return false }
    },
    remember(state: Career) {
      if (state.round || state.sessions) return
      try { view?.sessionStorage.setItem(key, selection(state)) }
      catch { /* Storage policy must not interrupt launch. */ }
    },
    forget() {
      try { view?.sessionStorage.removeItem(key) }
      catch { /* The next fixture also has a different selection key. */ }
    }
  }
}
