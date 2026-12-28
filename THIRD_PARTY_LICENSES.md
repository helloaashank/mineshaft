# Third-Party Licenses and Notices

## 1. Original client license (preserved)

`LICENSE` in the repository root is the original MIT license:

```text
MIT License

Copyright (c) 2020 PrismarineJS
...
```

Keep this file unchanged in every copy of the project.

## 2. VoxeLibre media licenses

VoxeLibre source code is licensed under GNU GPLv3. **No VoxeLibre source code
is copied into this project.** Only media files are used, under the licenses
below.

### CC BY-SA 3.0 / 4.0 (textures and some sounds)

- CC BY-SA 3.0: <https://creativecommons.org/licenses/by-sa/3.0/>
- CC BY-SA 4.0: <https://creativecommons.org/licenses/by-sa/4.0/>
- License text: <https://creativecommons.org/licenses/by-sa/4.0/legalcode>

Attribution: VoxeLibre contributors. Textures are based on Pixel Perfection by
XSSheep; specific credits: MysticTempest (glazed terracotta), blitzdoughnuts
(charcoal block), Wbjitscool and EmoryNB (cherry particles), Nova_Wostra and
EmoryNB (cherry wood and leaves), Aeonix_Aeon (armor trims models, CC BY 4.0).
See VoxeLibre `LEGAL.md`, `CREDITS.md` and the per-file records in
`generated/voxelibre-assets/COPY_LOG.txt`.

Changes made: file names are mapped to the client's resource names, some images
are converted to WebP, and sounds are converted from OGG to MP3. No pixels or
audio samples are intentionally altered beyond format conversion.

### CC BY 3.0 / CC BY 4.0 (some sounds / models)

- CC BY 3.0: <https://creativecommons.org/licenses/by/3.0/>
- CC BY 4.0: <https://creativecommons.org/licenses/by/4.0/>

Sound authors by folder:

- `mcl_sounds`: Mito551, yadronoff, Iwan Gabovitch (qubodup), mypantsfelldown,
  Ogrebane, AGFX, blukotek, sonictechtonic, Sheyvan, lolamadeus, Benboncan,
  Erdie, worthahep88, dheming, InspectorJ, Angel_Perez_Grandi, Voxelands
  project, Michel Baradari, Adam_N, Alecia Shepherd, EdgardEdition,
  cmusounddesign, Tomlija, lsprice, unknown (pedology_snow_soft_footstep).
- `mcl_weather`: inchadney (CC BY-SA 3.0).
- `lightning`: hantorio, juskiddink, IllusiaProductions (CC BY-SA 3.0).
- `mcl_hunger`: PilzAdam, BlockMen, Wuzzy (CC BY-SA 3.0).
- `mesecons_button`: junggle (CC BY 3.0).
- `vl_cavesounds`: Paolo D'Emilio, rubberduck, Gobusto (CC BY 3.0 / CC0 1.0 /
  CC BY-SA 3.0).

### CC0 1.0 (public domain dedication)

- License: <https://creativecommons.org/publicdomain/zero/1.0/>
- VoxeLibre main menu images (`menu/*.png`).
- `vl_env_sounds`: Yuval (paramat).
- `mcl_item_entity` sounds: benniknop.
- `mcl_tnt` sounds: Jose Ortiz (MindChamber), Ned Bouhalassa.

Full per-file source paths, licenses and author strings are written to
`generated/voxelibre-assets/COPY_LOG.txt` by `scripts/voxelibre-assets.mjs`.

## 2b. Faithful 32x (bundled resource pack textures)

