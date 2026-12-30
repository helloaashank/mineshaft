import { Vec3 } from 'vec3'

export const enableMobDefs = (server: any) => {
  const mcData = server?.mcData
  if (!mcData) return

  const HEALTH_OVERRIDES: Record<string, number> = {
    wither: 300,
    iron_golem: 100,
    snow_golem: 4,
    warden: 500,
    elder_guardian: 80,
    guardian: 30,
    ravager: 100,
    shulker: 30,
    vex: 14,
    evoker: 24,
    pillager: 24,
    vindicator: 24,
    phantom: 20,
    ender_dragon: 200,
    happy_ghast: 20,
    copper_golem: 12,
    camel: 32,
    donkey: 30,
    mule: 30,
    horse: 22,
    skeleton_horse: 15,
    zombie_horse: 15,
    llama: 30,
    trader_llama: 30,
    panda: 20,
    polar_bear: 30,
    goat: 10,
    axolotl: 14,
    allay: 20,
    sniffer: 14,
    armadillo: 12,
    bee: 10,
    fox: 10,
    ocelot: 10,
    cat: 10,
    parrot: 6,
    bat: 6,
    frog: 10,
    tadpole: 6,
    turtle: 30,
    squid: 10,
    glow_squid: 10,
    dolphin: 10,
    cod: 3,
    salmon: 3,
    pufferfish: 3,
    tropical_fish: 3,
    nautilus: 10,
    zombie_nautilus: 10,
    strider: 20,
    hoglin: 40,
    zoglin: 40,
    blaze: 20,
    ghast: 10,
    magma_cube: 16,
    slime: 16,
    creeper: 20,
    spider: 16,
    cave_spider: 12,
    silverfish: 8,
    endermite: 8,
    breeze: 30,
    creaking: 1,
    bogged: 20,
    parched: 20,
    camel_husk: 32,
    frostbite: 20,
    sulfur_cube: 4,
    zombified_piglin: 20,
    piglin: 16,
    piglin_brute: 50,
  }

  const apply = (mob: any) => {
    if (!mob) return
    const info = mcData.entitiesArray?.find((e: any) => e.id === mob.entityType || e.name === mob.name)
    const name = String(mob.name ?? '').toLowerCase()
    if (mob.health !== undefined && mob.maxHealth !== undefined && mob.size) return
    const w = info?.width ?? 0.6
    const h = info?.height ?? 1.8
    if (!mob.size) mob.size = new Vec3(w, h, w)
    const category = String(info?.category ?? '')
    const hostile = /hostile/i.test(category)
    const health = HEALTH_OVERRIDES[name] ?? (hostile ? 20 : 10)
    if (mob.health === undefined) mob.health = health
    if (mob.maxHealth === undefined) mob.maxHealth = health
    if (!mob.friction) mob.friction = new Vec3(15, 0, 15)
    if (hostile && !mob.ai) {
      if (name === 'creeper') mob.ai = { kind: 'creeper', def: { speed: 3.4, damage: 0, aggro: 16 }, state: {} }
      else if (name === 'skeleton' || name === 'stray' || name === 'bogged' || name === 'parched' || name === 'wither_skeleton') mob.ai = { kind: 'skeleton', def: { speed: 3.2, damage: 3, aggro: 16 }, state: {} }
      else if (name === 'blaze') mob.ai = { kind: 'blaze', def: { speed: 3.5, damage: 5, aggro: 48, flies: true }, state: {} }
      else mob.ai = { kind: 'melee', def: { speed: 3.2, damage: 3, aggro: 16 }, state: {} }
    } else if (!hostile && !mob.ai) {
      mob.ai = { kind: 'wander', def: { speed: 1.5 }, state: {} }
    }
    if (hostile && (name === 'ghast' || name === 'phantom' || name === 'happy_ghast' || name === 'blaze')) {
      mob.noGravity = true
      mob.isFlyer = true
    }
  }

  server.on('mobSpawned', (mob: any) => {
    try { apply(mob) } catch { /* ignore */ }
  })

  // also apply to already-existing mobs
  for (const mob of Object.values(server.entities ?? {}) as any[]) {
    if (mob?.type === 'mob') apply(mob)
  }

  // Loot drops for mobs that flying-squid does not define (spawn-egg mobs).
  // flying-squid already drops items for its own MOB_DEFS, so skip those.
  const DROPS: Record<string, Array<[string, number, number, number?]>> = {
    wither: [['nether_star', 1, 1]],
    iron_golem: [['iron_ingot', 3, 5], ['poppy', 0, 2]],
    snow_golem: [['snowball', 0, 15]],
    shulker: [['shulker_shell', 0, 1, 0.5]],
    phantom: [['phantom_membrane', 0, 1]],
    evoker: [['totem_of_undying', 1, 1]],
    vex: [],
    guardian: [['prismarine_shard', 0, 2], ['prismarine_crystals', 0, 1], ['cod', 0, 1]],
    elder_guardian: [['prismarine_shard', 0, 2], ['prismarine_crystals', 0, 1], ['wet_sponge', 0, 1, 0.25], ['cod', 0, 1]],
    ravager: [],
    pillager: [['emerald', 0, 1, 0.25]],
    vindicator: [['emerald', 0, 1, 0.25]],
    witch: [],
    warden: [],
    ender_dragon: [],
    happy_ghast: [],
    copper_golem: [],
    camel: [],
    donkey: [['leather', 0, 2]],
    mule: [['leather', 0, 2]],
    horse: [],
    skeleton_horse: [['bone', 0, 2]],
    zombie_horse: [['rotten_flesh', 0, 2]],
    llama: [['leather', 0, 2]],
    trader_llama: [['leather', 0, 2]],
    panda: [['bamboo', 1, 2]],
    polar_bear: [['cod', 0, 2], ['salmon', 0, 2]],
    goat: [],
    axolotl: [],
    allay: [],
    sniffer: [['torchflower_seeds', 1, 1, 0.5]],
    armadillo: [['armadillo_scute', 0, 1]],
    bee: [],
    fox: [],
    ocelot: [],
    cat: [],
    parrot: [],
    bat: [],
    frog: [],
    tadpole: [],
    turtle: [],
    squid: [['ink_sac', 1, 3]],
    glow_squid: [['glow_ink_sac', 1, 3]],
    dolphin: [],
    cod: [['cod', 1, 1]],
    salmon: [['salmon', 1, 1]],
    pufferfish: [['pufferfish', 1, 1]],
    tropical_fish: [['tropical_fish', 1, 1]],
    nautilus: [],
    zombie_nautilus: [['rotten_flesh', 0, 2]],
    strider: [['string', 0, 2]],
    zoglin: [['rotten_flesh', 0, 2], ['leather', 0, 1]],
    breeze: [['breeze_rod', 1, 2]],
    creaking: [],
    bogged: [['bone', 0, 2], ['arrow', 0, 2]],
    parched: [['bone', 0, 2], ['arrow', 0, 2]],
    camel_husk: [],
    blaze: [],
    ghast: [],
    magma_cube: [],
    slime: [],
    creeper: [],
    spider: [],
    cave_spider: [],
    silverfish: [],
    endermite: [],
    enderman: [],
    wither_skeleton: [],
    skeleton: [],
    stray: [],
    zombie: [],
    husk: [],
    drowned: [],
    zombified_piglin: [],
    piglin: [],
    piglin_brute: [],
    hoglin: [],
  }

  server.on('mobDied', (mob: any, killer: any) => {
    try {
      if (!mob) return
      const name = String(mob.name ?? '').toLowerCase()
      // flying-squid already handles drops for its own defs
      const def = server.defOf ? server.defOf(mob.name) : undefined
      if (def && def.drops) return
      const drops = DROPS[name]
      if (!drops) return
      for (const entry of drops) {
        const [item, min, max, chance] = entry
        if (chance !== undefined && Math.random() > chance) continue
        const count = (min === max) ? min : (min + Math.floor(Math.random() * (max - min + 1)))
        if (count <= 0) continue
        try { server.dropItem(mob.world, mob.position.offset(0, 0.5, 0), item, count) } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  })
}