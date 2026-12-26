// src/PlatformManager.ts
// Small, safe wrapper around the HTML5 portal SDKs (CrazyGames, Playgama, itch.io).
// Every SDK call is guarded so a missing SDK, a blocked iframe or an offline page never crashes the game.

export type PortalTarget = 'crazygames' | 'playgama' | 'itch'

export type AdType = 'midgame' | 'rewarded'

declare global {
  interface Window {
    CrazyGames?: any
    bridge?: any
    playgamaBridge?: any
    playgama?: any
    itch?: any
    __PLATFORM_TARGET__?: PortalTarget
  }
}

export interface SafeStorage {
  get(key: string): string | null
  set(key: string, value: string): boolean
  remove(key: string): void
}

const getPlaygamaBridge = (): any => {
  if (typeof window === 'undefined') return undefined
  return window.bridge ?? window.playgamaBridge ?? window.playgama
}

const withAudio = async () => {
  try {
    return await import('./basicSounds')
  } catch {
    return undefined
  }
}

/** Detect the portal we are running inside. */
export function detectPortalTarget(): PortalTarget {
  try {
    if (typeof window === 'undefined') return 'itch'
    if (window.__PLATFORM_TARGET__) return window.__PLATFORM_TARGET__
    // Check the host first: both SDK scripts are on the page everywhere and define globals.
    const host = typeof location !== 'undefined' ? location.hostname : ''
    if (/crazygames\./i.test(host)) return 'crazygames'
    if (/playgama/i.test(host)) return 'playgama'
    if (/itch\.io/i.test(host)) return 'itch'
    if (window.CrazyGames?.SDK) return 'crazygames'
    if (getPlaygamaBridge()) return 'playgama'
  } catch {
    // ignore
  }
  // Default to itch: it has no SDK and is the safest no-op target.
  return 'itch'
}

export class PlatformManager {
  target: PortalTarget
  private initPromise: Promise<void> | null = null
  private gameReadySent = false
  private gameplayRunning = false
  private platformMuted = false
  private audioStateBound = false

  constructor(target?: PortalTarget) {
    this.target = target ?? detectPortalTarget()
  }

