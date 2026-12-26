/** Release a tournament action on cancellation even if a host worker ignores its signal. */
export async function interruptible<T>(job: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return job()
  signal.throwIfAborted()
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    // Attach handlers before invoking the host, which may synchronously cancel.
    return await Promise.race([cancelled, Promise.resolve().then(() => {
      signal.throwIfAborted()
      return job()
    })])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
