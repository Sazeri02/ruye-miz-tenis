// The app's existing import selects this installer in an integration fixture.
// This does not modify app or UI files, or the installer used in production.
import { createServer } from 'vite'

const slot = '\0career-installer'
export function testCareerHost() {
  return createServer({
    server: { host: '127.0.0.1', port: 5190 },
    plugins: [{
      name: 'test-career-installer', enforce: 'pre',
      resolveId(id, importer) {
        if (importer?.endsWith('/src/app/main.ts') && id === './tournamentHost') return slot
      },
      load(id) {
        if (id === slot) return "export { installCareerMenu as installMatchMenu } from '/src/career/host.ts'"
      }
    }]
  })
}
