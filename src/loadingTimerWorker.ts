// Waits for loadingKeepAlive.ts. Timers inside a dedicated Web Worker keep their speed while the tab is hidden,
// while main-thread timers slow down to about one call per second (Chrome, Firefox).
interface TimerMessage {
  id: number
  ms?: number
  repeatMs?: number
  cancel?: boolean
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<TimerMessage>) => void) | null
  postMessage: (message: { id: number }) => void
}

const timers = new Map<number, ReturnType<typeof setTimeout>>()

const arm = (id: number, ms: number, repeatMs?: number) => {
  const handle = setTimeout(() => {
    if (!timers.has(id)) return
    if (repeatMs === undefined) timers.delete(id)
    scope.postMessage({ id })
    if (repeatMs !== undefined && timers.has(id)) arm(id, Math.max(0, repeatMs), repeatMs)
  }, Math.max(0, ms))
  timers.set(id, handle)
}

scope.onmessage = (event) => {
  const { id, ms, repeatMs, cancel } = event.data
  if (cancel) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    return
  }
  arm(id, ms ?? 0, repeatMs)
}
