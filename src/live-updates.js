// Keep existing content visible while refreshing. Never overlap requests or
// publish a response after the page/account that requested it has gone away.
export function watchUpdates({read, onData, onError, onSettled = () => {}, intervalMs = 15000,
  windowTarget = window, documentTarget = document, timers = globalThis}) {
  let stopped = false, pending = null
  const abort = new AbortController()
  const visible = () => documentTarget.visibilityState !== 'hidden'
  const refresh = () => {
    if (stopped || !visible()) return Promise.resolve()
    if (pending) return pending
    pending = Promise.resolve().then(() => read(abort.signal)).then(data => {
      if (!stopped) onData(data)
    }).catch(error => {
      if (!stopped) onError(error)
    }).finally(() => {
      pending = null
      if (!stopped) onSettled()
    })
    return pending
  }
  windowTarget.addEventListener('focus', refresh)
  windowTarget.addEventListener('online', refresh)
  documentTarget.addEventListener('visibilitychange', refresh)
  const timer = timers.setInterval(refresh, intervalMs)
  refresh()
  return {
    refresh,
    stop() {
      stopped = true
      abort.abort()
      timers.clearInterval(timer)
      windowTarget.removeEventListener('focus', refresh)
      windowTarget.removeEventListener('online', refresh)
      documentTarget.removeEventListener('visibilitychange', refresh)
    }
  }
}
