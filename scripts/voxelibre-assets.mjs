#!/usr/bin/env node
// VoxeLibre -> minecraft-web-client asset importer.
//
// Copies only CC BY / CC BY-SA / CC0 media (textures and sound effects) from a local VoxeLibre
// clone into the structure the client and prismarine-viewer expect. It never copies game code
// (.lua, .conf, .txt ...) and it never copies music files (mods/PLAYER/mcl_music is denied).
//
// Outputs (under --out, default generated/voxelibre-assets):
//   pack/                 Minecraft-format resource pack (pack.mcmeta + assets/minecraft/...)
//   pack.zip              zip of pack/ (needs python3 or zip; optional)
//   viewer-textures/      flat PNG textures for prismarine-viewer public/textures
//   soundpack/            sounds.js + sounds/minecraft/sounds/**.mp3 for the built-in sound map
//   app/                  static client assets (favicon, menu background, click sound, effects, book icons)
//   asset-map.json        every target -> source mapping, with method (alias/auto/placeholder)
//   UNMAPPED.txt          targets that got a placeholder because VoxeLibre has no equivalent
//   COPY_LOG.txt          every VoxeLibre source file copied, with its license group
//
// Usage:
//   node scripts/voxelibre-assets.mjs --voxelibre ../voxelibre --apply
// Options:
//   --voxelibre <dir>       local VoxeLibre clone (default ../voxelibre)
//   --out <dir>             output folder (default generated/voxelibre-assets)
//   --mc-assets <dir>       mc-assets dist dir with blocksAtlases.json (default node_modules/mc-assets/dist,
//                           falls back to scripts/voxelibre-mc-targets.json)
//   --sounds-base-url <url> baseUrl written to sounds.js (default ./sounds)
//   --no-placeholders       do not write placeholder PNGs for unmapped targets
//   --no-sounds             skip sounds
//   --apply                 copy the generated app/ files over assets/, src/react/book_icons/, scripts/slim/isles.png
//   --clean                 delete --out before writing (default true)

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const parseArgs = (argv) => {
    const out = {}
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (!arg.startsWith('--')) continue
        const key = arg.slice(2)
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('--')) {
            out[key] = true
        } else {
            out[key] = next
            i++
        }
    }
    return out
}

const args = parseArgs(process.argv.slice(2))
const VOXELIBRE_DIR = path.resolve(args.voxelibre ?? path.join(ROOT, '..', 'voxelibre'))
const OUT_DIR = path.resolve(args.out ?? path.join(ROOT, 'generated', 'voxelibre-assets'))
const APPLY = args.apply === true
const PLACEHOLDERS = args['no-placeholders'] !== true
const WITH_SOUNDS = args['no-sounds'] !== true
const SOUNDS_BASE_URL = args['sounds-base-url'] ?? './sounds'
const SKIP_ZIP = args['no-zip'] === true

const fail = (message) => {
    console.error(`[voxelibre-assets] ERROR: ${message}`)
    process.exit(1)
}

if (!fs.existsSync(path.join(VOXELIBRE_DIR, 'textures'))) {
    fail(`VoxeLibre clone not found at ${VOXELIBRE_DIR} (missing textures/). Pass --voxelibre <dir>.`)
}

// ---------------------------------------------------------------------------------------------------------------
// License policy. Only these media folders are read for sounds. Everything else is denied.
// GPLv3 code (all .lua / .conf / docs) and music (mods/PLAYER/mcl_music) are never read or copied.
// ---------------------------------------------------------------------------------------------------------------

const SOUND_LICENSE_GROUPS = {
    'CORE/mcl_sounds/sounds': {
        license: 'CC BY-SA 3.0 / CC BY-SA 4.0 / CC BY 3.0 / CC0 1.0',
        authors: 'Mito551, yadronoff, Iwan Gabovitch (qubodup), mypantsfelldown, Ogrebane, AGFX, blukotek, sonictechtonic, Sheyvan, lolamadeus, Benboncan, Erdie, worthahep88, dheming, InspectorJ, Angel_Perez_Grandi, Voxelands project, Michel Baradari, Adam_N, Alecia Shepherd, EdgardEdition, cmusounddesign, Tomlija, lsprice, unknown (pedology_snow_soft_footstep)',
        source: 'mods/CORE/mcl_sounds/README.txt',
    },
    'CORE/vl_env_sounds/sounds': {
        license: 'CC0 1.0',
        authors: 'Yuval (paramat)',
        source: 'mods/CORE/vl_env_sounds/license.txt',
    },
    'ENVIRONMENT/mcl_weather/sounds': {
        license: 'CC BY-SA 3.0',
        authors: 'inchadney',
        source: 'mods/ENVIRONMENT/mcl_weather/README.md',
    },
    'ENVIRONMENT/lightning/sounds': {
        license: 'CC BY-SA 3.0',
        authors: 'hantorio, juskiddink, IllusiaProductions',
        source: 'mods/ENVIRONMENT/lightning/README.md',
    },
    'PLAYER/mcl_hunger/sounds': {
        license: 'CC BY-SA 3.0 (per mod README)',
        authors: 'PilzAdam, BlockMen, Wuzzy',
        source: 'mods/PLAYER/mcl_hunger/README.md',
    },
    'ENTITIES/mcl_item_entity/sounds': {
        license: 'CC0 1.0',
        authors: 'benniknop',
        source: 'mods/ENTITIES/mcl_item_entity/sounds/Attributes.txt',
    },
    'ITEMS/REDSTONE/mesecons_button/sounds': {
        license: 'CC BY 3.0',
        authors: 'junggle',
        source: 'mods/ITEMS/REDSTONE/mesecons_button/README.md',
    },
    'ITEMS/mcl_tnt/sounds': {
        license: 'CC0 1.0',
        authors: 'Jose Ortiz (MindChamber), Ned Bouhalassa',
        source: 'mods/ITEMS/mcl_tnt/README.txt',
    },
    'PLAYER/vl_cavesounds/sounds': {
        license: 'CC BY 3.0 / CC0 1.0 / CC BY-SA 3.0',
        authors: "Paolo D'Emilio, rubberduck, Gobusto",
        source: 'mods/PLAYER/vl_cavesounds/README.md',
    },
}
const DENIED_SOUND_PATH_RE = /(^|\/)PLAYER\/mcl_music(\/|$)/i
const ALLOWED_SOUND_EXT = new Set(['.ogg'])

if (!fs.existsSync(path.join(VOXELIBRE_DIR, 'mods'))) fail('VoxeLibre mods/ folder missing; the clone is incomplete.')

// ---------------------------------------------------------------------------------------------------------------
// PNG helpers (placeholders are generated from scratch, no external package)
// ---------------------------------------------------------------------------------------------------------------

const crcTable = (() => {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
        let c = n
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        table[n] = c >>> 0
    }
    return table
})()

const crc32 = (buffer) => {
    let crc = 0xffffffff
    for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
    return (crc ^ 0xffffffff) >>> 0
}

const pngChunk = (type, data) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const typeBuffer = Buffer.from(type, 'ascii')
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
    return Buffer.concat([length, typeBuffer, data, crc])
}

/** Encode an RGBA image (Uint8Array/Array length = width*height*4) as PNG. */
const encodePng = (width, height, rgba) => {
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header[8] = 8 // bit depth
    header[9] = 6 // RGBA
    const stride = width * 4 + 1
    const raw = Buffer.alloc(stride * height)
    for (let y = 0; y < height; y++) {
        raw[y * stride] = 0 // no filter
        Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * stride + 1)
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        pngChunk('IEND', Buffer.alloc(0)),
    ])
}

/** Original placeholder texture (16x16 purple checker, clearly not the vanilla magenta/black one). */
const makePlaceholderPng = (size = 16) => {
    const rgba = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4
            const checker = ((x >> 2) + (y >> 2)) % 2 === 0
            rgba[i] = checker ? 0x2d : 0x7c
            rgba[i + 1] = checker ? 0x1e : 0x4d
            rgba[i + 2] = checker ? 0x4a : 0xff
            rgba[i + 3] = 255
        }
    }
    return encodePng(size, size, rgba)
}

/** Original block breaking overlay frames for assets/destroy_stage_*.png (transparent + dark cracks). */
const makeDestroyStagePng = (stage) => {
    const size = 16
    const rgba = new Uint8Array(size * size * 4)
    let seed = 0x9e3779b9 ^ (stage + 1) * 0x85ebca6b
    const rand = () => {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
        return (seed >>> 0) / 0x100000000
    }
    const cracks = 2 + stage * 3
    for (let c = 0; c < cracks; c++) {
        let x = Math.floor(rand() * size)
        let y = Math.floor(rand() * size)
        let dx = rand() < 0.5 ? -1 : 1
        let dy = rand() < 0.5 ? -1 : 1
        const len = 2 + Math.floor(rand() * (3 + stage))
        for (let s = 0; s < len; s++) {
            if (x >= 0 && x < size && y >= 0 && y < size) {
                const i = (y * size + x) * 4
                rgba[i] = 10; rgba[i + 1] = 10; rgba[i + 2] = 10; rgba[i + 3] = 130 + stage * 10
            }
            if (rand() < 0.55) x += dx
            if (rand() < 0.55) y += dy
            if (rand() < 0.25) { dx = -dx; dy = -dy }
        }
    }
    return encodePng(size, size, rgba)
}

/** Original GUI sprite sheet placeholder (dark neutral grid, not derived from Minecraft art). */
const makeOriginalGuiPng = (kind) => {
    const size = 256
    const rgba = new Uint8Array(size * size * 4)
    const base = kind === 'widgets' ? [0x3a, 0x3a, 0x42] : kind === 'bars' ? [0x2a, 0x1e, 0x24] : [0x2f, 0x3a, 0x33]
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4
            const cell = ((x >> 3) + (y >> 3)) % 2 === 0 ? 0 : 10
            rgba[i] = base[0] + cell
            rgba[i + 1] = base[1] + cell
            rgba[i + 2] = base[2] + cell
            rgba[i + 3] = 255
        }
    }
    return encodePng(size, size, rgba)
}

// ---------------------------------------------------------------------------------------------------------------
// Small FS helpers
// ---------------------------------------------------------------------------------------------------------------

const ensureDir = (dir) => fs.mkdirSync(dir, { recursive: true })
const writeFile = (file, data) => { ensureDir(path.dirname(file)); fs.writeFileSync(file, data) }
const copyFile = (from, to) => { ensureDir(path.dirname(to)); fs.copyFileSync(from, to) }

const hasFfmpeg = (() => {
    try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false }
})()

const ffmpeg = (input, output, extraArgs = []) => {
    ensureDir(path.dirname(output))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, ...extraArgs, output], { stdio: 'pipe' })
}

