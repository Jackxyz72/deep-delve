# DEEP DELVE

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/Jackxyz72/deep-delve/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/Jackxyz72/deep-delve/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A first-person voxel digging game that runs in a desktop browser. You start at a wooden mining camp on a windy meadow, climb into the headframe, and walk a spiral stair down 300 metres of rock. Every 40 to 70 metres the stone changes colour and name: soft clay and amber under the grass, a black stretch where your torch is the only light you have, a cavern of glowing emerald and void-opal, and finally a lava-lit chamber where the Heart of the Mountain hangs waiting to be claimed.

Dig gems out of the walls, stack blocks to bridge a chasm, light your way with torches you plant yourself, and watch out for the loose seams: gravel and crag stone fall as soon as nothing holds them up, and a careless swing under a bad ceiling brings a whole shelf of it down on your head. Lava pools at the bottom do the rest.

## Play

Served locally with Node 22, from the repository root:

```sh
node serve.ts
```

Then open <http://localhost:8080>. The game is plain static files in `game/` — `game/index.html`, ES modules beside it, and a copy of Three.js vendored in `game/vendor/` — so it can also be dropped on any static host. It makes no network requests and needs no build step.

The hand-in copy is produced by:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

which writes `out/game/`, `out/screenshots/` and the judge's `out/dossier.json`.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Walk |
| Mouse | Look around (click the page to lock the pointer) |
| `Space` | Jump |
| Left click | Break the block you are looking at |
| Right click | Place the selected block |
| `1`–`6` | Pick a block to place (torch, plank, stone, clay, sandstone, dirt) |
| `E` | Claim the Heart of the Mountain when you are close enough |
| `Esc` | Pause / release the pointer |

## The descent

The world is a 40 × 40 block column, 300 blocks deep, cut into five bands:

1. **Topsoil Meadows** — 0 to 40 m. Grass, dirt and timber, with the camp on top: a headframe and open shaft, lantern posts, crates and a tent.
2. **Sunstone Clay** — 40 to 100 m. Clay and sandstone streaked with amber.
3. **The Darkdeep** — 100 to 180 m. Dark stone and sapphire, and no daylight at all outside your lantern.
4. **Crystal Hollows** — 180 to 250 m. Caverns threaded with emerald and void-opal.
5. **The Magma Heart** — 250 to 300 m. Obsidian and lava, and the chamber of the Heart at the bottom.

Depth is measured from the camp floor. The HUD keeps your depth, your health, the gems you have cut, and the block you are holding.

## How it is built

Everything is hand-written JavaScript on top of a vendored Three.js build: a block grid with a flood-filled light field, chunk meshes rebuilt on every edit, an AABB player body with step-up, a voxel raycaster for digging and building, and falling-block hazards. No textures, no models, no audio files — the surfaces are flat colours lightened and darkened by cave light, and the sounds are synthesised in the browser.

```
game/
  index.html        the page: canvas, title overlay, HUD
  vendor/           three.min.js
  src/config.js     blocks, strata, tuning constants
  src/noise.js      seeded value noise
  src/worldgen.js   terrain, camp, shaft, spiral stair, caves, lava, Heart chamber
  src/voxel.js      the block grid and light field
  src/light.js      light propagation for sky, torches, ores and lava
  src/mesher.js     chunk geometry with baked light and face shading
  src/chunks.js     chunk meshes, rebuild queue, visibility
  src/player.js     body, movement, collisions, damage
  src/editing.js    block picking, breaking, placing, collapse checks
  src/input.js      keyboard, pointer lock, mouse look, hotbar
  src/render.js     renderer, camera, sky, fog, the Heart
  src/hud.js        depth meter, health, gems, hotbar, messages
  src/audio.js      procedural sound effects
  src/game.js       game modes and the simulation step
  src/shots.js      staged scenes for screenshots
  src/main.js       boot and the frame loop
```

`?shot=start|camp|hollows|heart&seed=N` stages one of those scenes and sets `window.__shotReady`; `?seed=N` otherwise fixes the world.

## Credits

Built with [Freebuff](https://freebuff.com/) for [make.fun](https://make.fun/bounty/make-minecraft-01)'s “Make Minecraft (with a twist!)” bounty. Three.js is included under its MIT licence.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
