export const enableSpawnEggs = (server: any) => {
  const mcData = server?.mcData
  if (!mcData) return

  const eggs = Object.keys(mcData.itemsByName ?? {}).filter((name) => name.endsWith('_spawn_egg'))
  for (const eggName of eggs) {
    const entityName = eggName.replace(/_spawn_egg$/, '')
    const typeId = server.entityTypeId?.(entityName, 'mob')
    if (typeId === undefined) continue

    server.onItemPlace?.(eggName, ({ player, placedPosition }: any) => {
      try {
        server.spawnMob(typeId, player.world, placedPosition)
      } catch {
        // ignore spawn failures
      }
      return { id: -1, data: 0 }
    })
  }
}
