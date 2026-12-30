import { Vec3 } from 'vec3'

const PASSIVE_MOBS = ['cow', 'pig', 'sheep', 'chicken']
const HOSTILE_MOBS = ['zombie', 'skeleton', 'spider', 'creeper']

export const enableNaturalMobSpawning = (server: any) => {
  const mcData = server.mcData
  if (!mcData) return

  let busy = false
  let tickCounter = 0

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
            if (difficulty > 0 && light <= 7) candidates = HOSTILE_MOBS
            else if (light >= 9) candidates = PASSIVE_MOBS
            if (candidates.length === 0) continue

            const name = candidates[Math.floor(Math.random() * candidates.length)]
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
}