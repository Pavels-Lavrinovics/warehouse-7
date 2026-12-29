# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Warehouse 7 is a bodycam-style browser FPS built on Three.js. It is plain ES modules with no build step and no asset files: models, textures and sounds are all generated in code. The hosted version is deployed by GitHub Pages from `main`, so every push to `main` goes live.

**Refactoring must not change gameplay, picture or sound.** Prove it with `npm run test:golden`.

## Commands

```sh
npm start               # python3 http.server on :8080 (ES modules need HTTP, not file://)
npm run bake            # regenerate js/lightdata.js; takes several minutes, run from the repo root
node --check js/main.js # syntax check a single file

npm install && npx playwright install chromium   # once, only for the tests and Prettier
npm run format                                   # Prettier; run before committing
npm run test:golden                              # nothing changed? about 10 s
npm run test:golden -- --scene gun               # a single scene
npm run test:bot -- --fights 50                  # crashes and win rate; 300 fights by default
npm run test:bot -- --difficulty hard            # run the three difficulties in parallel to save time
```

The game has no runtime npm dependencies, and there is no linter. Prettier does not touch the GLSL inside template strings. Formatting commits are listed in `.git-blame-ignore-revs`. Three.js comes from a CDN, with its version pinned in the import map in `index.html`.

### Tests

- `test/golden.mjs` replays fixed scenes with seeded randomness and compares pictures, state, `audio.play` calls and synthesised buffers with `test/golden`. It is exact: any difference is a failure, including an extra `Math.random()` call during play. It does not cover the Web Audio graph (volume, panning, reverb), pointer lock or the real-time loop.
- Run it with `--update` only when a change is meant to alter the game, and say so in the commit. Never update the reference to make a refactoring pass.
- Reference PNGs are git-ignored; only their hashes are committed. To get difference images on a fresh clone, or a valid reference on another machine, run `--update` on the commit before the change.
- `test/bot.mjs` plays whole fights. It fails on errors, `NaN`, enemies in walls and endless fights; the win rate is only printed. Reference for 300 fights: easy 76.7%, norm 44.3%, hard 20.0%.
- Both tests reach into `window.G` and its subsystems, so renaming those fields means updating the tests.

### Driving the game from a browser console

`http://localhost:8080/?test` disables the `requestAnimationFrame` loop, pointer lock and pause-on-blur, so frames can be stepped deterministically in time (randomness is not seeded). `window.G` is exposed in every mode:

```js
await G.begin(true);              // restart and enter the 'play' state
G.god = true;                     // no player damage
G.inp.fwd = true;                 // same flags the keyboard sets; use inp.adsTest to aim
for (let i = 0; i < 60; i++) G.step(1 / 60);
G.draw(1 / 60);
```

## Architecture

`js/main.js` builds a shared context object `G` (scene, camera, `audio`, `fx`, `player`, `gun`, `squad`, `post`, `inp`) and passes it to the subsystems, which call each other through it. Cross-system logic lives there too: `G.bullet` (hits, penetration, impacts for both player and enemies), `G.noise` (enemy hearing), `G.onDeath` / `G.onClear`. Game state is `menu | play | pause | end`, mirrored to `document.body.dataset.s` for CSS.

Update order in `G.step` matters: player (camera, eye) → gun (placed relative to the eye) → squad → fx → audio → post uniforms.

### Level and baked light

`js/level.js` is the single source of world geometry, and is imported by both the game and the Node baker, so it must not import Three.js or touch the DOM.

- `boxes` are axis-aligned and drive everything: rendering, collision, `ray()`, navigation and the lightmap. `thin`, `beams`, `cyls` and `panes` are visual only (barrels add an invisible box for collision).
- Box flags: `vis: false` is not drawn, `bake: false` gets no lightmap, `ghost: true` blocks movement but is ignored by `ray(..., skipGhost = true)`.
- `ray()` returns a boolean and writes its result to the shared mutable `hit` object. Copy it before anything else can cast a ray.
- `rnd()` is a seeded sequence, so adding or removing a call changes all later random props.

The lightmap atlas layout (`faces`, `AW`, `AH`) is derived from `boxes` at load time, while `js/lightdata.js` holds texels for the layout at bake time. **Any change to `boxes`, the face layout or the probe grid `PV` requires `npm run bake`**, otherwise lighting is scrambled or the texture size does not match. `js/lightdata.js` is a generated 1.4 MB file of base64: do not read or edit it.

Several places hardcode facts about the level and need manual updates when it changes:

- `js/enemies.js`: nav grid extents, the flood-fill start cell (the player spawn) and `SPAWN`
- `js/player.js`: spawn position in `reset()`
- `js/render.js`: the GLSL `env()` reflection approximation (hall divider, windows, gate, office)
- `bake.mjs`: sky radiance and room bounds
- `js/audio.js`: water drip positions under the skylights

### Rendering

All scene materials are custom `ShaderMaterial`s; there are no Three.js lights. They share the uniforms object `U` and the GLSL chunk `COMMON` from `js/render.js`.

- Static boxes use the lightmap, with procedural surfaces chosen by material kind `K` in `surf()`. A new kind also needs handling in `G.bullet` (`HOLLOW`) and `FX.impact`.
- Everything else uses `dynMat()`, lit by the volume probes. Its geometry must go through `paint()` (adds `aCol` and `aM`) and is combined with `merge()`.
- The only dynamic lights are one muzzle flash and the flashlight, passed as `U.uFlash*` and `U.uTorch*`.
- Framebuffer alpha is a motion blur mask (0 for the weapon, 1 for the world), so transparent materials use custom blending that preserves destination alpha.
- Vertex shaders that reuse `COMMON` strip `bump()` with a regex, because it uses derivatives. The regex expects it to span at least three lines and end with the first later line that closes with `}`; otherwise the particle, decal and dust shaders break.
- `Post` does bloom, auto exposure, tone mapping and gamma itself, in the `fin` shader.

### Conventions

- 1 unit = 1 metre, y is up. Forward at yaw 0 is −Z, i.e. `(-sin yaw, 0, -cos yaw)`; Euler order is `YXZ`.
- `player.aimYaw` / `aimPitch` are where the weapon points; `camYaw` / `camPitch` trail behind. Gameplay direction comes from the aim, not the camera.
- Bullets start at the muzzle and converge on the point the sight covers (`G.sightDist`).
- Enemy bodies are 15 joints in `e.j` (indices in `J`): posed with IK while alive, simulated as a Verlet ragdoll after death. The same joints are used for hit tests and for the instanced meshes.
- Use `damp()` and `Spring` from `js/util.js` for frame-rate independent smoothing.
