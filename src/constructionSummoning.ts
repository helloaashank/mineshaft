import { Vec3 } from 'vec3'

const SOUL_BLOCKS = new Set(['soul_sand', 'soul_soil'])

const isName = async (world: any, pos: any, names: string[] | Set<string>) => {
  try {
    const b = await world.getBlock(pos)
    const set = names instanceof Set ? names : new Set(names)
    return !!b && set.has(String(b.name))
  } catch {
    return false
  }
}

const setAir = async (server: any, world: any, pos: any) => {
  try { await server.setBlockType(world, pos, 0) } catch { /* ignore */ }
}

export const enableConstructionSummoning = (server: any) => {
  const mcData = server?.mcData
  if (!mcData) return

  const checkWither = async (world: any, pos: any) => {
    // pos is a placed wither skeleton skull. Try both horizontal axes.
    for (const axis of ['x', 'z'] as const) {
      for (const offset of [-1, 0, 1]) {
        // pos is one of the three skulls; compute the center skull position.
        const center = pos.clone()
        if (axis === 'x') center.x = pos.x - offset
        else center.z = pos.z - offset

        const skulls = [
          center.clone().offset(axis === 'x' ? -1 : 0, 0, axis === 'z' ? -1 : 0),
          center.clone(),
          center.clone().offset(axis === 'x' ? 1 : 0, 0, axis === 'z' ? 1 : 0),
        ]
        const soulRow = skulls.map((p) => p.clone().offset(0, -1, 0))
        const bottomSoul = center.clone().offset(0, -2, 0)

        let ok = true
        for (const p of skulls) {
          if (!(await isName(world, p, new Set(['wither_skeleton_skull', 'wither_skeleton_wall_skull'])))) { ok = false; break }
        }
        if (!ok) continue
        for (const p of soulRow) {
          if (!(await isName(world, p, SOUL_BLOCKS))) { ok = false; break }
        }
        if (!ok) continue
        if (!(await isName(world, bottomSoul, SOUL_BLOCKS))) continue

        // Valid: remove blocks and spawn wither.
        for (const p of skulls) await setAir(server, world, p)
        for (const p of soulRow) await setAir(server, world, p)
        await setAir(server, world, bottomSoul)

        const typeId = server.entityTypeId?.('wither', 'mob')
        if (typeId !== undefined) {
          try { server.spawnMob(typeId, world, new Vec3(center.x + 0.5, center.y, center.z + 0.5)) } catch { /* ignore */ }
        }
        return true
      }
    }
    return false
  }

  const checkIronGolem = async (world: any, pos: any) => {
    // pos is a placed carved pumpkin / jack o lantern.
    for (const axis of ['x', 'z'] as const) {
      const center = pos.clone()
      // pumpkin sits on top of the center iron block: iron row is one below.
      const ironY = pos.y - 1
      const left = center.clone(); if (axis === 'x') left.x = center.x - 1; else left.z = center.z - 1
      const right = center.clone(); if (axis === 'x') right.x = center.x + 1; else right.z = center.z + 1
      const below = new Vec3(center.x, ironY - 1, center.z)

      const irons = [
        new Vec3(axis === 'x' ? center.x - 1 : center.x, ironY, axis === 'z' ? center.z - 1 : center.z),
        new Vec3(center.x, ironY, center.z),
        new Vec3(axis === 'x' ? center.x + 1 : center.x, ironY, axis === 'z' ? center.z + 1 : center.z),
      ]

      let ok = true
      if (!(await isName(world, pos, new Set(['carved_pumpkin', 'jack_o_lantern'])))) ok = false
      if (ok) {
        for (const p of irons) {
          if (!(await isName(world, p, new Set(['iron_block'])))) { ok = false; break }
        }
      }
      if (ok) {
        if (!(await isName(world, below, new Set(['iron_block'])))) ok = false
      }
      if (!ok) continue

      // Remove construction blocks and spawn iron golem.
      await setAir(server, world, pos)
      for (const p of irons) await setAir(server, world, p)
      await setAir(server, world, below)

      const typeId = server.entityTypeId?.('iron_golem', 'mob')
      if (typeId !== undefined) {
        try { server.spawnMob(typeId, world, new Vec3(center.x + 0.5, ironY, center.z + 0.5)) } catch { /* ignore */ }
      }
      return true
    }
    return false
  }

  const handlePlace = (name: string, checker: (world: any, pos: any) => Promise<boolean>) => {
    const block = mcData.blocksByName?.[name]
    if (!block) return
    server.onItemPlace?.(name, ({ player, placedPosition, properties }: any) => {
      let id = block.id
      let data = 0
      try {
        if (block.states && block.states.length > 0) {
          data = server.setBlockDataProperties(block.defaultState - block.minStateId, block.states, properties)
        }
      } catch { /* ignore */ }
      // Schedule check after the block is actually placed.
      setTimeout(() => {
        try { void checker(player?.world, placedPosition) } catch { /* ignore */ }
      }, 50)
      return { id, data }
    }, false)
  }

  handlePlace('wither_skeleton_skull', checkWither)
  handlePlace('carved_pumpkin', checkIronGolem)
  handlePlace('jack_o_lantern', checkIronGolem)
}