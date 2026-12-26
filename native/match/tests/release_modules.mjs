import { createServer } from 'vite'

// These fixtures only need Vite's TypeScript loader. No listener, HMR
// WebSocket or file watcher should be competing with a running game.
export function loadModules() {
  return createServer({
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom'
  })
}
