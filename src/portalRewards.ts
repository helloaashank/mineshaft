// Helpers for optional rewarded-video rewards in single-player worlds.
// Rewards use the integrated server `/give` command (single-player is always OP).

import { platformManager } from './PlatformManager'
import { miscUiState } from './globalState'

export const canUsePortalRewards = (): boolean => {
  if (!miscUiState.singleplayer) return false
  return typeof bot !== 'undefined' && !!bot?.username
}

/** Show a rewarded ad. Resolves true only when the reward is earned. */
export const watchRewardedAd = async (): Promise<boolean> => {
  try {
    return await platformManager.requestAd('rewarded')
  } catch (err) {
    console.warn('Rewarded ad failed:', err)
    return false
  }
}

/** Give an item to the local player. Returns false outside single-player. */
export const grantItem = (itemName: string, count = 1): boolean => {
  if (!canUsePortalRewards()) return false
  try {
    bot.chat(`/give ${bot.username} ${itemName} ${count}`)
    return true
  } catch (err) {
    console.warn('Failed to grant reward item:', err)
    return false
  }
}
