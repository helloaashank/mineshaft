// Keeps a world load moving while the browser tab is hidden (the player switched tabs or apps and locked the screen).
// A hidden page slows main-thread timers (setTimeout / setInterval) to about one call per second and stops
// requestAnimationFrame. The local server tick, mineflayer physics and chunk batching all wait on such timers,
// so loading would pause. Timers inside a dedicated Web Worker are not slowed by Chrome or Firefox: while a load
// runs and the page is hidden, all tracked timers and animation frames run through that worker. A screen wake lock
// keeps the phone awake while the world is loading.
//
// The wrappers are installed as soon as this module loads, so timers and animation frames that were started before
// the load (for example the viewer animation loop or the server tick) can also be moved to the worker on tab switch.

type TimerEntry = {
  id: number
  kind: 'timeout' | 'interval' | 'frame'
  mode: 'native' | 'worker'
  callback: (...args: any[]) => void
  args: any[]
  /** interval length in ms, and the time the next call is due for timeouts / intervals */
  ms: number
  due: number
  nativeId?: any
  workerId?: number
}

let active = false
let installed = false
let wakeLock: WakeLockSentinel | undefined
let wakeLockPending = false
let timerWorker: Worker | undefined
let nextTimerId = 1_000_000_000
let nextWorkerId = 1
const entries = new Map<number, TimerEntry>()
/** worker timer id -> entry (a worker id is new for every worker schedule, so stale worker messages are ignored) */
const workerTimers = new Map<number, TimerEntry>()

type NativeFn = (...args: any[]) => any
const originalSetTimeout = (typeof window !== 'undefined' ? window.setTimeout : setTimeout) as unknown as NativeFn
const originalClearTimeout = (typeof window !== 'undefined' ? window.clearTimeout : clearTimeout) as unknown as NativeFn
const originalSetInterval = (typeof window !== 'undefined' ? window.setInterval : setInterval) as unknown as NativeFn
const originalClearInterval = (typeof window !== 'undefined' ? window.clearInterval : clearInterval) as unknown as NativeFn
const originalRequestAnimationFrame = (typeof window !== 'undefined' ? window.requestAnimationFrame : (() => 0)) as unknown as NativeFn
const originalCancelAnimationFrame = (typeof window !== 'undefined' ? window.cancelAnimationFrame : (() => { })) as unknown as NativeFn

const canUseWorker = () => typeof Worker !== 'undefined' && process.env.SINGLE_FILE_BUILD !== 'true'
const now = () => performance.now()

const ensureWorker = () => {
  if (timerWorker || !canUseWorker()) return
  try {
    const worker = new Worker(new URL(/* webpackChunkName: "loading-timer-worker" */ './loadingTimerWorker.ts', import.meta.url), { name: 'loading-timer-worker' })
    worker.onmessage = (event: MessageEvent<{ id: number }>) => {
      const { id } = event.data
      const entry = workerTimers.get(id)
      if (!entry || entry.mode !== 'worker' || entry.workerId !== id) return
      if (entry.kind === 'interval') {
        entry.due = now() + entry.ms
        entry.callback(...entry.args)
        return
      }
      workerTimers.delete(id)
      entry.workerId = undefined
      if (entries.get(entry.id) !== entry) return
      entries.delete(entry.id)
      if (entry.kind === 'frame') {
        entry.callback(now())
      } else {
        entry.callback(...entry.args)
      }
    }
    worker.onerror = () => {
      fallbackToNative()
    }
    timerWorker = worker
  } catch {
    timerWorker = undefined
  }
}

const maybeStopWorker = () => {
  if (workerTimers.size > 0) return
  timerWorker?.terminate()
  timerWorker = undefined
}

const cancelScheduled = (entry: TimerEntry) => {
  if (entry.mode === 'native') {
    if (entry.nativeId !== undefined) {
      if (entry.kind === 'frame') {
        originalCancelAnimationFrame.call(window, entry.nativeId)
      } else if (entry.kind === 'interval') {
        originalClearInterval.call(window, entry.nativeId)
      } else {
        originalClearTimeout.call(window, entry.nativeId)
      }
      entry.nativeId = undefined
    }
  } else if (entry.workerId !== undefined) {
    workerTimers.delete(entry.workerId)
    try {
      timerWorker?.postMessage({ id: entry.workerId, cancel: true })
    } catch {
      // the worker is gone: nothing to cancel
    }
    entry.workerId = undefined
  }
}

const scheduleNative = (entry: TimerEntry) => {
  entry.mode = 'native'
  if (entry.kind === 'timeout') {
    let nativeId: any
    nativeId = originalSetTimeout.call(window, () => {
      if (entries.get(entry.id) !== entry || entry.mode !== 'native' || entry.nativeId !== nativeId) return
      entries.delete(entry.id)
      entry.nativeId = undefined
      entry.callback(...entry.args)
    }, Math.max(0, entry.due - now()))
    entry.nativeId = nativeId
  } else if (entry.kind === 'interval') {
    let nativeId: any
    nativeId = originalSetInterval.call(window, () => {
      if (entries.get(entry.id) !== entry || entry.mode !== 'native' || entry.nativeId !== nativeId) return
      entry.due = now() + entry.ms
      entry.callback(...entry.args)
    }, entry.ms)
    entry.nativeId = nativeId
  } else {
    let nativeId: any
    nativeId = originalRequestAnimationFrame.call(window, (timestamp: number) => {
      if (entries.get(entry.id) !== entry || entry.mode !== 'native' || entry.nativeId !== nativeId) return
      entries.delete(entry.id)
      entry.nativeId = undefined
      entry.callback(timestamp)
    })
    entry.nativeId = nativeId
  }
}