// ---------------------------------------------------------------------------------------------------------------
// Load targets (mc-assets atlas keys)
// ---------------------------------------------------------------------------------------------------------------

const loadTargets = () => {
    const candidates = []
    if (args['mc-assets']) candidates.push(path.resolve(args['mc-assets']))
    candidates.push(path.join(ROOT, 'node_modules', 'mc-assets', 'dist'))
    for (const dir of candidates) {
        const blocksPath = path.join(dir, 'blocksAtlases.json')
        if (!fs.existsSync(blocksPath)) continue
        const blocks = Object.keys(JSON.parse(fs.readFileSync(blocksPath, 'utf8')).latest.textures)
        const items = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'itemsAtlases.json'), 'utf8')).latest.textures)
        const particles = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'particlesAtlases.json'), 'utf8')).latest.textures)
        return { source: `mc-assets at ${dir}`, blocks, items, particles }
    }
    const bundled = path.join(ROOT, 'scripts', 'voxelibre-mc-targets.json')
    if (!fs.existsSync(bundled)) fail('No mc-assets atlas data and no scripts/voxelibre-mc-targets.json.')
    const data = JSON.parse(fs.readFileSync(bundled, 'utf8'))
    return { source: `bundled targets (${data.source})`, blocks: data.blocks, items: data.items, particles: data.particles }
}

// ---------------------------------------------------------------------------------------------------------------
// VoxeLibre texture index + mapping
// ---------------------------------------------------------------------------------------------------------------

const VL_TEXTURES_DIR = path.join(VOXELIBRE_DIR, 'textures')
const vlTextureFiles = fs.readdirSync(VL_TEXTURES_DIR)
    .filter(name => name.endsWith('.png') && fs.statSync(path.join(VL_TEXTURES_DIR, name)).isFile())
    .map(name => name.slice(0, -4))
const vlTextureSet = new Set(vlTextureFiles)

// File names that are logos / brand art and are never imported.
const DENIED_TEXTURE_RE = /(^|_)logo($|_)|minecraft|mojang/i

const normalizeToken = (tokens) => tokens.map(token => {
    if (token === 'gray') return 'grey'
    if (token === 'light' || token === 'gray') return token
    return token
}).join('_')

// Synonyms used for suffix/token matching (applied to both target and VoxeLibre names).
const canonicalize = (name) => {
    const tokens = name.split('_').filter(Boolean)
    const out = []
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i]
        if (t === 'gray') { out.push('grey'); continue }
        if (t === 'light' && tokens[i + 1] === 'gray') { out.push('silver'); i++; continue }
        if (t === 'light' && tokens[i + 1] === 'grey') { out.push('silver'); i++; continue }
        if (t === 'lightblue') { out.push('light', 'blue'); continue }
        out.push(t)
    }
    return out.join('_')
}
const sortedTokens = (name) => canonicalize(name).split('_').filter(Boolean).sort().join('_')

