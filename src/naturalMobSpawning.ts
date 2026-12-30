import { Vec3 } from 'vec3'

const OVERWORLD_PASSIVE = ['cow', 'pig', 'sheep', 'chicken', 'rabbit', 'horse']
const OVERWORLD_HOSTILE = ['zombie', 'skeleton', 'spider', 'creeper', 'enderman', 'slime', 'witch']
const NETHER_PASSIVE = ['strider']
const NETHER_HOSTILE = ['zombified_piglin', 'piglin', 'piglin_brute', 'hoglin', 'wither_skeleton', 'blaze', 'magma_cube', 'ghast', 'enderman']
const END_HOSTILE = ['enderman', 'shulker']

const UNDEAD_MOBS = new Set(['zombie', 'husk', 'drowned', 'zombie_villager', 'skeleton', 'stray', 'wither_skeleton'])

const mobListsFor = (env: string) => {
  if (env === 'nether') return { passive: NETHER_PASSIVE, hostile: NETHER_HOSTILE }
  if (env === 'end') return { passive: [], hostile: END_HOSTILE }
  return { passive: OVERWORLD_PASSIVE, hostile: OVERWORLD_HOSTILE }
}

export const enableNaturalMobSpawning = (server: any) => {
  const mcData = server.mcData
  if (!mcData) return

  let busy = false
  let tickCounter = 0
  let burnCounter = 0

  const countMobs = (world: any) =>
    Object.values(server.entities ?? {}).filter((e: any) => e?.type === 'mob' && !e.dead && e.world === world).length

  server.on('tick', () => {
    tickCounter++
    if (tickCounter % 200 !== 0) return
    if (busy) return
    if (server.gamerules?.doMobSpawning === false) return

    const difficulty = Number(server.options?.difficulty ?? 0)
    const players = (server.players ?? []).filter((p: any) => p?.world)
    if (players.length === 0) return

    busy = true
    void (async () => {
      try {
        for (const player of players) {
          const world = player.world
          if (countMobs(world) >= 24) continue

          const env = String(world?.environment ?? 'normal')
          const { passive, hostile } = mobListsFor(env)
          const hostileLightLimit = env === 'nether' ? 11 : 7

          for (let attempt = 0; attempt < 6; attempt++) {
            if (countMobs(world) >= 24) break

            const angle = Math.random() * Math.PI * 2
            const dist = 24 + Math.random() * 16
            const x = Math.floor(player.position.x + Math.cos(angle) * dist)
            const z = Math.floor(player.position.z + Math.sin(angle) * dist)

            // find ground
            let groundY = -1
            for (let yy = Math.floor(player.position.y) + 8; yy > Math.floor(player.position.y) - 16; yy--) {
              const pos = new Vec3(x, yy, z)
              const block = await world.getBlock(pos)
              if (!block || block.name === 'air') continue
              const above = await world.getBlock(pos.offset(0, 1, 0))
              if (above && above.name !== 'air' && above.name !== 'water') continue
              if (block.name === 'water' || block.name === 'lava') continue
              groundY = yy
              break
            }
            if (groundY < 0) continue

            const spawnPos = new Vec3(x + 0.5, groundY + 1, z + 0.5)
            const sky = await world.getSkyLight(spawnPos)
            const blockLight = await world.getBlockLight(spawnPos)
            const light = Math.max(Number(sky ?? 0), Number(blockLight ?? 0))

            let candidates: string[] = []
            if (difficulty > 0 && light <= hostileLightLimit) candidates = hostile
            else if (light >= 9) candidates = passive
            if (candidates.length === 0) continue

            // filter to mobs that exist in this version
            const usable = candidates.filter((name) => server.entityTypeId?.(name, 'mob') !== undefined)
            if (usable.length === 0) continue

            const name = usable[Math.floor(Math.random() * usable.length)]
            const typeId = server.entityTypeId(name, 'mob')
            if (typeId === undefined) continue

            try {
              server.spawnMob(typeId, world, spawnPos, { yaw: Math.random() * 360 })
            } catch {
              // ignore spawn failures
            }
          }
        }
      } finally {
        busy = false
      }
    })()
  })

  // Daylight burning for undead mobs in the overworld
  server.on('tick', () => {
    burnCounter++
    if (burnCounter % 40 !== 0) return
    const time = Number(server.time ?? 0)
    const isDay = time < 12000
    if (!isDay) return
    if (server.gamerules?.doDaylightCycle === false) {
      // still allow burning during day even if cycle disabled? keep burning
    }

    for (const mob of Object.values(server.entities ?? {}) as any[]) {
      if (!mob || mob.type !== 'mob' || mob.dead) continue
      if (!UNDEAD_MOBS.has(mob.name)) continue
      const world = mob.world
      if (!world || String(world.environment ?? 'normal') !== 'normal') continue
      if (mob.inWater || mob.inLava) continue

      void (async () => {
        try {
          const sky = await world.getSkyLight(mob.position)
          if (Number(sky ?? 0) < 15) return
          // ensure not under a roof: sky light at head position
          server.hurt(mob, 1, { knockback: 0 })
        } catch {
          // ignore
        }
      })()
    }
  })
}