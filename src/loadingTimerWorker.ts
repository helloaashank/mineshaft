// Waits for loadingKeepAlive.ts. Timers inside a dedicated Web Worker keep their speed while the tab is hidden,
// while main-thread timers slow down to about one call per second (Chrome, Firefox).
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<{ id: number, ms: number }>) => void) | null
  postMessage: (message: { id: number }) => void
}

scope.onmessage = (event) => {
  const { id, ms } = event.data
  setTimeout(() => scope.postMessage({ id }), ms)
}