// Explicit aliases for the common names the suffix matcher cannot infer.
const TEXTURE_ALIASES = {
    // --- blocks: terrain ---
    grass_top: ['mcl_core_grass_block_top'],
    grass_side: ['mcl_core_grass_block_side_overlay'],
    grass_side_overlay: ['mcl_core_grass_block_side_overlay'],
    grass_side_snowed: ['mcl_core_grass_side_snowed'],
    dirt: ['default_dirt'],
    coarse_dirt: ['mcl_core_coarse_dirt'],
    cobblestone: ['default_cobble'],
    cobblestone_mossy: ['default_mossycobble'],
    mossy_cobblestone: ['default_mossycobble'],
    mossy_stone_bricks: ['mcl_core_stonebrick_mossy'],
    chiseled_stone_bricks: ['mcl_core_stonebrick_carved'],
    cracked_stone_bricks: ['mcl_core_stonebrick_cracked'],
    stonebrick: ['mcl_core_stonebrick_carved', 'default_stone_brick'],
    stone_bricks: ['mcl_core_stonebrick_carved', 'default_stone_brick'],
    nether_bricks: ['mcl_nether_nether_brick'],
    nether_brick: ['mcl_nether_nether_brick'],
    red_nether_bricks: ['mcl_nether_red_nether_brick'],
    deadbush: ['default_dry_shrub'],
    dead_bush: ['default_dry_shrub'],
    cobweb: ['mcl_core_web'],
    sugar_cane: ['mcl_core_reeds'],
    reeds: ['mcl_core_reeds'],
    lily_pad: ['flowers_waterlily'],
    fire_layer_0: ['mcl_fire_fire', 'mcl_fire_fire_0'],
    fire_layer_1: ['mcl_fire_fire', 'mcl_fire_fire_1'],
    farmland: ['mcl_farming_farmland_dry'],
    farmland_moist: ['mcl_farming_farmland_wet'],
    sandstone: ['mcl_core_sandstone_normal'],
    chiseled_sandstone: ['mcl_core_sandstone_carved'],
    cut_sandstone: ['mcl_core_sandstone_smooth'],
    red_sandstone: ['mcl_core_red_sandstone_normal'],
    chiseled_red_sandstone: ['mcl_core_red_sandstone_carved'],
    cut_red_sandstone: ['mcl_core_red_sandstone_smooth'],
    carved_pumpkin: ['mcl_farming_pumpkin_face'],
    pumpkin_face_off: ['mcl_farming_pumpkin_face'],
    pumpkin_face_on: ['mcl_farming_pumpkin_face_light'],
    // --- blocks: wood / leaves ---
    log_oak: ['default_tree'],
    log_oak_top: ['default_tree_top'],
    oak_log: ['default_tree'],
    oak_log_top: ['default_tree_top'],
    planks_oak: ['default_wood'],
    oak_planks: ['default_wood'],
    leaves_oak: ['default_leaves'],
    leaves_oak_opaque: ['default_leaves'],
    oak_leaves: ['default_leaves'],
    sapling_oak: ['default_sapling'],
    oak_sapling: ['default_sapling'],
    log_acacia: ['default_acacia_tree'],
    log_acacia_top: ['default_acacia_tree_top'],
    acacia_log: ['default_acacia_tree'],
    acacia_log_top: ['default_acacia_tree_top'],
    planks_acacia: ['default_acacia_wood'],
    acacia_planks: ['default_acacia_wood'],
    log_jungle: ['default_jungletree'],
    log_jungle_top: ['default_jungletree_top'],
    jungle_log: ['default_jungletree'],
    jungle_log_top: ['default_jungletree_top'],
    planks_jungle: ['default_junglewood'],
    jungle_planks: ['default_junglewood'],
    leaves_jungle_opaque: ['default_jungleleaves'],
    // --- blocks: crops / plants ---
    wheat_stage0: ['mcl_farming_wheat_stage_0'],
    wheat_stage1: ['mcl_farming_wheat_stage_1'],
    wheat_stage2: ['mcl_farming_wheat_stage_2'],
    wheat_stage3: ['mcl_farming_wheat_stage_3'],
    wheat_stage4: ['mcl_farming_wheat_stage_4'],
    wheat_stage5: ['mcl_farming_wheat_stage_5'],
    wheat_stage6: ['mcl_farming_wheat_stage_6'],
    wheat_stage7: ['mcl_farming_wheat_stage_7'],
    carrots_stage0: ['farming_carrot_1'],
    carrots_stage1: ['farming_carrot_2'],
    carrots_stage2: ['farming_carrot_3'],
    carrots_stage3: ['farming_carrot_4'],
    potatoes_stage0: ['mcl_farming_potatoes_stage_0'],
    potatoes_stage1: ['mcl_farming_potatoes_stage_1'],
    potatoes_stage2: ['mcl_farming_potatoes_stage_2'],
    potatoes_stage3: ['mcl_farming_potatoes_stage_3'],
    beetroots_stage0: ['mcl_farming_beetroot_0'],
    beetroots_stage1: ['mcl_farming_beetroot_1'],
    beetroots_stage2: ['mcl_farming_beetroot_2'],
    beetroots_stage3: ['mcl_farming_beetroot_3'],
    cocoa_stage0: ['mcl_cocoas_cocoa_stage_0'],
    cocoa_stage1: ['mcl_cocoas_cocoa_stage_1'],
    cocoa_stage2: ['mcl_cocoas_cocoa_stage_2'],
    tall_grass_bottom: ['mcl_flowers_double_plant_grass_bottom'],
    tall_grass_top: ['mcl_flowers_double_plant_grass_top'],
    large_fern_bottom: ['mcl_flowers_double_plant_fern_bottom'],
    large_fern_top: ['mcl_flowers_double_plant_fern_top'],
    rose_bush_bottom: ['mcl_flowers_double_plant_rose_bottom'],
    rose_bush_top: ['mcl_flowers_double_plant_rose_top'],
    peony_bottom: ['mcl_flowers_double_plant_paeonia_bottom'],
    peony_top: ['mcl_flowers_double_plant_paeonia_top'],
    lilac_bottom: ['mcl_flowers_double_plant_syringa_bottom'],
    lilac_top: ['mcl_flowers_double_plant_syringa_top'],
    flower_allium: ['mcl_flowers_allium'],
    flower_blue_orchid: ['mcl_flowers_blue_orchid'],
    flower_dandelion: ['flowers_dandelion_yellow'],
    flower_houstonia: ['mcl_flowers_azure_bluet'],
    flower_oxeye_daisy: ['mcl_flowers_oxeye_daisy'],
    flower_paeonia: ['mcl_flowers_double_plant_paeonia_top'],
    flower_rose: ['mcl_flowers_poppy'],
    flower_tulip_orange: ['flowers_tulip'],
    flower_tulip_pink: ['mcl_flowers_tulip_pink'],
    flower_tulip_red: ['mcl_flowers_tulip_red'],
    flower_tulip_white: ['mcl_flowers_tulip_white'],
    flower_pot: ['mcl_flowerpots_flowerpot'],
    flowerpot: ['mcl_flowerpots_flowerpot'],
    // --- blocks: liquids / portal / misc ---
    water_still: ['mcl_core_water_source_animation', 'mcl_core_water_source'],
    water_flow: ['mcl_core_water_flow_animation', 'mcl_core_water_flow'],
    lava_still: ['mcl_core_lava_source_animation'],
    lava_flow: ['mcl_core_lava_flow_animation'],
    prismarine: ['mcl_ocean_prismarine_anim'],
    prismarine_rough: ['mcl_ocean_prismarine_anim'],
    prismarine_bricks: ['mcl_ocean_prismarine_bricks'],
    dark_prismarine: ['mcl_ocean_prismarine_dark'],
    rail_normal: ['default_rail'],
    rail_normal_turned: ['default_rail_curved'],
    // --- blocks: redstone / utility ---
    repeater_off: ['mesecons_delayer_off'],
    repeater_on: ['mesecons_delayer_on'],
    comparator_off: ['mesecons_delayer_off'],
    comparator_on: ['mesecons_delayer_on'],
    redstone_torch_off: ['jeija_torches_off'],
    redstone_torch_on: ['jeija_torches_on'],
    redstone_dust_dot: ['redstone_redstone_dust_dot'],
    redstone_dust_line: ['redstone_redstone_dust_line0'],
    redstone_dust_cross: ['redstone_redstone_dust'],
    redstone_dust_cross_overlay: ['redstone_redstone_dust'],
    anvil: ['mcl_anvils_anvil_base'],
    chipped_anvil_top: ['mcl_anvils_anvil_top_damaged_1'],
    damaged_anvil_top: ['mcl_anvils_anvil_top_damaged_2'],
    brewing_stand: ['mcl_brewing_side'],
    bookshelf: ['default_bookshelf'],
    enchanting_table_side: ['mcl_enchanting_table_side'],
    enchanting_table_top: ['mcl_enchanting_table_top'],
    enchanting_table_bottom: ['mcl_enchanting_table_bottom'],
    terracotta: ['hardened_clay'],
    anvil_top: ['mcl_anvils_anvil_top_damaged_0'],
    blackstone: ['mcl_blackstone_side'],
    calcite: ['mcl_amethyst_calcite_block'],
    bamboo_planks: ['mcl_bamboo_bamboo_plank'],
    bamboo_mosaic: ['mcl_bamboo_bamboo_plank_mosaic'],
    bamboo_block: ['mcl_bamboo_bamboo_block'],
    bamboo_stalk: ['mcl_bamboo_bamboo'],
    bamboo_stage0: ['mcl_bamboo_bamboo_shoot'],
    bamboo_singleleaf: ['mcl_bamboo_bamboo_fpm'],
    bamboo_large_leaves: ['mcl_bamboo_bamboo_fpm'],
    bamboo_small_leaves: ['mcl_bamboo_bamboo_fpm'],
    blue_ice: ['mcl_core_ice_packed'],
    packed_ice: ['mcl_core_ice_packed'],
    brown_mushroom: ['farming_mushroom_brown'],
    red_mushroom: ['farming_mushroom_red'],
    brown_mushroom_block: ['mcl_mushrooms_mushroom_block_skin_brown'],
    red_mushroom_block: ['mcl_mushrooms_mushroom_block_skin_red'],
    mushroom_stem: ['mcl_mushrooms_mushroom_block_skin_stem'],
    mushroom_block_inside: ['mcl_mushrooms_mushroom_block_inside'],
    crafting_table_front: ['crafting_workbench_front'],
    crafting_table_side: ['crafting_workbench_side'],
    crafting_table_top: ['crafting_workbench_top'],
    dispenser_front: ['mcl_dispensers_dispenser_front_horizontal', 'mcl_dispensers_dispenser_front_vertical'],
    dropper_front: ['mcl_droppers_dropper_front_horizontal', 'mcl_droppers_dropper_front_vertical'],
    comparator: ['mcl_comparators_off'],
    end_stone_bricks: ['mcl_end_end_bricks'],
    end_stone: ['mcl_end_end_stone'],
    end_portal_frame_eye: ['mcl_end_endframe_eye', 'mcl_portals_endframe_eye'],
    end_portal_frame_side: ['mcl_end_endframe_side', 'mcl_portals_endframe_side'],
    end_portal_frame_top: ['mcl_end_endframe_top', 'mcl_portals_endframe_top'],
    end_portal_top: ['mcl_portals_end_portal'],
    fire_0: ['fire_basic_flame'],
    fire_1: ['fire_basic_flame'],
    soul_fire_0: ['soul_fire_basic_flame'],
    soul_fire_1: ['soul_fire_basic_flame'],
    dandelion: ['flowers_dandelion_yellow'],
    brewing_stand_base: ['mcl_brewing_base'],
    campfire_log: ['mcl_campfires_log'],
    chain: ['mcl_lanterns_chain'],
    chiseled_quartz_block: ['mcl_nether_quartz_chiseled_side'],
    chiseled_quartz_block_top: ['mcl_nether_quartz_chiseled_top'],
    quartz_pillar: ['mcl_nether_quartz_pillar_side'],
    quartz_pillar_top: ['mcl_nether_quartz_pillar_top'],
    quartz_bricks: ['mcl_backstone_quartz_bricks'],
    quartz_block_bottom: ['mcl_nether_quartz_block_bottom'],
    quartz_block_side: ['mcl_nether_quartz_block_side'],
    quartz_block_top: ['mcl_nether_quartz_block_top'],
    cracked_nether_bricks: ['mcl_nether_netherbrick'],
    chiseled_nether_bricks: ['mcl_nether_nether_brick'],
    bricks: ['default_brick'],
    clay: ['default_clay'],
    obsidian: ['default_obsidian'],
    snow: ['default_snow'],
    snow_block: ['default_snow'],
    glass: ['default_glass'],
    ice: ['default_ice'],
    stone_bricks: ['default_stone_brick', 'mcl_core_stonebrick_carved'],
    sponge: ['mcl_sponges_sponge'],
    wet_sponge: ['mcl_sponges_sponge_wet'],
    hay_block: ['mcl_farming_hayblock_side'],
    hay_block_side: ['mcl_farming_hayblock_side'],
    hay_block_top: ['mcl_farming_hayblock_top'],
    melon_side: ['farming_melon_side'],
    melon_top: ['farming_melon_top'],
    pumpkin_side: ['farming_pumpkin_side'],
    pumpkin_top: ['farming_pumpkin_top'],
    jack_o_lantern: ['mcl_farming_pumpkin_face_light'],
    tall_grass: ['mcl_flowers_double_plant_grass_top'],
    cut_copper: ['mcl_copper_block_cut'],
    raw_copper_block: ['mcl_copper_block_raw'],
    chiseled_copper: ['mcl_copper_block_cut'],
    exposed_copper: ['mcl_copper_exposed'],
    exposed_cut_copper: ['mcl_copper_exposed_cut'],
    weathered_copper: ['mcl_copper_weathered'],
    weathered_cut_copper: ['mcl_copper_weathered_cut'],
    oxidized_copper: ['mcl_copper_oxidized'],
    oxidized_cut_copper: ['mcl_copper_oxidized_cut'],
    // --- items ---
    apple: ['default_apple'],
    backpack: ['default_book'],
    book: ['default_book'],
    book_normal: ['default_book'],
    book_writable: ['mcl_books_book_writable'],
    book_written: ['mcl_books_book_written'],
    book_enchanted: ['mcl_enchanting_book_enchanted', 'mcl_books_book_written'],
    enchanted_book: ['mcl_enchanting_book_enchanted', 'mcl_books_book_written'],
    bowl: ['mcl_core_bowl'],
    bread: ['mcl_farming_bread', 'default_bread'],
    brick: ['default_clay_brick'],
    clay_ball: ['default_clay_lump'],
    coal: ['default_coal_lump'],
    charcoal: ['mcl_core_charcoal'],
    diamond: ['default_diamond'],
    emerald: ['mcl_core_emerald'],
    flint: ['default_flint'],
    gunpowder: ['default_gunpowder'],
    paper: ['default_paper'],
    stick: ['default_stick'],
    sugar: ['mcl_core_sugar'],
    wheat: ['farming_wheat_harvested'],
    seeds_wheat: ['mcl_farming_wheat_seeds'],
    seeds_pumpkin: ['mcl_farming_pumpkin_seeds'],
    seeds_melon: ['mcl_farming_melon_seeds'],
    melon: ['farming_melon'],
    melon_speckled: ['farming_melon_side', 'mcl_potions_melon_speckled'],
    glistering_melon_slice: ['mcl_potions_melon_speckled'],
    carrot: ['farming_carrot'],
    carrot_golden: ['farming_carrot_gold'],
    golden_carrot: ['farming_carrot_gold'],
    potato: ['farming_potato'],
    potato_baked: ['farming_potato_baked'],
    baked_potato: ['farming_potato_baked'],
    potato_poisonous: ['farming_potato_poison'],
    poisonous_potato: ['farming_potato_poison'],
    beetroot: ['mcl_farming_beetroot'],
    beetroot_seeds: ['mcl_farming_beetroot_seeds'],
    beetroot_soup: ['mcl_farming_beetroot_soup'],
    pumpkin_pie: ['mcl_farming_pumpkin_pie'],
    fishing_rod: ['mcl_fishing_fishing_rod'],
    fish_cod_raw: ['mcl_fishing_fish_raw'],
    fish_cod_cooked: ['mcl_fishing_fish_cooked'],
    cod: ['mcl_fishing_fish_raw'],
    cooked_cod: ['mcl_fishing_fish_cooked'],
    fish_salmon_raw: ['mcl_fishing_salmon_raw'],
    fish_salmon_cooked: ['mcl_fishing_salmon_cooked'],
    salmon: ['mcl_fishing_salmon_raw'],
    cooked_salmon: ['mcl_fishing_salmon_cooked'],
    fish_clownfish_raw: ['mcl_fishing_clownfish_raw'],
    fish_pufferfish_raw: ['mcl_fishing_pufferfish_raw'],
    pufferfish: ['mcl_fishing_pufferfish_raw'],
    boat: ['mcl_boats_oak_boat'],
    oak_boat: ['mcl_boats_oak_boat'],
    oak_chest_boat: ['mcl_boats_oak_chest_boat'],
    door_wood: ['mcl_doors_door_wood_lower'],
    door_iron: ['mcl_doors_door_iron_lower'],
    redstone: ['redstone_redstone_dust'],
    repeater: ['mesecons_delayer_item'],
    firework_star: ['vl_fireworks_star'],
    fireworks_charge: ['vl_fireworks_rocket'],
    beef: ['mcl_mobitems_beef_raw'],
    cooked_beef: ['mcl_mobitems_beef_cooked'],
    porkchop: ['mcl_mobitems_porkchop_raw'],
    cooked_porkchop: ['mcl_mobitems_porkchop_cooked'],
    mutton: ['mcl_mobitems_mutton_raw'],
    cooked_mutton: ['mcl_mobitems_mutton_cooked'],
    rabbit: ['mcl_mobitems_rabbit_raw'],
    cooked_rabbit: ['mcl_mobitems_rabbit_cooked'],
    chicken: ['mcl_mobitems_chicken_raw'],
    cooked_chicken: ['mcl_mobitems_chicken_cooked'],
    sweet_berries: ['mcl_farming_sweet_berry'],
    lapis_lazuli: ['mcl_core_lapis'],
    rabbit_stew: ['mcl_mobitems_rabbit_stew'],
    mushroom_stew: ['farming_mushroom_stew'],
    heart_of_the_sea: ['mcl_mobitems_heart_of_the_sea'],
    nautilus_shell: ['mcl_mobitems_nautilus_shell'],
    cocoa_beans: ['mcl_cocoa_beans'],
    iron_ingot: ['default_steel_ingot'],
    iron_nugget: ['mcl_core_iron_nugget'],
    iron_block: ['default_steel_block'],
    gold_ingot: ['default_gold_ingot'],
    golden_ingot: ['default_gold_ingot'],
    gold_nugget: ['mcl_core_gold_nugget'],
    gold_block: ['default_gold_block'],
    copper_ingot: ['mcl_copper_ingot'],
    netherite_ingot: ['mcl_core_netherite_ingot'],
    quartz: ['mcl_nether_quartz'],
    netherbrick: ['mcl_nether_netherbrick'],
    nether_brick: ['mcl_nether_netherbrick'],
    glowstone_dust: ['mcl_nether_glowstone_dust'],
    blaze_rod: ['mcl_mobitems_blaze_rod'],
    blaze_powder: ['mcl_mobitems_blaze_powder'],
    ghast_tear: ['mcl_mobitems_ghast_tear'],
    magma_cream: ['mcl_mobitems_magma_cream'],
    ender_pearl: ['mcl_end_ender_pearl'],
    ender_eye: ['mcl_end_ender_eye'],
    eye_of_ender: ['mcl_end_ender_eye'],
    end_crystal: ['mcl_end_crystal_item'],
    chorus_fruit: ['mcl_end_chorus_fruit'],
    chorus_fruit_popped: ['mcl_end_chorus_fruit_popped'],
    string: ['mcl_mobitems_string'],
    feather: ['mcl_mobitems_feather'],
    bone: ['mcl_mobitems_bone'],
    bone_meal: ['mcl_particles_bonemeal', 'mcl_mobitems_bone'],
    slimeball: ['mcl_mobitems_slimeball'],
    slime_ball: ['mcl_mobitems_slimeball'],
    spider_eye: ['mcl_mobitems_spider_eye'],
    spider_eye_fermented: ['mcl_potions_spider_eye_fermented'],
    fermented_spider_eye: ['mcl_potions_spider_eye_fermented'],
    rotten_flesh: ['mcl_mobitems_rotten_flesh'],
    leather: ['mcl_mobitems_leather'],
    rabbit_hide: ['mcl_mobitems_rabbit_hide'],
    rabbit_foot: ['mcl_mobitems_rabbit_foot'],
    gunpowder_dust: ['default_gunpowder'],
    bucket: ['mcl_buckets_bucket'],
    bucket_empty: ['mcl_buckets_bucket'],
    bucket_water: ['mcl_buckets_water_bucket'],
    water_bucket: ['mcl_buckets_water_bucket'],
    bucket_lava: ['mcl_buckets_lava_bucket'],
    lava_bucket: ['mcl_buckets_lava_bucket'],
    bucket_cod: ['mcl_buckets_cod_bucket'],
    cod_bucket: ['mcl_buckets_cod_bucket'],
    bucket_salmon: ['mcl_buckets_salmon_bucket'],
    salmon_bucket: ['mcl_buckets_salmon_bucket'],
    bucket_pufferfish: ['mcl_buckets_pufferfish_bucket'],
    pufferfish_bucket: ['mcl_buckets_pufferfish_bucket'],
    bucket_tropical_fish: ['mcl_buckets_tropical_fish_bucket'],
    tropical_fish_bucket: ['mcl_buckets_tropical_fish_bucket'],
    bucket_axolotl: ['mcl_buckets_axolotl_bucket'],
    axolotl_bucket: ['mcl_buckets_axolotl_bucket'],
    bow: ['mcl_bows_bow'],
    bow_standby: ['mcl_bows_bow'],
    bow_pulling_0: ['mcl_bows_bow_0'],
    bow_pulling_1: ['mcl_bows_bow_1'],
    bow_pulling_2: ['mcl_bows_bow_2'],
    arrow: ['mcl_bows_arrow_inv', 'mcl_bows_arrow'],
    crossbow_standby: ['mcl_bows_crossbow'],
    crossbow_pulling_0: ['mcl_bows_crossbow_0'],
    crossbow_pulling_1: ['mcl_bows_crossbow_1'],
    crossbow_pulling_2: ['mcl_bows_crossbow_2'],
    crossbow_firework: ['mcl_bows_crossbow_3', 'mcl_bows_crossbow'],
    firework_rocket: ['mcl_bows_rocket'],
    fireworks: ['mcl_bows_rocket'],
    fishing_rod: ['mcl_fishing_rod'],
    fishing_rod_uncast: ['mcl_fishing_rod'],
    shears: ['default_tool_shears'],
    clock: ['mcl_clock_clock_00'],
    compass: ['mcl_compass_compass_00'],
    recovery_compass: ['mcl_compass_recovery_compass_00'],
    map_empty: ['mcl_maps_map_empty', 'mcl_map_map_empty'],
    map_filled: ['mcl_maps_map_filled', 'mcl_map_map_filled'],
    filled_map: ['mcl_maps_map_filled', 'mcl_map_map_filled'],
    painting: ['mcl_paintings_painting'],
    item_frame: ['mcl_itemframes_item_frame'],
    lead: ['mcl_mobitems_lead'],
    name_tag: ['mcl_mobitems_name_tag'],
    saddle: ['mcl_mobitems_saddle'],
    totem: ['mcl_totems_totem'],
    totem_of_undying: ['mcl_totems_totem'],
    elytra: ['mcl_armor_elytra'],
    broken_elytra: ['mcl_armor_elytra'],
    armor_stand: ['mcl_armor_stand_item'],
    wooden_armorstand: ['mcl_armor_stand_item'],
    nether_star: ['mcl_end_nether_star'],
    experience_bottle: ['mcl_brewing_bottle_bg'],
    glass_bottle: ['mcl_potions_potion_bottle'],
    potion: ['mcl_potions_potion_bottle'],
    potion_bottle_drinkable: ['mcl_potions_potion_bottle'],
    potion_bottle_splash: ['mcl_potions_splash_bottle'],
    splash_potion: ['mcl_potions_splash_bottle'],
    potion_bottle_lingering: ['mcl_potions_lingering_bottle'],
    lingering_potion: ['mcl_potions_lingering_bottle'],
    potion_overlay: ['mcl_potions_potion_overlay'],
    potion_bottle_empty: ['mcl_brewing_bottle_bg'],
    dragon_breath: ['mcl_potions_dragon_breath'],
    shulker_shell: ['mcl_end_shulker_shell'],
    nautilus_shell: ['mcl_ocean_nautilus_shell'],
    ink_sac: ['mcl_mobitems_ink_sac'],
    glow_ink_sac: ['mcl_mobitems_glow_ink_sac'],
    prismarine_shard: ['mcl_ocean_prismarine_shard'],
    prismarine_crystals: ['mcl_ocean_prismarine_crystals'],
    heart_of_the_sea: ['mcl_ocean_heart_of_the_sea'],
    phantom_membrane: ['mcl_mobitems_phantom_membrane'],
    scute: ['mcl_mobitems_scute'],
    turtle_scute: ['mcl_mobitems_scute'],
    turtle_helmet: ['mcl_armor_helmet_turtle'],
    turtle_shell: ['mcl_armor_helmet_turtle'],
    // --- item / block color helpers that do not follow the suffix order ---
    white_wool: ['wool_white'],
    orange_wool: ['wool_orange'],
    magenta_wool: ['wool_magenta'],
    light_blue_wool: ['wool_light_blue'],
    yellow_wool: ['wool_yellow'],
    lime_wool: ['wool_lime'],
    pink_wool: ['wool_pink'],
    gray_wool: ['wool_grey'],
    light_gray_wool: ['wool_silver', 'wool_light_grey'],
    cyan_wool: ['wool_cyan'],
    purple_wool: ['wool_purple'],
    blue_wool: ['wool_blue'],
    brown_wool: ['wool_brown'],
    green_wool: ['wool_dark_green', 'wool_green'],
    red_wool: ['wool_red'],
    black_wool: ['wool_black'],
    // --- particles ---
    angry: ['mcl_particles_smoke'],
    big_smoke_0: ['mcl_particles_smoke'],
    bubble: ['mcl_particles_bubble'],
    critical_hit: ['mcl_particles_crit'],
    damage: ['mcl_particles_crit'],
    flame: ['mcl_particles_flame'],
    note: ['mcl_particles_note'],
    explosion_0: ['mcl_particles_effect'],
    explosion_1: ['mcl_particles_effect'],
    explosion_2: ['mcl_particles_effect'],
    explosion_3: ['mcl_particles_effect'],
    explosion_4: ['mcl_particles_effect'],
    explosion_5: ['mcl_particles_effect'],
    explosion_6: ['mcl_particles_effect'],
    explosion_7: ['mcl_particles_effect'],
    explosion_8: ['mcl_particles_effect'],
    explosion_9: ['mcl_particles_effect'],
    explosion_10: ['mcl_particles_effect'],
    explosion_11: ['mcl_particles_effect'],
    explosion_12: ['mcl_particles_effect'],
    explosion_13: ['mcl_particles_effect'],
    explosion_14: ['mcl_particles_effect'],
    explosion_15: ['mcl_particles_effect'],
    totem: ['mcl_particles_totem1'],
    spark: ['mcl_particles_effect'],
    end_rod: ['mcl_end_end_rod'],
    portal: ['mcl_particles_nether_portal'],
    nether_portal: ['mcl_particles_nether_portal'],
    soul_fire_flame: ['mcl_particles_soul_fire_flame'],
    teleport: ['mcl_particles_teleport'],
    effect_0: ['mcl_particles_effect'],
    effect_1: ['mcl_particles_effect'],
    effect_2: ['mcl_particles_effect'],
    effect_3: ['mcl_particles_effect'],
    effect_4: ['mcl_particles_effect'],
    effect_5: ['mcl_particles_effect'],
    effect_6: ['mcl_particles_effect'],
    effect_7: ['mcl_particles_effect'],
}

