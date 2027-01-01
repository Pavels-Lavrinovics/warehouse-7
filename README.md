# Warehouse 7

A tactical first-person shooter in the browser with a body-camera look. Clear an abandoned warehouse of seven armed men with an M4.

**Play:** https://pavels-lavrinovics.github.io/warehouse-7/

![Firing the M4 in the west hall](docs/shot1.jpg)
![An enemy taking aim by the forklift](docs/shot2.jpg)

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move, Shift to sprint, C to crouch, Space to jump |
| Left click | Fire, V switches semi and auto |
| Right click or F | Aim |
| Q and E | Lean |
| R | Reload |
| T | Flashlight |
| Esc | Pause |

**Explore the map** in the menu starts the same warehouse without enemies.

A mouse is recommended.

## How it works

There are no model or texture files. Everything you see is generated in code, including the wear on the walls and the old notices. The graffiti are the author's own vector drawings.

- **Light:** diffuse light with several bounces is baked offline by `bake.mjs` into a lightmap and a grid of volume probes, stored in `js/lightdata.js`.
- **Image:** lens distortion, colour fringes, auto exposure, bloom, motion blur, sharpening, grain and signal glitches run as post-processing.
- **Weapon:** 800 rounds per minute, a moving bolt, ejected casings, separate reloads for an empty and a partly full magazine, and a sight whose reticle shows where the bullet goes.
- **Bullets:** they pass through thin boards, cardboard and partitions.
- **Enemies:** A* navigation, sight and hearing, cover selection, suppression, and a ragdoll fall.
- **Sound:** recorded footsteps, shots, reloads, casings and bullet hits; the rest is synthesised with Web Audio at start-up.

## Run locally

There is no build step. Serve the folder over HTTP:

```sh
npm start
```

Then open http://localhost:8080. The page loads Three.js from a CDN.

If you change the level in `js/level.js`, bake the light again with `npm run bake`. It takes several minutes.

## Files

| File | Contents |
| --- | --- |
| `js/main.js` | Start-up, image size, game loop |
| `js/config.js` | Balance and volume settings |
| `js/level.js` | Warehouse geometry, spawn points, ray casting |
| `js/render/` | Baked light, shaders, materials, world, post-processing |
| `js/gun/` | M4 model and mechanics |
| `js/enemies/` | Navigation, AI, bodies, ragdoll |
| `js/bullets.js` | Bullet flight, hits, penetration |
| `js/player.js` | Movement and camera |
| `js/fx.js` | Particles, casings, bullet marks |
| `js/audio.js` | Sound synthesis and playback of the recordings |
| `sounds/` | Recordings, see Credits |
| `js/input.js`, `js/states.js`, `js/ui.js`, `js/settings.js` | Controls, game states, menus and HUD, saved settings |
| `test/` | Golden test, bot, and tools for screenshots and frame times, see `CLAUDE.md` |
| `tools/` | Converts drawings from Figma, cuts recordings |
| `docs/status.md` | Goal, decisions, what is done and what is next |

## Credits

Some of the sound effects are from [Soundstripe](https://www.soundstripe.com), cut and edited for the game. They are not covered by any licence of this repository: please do not reuse the files in `sounds/`, get them from Soundstripe instead.