  /** Call as early as possible. Never throws; resolves after the portal SDK is initialized. */
  init(): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve()
    if (!this.initPromise) {
      this.initPromise = this.initInternal()
    }
    return this.initPromise
  }

  private async initInternal(): Promise<void> {
    try {
      if (this.target === 'crazygames') {
        const sdk = window.CrazyGames?.SDK
        if (sdk?.init) await sdk.init()
        // Mute game audio when the player mutes the game in the CrazyGames settings.
        try {
          if (sdk?.game?.settings?.muteAudio) this.setPlatformMuted(true)
          sdk?.game?.addSettingsChangeListener?.((settings: any) => {
            this.setPlatformMuted(Boolean(settings?.muteAudio))
          })
        } catch {
          // ignore
        }
      } else if (this.target === 'playgama') {
        const bridge = getPlaygamaBridge()
        if (bridge?.initialize) await bridge.initialize()
        this.bindPlaygamaEvents(bridge)
        try {
          if (bridge?.platform?.isAudioEnabled === false) this.setPlatformMuted(true)
        } catch {
          // ignore
        }
      }
    } catch (err) {
      console.warn('PlatformManager.init failed:', err)
    }
  }

  private bindPlaygamaEvents(bridge: any): void {
    if (!bridge || this.audioStateBound) return
    this.audioStateBound = true
    try {
      const events = bridge.EVENT_NAME ?? {}
      bridge.platform?.on?.(events.AUDIO_STATE_CHANGED ?? 'audio_state_changed', (enabled: boolean) => {
        this.setPlatformMuted(!enabled)
      })
      bridge.platform?.on?.(events.PAUSE_STATE_CHANGED ?? 'pause_state_changed', (paused: boolean) => {
        this.setPlatformMuted(Boolean(paused))
      })
    } catch (err) {
      console.warn('PlatformManager: failed to bind Playgama events', err)
    }
  }

  private setPlatformMuted(muted: boolean): void {
    this.platformMuted = muted
    void withAudio().then((audio) => {
      try {
        if (muted) {
          audio?.stopAllSounds?.()
          audio?.suspendAudio?.()
        } else {
          audio?.resumeAudio?.()
        }
      } catch {
        // ignore
      }
    })
  }

  private run(label: string, fn: () => void): void {
    void this.init().then(() => {
      try {
        fn()
      } catch (err) {
        console.warn(`PlatformManager.${label} failed:`, err)
      }
    })
  }

  private playgamaSend(message: string): void {
    try {
      getPlaygamaBridge()?.platform?.sendMessage?.(message)
    } catch {
      // ignore
    }
  }

  // --- SDK lifecycle hooks (all guarded, queued after init) ---

  loadingStart(): void {
    this.run('loadingStart', () => {
      if (this.target === 'crazygames') {
        window.CrazyGames?.SDK?.game?.loadingStart?.()
      } else if (this.target === 'playgama') {
        this.playgamaSend('in_game_loading_started')
      }
    })
  }

  loadingStop(): void {
    this.run('loadingStop', () => {
      if (this.target === 'crazygames') {
        window.CrazyGames?.SDK?.game?.loadingStop?.()
      } else if (this.target === 'playgama') {
        this.playgamaSend('in_game_loading_stopped')
        if (!this.gameReadySent) {
          this.gameReadySent = true
          this.playgamaSend('game_ready')
        }
      }
    })
  }

  gameplayStart(): void {
    this.run('gameplayStart', () => {
      if (this.target === 'crazygames') {
        window.CrazyGames?.SDK?.game?.gameplayStart?.()
      } else if (this.target === 'playgama') {
        this.playgamaSend(this.gameplayRunning ? 'level_resumed' : 'level_started')
        this.gameplayRunning = true
      }
    })
  }

  gameplayStop(): void {
    this.run('gameplayStop', () => {
      if (this.target === 'crazygames') {
        window.CrazyGames?.SDK?.game?.gameplayStop?.()
      } else if (this.target === 'playgama') {
        if (this.gameplayRunning) {
          this.gameplayRunning = false
          this.playgamaSend('level_paused')
        }
      }
    })
  }

  /**
   * Request an ad. Pauses game audio, exits Pointer Lock, calls the SDK, then
   * resumes audio. Resolves true only when the ad was watched to the end (so a
   * rewarded ad can grant its reward). Pointer Lock is intentionally NOT
   * re-acquired automatically; the caller decides when to request it again.
   */
  async requestAd(type: AdType): Promise<boolean> {
    await this.init()
    const audio = await withAudio()
    // Pause audio first.
    try {
      audio?.stopAllSounds?.()
      audio?.suspendAudio?.()
    } catch {
      // ignore
    }
    // Unlock pointer lock so the portal overlay can show.
    try {
      document.exitPointerLock?.()
    } catch {
      // ignore
    }

    let ok = false
    try {
      if (this.target === 'crazygames') {
        ok = await this.requestCrazyGamesAd(type)
      } else if (this.target === 'playgama') {
        ok = await this.requestPlaygamaAd(type)
      } else {
        // itch.io has no ad SDK; treat as no-op success so the reward still works there.
        ok = true
      }
    } catch (err) {
      console.warn('PlatformManager.requestAd failed:', err)
      ok = false
    } finally {
      // Resume audio unless the platform still has audio muted/paused.
      if (!this.platformMuted) {
        try {
          audio?.resumeAudio?.()
        } catch {
          // ignore
        }
      }
    }
    return ok
  }

  private requestCrazyGamesAd(type: AdType): Promise<boolean> {
    return new Promise((resolve) => {
      const ad = window.CrazyGames?.SDK?.ad
      if (!ad?.requestAd) {
        resolve(false)
        return
      }
      let settled = false
      const finish = (value: boolean) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      try {
        ad.requestAd(type, {
          adStarted: () => {
            // Audio is already paused before the request.
          },
          adFinished: () => finish(true),
          adError: (error: unknown) => {
            console.warn('CrazyGames ad error:', error)
            finish(false)
          },
        })
      } catch (err) {
        console.warn('CrazyGames ad request failed:', err)
        finish(false)
      }
    })
  }

  private requestPlaygamaAd(type: AdType): Promise<boolean> {
    return new Promise((resolve) => {
      const bridge = getPlaygamaBridge()
      const advertisement = bridge?.advertisement
      if (!advertisement) {
        resolve(false)
        return
      }
      const events = bridge.EVENT_NAME ?? {}
      const eventName = type === 'rewarded'
        ? (events.REWARDED_STATE_CHANGED ?? 'rewarded_state_changed')
        : (events.INTERSTITIAL_STATE_CHANGED ?? 'interstitial_state_changed')
      let settled = false
      const finish = (value: boolean) => {
        if (settled) return
        settled = true
        try {
          advertisement.off?.(eventName, onStateChange)
        } catch {
          // ignore
        }
        resolve(value)
      }
      const onStateChange = (state: string) => {
        if (type === 'rewarded') {
          if (state === 'rewarded') finish(true)
          else if (state === 'closed' || state === 'failed') finish(false)
        } else if (state === 'closed') {
          finish(true)
        } else if (state === 'failed') {
          finish(false)
        }
      }
      try {
        advertisement.on?.(eventName, onStateChange)
        if (type === 'rewarded') {
          if (typeof advertisement.showRewarded !== 'function') {
            finish(false)
            return
          }
          advertisement.showRewarded()
        } else {
          if (typeof advertisement.showInterstitial !== 'function') {
            finish(false)
            return
          }
          advertisement.showInterstitial()
        }
      } catch (err) {
        console.warn('Playgama ad request failed:', err)
        finish(false)
      }
    })
  }

  // --- Safe storage (never throws in restricted iframes) ---

  storage: SafeStorage = {
    get: (key: string) => {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    },
    set: (key: string, value: string) => {
      try {
        localStorage.setItem(key, value)
        return true
      } catch {
        return false
      }
    },
    remove: (key: string) => {
      try {
        localStorage.removeItem(key)
      } catch {
        // ignore
      }
    }
  }
}

export const platformManager = new PlatformManager()
export default platformManager