// Suffix index: for each VoxeLibre texture, index every suffix after 1..4 leading tokens, plus the canonical sorted token key.
const vlSuffixIndex = new Map()
const addIndex = (key, file) => {
    if (!vlSuffixIndex.has(key)) vlSuffixIndex.set(key, [])
    const list = vlSuffixIndex.get(key)
    if (!list.includes(file)) list.push(file)
}
for (const file of vlTextureFiles) {
    if (DENIED_TEXTURE_RE.test(file)) continue
    const tokens = file.split('_')
    for (let i = 1; i <= Math.min(4, tokens.length - 1); i++) {
        const suffix = tokens.slice(i).join('_')
        addIndex(suffix, file)
        addIndex(canonicalize(suffix), file)
        addIndex('~' + sortedTokens(suffix), file)
    }
    addIndex(file, file)
    addIndex(canonicalize(file), file)
    addIndex('~' + sortedTokens(file), file)
}

const PARTICLE_ALIASES = {
    flame: 'mcl_particles_flame', lava: 'mcl_particles_lava', note: 'mcl_particles_note', bubble: 'mcl_particles_bubble',
    critical_hit: 'mcl_particles_crit', soul_fire_flame: 'mcl_particles_soul_fire_flame', glow: 'mcl_particles_effect',
    nautilus: 'mcl_particles_effect',
}
const findParticleTexture = (target) => {
    if (PARTICLE_ALIASES[target] && vlTextureSet.has(PARTICLE_ALIASES[target])) return PARTICLE_ALIASES[target]
    let m
    if (/^big_smoke_\d+$/.test(target)) return vlTextureSet.has('mcl_particles_smoke_anim') ? 'mcl_particles_smoke_anim' : 'mcl_particles_smoke'
    if (/^generic_\d+$/.test(target)) return 'mcl_particles_smoke'
    if (/^(effect|instant_effect|spell|glitter|glint)_\d+$/.test(target)) return 'mcl_particles_effect'
    if (/^bubble_pop_\d+$/.test(target)) return 'mcl_particles_bubble'
    if (/^splash_\d+$/.test(target)) return 'mcl_particles_droplet_bottle'
    if (/^soul_\d+$/.test(target)) return 'mcl_particles_soul_fire_flame'
    if ((m = /^cherry_(\d+)$/.exec(target))) return `mcl_cherry_blossom_particle_${(Number(m[1]) % 12) + 1}`
    if (/^leaf_\d+$/.test(target)) return vlTextureSet.has('mcl_cherry_blossom_particle_1') ? 'mcl_cherry_blossom_particle_1' : undefined
    return undefined
}
const findVoxelibreTexture = (target, category) => {
    if (category === 'particles') {
        const file = findParticleTexture(target)
        if (file && vlTextureSet.has(file) && !DENIED_TEXTURE_RE.test(file)) return { file, method: 'alias' }
    }
    const tryAliases = TEXTURE_ALIASES[target] ?? []
    for (const alias of tryAliases) {
        if (vlTextureSet.has(alias) && !DENIED_TEXTURE_RE.test(alias)) return { file: alias, method: 'alias' }
    }
    // Dynamic aliases for tools, armor, colored blocks.
    const dynamic = []
    let m
    if ((m = /^(wooden|wood|stone|iron|golden|gold|diamond|netherite)_(axe|pickaxe|shovel|sword|hoe)$/.exec(target))) {
        const material = { wooden: 'wood', wood: 'wood', stone: 'stone', iron: 'steel', golden: 'gold', gold: 'gold', diamond: 'diamond', netherite: 'netherite' }[m[1]]
        const type = { axe: 'axe', pickaxe: 'pick', shovel: 'shovel', sword: 'sword', hoe: 'hoe' }[m[2]]
        dynamic.push(`default_tool_${material}${type}`)
        if (m[2] === 'hoe') dynamic.push(`farming_tool_${material}hoe`)
    } else if ((m = /^(leather|chainmail|iron|golden|gold|diamond|netherite)_(helmet|chestplate|leggings|boots)$/.exec(target))) {
        const material = { leather: 'leather', chainmail: 'chain', iron: 'iron', golden: 'gold', gold: 'gold', diamond: 'diamond', netherite: 'netherite' }[m[1]]
        dynamic.push(`mcl_armor_${m[2]}_${material}`)
    } else if ((m = /^(.*)_terracotta$/.exec(target)) && !target.includes('glazed')) {
        const color = canonicalColor(m[1])
        dynamic.push(`hardened_clay_stained_${color}`, `hardened_clay_stained_${m[1]}`)
    } else if ((m = /^(.*)_glazed_terracotta$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_colorblocks_glazed_terracotta_${color}`, `mcl_colorblocks_glazed_terracotta_${m[1]}`)
    } else if ((m = /^(.*)_concrete_powder$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_colorblocks_concrete_powder_${color}`, `mcl_colorblocks_concrete_powder_${m[1]}`)
    } else if ((m = /^(.*)_concrete$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_colorblocks_concrete_${color}`, `mcl_colorblocks_concrete_${m[1]}`)
    } else if ((m = /^(.*)_stained_glass$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_core_glass_${color}`, `mcl_core_glass_${m[1]}`)
    } else if ((m = /^stained_glass_(.*)$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_core_glass_${color}`, `mcl_core_glass_${m[1]}`)
    } else if ((m = /^glass_pane_top_(.*)$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_core_glass_${color}_detail`, `mcl_core_glass_${m[1]}_detail`)
    } else if ((m = /^(.*)_carpet$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`wool_${color}`, `wool_${m[1]}`)
    } else if ((m = /^wool_colored_(.*)$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`wool_${color}`, `wool_${m[1]}`)
    } else if ((m = /^(.*)_stained_glass_pane_top$/.exec(target))) {
        const color = canonicalColor(m[1])
        dynamic.push(`mcl_core_glass_${color}_detail`, `mcl_core_glass_${m[1]}_detail`)
    } else if ((m = /^(\w+)_stage_(\d)$/.exec(target))) {
        const crop = m[1]
        const stage = Number(m[2])
        if (crop === 'wheat') dynamic.push(`mcl_farming_wheat_stage_${stage}`)
        else if (crop === 'nether_wart') dynamic.push(`mcl_nether_nether_wart_stage_${stage}`, `mcl_nether_wart_stage_${stage}`)
        else if (crop === 'carrots') dynamic.push(`farming_carrot_${stage + 1}`)
        else if (crop === 'potatoes') dynamic.push(`mcl_farming_potatoes_stage_${stage}`)
        else if (crop === 'beetroots' || crop === 'beetroot') dynamic.push(`mcl_farming_beetroot_${stage}`)
        else if (crop === 'cocoa') dynamic.push(`mcl_cocoas_cocoa_stage_${stage}`)
        else if (crop === 'sweet_berry_bush') dynamic.push(`mcl_farming_sweet_berry_bush_${stage}`)
        else if (crop === 'torchflower_crop') dynamic.push(`mcl_farming_torchflower_stage_${stage}`, `mcl_farming_torchflower_${stage}`)
    } else if ((m = /^(.*)_bundle$/.exec(target))) {
        dynamic.push(`mcl_bundles_bundle`)
    } else if ((m = /^(.+)_spawn_egg$/.exec(target))) {
        const mob = {
            ender_dragon: 'dragon', magma_cube: 'magmacube', snow_golem: 'snowman', wither_skeleton: 'wither',
            zombie_horse: 'horse_zombie', skeleton_horse: 'horse_skeleton', elder_guardian: 'guardian_elder',
            polar_bear: 'polarbear', zombie_pigman: 'zombie_pigman',
        }[m[1]] ?? m[1]
        dynamic.push(`mobs_mc_spawn_icon_${mob}`)
    } else if (/^(dye_powder_.+|.+_dye)$/.test(target)) {
        const raw = target.startsWith('dye_powder_') ? target.slice('dye_powder_'.length) : target.slice(0, -4)
        const color = {
            light_gray: 'grey', silver: 'grey', gray: 'dark_grey', grey: 'dark_grey', purple: 'violet', violet: 'violet',
            light_blue: 'lightblue', green: 'dark_green', dark_green: 'dark_green', lime: 'green',
        }[raw] ?? raw
        dynamic.push(`mcl_dye_${color}`)
    } else if ((m = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|iron|wood)_door$/.exec(target)) || (m = /^door_(wood|iron)$/.exec(target))) {
        const wood = m[1] === 'wood' ? 'wood' : m[1]
        if (wood === 'cherry') dynamic.push('mcl_cherry_blossom_door_bottom')
        else if (wood === 'bamboo') dynamic.push('mcl_bamboo_door_bottom')
        else dynamic.push(`mcl_doors_door_${wood}_lower`)
    } else if ((m = /^light_(\d+)$/.exec(target))) {
        dynamic.push(`mcl_core_light_${Number(m[1])}`)
    } else if ((m = /^(.*)_chest_boat$/.exec(target))) {
        dynamic.push(`mcl_boats_${m[1]}_chest_boat`)
    } else if (target === 'boat') {
        dynamic.push('mcl_boats_oak_boat')
    } else if (target === 'fishing_rod_uncast' || target === 'fishing_rod_cast' || target === 'fishing_rod') {
        dynamic.push('mcl_fishing_fishing_rod')
    } else if (target === 'redstone') {
        dynamic.push('redstone_redstone_dust')
    } else if (target === 'repeater') {
        dynamic.push('mesecons_delayer_item')
    } else if (target === 'firework_star') {
        dynamic.push('vl_fireworks_star')
    } else if (target === 'fireworks_charge') {
        dynamic.push('vl_fireworks_rocket')
    }
    for (const candidate of dynamic) {
        if (vlTextureSet.has(candidate) && !DENIED_TEXTURE_RE.test(candidate)) return { file: candidate, method: 'rule' }
    }

    // Target variants: canonicalized, sorted tokens, "colored" removed.
    const variants = new Set()
    const addVariant = (name) => {
        variants.add(name)
        variants.add(canonicalize(name))
        variants.add('~' + sortedTokens(name))
    }
    addVariant(target)
    if (target.includes('_colored_')) addVariant(target.replace('_colored_', '_'))
    if (target.startsWith('wool_colored_')) addVariant('wool_' + target.slice('wool_colored_'.length))
    for (const variant of variants) {
        const list = vlSuffixIndex.get(variant) ?? vlSuffixIndex.get('~' + sortedTokens(variant)) ?? (variant.startsWith('~') ? vlSuffixIndex.get(variant) : undefined)
        if (!list) continue
        // Prefer files with a related mod prefix or identical suffix; deterministic: first entry.
        const file = list.find(f => !DENIED_TEXTURE_RE.test(f))
        if (file) return { file, method: 'auto' }
    }
    return undefined
}

