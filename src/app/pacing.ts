// Limit GPU queue depth without waiting in the input or simulation path.
// Browsers signal a fence after earlier WebGL work has finished executing.
export function framePacer(gl: WebGL2RenderingContext) {
  let pending: WebGLSync | null = null
  function clear() {
    if (pending && !gl.isContextLost()) gl.deleteSync(pending)
    pending = null
  }
  function ready() {
    if (gl.isContextLost()) return false
    if (!pending) return true
    if (gl.clientWaitSync(pending, 0, 0) === gl.TIMEOUT_EXPIRED) return false
    clear()
    return true
  }
  return {
    ready,
    present(draw: () => void) {
      if (!ready()) return false
      draw()
      if (gl.isContextLost()) return false
      pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      return true
    },
    clear
  }
}
