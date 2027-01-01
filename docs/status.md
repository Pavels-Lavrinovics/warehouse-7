# Status and decisions

Read this first when continuing the work. `CLAUDE.md` explains how the code works; this file says what the game should become, what is decided and what is next. Update it at the end of every stage.

## Goal

A picture as close as possible to the game *Bodycam*: realistic, grey and cold, dirty, never cartoonish. It has to run in a browser at 60 frames per second on a laptop such as a MacBook with an M2.

## How the work goes

- One small stage at a time. After each one the author walks around in the game (`Explore the map` in the menu) and judges it before the next stage starts.
- Show pictures before and after (`npm run shots`). A test cannot tell whether something looks good.
- Work happens on a branch. Every push to `main` goes live, so it needs the author's explicit approval.

## Decided by the author

- **No visible repetition.** Even spacing and repeating patterns are noticed at once: streaks, spots, tags and litter have to look random. Every drawing and notice is used in one place.
- **Graffiti: only the author's own**, drawn in Figma. No generated tags, nothing in English. Tags sit in groups and partly cover each other. The pentagram on the office floor was removed. Paint is faded and worn, never bright.
- **Languages.** Marks and papers of the warehouse itself are in Latvian; private notices and posters are in Russian; the interface is in English.
- **Crates** have whole boards only, with thin soft gaps. No broken boards, no thick black lines.
- **Cardboard** tears only where tape was: on the seam of the lid or under the end of the tape, and only on some of the boxes.
- **Concrete is made in code.** A photo texture was tried on the floor and looked worse, like a carpet of even grain.
- **Water on the floor** gathers where rain gets in: under the skylights, by the gate and under windows with broken glass, plus a few leaks in the roof (`rained()` in `shaders.js`). The more glass is missing, the bigger the puddle, and no two are alike. Below two windows of the east hall the wind made one large flood (`STORM`). Elsewhere the floor is dry; wet concrete is clearly darker than dry concrete.
- **Forklift tyre marks** are removed for now, because they ran into columns and barriers. They will be drawn again later.
- **Wall paint** is slightly matte, not mirror-like.
- **The wind** keeps its sound, but 40% quieter than it was at first (`VOLUME.wind`).
- The dust floating in the air is liked; keep it.

## Done

1. Picture: haze removed, halo around windows, less grain, colour fringes and soft focus towards the edges, dark lens corners, colder and greyer colours, deeper shadows.
2. Surfaces: irregular water streaks, no repeating noise, no torn reflections, close-up detail on walls and shelves.
3. Graffiti, old notices, litter on the floor, explore mode.
4. Texture rework: wooden crates, concrete floor, cardboard boxes. The words sprayed on the crates are gone, only the arrows up stay; seven crates have shipping labels (`LABELS` in `papers.js`). Barrels: a rounder shape with dents, a lid with bungs, chipped paint, rust, a shadow on the floor (`barrels.js`). The forklift is a real model instead of 18 boxes (`forklift.js`).
5. Recorded sounds: footsteps on concrete and in puddles, the M4, its reload, bolt (the trigger recording slowed down to 0.65), fire selector and empty trigger, the rifles of the enemies, casings, bullets hitting and passing by. Still synthesised: hits on wood.

## Next

