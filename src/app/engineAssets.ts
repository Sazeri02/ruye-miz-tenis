import { HZ } from '../contracts'

interface Wasm {
  HEAPF64: Float64Array
  _tt_hz(): number
  _tt_engine_features?(): number
  _tt_engine_best_of?(): number
  _tt_reset(seed: number): number
  _tt_step(...input: number[]): number
}

type ReceiveInstance = (instance: WebAssembly.Instance, module: WebAssembly.Module) => void
type Problem = 'unsupported' | 'download' | 'incompatible' | 'timeout'

export class EngineLoadError extends Error {
  constructor(readonly reason: Problem, message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'EngineLoadError'
  }
}

async function compile(url: URL, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const type = response.headers.get('content-type')?.trim().toLowerCase()
    if (type?.startsWith('text/html')) throw Error('Expected WebAssembly, received HTML')
    // A static server may serve valid bytes as application/octet-stream.
    // Consume the same response instead of retrying a failed streaming fetch.
    if (type === 'application/wasm' && WebAssembly.compileStreaming) {
      return await WebAssembly.compileStreaming(response)
    }
    return await WebAssembly.compile(await response.arrayBuffer())
  } catch (cause) {
    if (cause instanceof WebAssembly.CompileError) {
      throw new EngineLoadError('incompatible', 'Could not compile studio.wasm', cause)
    }
    throw new EngineLoadError('download', 'Could not load studio.wasm', cause)
  }
}

async function initialize(signal: AbortSignal, retry?: number) {
  if (typeof WebAssembly === 'undefined') {
    throw new EngineLoadError('unsupported', 'WebAssembly unavailable')
  }
  const url = new URL(import.meta.env.BASE_URL + 'wasm/studio.mjs', document.baseURI)
  const wasmUrl = new URL('studio.wasm', url)
  // Browsers can remember failed dynamic imports for the life of the page.
  // Refresh the pair together, only on a player-requested retry.
  if (retry !== undefined) {
    url.searchParams.set('retry', String(retry))
    wasmUrl.search = url.search
  }
  const [{ default: init }, binary] = await Promise.all([
    import(/* @vite-ignore */ url.href).catch(cause => {
      throw new EngineLoadError('download', 'Could not load studio.mjs', cause)
    }),
    compile(wasmUrl, signal)
  ])
  // import() itself cannot be cancelled. Never instantiate a late arrival.
  signal.throwIfAborted()
  try {
    // Emscripten owns imports and memory views. Give each host its own
    // instance of the already compiled module through the factory hook.
    const wasm: Wasm = await init({
      instantiateWasm(imports: WebAssembly.Imports, receive: ReceiveInstance) {
        signal.throwIfAborted()
        const instance = new WebAssembly.Instance(binary, imports)
        receive(instance, binary)
        return instance.exports
      }
    })
    if (!(wasm.HEAPF64 instanceof Float64Array) || typeof wasm._tt_reset !== 'function' ||
        typeof wasm._tt_step !== 'function' || wasm._tt_hz() !== HZ) {
      throw Error('Missing engine exports or incompatible timestep')
    }
    return { wasm, features: wasm._tt_engine_features?.() }
  } catch (cause) {
    throw new EngineLoadError('incompatible', 'Could not initialize the engine', cause)
  }
}

export async function loadEngineAssets(retry?: number) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new EngineLoadError('timeout', 'Engine startup timed out')), 30_000)
  })
  try {
    return await Promise.race([initialize(controller.signal, retry), deadline])
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}
