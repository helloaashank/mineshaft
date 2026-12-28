// Keeps a world load moving while the browser tab is hidden (the player switched apps or locked the screen).
// A hidden page runs main-thread timers only about once per second and stops requestAnimationFrame, so loading
// would pause: chunk sending, column batching and the joining steps wait on short timers.
// Timers inside a dedicated Web Worker are not slowed by Chrome or Firefox, so during a load we route timers
// and animation frames through that worker while the page is hidden. A screen wake lock keeps the phone awake
// while the world is loading.

let active = false
let installed = false
let wakeLock: WakeLockSentinel | undefined
let wakeLockPending = false
let timerWorker: Worker | undefined
let nextHiddenId = 1_000_000_000
const pendingTimeouts = new Map<number, () => void>()
const pendingFrames = new Map<number, FrameRequestCallback>()

const originalSetTimeout = window.setTimeout
const originalClearTimeout = window.clearTimeout
const originalRequestAnimationFrame = window.requestAnimationFrame
const originalCancelAnimationFrame = window.cancelAnimationFrame

const canUseWorker = () => typeof Worker !== 'undefined' && process.env.SINGLE_FILE_BUILD !== 'true'
const isHiddenLoading = () => active && document.visibilityState === 'hidden'

const fallbackToNative = () => {
  const worker = timerWorker
  timerWorker = undefined
  worker?.terminate()
  const timeouts = [...pendingTimeouts.values()]
  pendingTimeouts.clear()
  for (const callback of timeouts) originalSetTimeout.call(window, callback, 0)
  const frames = [...pendingFrames.values()]
  pendingFrames.clear()
  for (const callback of frames) originalRequestAnimationFrame.call(window, callback)
}

const maybeStopWorker = () => {
  if (active || pendingTimeouts.size > 0 || pendingFrames.size > 0) return
  timerWorker?.terminate()
  timerWorker = undefined
}

const ensureWorker = () => {
  if (timerWorker || !canUseWorker()) return
  try {
    const worker = new Worker(new URL(/* webpackChunkName: "loading-timer-worker" */ './loadingTimerWorker.ts', import.meta.url), { name: 'loading-timer-worker' })
    worker.onmessage = (event: MessageEvent<{ id: number }>) => {
      const { id } = event.data
      const timeout = pendingTimeouts.get(id)
      if (timeout) {
        pendingTimeouts.delete(id)
        timeout()
      } else {
        const frame = pendingFrames.get(id)
        if (frame) {
          pendingFrames.delete(id)
          frame(performance.now())
        }
      }
      maybeStopWorker()
    }
    worker.onerror = () => {
      fallbackToNative()
    }
    timerWorker = worker
  } catch {
    timerWorker = undefined
  }
}

const cancelHiddenFrames = () => {
  pendingFrames.clear()
}

const setTimeoutWrapper = ((handler: TimerHandler, timeout?: number, ...args: any[]) => {
  if (isHiddenLoading() && typeof handler === 'function' && canUseWorker()) {
    ensureWorker()
    if (timerWorker) {
      const id = nextHiddenId++
      pendingTimeouts.set(id, () => handler(...args))
      try {
        timerWorker.postMessage({ id, ms: Math.max(0, Number(timeout) || 0) })
        return id
      } catch {
        pendingTimeouts.delete(id)
      }
    }
  }
  return originalSetTimeout.call(window, handler, timeout, ...args)
}) as typeof window.setTimeout

const clearTimeoutWrapper = ((id?: number) => {
  if (id !== undefined && pendingTimeouts.delete(id)) return
  originalClearTimeout.call(window, id)
}) as typeof window.clearTimeout

const requestAnimationFrameWrapper = ((callback: FrameRequestCallback) => {
  if (isHiddenLoading() && canUseWorker()) {
    ensureWorker()
    if (timerWorker) {
      const id = nextHiddenId++
      pendingFrames.set(id, callback)
      try {
        timerWorker.postMessage({ id, ms: 16 })
        return id
      } catch {
        pendingFrames.delete(id)
      }
    }
  }
  return originalRequestAnimationFrame.call(window, callback)
}) as typeof window.requestAnimationFrame

const cancelAnimationFrameWrapper = ((id: number) => {
  if (pendingFrames.delete(id)) return
  originalCancelAnimationFrame.call(window, id)
}) as typeof window.cancelAnimationFrame

const install = () => {
  if (installed) return
  installed = true
  window.setTimeout = setTimeoutWrapper
  window.clearTimeout = clearTimeoutWrapper
  window.requestAnimationFrame = requestAnimationFrameWrapper
  window.cancelAnimationFrame = cancelAnimationFrameWrapper
}

const requestWakeLock = async () => {
  if (!active || wakeLock || wakeLockPending) return
  if (!navigator.wakeLock || document.visibilityState !== 'visible') return
  wakeLockPending = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    wakeLockPending = false
    if (!active || document.visibilityState !== 'visible') {
      void lock.release()
      return
    }
    wakeLock = lock
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = undefined
    }, { once: true })
  } catch {
    wakeLockPending = false
  }
}

const onVisibilityChange = () => {
  if (!active) return
  if (document.visibilityState === 'visible') {
    // the native animation loop runs again on a visible page: drop queued worker frames
    cancelHiddenFrames()
    void requestWakeLock()
  } else {
    ensureWorker()
  }
}

/** call when a world or server load starts (see connect in index.ts) */
export const startLoadingKeepAlive = () => {
  if (active) return
  active = true
  install()
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (document.visibilityState === 'hidden') ensureWorker()
  void requestWakeLock()
}

/** call when the load ended, failed or was cancelled */
export const stopLoadingKeepAlive = () => {
  if (!active) return
  active = false
  document.removeEventListener('visibilitychange', onVisibilityChange)
  cancelHiddenFrames()
  if (wakeLock) {
    const lock = wakeLock
    wakeLock = undefined
    void lock.release()
  }
  maybeStopWorker()
}
