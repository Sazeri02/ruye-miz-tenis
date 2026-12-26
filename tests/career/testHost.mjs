// Vite-only host integration. Model the one proposed branch in the shared
// UI slot before either tournament installer is chosen. No files on disk or
// production code are patched. Real engine, HUD and actions remain in use.
import { createServer } from 'vite'

export function testCareerHost() {
  return createServer({
    server: { host: '127.0.0.1', port: 5190 },
    plugins: [{
      name: 'test-career-installer', enforce: 'pre',
      transform(source, id) {
        if (!id.endsWith('/src/app/main.ts')) return
        if (source.includes('installCareerMenu')) return
        const slot = "if (name === 'ui') {"
        const legacy = "const extra = name === 'ui' ?"
        if (!source.includes(slot) && !source.includes(legacy)) throw Error('Expected the shared UI installation slot')
        const fixture = `
          if (root.querySelector('dialog.tt-career')) {
            modules.push(installCareerMenu(ctx, actions, install, {
              separateRound: factories['../ui/index.ts'].handlesTournament
            }))
            continue
          }`
        const app = source.includes(slot)
          ? source.replace(slot, slot + fixture)
          : source.replace(legacy, slot + fixture + '}\n' + legacy)
        return "import { installCareerMenu } from '../career/host'\n" + app
      }
    }]
  })
}