0. Review of realism, asked for by the author: start with the empty building (`?show=`), add one group of objects at a time, rework whatever does not look real. Reworked in the empty building so far: the roller door (rust only), steel angles with warning stripes around the gate, the roof (no reflections, wet patches above the puddles from leaks), the columns (cracks, broken edges, reinforcement). Then the group `panels,pipes`: pipes and cabinets are accepted (the open one is stripped empty); the door was made again: set into the wall, dented, peeling paint, broken plaster around it. The office: its ceiling is below the windows now and has two broken holes that let light in; the same plaster and brick as in the halls with its own paint, wooden frames in the openings, no rain under its ceiling. Seen but not done: straight edges in the reflections of puddles.
1. Weapon and hands: a realistic model, made in code or a ready one (glTF, `.glb`, with a licence for a public game). The red dot sight: clear glass with a bright red mark. Recoil that is seen: stronger, in all directions, different with every shot. Sometimes sparks fly out with the muzzle flash. Candidate found by the author: "M4 (Free)" by Skabl on Sketchfab, CC BY 4.0 (the author and the licence must be named in the game and in the repository). 5107 triangles in 14 parts, magazine, trigger, charging handle and carry handle are separate; nearly all of its 3.8 MB are PNG textures, about 0.3-0.5 MB as WebP. To do: take off the carry handle, put the red dot sight on the rail, hands. Tried: one texture of 119 KB (normals in red and green, the metalness map in blue), with colour and wear made in the shader, looks close to the original. Hands: "Makarov PM FPS animations" by Cransh on Sketchfab, CC BY 4.0: gloves and jacket sleeves, 4760 triangles, a skeleton with all fingers; the pistol is a separate mesh and is left out. In the `.glb` the arms do not match the rest pose of the skeleton and come out twisted, so they have to be bound again, or taken from the original file of the author. Its animations are for a pistol: pose the hands on the rifle and animate them in code. "Low Poly M4" does not fit: too simple, and its licence does not allow the file in a public repository.
2. Forklift tyre marks on the floor, on a path that avoids columns and barriers.
3. More drawings by the author: graffiti and possibly posters (see "Adding a drawing" in `CLAUDE.md`).
4. Recordings for the sounds that are still synthesised. The present recordings are cut from Soundstripe preview files; the author asked their support, who allowed them in a free browser game if Soundstripe is credited (README, Credits). Keep the credit.
5. Bullet holes in the roof: a shot at the ceiling leaves a hole that daylight comes through, with the same glare and halo as the windows, in proportion to the size of the hole.
6. Bullet impacts, more realistic. Concrete: chips of stone fly off in a random pattern, random in number and size. Metal objects: bright sparks that fall to the floor, cool down and fade.
7. Camera like in *Bodycam*. The picture does not shake with the steps (stabilised), the dark frame around it does; the frame also jolts from shots and from quick turns. The camera must allow sharp movements, now it is too smooth.
8. Puddles reflect only the room and its windows (`env()` is a formula, not a picture). Objects, columns and walls with their colours are missing. Decide on a method and measure its cost.
9. New features, first a hostage.

Ideas that were offered but not decided: a suppressor for the M4 (the author found its sound: `m4-fire-single-bass-echo`, bass +2 dB below 220 Hz, 0.26 s long); an "Ultra" quality with 1440 lines.

Edges of objects: real rounded or chipped edges made of polygons, not a trick of the light. Done for each group when its turn comes (crates, pallets, barriers, racks). The step at the foot of the columns: its upper outer edge is too sharp, it should be cut at an angle (a chamfer), not rounded. Concrete and wood get chips, an even rounding looks like plastic.

## Performance budget

Keep a frame under 10 ms at 1080 lines on an M2, out of 16.7 ms for 60 frames per second. Check every new texture or effect with `npm run gpu`.

Measured on 2026-12-30, MacBook with an M2, 1920 x 1080, quality "high":

| Part of the frame | ms |
| --- | --- |
| Whole frame | 5.8 |
| Scene, almost all of it the surfaces of walls, floor and crates | 1.6 |
| Antialiasing (4 samples) | 1.4 |
| Lens, colours, motion blur, grain (one final pass) | 1.2 |
| Bloom | 0.1-0.2 |
| The rest, not measured separately (clearing and copying between passes) | about 1.4 |

Graffiti, papers, litter, dust, weapon and enemies are each below 0.2 ms. The game logic takes 0.1-0.4 ms of the processor, up to 2.3 ms in the worst step. The numbers grow when other programs use the graphics card, so compare two versions in one run instead of comparing with this table.

The number of pixels matters most, then the noise lookups in `surf()`. More objects are cheap: the scene has 130 thousand triangles in 49 draw calls. The download is 0.8 MB compressed, of which `lightdata.js` is 0.7 MB.
