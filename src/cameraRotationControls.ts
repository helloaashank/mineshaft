import { getClampedBoatPassengerYaw, isBoatEntityName } from 'minecraft-renderer/src/three/entity/boatPassengerRotation'
import { getPlayerStateUtils } from 'minecraft-renderer/src'
import { contro } from './controls'
import { activeModalStack, isGameActive, miscUiState, showModal } from './globalState'
import { options } from './optionsStorage'
import { hideNotification, notificationProxy } from './react/NotificationProvider'
import { pointerLock } from './utils'
import { updateMotion, initMotionTracking } from './react/uiMotion'

// Mice with a high polling rate send many mousemove events per frame (up to one per
// millisecond). Their movement is summed and applied once per frame instead of dropping
// events: dropping loses part of the motion, so the camera feels like it resists the
// mouse and the sensitivity changes with the polling rate.
const pendingMouseMove = { x: 0, y: 0 }
let pendingMouseFrame: number | undefined
/** movement right after the pointer lock is (re)acquired can carry a big jump */
let ignoreMouseUntil = 0
/**
 * Real mouse movement changes smoothly: one event is close in size to the events just
 * before and after it. Chromium on Windows sometimes reports one isolated value many
 * times larger than the real motion (mostly with high polling rate mice). Such a value
 * is held back and only applied when the next event is a similar size in the same
 * direction, as happens during a real fast flick.
 */
const jumpFactor = 4
/** last few accepted events, kept across pauses: a real move starts small again */
const recentMouseMoves: Array<{ x: number, y: number }> = []
/** a suspicious event that waits for the next event to confirm or reject it */
let heldMouseMove: { x: number, y: number } | null = null

export type CameraMoveEvent = {
  movementX: number
  movementY: number
  type: string
  stopPropagation?: () => void
}

export function onCameraMove (e: MouseEvent | CameraMoveEvent) {
  if (!isGameActive(true)) return
  const isMouseLook = e.type === 'mousemove'
  if (isMouseLook && !document.pointerLockElement) return
  e.stopPropagation?.()
  if (getPlayerStateUtils(appViewer.playerState.reactive).isSpectatingEntity()) return
  if (!isMouseLook) {
    if (e.type === 'touchmove') {
      applyTouchCameraMove(e.movementX, e.movementY)
    } else {
      applyCameraMove(e.movementX, e.movementY)
    }
    return
  }
  if (performance.now() < ignoreMouseUntil) return
  const { movementX, movementY } = e as MouseEvent
  if (!Number.isFinite(movementX) || !Number.isFinite(movementY)) return
  handleMouseMove(movementX, movementY)
}

function handleMouseMove (movementX: number, movementY: number) {
  if (movementX === 0 && movementY === 0) return
  const move = { x: movementX, y: movementY }
  if (heldMouseMove) {
    const held = heldMouseMove
    heldMouseMove = null
    // the next event confirms a real fast flick: same direction, not much smaller
    if (isSameFlick(held, move)) applyMouseMove(held)
  }
  if (isSuspectJump(move)) {
    heldMouseMove = move
    return
  }
  applyMouseMove(move)
}

/** an event that jumps in size or reverses direction at once is a jump candidate until confirmed */
function isSuspectJump (move: { x: number, y: number }) {
  if (recentMouseMoves.length === 0) return false
  const distance = Math.hypot(move.x, move.y)
  const largestRecent = Math.max(...recentMouseMoves.map(recent => Math.hypot(recent.x, recent.y)))
  if (distance > jumpFactor * largestRecent) return true
  // a real mouse move slows down before it changes direction, so a large move
  // straight against the previous one is a jump too
  const previous = recentMouseMoves.at(-1)!
  return previous.x * move.x + previous.y * move.y < 0 && distance >= Math.hypot(previous.x, previous.y)
}

function isSameFlick (held: { x: number, y: number }, next: { x: number, y: number }) {
  if (held.x * next.x + held.y * next.y <= 0) return false
  return Math.hypot(next.x, next.y) * jumpFactor >= Math.hypot(held.x, held.y)
}

function applyMouseMove (move: { x: number, y: number }) {
  recentMouseMoves.push(move)
  if (recentMouseMoves.length > 4) recentMouseMoves.shift()
  pendingMouseMove.x += move.x
  pendingMouseMove.y += move.y
  if (pendingMouseFrame === undefined) {
    pendingMouseFrame = requestAnimationFrame(flushMouseMove)
  }
}

