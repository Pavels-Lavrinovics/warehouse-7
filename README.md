# Warehouse 7

A tactical first-person shooter in the browser with a body-camera look. Clear an abandoned warehouse of seven armed men with an M4.

**Play:** https://pavels-lavrinovics.github.io/warehouse-7/

![Firing the M4](docs/shot1.jpg)
![An enemy taking aim](docs/shot2.jpg)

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

A mouse is recommended.

## How it works

There are no model, texture or sound files. Everything is generated in code.

- **Light:** diffuse light with several bounces is baked offline by `bake.mjs` into a lightmap and a grid of volume probes, stored in `js/lightdata.js`.
- **Image:** lens distortion, auto exposure, bloom, motion blur, sharpening, grain and signal glitches run as post-processing.
- **Weapon:** 800 rounds per minute, a moving bolt, ejected casings, separate reloads for an empty and a partly full magazine, and a sight whose reticle shows where the bullet goes.
- **Bullets:** they pass through thin boards, cardboard and partitions.
- **Enemies:** A* navigation, sight and hearing, cover selection, suppression, and a ragdoll fall.
- **Sound:** synthesised with Web Audio at start-up.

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
| `js/main.js` | Game loop, input, bullets, menus |
| `js/level.js` | Warehouse geometry, ray casting |
| `js/render.js` | Materials and post-processing |
| `js/gun.js` | M4 model and mechanics |
| `js/enemies.js` | Navigation, AI, bodies |
| `js/player.js` | Movement and camera |
| `js/fx.js` | Particles, casings, bullet marks |
| `js/audio.js` | Sound synthesis |
