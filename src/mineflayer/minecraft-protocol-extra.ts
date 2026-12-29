import EventEmitter from 'events'
import clientAutoVersion from 'minecraft-protocol/src/client/autoVersion'
import minecraftPing from 'minecraft-protocol/src/ping'
import supportedVersions from '../supportedVersions.mjs'

const SERVER_OFFLINE_MESSAGE = 'This server is offline right now. Start it in your server panel (for Aternos, press Start) and wait until it is online, then try again.'

/** A sleeping server (for example Aternos) answers with protocol -1, version name "Offline" or not at all for old pings */
const isServerOfflineStatus = (response: any) => {
  return response?.version?.protocol === -1 || /offline/i.test(String(response?.version?.name ?? '')) || /offline/i.test(JSON.stringify(response?.description ?? ''))
}

/** Some sleeping servers do not answer the old preferred ping. Ask again with the newest supported version to tell offline apart from a network error */
const checkServerOfflineWithLatestVersion = async (host: string, port: number | undefined, stream?: any) => {
  try {
    const latestVersion = supportedVersions.at(-1)!
    const response = await minecraftPing({
      host,
      port: port ?? 25565,
      version: latestVersion,
      noPongTimeout: 5000,
      closeTimeout: 10_000,
      ...(stream ? { stream } : {})
    })
    return isServerOfflineStatus(response)
  } catch {
    return false
  }
}

export const pingServerVersion = async (ip: string, port?: number, mergeOptions: Record<string, any> = {}) => {
  const fakeClient = new EventEmitter() as any
  const options = {
    host: ip,
    port,
    noPongTimeout: 10_000,
    closeTimeout: 20_000,
    ...mergeOptions,
  }
  let latency = 0
  let fullInfo: any = null
  fakeClient.autoVersionHooks = [(res) => {
    latency = res.latency
    fullInfo = res
  }]

  // TODO use client.socket.destroy() instead of client.end() for faster cleanup
  clientAutoVersion(fakeClient, options)
  await Promise.race([
    new Promise<void>((resolve, reject) => {
      fakeClient.once('connect_allowed', () => {
        resolve()
      })
    }),
    new Promise<void>((resolve, reject) => {
      fakeClient.on('error', (err) => {
        const message = String(err?.message ?? err)
        const fail = async () => {
          if (/Unsupported protocol version '-?1'/.test(message)) {
            reject(new Error(SERVER_OFFLINE_MESSAGE))
            return
          }
          if (message.startsWith('Unsupported protocol version')) {
            reject(new Error('The server uses a Minecraft version this game does not support yet.'))
            return
          }
          if (await checkServerOfflineWithLatestVersion(ip, port, mergeOptions.stream)) {
            reject(new Error(SERVER_OFFLINE_MESSAGE))
            return
          }
          reject(new Error(message))
        }
        void fail()
      })
      if (mergeOptions.stream) {
        mergeOptions.stream.on('end', (err) => {
          setTimeout(() => {
            reject(new Error('Connection closed. Please report if you see this but the server is actually fine.'))
          })
        })
      }
    })
  ])

  return {
    version: fakeClient.version,
    latency,
    fullInfo,
  }
}

const MAX_PACKET_SIZE = 2_097_152 // 2mb
const CHAT_MAX_PACKET_DEPTH = 200 // todo improve perf

const CHAT_VALIDATE_PACKETS = new Set([
  'chat',
  'system_chat',
  'player_chat',
  'profileless_chat',
  'kick_disconnect',
  'resource_pack_send',
  'action_bar',
  'set_title_text',
  'set_title_subtitle',
  'title',
  'death_combat_event',
  'server_data',
  'scoreboard_objective',
  'scoreboard_team',
  'playerlist_header',
  'boss_bar'
])

export const validatePacket = (name: string, data: any, fullBuffer: Buffer, isFromServer: boolean) => {
  // todo find out why chat is so slow with react
  if (!isFromServer) return

  if (fullBuffer.length > MAX_PACKET_SIZE) {
    console.groupCollapsed(`Packet ${name} is too large: ${fullBuffer.length} bytes`)
    console.log(data)
    console.groupEnd()
    throw new Error(`Packet ${name} is too large: ${fullBuffer.length} bytes`)
  }

  if (CHAT_VALIDATE_PACKETS.has(name)) {
    // todo count total number of objects instead of max depth
    const maxDepth = getObjectMaxDepth(data)
    if (maxDepth > CHAT_MAX_PACKET_DEPTH) {
      console.groupCollapsed(`Packet ${name} have too many nested objects: ${maxDepth}`)
      console.log(data)
      console.groupEnd()
      throw new Error(`Packet ${name} have too many nested objects: ${maxDepth}`)
    }
  }
}

function getObjectMaxDepth (obj: unknown, currentDepth = 0): number {
  // Base case: null or primitive types have depth 0
  if (obj === null || typeof obj !== 'object' || obj instanceof Buffer) {
    return currentDepth
  }

  // Handle arrays and objects
  let maxDepth = currentDepth

  if (Array.isArray(obj)) {
    // For arrays, check each element
    for (const item of obj) {
      const depth = getObjectMaxDepth(item, currentDepth + 1)
      maxDepth = Math.max(maxDepth, depth)
    }
  } else {
    // For objects, check each value
    // eslint-disable-next-line guard-for-in
    for (const key in obj) {
      const depth = getObjectMaxDepth(obj[key], currentDepth + 1)
      maxDepth = Math.max(maxDepth, depth)
    }
  }

  return maxDepth
}
