import { Vec3 } from 'vec3'

const SOUL_BLOCKS = new Set(['soul_sand', 'soul_soil'])
const SKULL_NAMES = new Set(['wither_skeleton_skull', 'wither_skeleton_wall_skull'])
const PUMPKIN_NAMES = new Set(['carved_pumpkin', 'jack_o_lantern'])
const IRON_BLOCK = new Set(['iron_block'])

const isName = async (world: any, pos: any, names: Set<string>) => {
  try {
    const b = await world.getBlock(pos)
    return !!b && names.has(String(b.name))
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
    for (const axis of ['x', 'z'] as const) {
      const step = axis === 'x' ? [1, 0, 0] : [0, 0, 1]
      for (const delta of [-1, 0, 1]) {
        const center = pos.clone()
        if (axis === 'x') center.x += delta
        else center.z += delta

        const skulls = [-1, 0, 1].map(d => center.clone().offset(d * step[0], 0, d * step[2]))
        const soulRow = skulls.map(p => p.clone().offset(0, -1, 0))
        const bottomSoul = center.clone().offset(0, -2, 0)

        let ok = true
        for (const p of skulls) if (!(await isName(world, p, SKULL_NAMES))) { ok = false; break }
        if (ok) for (const p of soulRow) if (!(await isName(world, p, SOUL_BLOCKS))) { ok = false; break }
        if (ok && !(await isName(world, bottomSoul, SOUL_BLOCKS))) ok = false
        if (!ok) continue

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
    if (!(await isName(world, pos, PUMPKIN_NAMES))) return false
    for (const axis of ['x', 'z'] as const) {
      const ironY = pos.y - 1
      const step = axis === 'x' ? [1, 0, 0] : [0, 0, 1]
      const irons = [-1, 0, 1].map(d => new Vec3(pos.x + d * step[0], ironY, pos.z + d * step[2]))
      const below = new Vec3(pos.x, ironY - 1, pos.z)

      let ok = true
      for (const p of irons) if (!(await isName(world, p, IRON_BLOCK))) { ok = false; break }
      if (ok && !(await isName(world, below, IRON_BLOCK))) ok = false
      if (!ok) continue

      await setAir(server, world, pos)
      for (const p of irons) await setAir(server, world, p)
      await setAir(server, world, below)

      const typeId = server.entityTypeId?.('iron_golem', 'mob')
      if (typeId !== undefined) {
        try { server.spawnMob(typeId, world, new Vec3(pos.x + 0.5, ironY, pos.z + 0.5)) } catch { /* ignore */ }
      }
      return true
    }
    return false
  }

  const handlePlace = (name: string, checker: (world: any, pos: any) => Promise<boolean>) => {
    const block = mcData.blocksByName?.[name]
    if (!block) return
    server.onItemPlace?.(name, ({ player, placedPosition, properties }: any) => {
      let data = 0
      try {
        if (block.states?.length) {
          data = server.setBlockDataProperties(block.defaultState - block.minStateId, block.states, properties)
        }
      } catch { /* ignore */ }
      setTimeout(() => {
        try { void checker(player?.world, placedPosition) } catch { /* ignore */ }
      }, 50)
      return { id: block.id, data }
    }, false)
  }

  handlePlace('wither_skeleton_skull', checkWither)
  handlePlace('carved_pumpkin', checkIronGolem)
  handlePlace('jack_o_lantern', checkIronGolem)
}
