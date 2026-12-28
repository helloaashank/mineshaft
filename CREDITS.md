# Credits

## Upstream client

This project is based on
[zardoy/minecraft-web-client](https://github.com/zardoy/minecraft-web-client).
The original MIT license and copyright notice are kept in `LICENSE`
(Copyright (c) 2020 PrismarineJS). The upstream client itself builds on
PrismarineJS projects and other open-source libraries; see `THIRD_PARTY_LICENSES.md`
and the original repository for the full list.

## VoxeLibre media (textures, sounds and menu images)

The replacement textures, sound effects and menu images come from
[VoxeLibre](https://github.com/VoxeLibre/VoxeLibre) (formerly MineClone2),
a free and open-source game. Only media files are used. No VoxeLibre source
code is copied.

Per-file license and author records for every copied file are in
`generated/voxelibre-assets/COPY_LOG.txt` (written by
`scripts/voxelibre-assets.mjs`). `generated/voxelibre-assets/asset-map.json`
maps each game resource name to its VoxeLibre source file.

### Textures

VoxeLibre texture licenses, from its `LEGAL.md`:

- Unless noted otherwise, textures are based on the **Pixel Perfection**
  resource pack by **XSSheep** and are licensed under
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) or
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Glazed terracotta textures: **MysticTempest**, CC BY-SA 4.0.
- Charcoal block texture: **blitzdoughnuts**, CC BY-SA 4.0.
- Cherry blossom particles: **Wbjitscool** and **EmoryNB**, CC BY-SA 4.0.
- Cherry wood and tree textures: **Nova_Wostra** and **EmoryNB**, CC BY-SA 4.0.
- Armor trim models: **Aeonix_Aeon**, CC BY 4.0 (models are not copied by the
  script; texture files carry their own license records).
- Other VoxeLibre texture contributors listed in VoxeLibre `CREDITS.md` and
  `LEGAL.md`.

Main menu images (`menu/icon.png`, `menu/background.png` and
`menu/background.1..10.png`) are released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Third-party resource packs credited by VoxeLibre:
- Pixel Perfection: <https://www.planetminecraft.com/texture_pack/131pixel-perfection/>
- Pixel Perfection Legacy: <https://www.curseforge.com/minecraft/texture-packs/pixel-perfection-legacy>
- Ozocraft Remix (armor trims): <https://www.curseforge.com/minecraft/texture-packs/ozocraft-remix>

### Sounds

Only sound files whose license is recorded in VoxeLibre are used. Music
(`mods/PLAYER/mcl_music`) is excluded.

| VoxeLibre folder | License | Authors / sources |
| --- | --- | --- |
| `mods/CORE/mcl_sounds/sounds` | CC BY-SA 3.0 / CC BY-SA 4.0 / CC BY 3.0 / CC0 1.0 (per file, see `mods/CORE/mcl_sounds/README.txt`) | Mito551, yadronoff, Iwan Gabovitch (qubodup), mypantsfelldown, Ogrebane, AGFX, blukotek, sonictechtonic, Sheyvan, lolamadeus, Benboncan, Erdie, worthahep88, dheming, InspectorJ, Angel_Perez_Grandi, Voxelands project, Michel Baradari, Adam_N, Alecia Shepherd, EdgardEdition, cmusounddesign, Tomlija, lsprice, unknown (pedology_snow_soft_footstep) |
| `mods/CORE/vl_env_sounds/sounds` | CC0 1.0 | Yuval (paramat) |
| `mods/ENVIRONMENT/mcl_weather/sounds` | CC BY-SA 3.0 | inchadney |
| `mods/ENVIRONMENT/lightning/sounds` | CC BY-SA 3.0 | hantorio, juskiddink, IllusiaProductions |
| `mods/PLAYER/mcl_hunger/sounds` | CC BY-SA 3.0 (per mod README) | PilzAdam, BlockMen, Wuzzy |
| `mods/ENTITIES/mcl_item_entity/sounds` | CC0 1.0 | benniknop |
| `mods/ITEMS/REDSTONE/mesecons_button/sounds` | CC BY 3.0 | junggle |
| `mods/ITEMS/mcl_tnt/sounds` | CC0 1.0 | Jose Ortiz (MindChamber), Ned Bouhalassa |
| `mods/PLAYER/vl_cavesounds/sounds` | CC BY 3.0 / CC0 1.0 / CC BY-SA 3.0 | Paolo D'Emilio, rubberduck, Gobusto |

Sound effects are converted from OGG to MP3 for the web client. Conversion is
a format change only. The script does not edit the audio content.

### ShareAlike note

CC BY-SA media requires attribution and share-alike terms for adaptations.
The converted resource pack, MP3 files and generated textures are derivative
works of the VoxeLibre media. Keep `CREDITS.md`, `THIRD_PARTY_LICENSES.md` and
`generated/voxelibre-assets/COPY_LOG.txt` with any distributed build, and state
the license of the derived asset bundle. Get legal advice for your commercial
distribution model.

## Faithful 32x (bundled resource pack textures)

The bundled resource pack textures come from
[Faithful 32x](https://faithfulpack.net/) (release 1.21.4, June 2026),
licensed under the [Faithful License, version 4](https://faithfulpack.net/license).

Faithful 32x is a retexture of Minecraft at 32x resolution. It is used here
as the default bundled texture pack. Only texture files (`.png`) and the pack
metadata are used. No Faithful source code is copied.

Requirements of the Faithful License met by this project:

- Credit is given here and in `THIRD_PARTY_LICENSES.md`.
- A visible link to <https://faithfulpack.net> is kept in the credits.
- The Faithful license text (or a link to it) is included.
- The pack is not placed behind a paywall or monetized download link.
- The pack is not used in a cryptocurrency or NFT project.
- The pack is not used to train an AI model or neural network.

Faithful 32x authors: HARYA_ and the Faithful contributors.
Source: <https://modrinth.com/resourcepack/faithful-32x/version/1.21.4-june-2026>
License: <https://faithfulpack.net/license>

## Original placeholder assets

The script generates original placeholder images for targets with no VoxeLibre
source (`scripts/voxelibre-assets.mjs`: `makePlaceholderPng`,
`makeDestroyStagePng`, `makeOriginalGuiPng`). They are not Minecraft art and
contain no copied pixels.