function canonicalColor (color) {
    if (color === 'gray') return 'grey'
    if (color === 'light_gray' || color === 'light_grey') return 'silver'
    if (color === 'silver') return 'silver'
    return color
}

// ---------------------------------------------------------------------------------------------------------------
// Main generation
// ---------------------------------------------------------------------------------------------------------------

ensureDir(OUT_DIR)
for (const sub of ['pack', 'viewer-textures', 'app', 'soundpack']) {
    fs.rmSync(path.join(OUT_DIR, sub), { recursive: true, force: true })
    ensureDir(path.join(OUT_DIR, sub))
}

const targets = loadTargets()
console.log(`[voxelibre-assets] targets: ${targets.source}`)
console.log(`[voxelibre-assets] VoxeLibre: ${VOXELIBRE_DIR}`)
console.log(`[voxelibre-assets] output: ${OUT_DIR}`)

const assetMap = {
    meta: {
        generatedAt: new Date().toISOString(),
        voxelibreCommit: readGitCommit(VOXELIBRE_DIR),
        targetsSource: targets.source,
        notes: 'VoxeLibre media is CC BY-SA 3.0/4.0 (textures, see VoxeLibre LEGAL.md) and per-sound CC BY-SA/CC BY/CC0 (see COPY_LOG.txt). code and music are excluded.',
    },
    textures: { blocks: {}, items: {}, particles: {}, fixed: {} },
    sounds: {},
    skipped: [],
}
const unmappedLines = []
const copyLog = []
const copySources = new Set()

