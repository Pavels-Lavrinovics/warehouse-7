# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Warehouse 7 is a bodycam-style browser FPS built on Three.js. It is plain ES modules with no build step. Models, textures and most sounds are generated in code; the only asset files are the recordings in `sounds/`. The hosted version is deployed by GitHub Pages from `main`, so every push to `main` goes live.

**Start with [docs/status.md](docs/status.md)**: the goal, what the author has decided, what is done and what is next.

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
npm run shots -- --view floor,hall               # pictures before and after, last commit against the working tree
SHOW=crates,barrels npm run bake                 # light for ?show=crates,barrels, under a minute; SHOW= is the empty building
npm run map                                      # plan of the warehouse from above, divided into blocks
npm run gpu                                      # what each part of a frame costs on the real graphics card
npm run gpu -- --ref HEAD                        # is the frame slower than in the last commit?
```

The game has no runtime npm dependencies, and there is no linter. Prettier does not touch the GLSL inside template strings. Formatting commits are listed in `.git-blame-ignore-revs`. Three.js comes from a CDN, with its version pinned in the import map in `index.html`.

### Tests

- `test/golden.mjs` replays fixed scenes with seeded randomness and compares pictures, state, `audio.play` calls and synthesised buffers with `test/golden`. It is exact: any difference is a failure, including an extra `Math.random()` call during play. It does not cover the Web Audio graph (volume, panning, reverb), pointer lock or the real-time loop.
- Run it with `--update` only when a change is meant to alter the game, and say so in the commit. Never update the reference to make a refactoring pass.
- Reference PNGs are git-ignored; only their hashes are committed. To get difference images on a fresh clone, or a valid reference on another machine, run `--update` on the commit before the change.
- `test/bot.mjs` plays whole fights. It fails on errors, `NaN`, enemies in walls and endless fights; the win rate is only printed. Reference for 300 fights: easy 76.7%, norm 44.3%, hard 20.0%.
- Places are named by blocks of 4 x 4 m, such as C4 (`blockAt` in `js/level.js`); the HUD of explore mode shows the block. `npm run map -- --mark 7.4,10.4` puts a marker on the plan.
- `test/shots.mjs`, `test/map.mjs` and `test/gpu.mjs` are tools, not tests: they never fail. `shots` and `gpu` take places from `test/views.mjs` and can compare with any commit (`--ref`). Run `gpu` with nothing else running, otherwise the numbers are useless. The parts it lists are the `name`s of the objects in the scene.
- A change of the picture is done when: Prettier is clean; `test:golden -- --update` was run and only hashes of pictures changed in `test/golden/*.json` (state, sounds and buffers did not); the bots have no crashes; `npm run gpu -- --ref HEAD` is within the budget in `docs/status.md`.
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

`js/main.js` builds a shared context object `G` (scene, camera, `audio`, `fx`, `player`, `gun`, `squad`, `post`, `inp`) and passes it to the subsystems, which call each other through it. It also owns the image size and the loop (`G.step`, `G.draw`). The `setup*` functions add the rest to `G`:

- `js/bullets.js`: `G.bullet` (hits, penetration, impacts for both player and enemies) and `G.sightDist`
- `js/input.js`: `G.inp`, pointer lock
- `js/states.js`: `G.begin`, `G.pause`, `G.restart`, `G.finish`, `G.onDeath`, `G.onClear`
- Explore mode (`G.explore`, set by `G.begin(true, true)`) has no enemies and no weapon in the hands (`Gun.away`); the HUD shows the position
- `js/ui.js`: DOM only (HUD, menus, result screen); `js/settings.js`: saved options

Game state is `menu | play | pause | end`, mirrored to `document.body.dataset.s` for CSS.

Update order in `G.step` matters: player (camera, eye) → gun (placed relative to the eye) → squad → fx → audio → post uniforms.

Balance and volume numbers (damage, speeds, recoil, enemy behaviour, difficulty, sound levels) live in `js/config.js`. Put new tunable numbers there; animation and pose details stay next to their code.

### Level and baked light

`js/level.js` is the single source of world geometry, and is imported by both the game and the Node baker, so it must not import Three.js or touch the DOM.

- `boxes` are axis-aligned and drive everything: rendering, collision, `ray()`, navigation and the lightmap. `thin`, `beams`, `cyls` and `panes` are visual only (barrels add an invisible box for collision).
- Box flags: `vis: false` is not drawn, `bake: false` gets no lightmap, `ghost: true` blocks movement but is ignored by `ray(..., skipGhost = true)`, `model: true` keeps collision, its place in the lightmap and its shadow, but something else draws it (the forklift) and bullets leave no marks on it. `skin` is the same for the columns, with marks.
- `ray()` returns a boolean and writes its result to the shared mutable `hit` object. Copy it before anything else can cast a ray.
- `rnd()` is a seeded sequence, so adding or removing a call changes all later random props.

The lightmap atlas layout (`faces`, `AW`, `AH`) is derived from `boxes` at load time, while `js/lightdata.js` holds texels for the layout at bake time. **Any change to `boxes`, the face layout or the probe grid `PV` requires `npm run bake`**, otherwise lighting is scrambled or the texture size does not match. `js/lightdata.js` is a generated 1.4 MB file of base64: do not read or edit it.

Every object has a `group` (`GROUPS` in `js/level.js`). `?show=crates,barrels` opens the game with the building and only these groups, `?show=` with the empty building; the light for each set is baked into `js/stage/` (git-ignored), with the names in the same order as in the address. Use `shown(group)` for anything drawn outside `boxes`.

Named facts about the level (`ROOM`, `WIN`, `GATE`, `DIVIDER`, `DOORWAY`, `OFFICE`, `SKYLIGHTS`, `PLAYER_START`, `ENEMY_SPAWNS`) are constants at the top of `js/level.js`. Navigation, the baker, sounds and the GLSL reflections in `env()` read them from there; do not repeat the numbers elsewhere. `env()` still assumes the shape of this building: two halls, one office in a corner, evenly spaced windows.

### Rendering

All scene materials are custom `ShaderMaterial`s; there are no Three.js lights. They share the uniforms object `U` and the GLSL chunk `COMMON` from `js/render/` (`uniforms.js`, `shaders.js`).

- Static boxes use the lightmap, with procedural surfaces chosen by material kind `K` in `surf()`. A new kind also needs handling in `js/bullets.js` (`HOLLOW`) and `FX.impact`.
- Values passed to `hash()` in `surf()` must be rounded first (see `crate()`): interpolated attributes differ slightly between pixels, and `hash()` turns that into black dots.
- Everything else uses `dynMat()`, lit by the volume probes. Its geometry must go through `paint()` (adds `aCol` and `aM`) and is combined with `merge()`.
- `graffiti.js` and `papers.js` (old notices and posters) draw texture atlases on a canvas and list the places on the walls (`decals.js`, which throws if one hangs off its wall); the quads reuse the wall shader with `GRAFFITI` defined, so paint gets the same light and wear. `drawings.js` holds the author's own drawings exported from Figma as SVG paths. Use every drawing once: repeats are noticed. `debris.js` scatters litter with its own random sequence; it has no collision and needs no bake.
- `barrels.js` builds the steel drums from `cyls`; their paint and rust are `barrel()` in `shaders.js`, compiled into the `dynMat` shader with `BARREL` defined. They are not in the baked light, so they bring their own shadow for the floor (`shadowMat`).
- `columns.js` draws the concrete columns (boxes with `skin`, the number of the column): chipped edges, broken places listed in `BROKEN`, reinforcement. They use the wall shader with `COLUMN` defined and the baked light of their boxes. `hollowAt()` keeps bullet marks out of the holes.
- `fittings.js` draws the door, the electrical cabinets and all pipes, with a material number for each part; `fitting()` in `shaders.js` (`FITTING` defined) shades them. The same file draws their soft shadows and rust stains on the walls. Pipes have no collision. The door stands in an opening (`DOORWAY` in `level.js`) that `world.js` cuts into the drawn wall only: collision and baked light still see a whole wall.
- `office.js` adds the broken edges of the holes in the office ceiling, reinforcement, lumps of concrete and wooden frames, all with the materials of `fittings.js`. The walls and the slab are boxes built from `OFFICE` in `level.js`; its ceiling must stay below `WIN.y0`. The outer walls are cut along that ceiling and the floor under its walls, otherwise light leaks in through the lightmap.
- `forklift.js` builds the forklift from parts with a material number each; `machine()` in `shaders.js` (`MACHINE` defined) shades them. `occlusion.js` gives it soft shadows on itself and on the floor: a small grid around the object, filled at start-up from the boxes in `SOLID`. Move its boxes in `level.js` and the model together.
- The only dynamic lights are one muzzle flash and the flashlight, passed as `U.uFlash*` and `U.uTorch*`.
- Framebuffer alpha is a motion blur mask (0 for the weapon, 1 for the world), so transparent materials use custom blending that preserves destination alpha.
- Very bright colours go through `pack()` from the `RANGE` chunk before `gl_FragColor`, otherwise antialiasing leaves stairs on window edges. `Post` restores the brightness with `unpack()` for bloom and motion blur, so a bright effect written without `pack()` glows too much.
- `COMMON` is also used in vertex shaders, so it must not contain derivatives (`dFdx`, `dFdy`). Fragment-only helpers go into a separate chunk such as `BUMP`.
- `Post` does bloom, auto exposure, tone mapping and gamma itself, in the `fin` shader.

#### Adding a drawing

1. In Figma: a frame of 512 x 256 or 1024 x 512, vector strokes, text outlined. Export it as SVG.
2. `node tools/svg2drawing.mjs name file.svg` prints an entry for `DRAWINGS` in `js/render/drawings.js`.
3. Add it to a group in `GROUPS` in `js/render/graffiti.js`, or make a new group: a place on a wall (`onWall` in `decals.js`) and a free rectangle of the 2048 x 2048 atlas. Find a place in explore mode, where the HUD shows x, z and yaw. The game does not start if the rectangle hangs off its wall.

#### Changing a surface

`surf(k, ...)` in `shaders.js` returns the colour, the roughness and the height `h` of a point. Large objects have their own functions: `crate()` for wooden crates, `ground()` for the floor.

- Use `wild()` instead of plain `tNoise` for anything that covers a large area, otherwise the texture repeats visibly.
- `h` must be continuous: the bump comes from its derivatives, and a jump becomes a bright or dark line.
- Fade fine detail out with distance (`px`, the size of a pixel on the surface), otherwise it flickers.
- Skip expensive parts where they are not visible, as `ground()` does with cracks.

### Sound

- `js/audio.js` synthesises every sound at start-up; recordings listed in `RECORDED` replace some of them once loaded, and if they fail to load the synthesised sound stays.
- Cut recordings with `tools/cut-sound.py` (macOS). Remove any echo in them: the game adds the reverb of the hall itself.
- `G.inPuddle(pos)` (`js/render/puddles.js`) tells whether a foot is in water. It asks the floor shader once at start-up, so it always matches the picture.

### Conventions

- 1 unit = 1 metre, y is up. Forward at yaw 0 is −Z, i.e. `(-sin yaw, 0, -cos yaw)`; Euler order is `YXZ`.
- `player.aimYaw` / `aimPitch` are where the weapon points; `camYaw` / `camPitch` trail behind. Gameplay direction comes from the aim, not the camera.
- Bullets start at the muzzle and converge on the point the sight covers (`G.sightDist`).
- `js/enemies/`: `squad.js` owns the list, meshes and hits; `brain.js` decides for one enemy; `nav.js` is the grid and A*; `pose.js`, `ragdoll.js` and `model.js` are the body. An enemy `e` is a plain object made in `Squad.make`, and the functions take it as an argument.
- Enemy bodies are 15 joints in `e.j` (indices in `J`): posed with IK while alive, simulated as a Verlet ragdoll after death. The same joints are used for hit tests and for the instanced meshes.
- Use `damp()` and `Spring` from `js/util.js` for frame-rate independent smoothing.
