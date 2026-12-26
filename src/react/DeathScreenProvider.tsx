import { useEffect } from 'react'
import { proxy, useSnapshot } from 'valtio'
import { disconnect } from '../flyingSquidUtils'
import { MessageFormatPart, formatMessage } from '../chatUtils'
import { showModal, hideModal } from '../globalState'
import { options } from '../optionsStorage'
import DeathScreen from './DeathScreen'
import { useIsModalActive } from './utilsApp'
import { canUsePortalRewards, grantItem, watchRewardedAd } from '../portalRewards'
import { showNotification } from './NotificationProvider'

const dieReasonProxy = proxy({ value: null as MessageFormatPart[] | null })
let pendingPickaxeReward = false

export default () => {
  const { value: dieReasonMessage } = useSnapshot(dieReasonProxy)
  const isModalActive = useIsModalActive('death-screen')

  useEffect(() => {
    bot._client.on('death_combat_event', (data) => {
      try {
        if (data.playerId !== bot.entity.id) return
        const messageParsed = JSON.parse(data.message)
        const parts = formatMessage(messageParsed)
        dieReasonProxy.value = parts
      } catch (err) {
        console.error(err)
      }
    })
    bot.on('health', () => { // bot.isAlive can be already false so can't use death event (respawn packet)
      if (dieReasonProxy.value || bot.health > 0) return
      dieReasonProxy.value = []
    })

    bot.on('respawn', () => {
      // todo don't close too early, instead wait for health event and make button disabled?
      dieReasonProxy.value = null
      if (!pendingPickaxeReward) return
      pendingPickaxeReward = false
      window.setTimeout(() => {
        if (grantItem('wooden_pickaxe', 1)) {
          showNotification('Reward', 'Starter pickaxe added to your inventory.')
        }
      }, 800)
    })

    if (bot.health === 0) {
      dieReasonProxy.value = []
    }
  }, [])

  useEffect(() => {
    if (dieReasonProxy.value) {
      if (!isModalActive) showModal({ reactType: 'death-screen' })
    } else if (isModalActive) {
      hideModal({ reactType: 'death-screen' })
    }
  }, [dieReasonMessage, isModalActive])

  if (!isModalActive || !dieReasonMessage || options.autoRespawn) return null

  const requestRespawn = () => {
    bot._client.write('client_command', bot.supportFeature('respawnIsPayload') ? { payload: 0 } : { actionId: 0 })
  }

  return <DeathScreen
    dieReasonMessage={dieReasonMessage as MessageFormatPart[]}
    respawnCallback={requestRespawn}
    rewardedRespawnCallback={canUsePortalRewards() ? async () => {
      const rewarded = await watchRewardedAd()
      if (!rewarded) {
        showNotification('Reward not earned', 'Watch the full ad to respawn with a pickaxe.', true)
        return
      }
      pendingPickaxeReward = true
      requestRespawn()
    } : undefined}
    disconnectCallback={() => {
      void disconnect()
    }}
  />
}
