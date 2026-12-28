import { useEffect, useState } from 'react'
import { useSnapshot } from 'valtio'
import { miscUiState } from '../globalState'
import { platformManager } from '../PlatformManager'
import './starterGuide.css'

const GUIDE_SEEN_KEY = 'mineshaft:controlsGuideSeen'
const GOAL_BLOCKS = 3
const GUIDE_SHOW_MS = 15_000

/**
 * First-time controls guide and a small starter goal.
 * Shown once per browser after the world loads, does not block pointer lock.
 */
export default function StarterGuide () {
  const { gameLoaded, currentTouch } = useSnapshot(miscUiState)
  const [shown, setShown] = useState(false)
  const [mined, setMined] = useState(0)

  useEffect(() => {
    if (!gameLoaded) {
      setShown(false)
      return
    }
    if (platformManager.storage.get(GUIDE_SEEN_KEY)) return
    setShown(true)
    setMined(0)
    const onMined = () => setMined((count) => Math.min(GOAL_BLOCKS, count + 1))
    const activeBot = typeof bot !== 'undefined' ? bot : undefined
    activeBot?.on('diggingCompleted', onMined)
    const hideTimer = window.setTimeout(() => {
      platformManager.storage.set(GUIDE_SEEN_KEY, '1')
      setShown(false)
    }, GUIDE_SHOW_MS)
    return () => {
      window.clearTimeout(hideTimer)
      activeBot?.removeListener('diggingCompleted', onMined)
    }
  }, [gameLoaded])

  if (!gameLoaded || !shown) return null
  const goalDone = mined >= GOAL_BLOCKS

  return (
    <div className='starter-guide' aria-live='polite'>
      <div className='starter-guide-controls'>
        {currentTouch ? (
          <>
            <span><b>Joystick</b> to move</span>
            <span>•</span>
            <span><b>Drag</b> to look</span>
            <span>•</span>
            <span><b>Tap</b> to use</span>
            <span>•</span>
            <span><b>Hold</b> to mine</span>
          </>
        ) : (
          <>
            <span><b>WASD</b> to move</span>
            <span>•</span>
            <span><b>Left-click</b> to mine</span>
            <span>•</span>
            <span><b>Right-click</b> to place</span>
            <span>•</span>
            <span><b>E</b> for Inventory</span>
          </>
        )}
      </div>
      <div className={`starter-guide-goal${goalDone ? ' starter-guide-goal-done' : ''}`}>
        {goalDone ? 'Starter goal complete! Keep digging to find diamonds.' : `Starter goal: mine ${GOAL_BLOCKS} blocks (${mined}/${GOAL_BLOCKS})`}
      </div>
      <div className='starter-guide-hint'>{currentTouch ? 'Tap the top button to open the menu.' : 'Press Esc to open the menu.'}</div>
    </div>
  )
}