function flushMouseMove () {
  pendingMouseFrame = undefined
  const { x, y } = pendingMouseMove
  pendingMouseMove.x = 0
  pendingMouseMove.y = 0
  if (x === 0 && y === 0) return
  if (!isGameActive(true)) return
  applyCameraMove(x, y)
}

/** Bedrock touch look speed: sensitivity 0-1, default 0.6, from the Bedrock touch camera formula (degrees per pixel) */
function getTouchCameraFactor () {
  const sensitivity = Math.max(0, Math.min(1, options.touchSensitivity / 100))
  const value = 0.81 * Math.pow(1.1 * sensitivity, 0.6125)
  return (32 / 93275) * Math.pow(1.6 + 6.4 * value, 3.6) * Math.PI / 180
}

function applyTouchCameraMove (movementX: number, movementY: number) {
  const factor = getTouchCameraFactor()
  moveCameraRawHandler({
    x: movementX * factor,
    y: movementY * factor
  })
  bot.mouse.update()
  updateMotion()
}

function applyCameraMove (movementX: number, movementY: number) {
  let { mouseSensX, mouseSensY } = options
  if (mouseSensY === -1) mouseSensY = mouseSensX
  moveCameraRawHandler({
    x: movementX * mouseSensX * 0.0001,
    y: movementY * mouseSensY * 0.0001
  })
  bot.mouse.update()
  updateMotion()
}

export const moveCameraRawHandler = ({ x, y }: { x: number; y: number }) => {
  const maxPitch = 0.5 * Math.PI
  const minPitch = -0.5 * Math.PI

  appViewer.lastCamUpdate = Date.now()

  // if (viewer.world.freeFlyMode) {
  //   // Update freeFlyState directly
  //   viewer.world.freeFlyState.yaw = (viewer.world.freeFlyState.yaw - x) % (2 * Math.PI)
  //   viewer.world.freeFlyState.pitch = Math.max(minPitch, Math.min(maxPitch, viewer.world.freeFlyState.pitch - y))
  //   return
  // }

  if (!bot?.entity) return
  const pitch = bot.entity.pitch - y
  const requestedYaw = bot.entity.yaw - x
  const clampedYaw = resolveBoatPassengerLookYaw(requestedYaw)
  // the camera must get the clamped pitch too, otherwise the view turns over the top
  const clampedPitch = Math.max(minPitch, Math.min(maxPitch, pitch))
  void bot.look(clampedYaw, clampedPitch, true)
  appViewer.backend?.updateCamera(null, clampedYaw, clampedPitch)
}

function resolveBoatPassengerLookYaw (requestedYaw: number): number {
  const { vehicle } = bot
  if (!vehicle || !isBoatEntityName(vehicle.name)) return requestedYaw
  const boatYaw = vehicle.yaw
  if (!Number.isFinite(boatYaw) || !Number.isFinite(requestedYaw)) return requestedYaw
  return getClampedBoatPassengerYaw(requestedYaw, boatYaw)
}

window.addEventListener('mousemove', (e: MouseEvent) => {
  onCameraMove(e)
}, { capture: true })

export const onControInit = () => {
  contro.on('stickMovement', ({ stick, vector }) => {
    if (!isGameActive(true)) return
    if (stick !== 'right') return
    let { x, z } = vector
    if (Math.abs(x) < 0.18) x = 0
    if (Math.abs(z) < 0.18) z = 0
    onCameraMove({
      movementX: x * 10,
      movementY: z * 10,
      type: 'stickMovement',
      stopPropagation () {}
    } as CameraMoveEvent)
    miscUiState.usingGamepadInput = true
  })
}

function pointerLockChangeCallback () {
  ignoreMouseUntil = performance.now() + 100
  pendingMouseMove.x = 0
  pendingMouseMove.y = 0
  recentMouseMoves.length = 0
  heldMouseMove = null
  if (appViewer.rendererState.preventEscapeMenu) return
  if (!pointerLock.hasPointerLock && activeModalStack.length === 0 && miscUiState.gameLoaded) {
    showModal({ reactType: 'pause-screen' })
  }
}

document.addEventListener('pointerlockchange', pointerLockChangeCallback, false)
