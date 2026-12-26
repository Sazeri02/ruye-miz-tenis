// Test-only Vite probe forwards the real UI factory and retains the two private
// menu actions. No changes to app, menu, native events or the production bundle.
export const probe = {
  name: 'tournament-menu-probe',
  enforce: 'pre',
  resolveId(id, importer) {
    if (!importer?.endsWith('/src/app/main.ts')) return
    if (id === './loop') return '\0test-loop'
    if (id.endsWith('/ui/index.ts')) return '\0test-menu'
  },
  load(id) {
    if (id === '\0test-loop') return `
      import { createLoop as install } from '/src/app/loop.ts'
      export function createLoop(engine, modules, seed) {
        const loop = install({
          ...engine, reset(actual) {
            window.lastReset = actual
            window.resets = (window.resets ?? 0) + 1
            return engine.reset(actual)
          },
        }, modules, seed)
        window.finishFixture = (until = 'match') => {
          const card = []
          let decision
          const driver = {
            input(c, s) {
              if (window.localOpponent) return Object.assign(c, window.localOpponent.command(s))
              c.serve = s.phase === 'ready' && s.server === 0
              c.power = 0.55
            },
            event(e, s) {
              if (e.kind === 'game') card.push([...s.score])
              if (e.kind === until) decision = { tick: s.tick, side: e.side, games: s.games, points: s.score, card }
            },
          }
          modules.push(driver)
          loop.pause()
          try {
            for (let i = 0; i < 15000 && !decision; i++) {
              if (loop.advance(i * 50).dropped) throw Error('Dropped simulation steps')
            }
            return decision
          } finally {
            modules.pop()
            loop.pause()
          }
        }
        return loop
      }
    `
    if (id === '\0test-menu') return `
      import { createModule as install } from '/src/ui/index.ts'
      export { handlesTournament } from '/src/ui/index.ts'
      export function createModule(ctx, options) {
        window.menuActions = options.actions
        return install(ctx, options)
      }
    `
  },
}
