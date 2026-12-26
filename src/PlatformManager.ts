// src/PlatformManager.ts
// Small, safe wrapper around the HTML5 portal SDKs (CrazyGames, Playgama, itch.io).
// Every SDK call is guarded so a missing SDK or a blocked iframe never crashes the game.

export type PortalTarget = 'crazygames' | 'playgama' | 'itch'

export type AdType = 'midgame' | 'rewarded'

declare global {
  interface Window {
    CrazyGames?: any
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

/** Detect the portal we are running inside. */
export function detectPortalTarget(): PortalTarget {
  try {
    if (window.__PLATFORM_TARGET__) return window.__PLATFORM_TARGET__
    if (window.CrazyGames) return 'crazygames'
    if (window.playgamaBridge || window.playgama) return 'playgama'
    if (window.itch) return 'itch'
    if (typeof location !== 'undefined' && /itch\.io/i.test(location.hostname)) return 'itch'
    if (typeof location !== 'undefined' && /playgama/i.test(location.hostname)) return 'playgama'
    if (typeof location !== 'undefined' && /crazygames/i.test(location.hostname)) return 'crazygames'
  } catch {
    // ignore
  }
  // Default to itch: it has no SDK and is the safest no-op target.
  return 'itch'
}

export class PlatformManager {
  target: PortalTarget

  constructor(target?: PortalTarget) {
    this.target = target ?? detectPortalTarget()
  }

  // --- SDK lifecycle hooks (all guarded) ---

  loadingStart(): void {
    try {
      if (this.target === 'crazygames') window.CrazyGames?.SDK?.game?.loadingStart?.()
      else if (this.target === 'playgama') {
        const b = window.playgamaBridge ?? window.playgama
        if (b?.game?.loadingStart) b.game.loadingStart()
        else b?.loadingStart?.()
      }
    } catch (err) {
      console.warn('PlatformManager.loadingStart failed:', err)
    }
  }

  loadingStop(): void {
    try {
      if (this.target === 'crazygames') window.CrazyGames?.SDK?.game?.loadingStop?.()
      else if (this.target === 'playgama') {
        const b = window.playgamaBridge ?? window.playgama
        if (b?.game?.loadingStop) b.game.loadingStop()
        else b?.loadingStop?.()
      }
    } catch (err) {
      console.warn('PlatformManager.loadingStop failed:', err)
    }
  }

  gameplayStart(): void {
    try {
      if (this.target === 'crazygames') window.CrazyGames?.SDK?.game?.gameplayStart?.()
      else if (this.target === 'playgama') {
        const b = window.playgamaBridge ?? window.playgama
        if (b?.game?.gameplayStart) b.game.gameplayStart()
        else b?.gameplayStart?.()
      }
    } catch (err) {
      console.warn('PlatformManager.gameplayStart failed:', err)
    }
  }

  gameplayStop(): void {
    try {
      if (this.target === 'crazygames') window.CrazyGames?.SDK?.game?.gameplayStop?.()
      else if (this.target === 'playgama') {
        const b = window.playgamaBridge ?? window.playgama
        if (b?.game?.gameplayStop) b.game.gameplayStop()
        else b?.gameplayStop?.()
      }
    } catch (err) {
      console.warn('PlatformManager.gameplayStop failed:', err)
    }
  }

  /**
   * Request an ad. Pauses game audio, exits Pointer Lock, calls the SDK, then
   * resumes audio. Pointer Lock is intentionally NOT re-acquired automatically;
   * the caller decides when to request it again (must be on a user gesture).
   */
  async requestAd(type: AdType): Promise<boolean> {
    // Import audio helpers once (lazy to avoid circular deps).
    let bs: any
    try {
      bs = await import('./basicSounds')
    } catch {
      bs = null
    }

    // Pause audio first.
    try {
      bs?.suspendAudio?.()
      bs?.stopAllSounds?.()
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
      if (this.target === 'crazygames' && window.CrazyGames?.SDK?.ad?.requestAd) {
        await window.CrazyGames.SDK.ad.requestAd(type)
        ok = true
      } else if (this.target === 'playgama') {
        const bridge = window.playgamaBridge ?? window.playgama
        if (bridge?.showAd) {
          await bridge.showAd(type)
          ok = true
        } else if (bridge?.ad?.requestAd) {
          await bridge.ad.requestAd(type)
          ok = true
        }
      } else {
        // itch.io has no ad SDK; treat as no-op success.
        ok = true
      }
    } catch (err) {
      console.warn('PlatformManager.requestAd failed:', err)
      ok = false
    } finally {
      // Resume audio.
      try {
        bs?.resumeAudio?.()
      } catch {
        // ignore
      }
    }
    return ok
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