const recordCopy = (sourceRel, group) => {
    if (!copySources.has(sourceRel)) {
        copySources.add(sourceRel)
        copyLog.push({ source: sourceRel, license: group.license, authors: group.authors, sourceDoc: group.source })
    }
}

const TEXTURE_GROUP = {
    license: 'CC BY-SA 3.0 / CC BY-SA 4.0 (VoxeLibre media, see LEGAL.md)',
    authors: 'VoxeLibre contributors (Pixel Perfection by XSSheep, MysticTempest, blitzdoughnuts, Wbjitscool, EmoryNB, Nova_Wostra, Aeonix_Aeon and others; full list in VoxeLibre CREDITS.md)',
    source: 'textures/',
}
const APP_GROUP = {
    license: 'CC0 1.0 (VoxeLibre main menu images)',
    authors: 'VoxeLibre contributors',
    source: 'menu/',
}

/** Copy one mapped texture to the resource pack and the viewer flat folder. */
const emitTexture = (category, target, sourceFile, method) => {
    const srcPath = path.join(VL_TEXTURES_DIR, `${sourceFile}.png`)
    const rel = `textures/${sourceFile}.png`
    recordCopy(rel, TEXTURE_GROUP)
    assetMap.textures[category][target] = { source: rel, method }

    if (category === 'blocks') {
        if (!target.includes('/')) {
            copyFile(srcPath, path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'block', `${target}.png`))
            copyFile(srcPath, path.join(OUT_DIR, 'viewer-textures', `${target}.png`))
        }
    } else if (category === 'items') {
        copyFile(srcPath, path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'item', `${target}.png`))
        copyFile(srcPath, path.join(OUT_DIR, 'viewer-textures', 'items', `${target}.png`))
    } else if (category === 'particles') {
        copyFile(srcPath, path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'particle', `${target}.png`))
    }
}

const emitPlaceholder = (category, target, pngBuffer) => {
    const data = pngBuffer ?? makePlaceholderPng()
    assetMap.textures[category][target] = { source: null, method: 'placeholder' }
    unmappedLines.push(`${category}/${target}`)
    if (category === 'blocks') {
        if (!target.includes('/')) {
            writeFile(path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'block', `${target}.png`), data)
            writeFile(path.join(OUT_DIR, 'viewer-textures', `${target}.png`), data)
        }
    } else if (category === 'items') {
        writeFile(path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'item', `${target}.png`), data)
        writeFile(path.join(OUT_DIR, 'viewer-textures', 'items', `${target}.png`), data)
    } else if (category === 'particles') {
        writeFile(path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'particle', `${target}.png`), data)
    }
}

// Targets that are never written as files (internal placeholder / rendered sprites).
const SKIP_TARGETS = new Set(['air', 'missing_texture'])
const SKIP_PREFIXES = ['invsprite_']

const processTextureCategory = (category, names) => {
    let mapped = 0, placeholders = 0, skipped = 0
    for (const target of names) {
        if (SKIP_TARGETS.has(target) || SKIP_PREFIXES.some(prefix => target.startsWith(prefix))) {
            skipped++
            continue
        }
        if (category === 'blocks' && target.includes('/')) {
            // block-entity textures inside the block atlas: handled by entity/GUI overrides, not by this flat mapper
            assetMap.skipped.push({ target, reason: 'block-entity atlas texture (not in VoxeLibre textures/ root)' })
            skipped++
            continue
        }
        if (target.startsWith('destroy_stage_') || target.startsWith('destroy_oit_stage_')) {
            const stage = Number(target.slice(target.lastIndexOf('_') + 1))
            const png = makeDestroyStagePng(Number.isFinite(stage) ? stage : 0)
            assetMap.textures[category][target] = { source: null, method: 'generated' }
            writeFile(path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'block', `${target}.png`), png)
            writeFile(path.join(OUT_DIR, 'viewer-textures', `${target}.png`), png)
            mapped++
            continue
        }
        const match = findVoxelibreTexture(target, category)
        if (match) {
            emitTexture(category, target, match.file, match.method)
            mapped++
        } else if (PLACEHOLDERS) {
            emitPlaceholder(category, target)
            placeholders++
        } else {
            unmappedLines.push(`${category}/${target}`)
            placeholders++
        }
    }
    return { mapped, placeholders, skipped }
}

const blockStats = processTextureCategory('blocks', targets.blocks)
const itemStats = processTextureCategory('items', targets.items)
const particleStats = processTextureCategory('particles', targets.particles)

console.log(`[voxelibre-assets] blocks: ${blockStats.mapped} mapped, ${blockStats.placeholders} placeholder, ${blockStats.skipped} skipped`)
console.log(`[voxelibre-assets] items:  ${itemStats.mapped} mapped, ${itemStats.placeholders} placeholder, ${itemStats.skipped} skipped`)
console.log(`[voxelibre-assets] particles: ${particleStats.mapped} mapped, ${particleStats.placeholders} placeholder`)

// ---------------------------------------------------------------------------------------------------------------
// Fixed client assets: GUI textures, mob effect icons, app assets
// ---------------------------------------------------------------------------------------------------------------

const FIXED_TEXTURES = {
    'gui/options_background': 'default_dirt',
    'gui/title/edition': null,
}
for (const [target, sourceFile] of Object.entries(FIXED_TEXTURES)) {
    if (!sourceFile || !vlTextureSet.has(sourceFile)) continue
    recordCopy(`textures/${sourceFile}.png`, TEXTURE_GROUP)
    copyFile(path.join(VL_TEXTURES_DIR, `${sourceFile}.png`), path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', `${target}.png`))
    assetMap.textures.fixed[target] = { source: `textures/${sourceFile}.png`, method: 'fixed' }
}

// Original placeholder GUI sheets so the client never falls back to mc-assets GUI sprites.
for (const kind of ['icons', 'widgets', 'bars']) {
    const png = makeOriginalGuiPng(kind)
    const packPath = path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'gui', `${kind}.png`)
    writeFile(packPath, png)
    writeFile(path.join(OUT_DIR, 'app', 'gui', `${kind}.png`), png)
    assetMap.textures.fixed[`gui/${kind}`] = { source: null, method: 'generated-original' }
}

const APP_EFFECTS = {
    absorption: 'mcl_potions_effect_absorption',
    glowing: 'mcl_potions_effect_glowing',
    instant_health: null,
    nausea: 'mcl_potions_effect_nausea',
    slow_falling: 'mcl_potions_effect_slow_falling',
    weakness: 'mcl_potions_effect_weakness',
    bad_omen: 'mcl_potions_effect_bad_omen',
    haste: 'mcl_potions_effect_haste',
    invisibility: 'mcl_potions_effect_invisibility',
    night_vision: 'mcl_potions_effect_night_vision',
    slowness: 'mcl_potions_effect_slowness',
    wither: 'mcl_potions_effect_withering',
    blindness: 'mcl_potions_effect_blindness',
    health_boost: 'mcl_potions_effect_health_boost',
    jump_boost: 'mcl_potions_effect_leaping',
    poison: 'mcl_potions_effect_poison',
    speed: 'mcl_potions_effect_swiftness',
    conduit_power: 'mcl_potions_effect_conduit_power',
    hero_of_the_village: 'mcl_potions_effect_hero_of_village',
    levitation: 'mcl_potions_effect_levitation',
    regeneration: 'mcl_potions_effect_regeneration',
    strength: 'mcl_potions_effect_strength',
    dolphins_grace: 'mcl_potions_effect_dolphin_grace',
    hunger: null,
    luck: 'mcl_potions_effect_luck',
    resistance: 'mcl_potions_effect_resistance',
    unluck: 'mcl_potions_effect_bad_luck',
    fire_resistance: 'mcl_potions_effect_fire_resistance',
    instant_damage: null,
    mining_fatigue: 'mcl_potions_effect_fatigue',
    saturation: 'mcl_potions_effect_saturation',
    water_breathing: 'mcl_potions_effect_water_breathing',
    darkness: 'mcl_potions_effect_darkness',
}
for (const [effect, sourceFile] of Object.entries(APP_EFFECTS)) {
    const out = path.join(OUT_DIR, 'app', 'effects', `${effect}.png`)
    if (sourceFile && vlTextureSet.has(sourceFile)) {
        recordCopy(`textures/${sourceFile}.png`, TEXTURE_GROUP)
        copyFile(path.join(VL_TEXTURES_DIR, `${sourceFile}.png`), out)
        copyFile(path.join(VL_TEXTURES_DIR, `${sourceFile}.png`), path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'textures', 'mob_effect', `${effect}.png`))
        assetMap.textures.fixed[`mob_effect/${effect}`] = { source: `textures/${sourceFile}.png`, method: 'fixed' }
    } else {
        writeFile(out, makePlaceholderPng())
        assetMap.textures.fixed[`mob_effect/${effect}`] = { source: null, method: 'placeholder' }
    }
}