const scheduleWorker = (entry: TimerEntry) => {
  ensureWorker()
  if (!timerWorker) {
    scheduleNative(entry)
    return
  }
  entry.mode = 'worker'
  const workerId = nextWorkerId++
  entry.workerId = workerId
  workerTimers.set(workerId, entry)
  const ms = entry.kind === 'frame' ? 16 : entry.kind === 'interval' ? entry.ms : Math.max(0, entry.due - now())
  try {
    timerWorker.postMessage({
      id: workerId,
      ms,
      repeatMs: entry.kind === 'interval' ? entry.ms : undefined
    })
  } catch {
    workerTimers.delete(workerId)
    entry.workerId = undefined
    scheduleNative(entry)
  }
}

const scheduleEntry = (entry: TimerEntry, mode: 'native' | 'worker') => {
  if (mode === 'worker' && canUseWorker()) {
    scheduleWorker(entry)
  } else {
    scheduleNative(entry)
  }
}

const migrateAll = (mode: 'native' | 'worker') => {
  if (mode === 'worker' && !canUseWorker()) return
  for (const entry of [...entries.values()]) {
    if (entry.mode === mode) continue
    cancelScheduled(entry)
    scheduleEntry(entry, mode)
  }
}

const fallbackToNative = () => {
  const worker = timerWorker
  timerWorker = undefined
  worker?.terminate()
  workerTimers.clear()
  for (const entry of [...entries.values()]) {
    if (entry.mode !== 'worker') continue
    entry.workerId = undefined
    entry.mode = 'native'
    scheduleNative(entry)
  }
}

const removeEntry = (id: number | undefined) => {
  if (id === undefined) return false
  const entry = entries.get(id)
  if (!entry) return false
  entries.delete(id)
  cancelScheduled(entry)
  maybeStopWorker()
  return true
}

const setTimeoutWrapper = ((handler: TimerHandler, timeout?: number, ...args: any[]) => {
  if (typeof handler !== 'function') return originalSetTimeout.call(window, handler, timeout, ...args)
  const ms = Math.max(0, Number(timeout) || 0)
  const entry: TimerEntry = {
    id: nextTimerId++,
    kind: 'timeout',
    mode: 'native',
    callback: handler as (...args: any[]) => void,
    args,
    ms,
    due: now() + ms
  }
  entries.set(entry.id, entry)
  scheduleEntry(entry, active && document.visibilityState === 'hidden' ? 'worker' : 'native')
  return entry.id
}) as typeof window.setTimeout

const clearTimeoutWrapper = ((id?: number) => {
  if (removeEntry(id)) return
  originalClearTimeout.call(window, id)
}) as typeof window.clearTimeout

const setIntervalWrapper = ((handler: TimerHandler, timeout?: number, ...args: any[]) => {
  if (typeof handler !== 'function') return originalSetInterval.call(window, handler, timeout, ...args)
  const ms = Math.max(4, Number(timeout) || 0)
  const entry: TimerEntry = {
    id: nextTimerId++,
    kind: 'interval',
    mode: 'native',
    callback: handler as (...args: any[]) => void,
    args,
    ms,
    due: now() + ms
  }
  entries.set(entry.id, entry)
  scheduleEntry(entry, active && document.visibilityState === 'hidden' ? 'worker' : 'native')
  return entry.id
}) as typeof window.setInterval

const clearIntervalWrapper = ((id?: number) => {
  if (removeEntry(id)) return
  originalClearInterval.call(window, id)
}) as typeof window.clearInterval

const requestAnimationFrameWrapper = ((callback: FrameRequestCallback) => {
  const entry: TimerEntry = {
    id: nextTimerId++,
    kind: 'frame',
    mode: 'native',
    callback: callback as (...args: any[]) => void,
    args: [],
    ms: 16,
    due: now() + 16
  }
  entries.set(entry.id, entry)
  scheduleEntry(entry, active && document.visibilityState === 'hidden' ? 'worker' : 'native')
  return entry.id
}) as typeof window.requestAnimationFrame

const cancelAnimationFrameWrapper = ((id: number) => {
  if (removeEntry(id)) return
  originalCancelAnimationFrame.call(window, id)
}) as typeof window.cancelAnimationFrame

const install = () => {
  if (installed) return
  installed = true
  window.setTimeout = setTimeoutWrapper
  window.clearTimeout = clearTimeoutWrapper
  window.setInterval = setIntervalWrapper
  window.clearInterval = clearIntervalWrapper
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
  if (document.visibilityState === 'hidden') {
    ensureWorker()
    // keep server ticks, physics and the animation loop at full speed in the hidden tab
    migrateAll('worker')
  } else {
    migrateAll('native')
    maybeStopWorker()
    void requestWakeLock()
  }
}

if (typeof window !== 'undefined') {
  install()
}

/** call when a world or server load starts (see connect in index.ts) */
export const startLoadingKeepAlive = () => {
  install()
  if (active) return
  active = true
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (document.visibilityState === 'hidden') {
    ensureWorker()
    migrateAll('worker')
  }
  void requestWakeLock()
}

/** call when the load ended, failed or was cancelled */
export const stopLoadingKeepAlive = () => {
  if (!active) return
  active = false
  document.removeEventListener('visibilitychange', onVisibilityChange)
  // hand all timers back to the browser: loading is over, the game runs normally
  migrateAll('native')
  maybeStopWorker()
  if (wakeLock) {
    const lock = wakeLock
    wakeLock = undefined
    void lock.release()
  }
}