The default bundled resource pack textures come from
[Faithful 32x](https://faithfulpack.net/) (release 1.21.4, June 2026), used under the
[Faithful License, version 4](https://faithfulpack.net/license).

- License: <https://faithfulpack.net/license>
- Website: <https://faithfulpack.net>
- Source: <https://modrinth.com/resourcepack/faithful-32x/version/1.21.4-june-2026>
  (file `Faithful 32x - 1.21.4.zip`)
  and <https://github.com/Faithful-Resource-Pack/Faithful-Java-32x>
- Authors: HARYA_ and the Faithful contributors.

Terms (summary): use, modify and distribute for Minecraft and non-Minecraft
projects is allowed, including commercial use, provided clear credit and a
visible link to faithfulpack.net are given, the license text or link is
included, and the content is not paywalled, used for crypto/NFT, presented as
official, or used to train an AI model. Read the full license text for the
exact terms.

Only texture files (`.png`) and pack metadata are used. No Faithful source
code is copied. No sounds are taken from Faithful (it ships textures only);
sounds remain from VoxeLibre (see section 2).

## 3. Excluded material

- **VoxeLibre GPLv3 code**: not copied. The script only reads `.png` files under
  `textures/` and `.ogg` files from allowed sound folders.
- **VoxeLibre music**: `mods/PLAYER/mcl_music` is explicitly denied by the
  script. No music files are copied or embedded.
- **Minecraft fonts** (`Mojangles`, `Minecraftia`): removed from the project.
- **Minecraft logo art, favicons, panorama, GUI sheets, sound effects** that
  were in `assets/`: replaced or removed as listed in `ASSET_AUDIT.md`.

## 4. Remaining third-party dependencies

This project still depends on the following npm packages (see `package.json`):

- `minecraft-protocol`, `minecraft-data`, `mineflayer`,
  `mcraft-fun-mineflayer`, `prismarine-*`: protocol and game data libraries.
- `minecraft-renderer`, `minecraft-inventory`, `mc-assets`: renderer,
  inventory and bundled texture/data packages.
- Other UI, build and test packages listed in `package.json`.

Each package keeps its own license. Their license and asset status must be
reviewed separately for commercial use. In particular, `mc-assets`,
`minecraft-renderer`, `minecraft-inventory` and the `minecraft-data` /
`minecraft-protocol` data files can contain Minecraft-derived data or
textures. See section 5 of `ASSET_AUDIT.md` for the remaining gaps and the
files to patch or replace.

## 5. Attribution for VoxeLibre

VoxeLibre project: <https://github.com/VoxeLibre/VoxeLibre>

When you distribute a build with the VoxeLibre assets, include a visible
credits link or screen that names VoxeLibre, XSSheep / Pixel Perfection, the
authors above, and the license names with links to the license texts. Keep the
MIT `LICENSE` of the upstream client with the distribution.

## 6. Portal QA re-check (assets and src)

Re-checked for portal submission:

- `assets/` contains only the project's own or VoxeLibre-derived media: menu
  backgrounds, panorama, generated GUI sheets (`scripts/make-hud-icons.mjs`),
  effect icons, destroy-stage frames, the VoxeLibre button click sound
  (`button_click.mp3`) and small helper HTML files. No Mojang fonts, default
  entity/block textures, default sounds or mob names (Creeper, Ender, Steve)
  were found in `assets/`.
- `src/` contains no Mojang texture, sound or font files. The strings
  `creeper`, `enderman` and `ender` appear only as network protocol / game-data
  identifiers in the generated `src/mcDataTypes.ts` (from `minecraft-data`) and
  in protocol comments; player-facing item descriptions were reworded to
  remove mob names. `Steve` was removed from a code comment and a test fixture.
  These protocol identifiers must stay for server and world compatibility.
- External SDK scripts: `index.html` loads the Playgama Bridge SDK
  (`https://bridge.playgama.com/v1/stable/playgama-bridge.js`) and CrazyGames
  SDK v3 (`https://sdk.crazygames.com/crazygames-sdk-v3.js`). They are portal
  scripts and are no-ops when the portals are not present.
- Still bundled at runtime from dependencies (see section 4 and
  `ASSET_AUDIT.md` section 5): vanilla-derived atlases from `mc-assets`,
  `dist/textures/entity` copied from `mc-assets`, the Faithful 32x pack
  (`faithful-pack.zip`, section 2b) and VoxeLibre sounds. Review these for
  commercial distribution.