// App assets from VoxeLibre menu/ (CC0) and generated destroy stages.
const menuDir = path.join(VOXELIBRE_DIR, 'menu')
const copyMenu = (name, dest, extra = []) => {
    const src = path.join(menuDir, name)
    if (!fs.existsSync(src)) return false
    recordCopy(`menu/${name}`, APP_GROUP)
    if (extra.length === 0) copyFile(src, dest)
    else ffmpeg(src, dest, extra)
    return true
}
copyMenu('icon.png', path.join(OUT_DIR, 'app', 'favicon.png'))
copyMenu('icon.png', path.join(OUT_DIR, 'app', 'isles.png'))
copyMenu('background.png', path.join(OUT_DIR, 'app', 'loading-bg.jpg'), ['-q:v', '4'])
copyMenu('background.2.png', path.join(OUT_DIR, 'app', 'storybook-bg.jpg'), ['-q:v', '4'])
copyMenu('background.3.png', path.join(OUT_DIR, 'app', 'background', 'panorama_0.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.4.png', path.join(OUT_DIR, 'app', 'background', 'panorama_1.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.5.png', path.join(OUT_DIR, 'app', 'background', 'panorama_2.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.6.png', path.join(OUT_DIR, 'app', 'background', 'panorama_3.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.7.png', path.join(OUT_DIR, 'app', 'background', 'panorama_4.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.8.png', path.join(OUT_DIR, 'app', 'background', 'panorama_5.webp'), ['-vf', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024', '-c:v', 'libwebp', '-quality', '80'])
copyMenu('background.png', path.join(OUT_DIR, 'app', 'options_background-source.jpg'), ['-q:v', '4'])
copyFile(path.join(VL_TEXTURES_DIR, 'default_dirt.png'), path.join(OUT_DIR, 'app', 'options_background.png'))
recordCopy('textures/default_dirt.png', TEXTURE_GROUP)

for (let stage = 0; stage <= 9; stage++) {
    writeFile(path.join(OUT_DIR, 'app', `destroy_stage_${stage}.png`), makeDestroyStagePng(stage))
}

// Book GUI icons (open assets instead of the vanilla book sprites).
const BOOK_ICONS = {
    'book.webp': ['mcl_books_book_bg', []],
    'book-half.webp': ['mcl_books_book_writable', []],
    'notebook.webp': ['mcl_book_book_empty_slot', []],
    'title.webp': ['mcl_books_book_written', []],
    'prev.webp': ['mcl_books_button9', []],
    'prev-click.webp': ['mcl_books_button9_pressed', []],
    'next.webp': ['mcl_books_button9', ['-vf', 'hflip']],
    'next-click.webp': ['mcl_books_button9_pressed', ['-vf', 'hflip']],
}
for (const [file, [sourceFile, extra]] of Object.entries(BOOK_ICONS)) {
    if (!vlTextureSet.has(sourceFile)) continue
    recordCopy(`textures/${sourceFile}.png`, TEXTURE_GROUP)
    ffmpeg(path.join(VL_TEXTURES_DIR, `${sourceFile}.png`), path.join(OUT_DIR, 'app', 'book_icons', file), [...extra, '-c:v', 'libwebp', '-quality', '85'])
}

// Click sound used by buttons (Assets/button_click.mp3 in the client).
const clickSourceOgg = path.join(VOXELIBRE_DIR, 'mods/ITEMS/REDSTONE/mesecons_button/sounds/mesecons_button_push.ogg')
if (fs.existsSync(clickSourceOgg) && hasFfmpeg) {
    recordCopy('mods/ITEMS/REDSTONE/mesecons_button/sounds/mesecons_button_push.ogg', SOUND_LICENSE_GROUPS['ITEMS/REDSTONE/mesecons_button/sounds'])
    ffmpeg(clickSourceOgg, path.join(OUT_DIR, 'app', 'button_click.mp3'), ['-codec:a', 'libmp3lame', '-qscale:a', '2'])
}

// ---------------------------------------------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------------------------------------------

if (WITH_SOUNDS) {
    const soundIndex = new Map()
    for (const [relDir, group] of Object.entries(SOUND_LICENSE_GROUPS)) {
        const absDir = path.join(VOXELIBRE_DIR, 'mods', relDir)
        if (!fs.existsSync(absDir)) { console.warn(`[voxelibre-assets] missing sound dir ${relDir}`); continue }
        for (const name of fs.readdirSync(absDir)) {
            const relPath = `mods/${relDir}/${name}`
            if (DENIED_SOUND_PATH_RE.test(relPath)) continue
            if (!ALLOWED_SOUND_EXT.has(path.extname(name).toLowerCase())) continue
            const abs = path.join(absDir, name)
            if (!fs.statSync(abs).isFile()) continue
            const base = name.slice(0, -4)
            if (!soundIndex.has(base)) soundIndex.set(base, [])
            soundIndex.get(base).push({ abs, rel: relPath, base, group })
        }
    }

    // Minecraft sound event -> VoxeLibre sound file basenames (all of them are allowed CC files).
    const SOUND_MAP = {
        'block.stone.break': ['default_dug_node.1', 'default_dug_node.2'],
        'block.stone.place': ['default_place_node_hard.1', 'default_place_node_hard.2'],
        'block.stone.step': ['default_hard_footstep.1', 'default_hard_footstep.2', 'default_hard_footstep.3'],
        'block.stone.hit': ['default_dig_cracky.1', 'default_dig_cracky.2', 'default_dig_cracky.3'],
        'block.grass.break': ['default_dug_node.1', 'default_dug_node.2'],
        'block.grass.place': ['default_place_node.1', 'default_place_node.2', 'default_place_node.3'],
        'block.grass.step': ['default_grass_footstep.1', 'default_grass_footstep.2', 'default_grass_footstep.3'],
        'block.grass.hit': ['default_dig_crumbly'],
        'block.gravel.break': ['default_gravel_dug.1', 'default_gravel_dug.2', 'default_gravel_dug.3'],
        'block.gravel.place': ['default_place_node.1', 'default_place_node.2'],
        'block.gravel.step': ['default_gravel_footstep.1', 'default_gravel_footstep.2', 'default_gravel_footstep.3', 'default_gravel_footstep.4'],
        'block.gravel.hit': ['default_gravel_dig.1', 'default_gravel_dig.2'],
        'block.sand.break': ['default_dug_node.1', 'default_dug_node.2'],
        'block.sand.place': ['default_place_node.1', 'default_place_node.2'],
        'block.sand.step': ['default_sand_footstep.1', 'default_sand_footstep.2', 'default_sand_footstep.3'],
        'block.sand.hit': ['default_sand_footstep.1'],
        'block.wood.break': ['default_dug_node.1', 'default_dug_node.2'],
        'block.wood.place': ['default_place_node.1', 'default_place_node.2', 'default_place_node.3'],
        'block.wood.step': ['default_wood_footstep.1', 'default_wood_footstep.2'],
        'block.wood.hit': ['default_dig_choppy.1', 'default_dig_choppy.2', 'default_dig_choppy.3'],
        'block.cloth.break': ['mcl_sounds_cloth.1', 'mcl_sounds_cloth.2', 'mcl_sounds_cloth.3', 'mcl_sounds_cloth.4'],
        'block.cloth.place': ['default_place_node.1', 'default_place_node.2'],
        'block.cloth.step': ['mcl_sounds_cloth.1', 'mcl_sounds_cloth.2', 'mcl_sounds_cloth.3', 'mcl_sounds_cloth.4'],
        'block.glass.break': ['default_break_glass.1', 'default_break_glass.2', 'default_break_glass.3'],
        'block.glass.place': ['default_place_node_hard.1', 'default_place_node_hard.2'],
        'block.glass.step': ['default_glass_footstep'],
        'block.glass.hit': ['default_glass_footstep'],
        'block.metal.break': ['default_dug_metal.1', 'default_dug_metal.2'],
        'block.metal.place': ['default_place_node_metal.1', 'default_place_node_metal.2'],
        'block.metal.step': ['default_metal_footstep.1', 'default_metal_footstep.2', 'default_metal_footstep.3'],
        'block.metal.hit': ['default_dig_metal'],
        'block.snow.break': ['default_dug_node.1', 'default_dug_node.2'],
        'block.snow.place': ['default_place_node.1', 'default_place_node.2'],
        'block.snow.step': ['pedology_snow_soft_footstep.1', 'pedology_snow_soft_footstep.2', 'pedology_snow_soft_footstep.3', 'pedology_snow_soft_footstep.4'],
        'block.snow.hit': ['pedology_snow_soft_footstep.1'],
        'block.ice.break': ['default_ice_dug'],
        'block.ice.place': ['default_place_node_hard.1', 'default_place_node_hard.2'],
        'block.ice.step': ['default_ice_footstep.1', 'default_ice_footstep.2', 'default_ice_footstep.3'],
        'block.ice.hit': ['default_ice_dig.1', 'default_ice_dig.2', 'default_ice_dig.3'],
        'block.water.step': ['default_water_footstep.1', 'default_water_footstep.2', 'default_water_footstep.3'],
        'block.water.break': ['mcl_sounds_dug_water'],
        'block.water.place': ['mcl_sounds_place_node_water'],
        'block.lava.break': ['default_cool_lava.1', 'default_cool_lava.2', 'default_cool_lava.3'],
        'block.lava.place': ['default_place_node_lava'],
        'block.lava.step': ['default_place_node_lava'],
        'block.wooden_button.click_on': ['mesecons_button_push_wood'],
        'block.wooden_button.click_off': ['mesecons_button_push_wood'],
        'block.stone_button.click_on': ['mesecons_button_push'],
        'block.stone_button.click_off': ['mesecons_button_push'],
        'entity.player.hurt': ['player_damage'],
        'entity.player.death': ['player_damage'],
        'entity.player.attack.weak': ['player_damage'],
        'entity.player.attack.strong': ['player_damage'],
        'entity.player.attack.sweep': ['player_damage'],
        'entity.generic.hurt': ['player_damage'],
        'entity.generic.death': ['player_falling_damage'],
        'entity.generic.eat': ['mcl_hunger_bite.1', 'mcl_hunger_bite.2'],
        'entity.generic.drink': ['survival_thirst_drink'],
        'entity.item.pickup': ['item_drop_pickup'],
        'entity.item.break': ['default_tool_breaks'],
        'entity.generic.explode': ['tnt_explode'],
        'entity.tnt.primed': ['tnt_ignite'],
        'ui.button.click': ['mesecons_button_push'],
        'ambient.cave': ['cave1', 'cave2', 'cave3', 'cave4', 'cave5'],
        'weather.rain': ['weather_rain'],
        'weather.rain.above': ['weather_rain'],
        'weather.thunder': ['lightning_thunder.1', 'lightning_thunder.2', 'lightning_thunder.3'],
    }

    // Add music/sound keys used from the client code
    SOUND_MAP['music.game'] = [] // music files are intentionally not copied (VoxeLibre music is excluded)
    SOUND_MAP['music.creative'] = []

    const soundPackDir = path.join(OUT_DIR, 'soundpack')
    const packSoundsDir = path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'sounds', 'voxelibre')
    const packSoundsJson = {}
    const usedVoxelibreFiles = new Map()
    const eventEntries = []
    let eventId = 0

    for (const [eventName, files] of Object.entries(SOUND_MAP)) {
        const valid = []
        for (const base of files) {
            const entries = soundIndex.get(base) ?? []
            const entry = entries[0]
            if (!entry) {
                console.warn(`[voxelibre-assets] sound file not found for ${eventName}: ${base}`)
                continue
            }
            valid.push(entry)
            usedVoxelibreFiles.set(entry.base, entry)
        }
        if (valid.length > 0) {
            const category = eventName.startsWith('block.') ? 'block'
                : eventName.startsWith('entity.player') ? 'player'
                : eventName.startsWith('entity.') ? 'neutral'
                : eventName.startsWith('ui.') ? 'master'
                : eventName.startsWith('weather.') ? 'weather'
                : eventName.startsWith('ambient.') ? 'ambient'
                : 'master'
            packSoundsJson[eventName] = {
                category,
                sounds: valid.map(entry => ({
                    name: `voxelibre/${entry.base}`,
                    volume: 1,
                    attenuation_distance: 16,
                })),
            }
            eventEntries.push({ eventId, eventName, files: valid.map(entry => `voxelibre/${entry.base}`) })
            eventId++
        } else if (files.length > 0) {
            unmappedLines.push(`sound/${eventName}`)
        }
        assetMap.sounds[eventName] = {
            files: valid.map(entry => entry.rel),
            missing: files.filter(base => !(soundIndex.get(base) ?? []).length),
        }
    }

    // Copy pack ogg files + convert mp3 for the standalone sound pack.
    for (const entry of usedVoxelibreFiles.values()) {
        recordCopy(entry.rel, entry.group)
        copyFile(entry.abs, path.join(packSoundsDir, `${entry.base}.ogg`))
        creditSoundFile(entry.base, entry.group)
        const mp3Path = path.join(soundPackDir, 'sounds', 'minecraft', 'sounds', 'voxelibre', `${entry.base}.mp3`)
        if (hasFfmpeg) {
            ffmpeg(entry.abs, mp3Path, ['-codec:a', 'libmp3lame', '-qscale:a', '2'])
        } else {
            console.warn('[voxelibre-assets] ffmpeg missing: sounds.js will have no mp3 files')
        }
    }

    writeFile(path.join(OUT_DIR, 'pack', 'assets', 'minecraft', 'sounds.json'), JSON.stringify(packSoundsJson, null, 2))

    // sounds.js: one map shared by every major version key the client may ask for.
    const versionMap = {}
    for (const entry of eventEntries) {
        const variant = entry.files.map(file => `1;${file};1;16`).join(',')
        versionMap[`${entry.eventId};${entry.eventName}`] = variant
    }
    const versions = ['1.8.0', '1.9.0', '1.10.0', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '26.0.0']
    const allSoundsMap = {}
    for (const version of versions) allSoundsMap[version] = versionMap
    const soundsJs = `window.allSoundsMap = ${JSON.stringify(allSoundsMap)}\nwindow.allSoundsVersionedMap = {}\nwindow.allSoundsMeta = ${JSON.stringify({ format: 'mp3', baseUrl: SOUNDS_BASE_URL })}\n`
    writeFile(path.join(soundPackDir, 'sounds.js'), soundsJs)

    console.log(`[voxelibre-assets] sounds: ${eventEntries.length} events, ${usedVoxelibreFiles.size} source files${hasFfmpeg ? ' (ogg + mp3)' : ' (ogg only, ffmpeg not found)'}`)
}

function creditSoundFile (base, group) {
    assetMap.sounds[`file:${base}`] = {
        license: group.license,
        authors: group.authors,
        sourceDoc: group.source,
    }
}

// ---------------------------------------------------------------------------------------------------------------
// pack.mcmeta, zip, reports
// ---------------------------------------------------------------------------------------------------------------

writeFile(path.join(OUT_DIR, 'pack', 'pack.mcmeta'), JSON.stringify({
    pack: {
        pack_format: 15,
        description: '__GAME_TITLE__ resource pack (VoxeLibre open assets, CC BY-SA)',
    },
}, null, 2))

// The bundled resource pack is now Faithful 32x (see generated/faithful-pack.zip).
// Keep SKIP_ZIP defaulting to true so re-running this importer does not overwrite it.
// Set GENERATE_VOXELIBRE_PACK=1 to regenerate the VoxeLibre pack for comparison only.
if (process.env.GENERATE_VOXELIBRE_PACK === '1' && !SKIP_ZIP) {
    const zipPath = path.join(OUT_DIR, 'voxelibre-pack.zip')
    fs.rmSync(zipPath, { force: true })
    try {
        execFileSync('python3', ['-c', `import shutil; shutil.make_archive(${JSON.stringify(zipPath.slice(0, -4))}, 'zip', ${JSON.stringify(path.join(OUT_DIR, 'pack'))})`], { stdio: 'pipe' })
        console.log(`[voxelibre-assets] wrote ${path.relative(process.cwd(), zipPath)}`)
    } catch (err) {
        console.warn('[voxelibre-assets] could not create pack.zip (python3 zipfile unavailable); pack/ folder is complete')
    }
}

writeFile(path.join(OUT_DIR, 'asset-map.json'), JSON.stringify(assetMap, null, 2))
writeFile(path.join(OUT_DIR, 'UNMAPPED.txt'), `# Targets with no VoxeLibre source (got a generated placeholder or were skipped)\n${unmappedLines.sort().join('\n')}\n`)
writeFile(path.join(OUT_DIR, 'COPY_LOG.txt'), [
    '# VoxeLibre source files copied by scripts/voxelibre-assets.mjs',
    '# No code files, no GPLv3 code, no music files (mods/PLAYER/mcl_music is denied).',
    '',
    ...copyLog.map(entry => `${entry.source} | ${entry.license} | ${entry.authors} | ${entry.sourceDoc}`),
].join('\n') + '\n')

// Safety check: never allow code / music / unexpected extensions in outputs.
const forbiddenExt = new Set(['.lua', '.txt', '.md', '.conf', '.json', '.js', '.ts', '.mjs', '.md']) // json/js reports are expected in OUT_DIR root only
const unexpected = []
const walk = (dir) => {
    for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, name.name)
        if (name.isDirectory()) { walk(p); continue }
        const rel = path.relative(OUT_DIR, p).replaceAll('\\', '/')
        if (rel === 'asset-map.json' || rel === 'UNMAPPED.txt' || rel === 'COPY_LOG.txt') continue
        if (rel.startsWith('soundpack/') && name.name.endsWith('.js')) continue
        if (rel.endsWith('pack.mcmeta') || rel.endsWith('sounds.json')) continue
        const ext = path.extname(name.name).toLowerCase()
        if (forbiddenExt.has(ext) && !['.json', '.js'].includes(ext)) unexpected.push(rel)
        if (rel.includes('mcl_music')) unexpected.push(rel)
    }
}
walk(OUT_DIR)
if (unexpected.length > 0) {
    fail(`safety check failed, unexpected files in output: ${unexpected.slice(0, 10).join(', ')}`)
}

// ---------------------------------------------------------------------------------------------------------------
// --apply: copy generated app files over the client's static assets
// ---------------------------------------------------------------------------------------------------------------

if (APPLY) {
    const appDir = path.join(OUT_DIR, 'app')
    const copyIfExists = (from, to) => {
        if (!fs.existsSync(from)) { console.warn(`[voxelibre-assets] --apply: missing ${from}`); return }
        copyFile(from, to)
        console.log(`[voxelibre-assets] applied ${path.relative(ROOT, to)}`)
    }
    copyIfExists(path.join(appDir, 'favicon.png'), path.join(ROOT, 'assets', 'favicon.png'))
    copyIfExists(path.join(appDir, 'loading-bg.jpg'), path.join(ROOT, 'assets', 'loading-bg.jpg'))
    copyIfExists(path.join(appDir, 'button_click.mp3'), path.join(ROOT, 'assets', 'button_click.mp3'))
    copyIfExists(path.join(appDir, 'options_background.png'), path.join(ROOT, 'assets', 'options_background.png'))
    copyIfExists(path.join(appDir, 'isles.png'), path.join(ROOT, 'assets', 'isles.png'))
    copyIfExists(path.join(appDir, 'isles.png'), path.join(ROOT, 'scripts', 'slim', 'isles.png'))
    for (let stage = 0; stage <= 9; stage++) {
        copyIfExists(path.join(appDir, `destroy_stage_${stage}.png`), path.join(ROOT, 'assets', `destroy_stage_${stage}.png`))
    }
    for (const file of fs.existsSync(path.join(appDir, 'background')) ? fs.readdirSync(path.join(appDir, 'background')) : []) {
        copyIfExists(path.join(appDir, 'background', file), path.join(ROOT, 'assets', 'background', file))
        copyIfExists(path.join(appDir, 'background', file), path.join(ROOT, 'assets', 'background', 'christmas', file))
    }
    for (const file of fs.existsSync(path.join(appDir, 'effects')) ? fs.readdirSync(path.join(appDir, 'effects')) : []) {
        copyIfExists(path.join(appDir, 'effects', file), path.join(ROOT, 'assets', 'effects', file))
    }
    for (const file of fs.existsSync(path.join(appDir, 'book_icons')) ? fs.readdirSync(path.join(appDir, 'book_icons')) : []) {
        copyIfExists(path.join(appDir, 'book_icons', file), path.join(ROOT, 'src', 'react', 'book_icons', file))
    }
    for (const file of fs.existsSync(path.join(appDir, 'gui')) ? fs.readdirSync(path.join(appDir, 'gui')) : []) {
        // icons.png holds the hand-drawn HUD sprites (scripts/make-hud-icons.mjs); do not replace it with a placeholder
        if (file === 'icons.png' && fs.existsSync(path.join(ROOT, 'assets', 'gui', file))) {
            console.log('[voxelibre-assets] --apply: keeping existing assets/gui/icons.png')
            continue
        }
        copyIfExists(path.join(appDir, 'gui', file), path.join(ROOT, 'assets', 'gui', file))
    }
}

function readGitCommit (dir) {
    try {
        return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    } catch {
        return 'unknown'
    }
}

console.log(`[voxelibre-assets] done. Unmapped entries: ${unmappedLines.length} (see UNMAPPED.txt); copied sources: ${copyLog.length} (see COPY_LOG.txt)`)
console.log('[voxelibre-assets] install the resource pack with URL param ?texturepack=<url-to-voxelibre-pack.zip>, or copy generated/voxelibre-assets/soundpack/* to the site root and generated/voxelibre-assets/app files over assets/ (--apply does the latter).')
