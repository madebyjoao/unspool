# Unspool — project brief

3D yarn-unravelling sort puzzle (inspired by the "Bobbin Sort 3D" ads; everything original), Three.js, played on the user's iPhone in portrait and landscape. Same working rules as Realm Bastion: short phone-friendly answers, OK before big features/balance changes, sim results for Easy/Normal/Hard after balance changes, test headlessly at phone sizes, no emojis, saves must survive updates. The user is colour-blind (red/green): every yarn colour has a symbol (spools always; stitches when "Symbols on the yarn" is on, the default).

## Builds
- **Home-screen app:** https://madebyjoao.github.io/unspool-play/ (public repo `madebyjoao/unspool-play`, Pages main/root). After committing source: `sh tools/pages_push.sh` (builds and pushes).
- **Artifact "Unspool"** (slug `a86cf152-d669-45e9-af34-935741d2cd3e`): `publish_files` `dist/index.html`, `app.js`, `manifest.json`, `icon-180.png`, `icon-512.png`, `assets/fonts/*.woff2` (no sw.js: artifacts can't run service workers).
- **Source:** private repo `madebyjoao/unspool`. Bump `VERSION` in `src/main.js` each release.
- **Updates on the phone:** the app compares its `app.js?v=<hash>` with a no-store fetch of `index.html?check=` on launch, on return and every 5 min; reloads at once on the home screen, mid-level shows "Update ready" and reloads when you go home. `dist/sw.js` precaches everything (cache `unspool-<hash>`): offline play works on Pages.

## v0.4.0 (12 Dec 2026) — crochet fabric instead of cubes (user: "this cube formation looks so cheap")
- `src/fabric.js`: the shape is one smooth skin over the living stitches (surface nets on the padded voxel grid + 2 relax passes at 0.42, so edges and corners round off like an amigurumi toy). Each quad of the skin is one stitch (one voxel face) and keeps its colour; it is filled with a 6x6 patch raised into a knit V (`lobeH`, height 0.13) following the interpolated surface normals, shading normals from the patch slope (borders keep the smooth normal so patches join). One mesh per colour (symbol map + fibre normal map + sheen), buffers grow by doubling; rebuilt in the frame whenever `aliveN` changes.
- Pulled stitches come off as small yarn loops (torus, yarn material) that slip towards the strand; instanced knit cubes are gone.
- A waiting spool's strand stays tied into the fabric: it slides to the nearest living stitch of its colour.

## v0.3.0 (12 Dec 2026) — real unravelling (user: cords should follow from where they leave; stitches should come undone like fabric, not cubes removed)
- The shape scene now renders full screen (`cam.setViewOffset(S.w, S.h, -S.x, -S.y, W, H)` keeps the shape in its rect), so the yarn is a true 3D tube in that scene (`makeYarn`/`setYarn`: Catmull-Rom through 8 points, 72 rings, ply texture, sheen). It starts at the exact stitch being pulled, hooks out in a small loop, crinkles, then hangs down to the spool (end point = spool's screen point unprojected at the shape's depth; the overlay spool covers it). It is hidden by the shape when the stitch is on the far side.
- The start of each strand slides from stitch to stitch over one tick (`heads[slot]`, eased; `V.speed` follows x2), so a row looks like it is being unzipped.
- A pulled stitch lifts out along its outward direction (sideways from the axis and down), flattens and is gone in 0.14 s; its neighbours are tugged towards it. Overlay fluff puffs removed.
- `tests/closeup.mjs` (LEVEL=n): close-up frames of strands leaving the shape.

## v0.2.0 (12 Dec 2026) — graphics overhaul (user: "looks like a game from 1990")
- Stitches: soft pillow geometry per cell (`knitGeometry(6, 0.1)`, 432 tris) + strong V-lobe normal map with twisted fibres (`fibreNormal`) + groove-darkening colour map with the colour symbol (`symbolMaps`); MeshPhysicalMaterial with sheen (yarn look), RoomEnvironment light, warm key + lilac rim; inner stitches stay hidden until uncovered, then swell in; contact shadow + gentle bob.
- Spools: lathe flanges with clearcoat, wound yarn with thread-groove normal map, wobble when flying, spin while pulling.
- Yarn strands: shaded ribbon with a moving twisted ply. Effects: fluff puffs travel up the strand, sparkle burst + ring when a spool fills.
- Look: violet-blue gradient with a faint knit pattern and a glow behind the shape, glassy HUD pills, recessed slot cups, tray with lanes, white pop-up cards, stars on the win card (3 = no boosts).

## Rules (`src/sim.js`, pure) — v0.5.0 (13 Dec 2026, user asked: outside-in, surprise colours inside, same colours take turns; chose strict layers)
- Shape = coloured voxels ("stitches") in **layers like an onion** (layer = BFS distance from the air, computed once). Only the outermost layer still left (`minL`) can be pulled; the whole layer must go before the next one opens. Lists per (layer, colour) make `pick`/`reach` cheap. Inner colours are a surprise until the layer above is gone.
- Spools sit in columns; tap the front one → it flies into a free slot (`IN_T` 7 ticks). Each tick (20/s, x2 button) a spool pulls one stitch of its colour from that layer (nearest to its last stitch). At 0 it leaves (`OUT_T` 8).
- **Same colour takes turns:** only the earliest-tapped spool of a colour pulls (`slot.ord`); others are `queued` (label shows a "next" badge, one-time toast).
- Stuck = nothing moved and nothing can be tapped. Win = shape gone and slots empty.
- **Linked** spools (dotted line, back to back in a column) go up together and need 2 free slots. **Hidden** spools show "?" until they reach the front.
- Difficulty = slots: Easy 6, Normal 5, Hard 4. Coins per win `(20 + 4n) × 0.75/1/1.5` + 10 with no boosts.
- Boosts: **+1 Slot** (max 2 per level; 120 coins when out), **Send back** (spool goes to the back of its column, keeps what it pulled; 80 coins). Start with 2 of each. Stuck panel offers both + Restart; on **Easy the Send back from the stuck panel is free**.

## Levels (`src/levels.js`, `src/shapes.js`, baked into `src/levels.gen.js`)
12 shapes, each with colours inside (dice: red, white, yellow heart; planet: lava, red, yellow core; strawberry: pink, white, green; donut: custard; cupcake: jam; penguin: blue, purple; cube: black, purple, teal, yellow...). After 12 the shapes come back remixed.
- Generation: `unravel()` plays the real rules with K slots (2 for levels 1-4, 3 after), never two spools of one colour at once; dealt into columns keeping that order; `playsInOrder` checks it with K+1 slots.
- **Tricks** (`blockers` per level: 0,1,2,2,3,3,2,4,3,5,6,6): a late spool (often an inner colour) is moved 1-3 places towards the front of its row, so you must park it not knowing when its colour comes. Kept only if `digPlays` clears it with Hard's 4 slots (3 seeds) and the careful bot (`src/bot.js`) wins on Normal (2 seeds).
- `node tools/build_levels.mjs` bakes levels 1-36 into `src/levels.gen.js` (run it after changing shapes/levels!). Past 36 the phone generates without the bot check.

## Balance v0.5.0 (`GEN=1 npm run sim`; RUNS=16; careful SKILL 0.9 / casual 0.7; no boosts) — wins of 16, Easy / Normal / Hard
| Level | careful | casual |
|---|---|---|
| 1 Dice | 16/16/16 | 16/16/16 |
| 2 Watermelon | 16/16/16 | 16/16/16 |
| 3 Checker | 16/16/16 | 16/15/15 |
| 4 Duck | 16/16/14 | 14/13/8 |
| 5 Donut | 16/16/16 | 16/16/16 |
| 6 Toadstool | 16/14/10 | 15/9/2 |
| 7 Cactus | 16/16/14 | 16/14/7 |
| 8 Strawberry | 16/15/7 | 14/11/8 |
| 9 Planet | 16/15/11 | 12/9/4 |
| 10 Cupcake | 16/16/16 | 15/16/15 |
| 11 Penguin | 16/16/13 | 16/15/13 |
| 12 Puzzle Cube | 14/14/11 | 16/12/6 |
Bots: `src/bot.js` careful player (also avoids a second spool of a colour already pulling); `BOT=expert` rollouts in `tools/sim.mjs`. Env: RUNS, SKILL, THINK, LEVELS, K, GEN.

## Code
`src/sim.js` rules · `src/bot.js` careful bot · `src/fabric.js` crochet skin · `src/shapes.js` voxel shapes + `YARN` colours/symbols · `src/levels.js` level list, generator, `DIFFS` · `src/render.js` Three.js (shape: one InstancedMesh per colour, knit texture + normal map from `src/knit.js`; overlay ortho scene in CSS px for spools and yarn ribbons; HTML labels) · `src/main.js` loop, input, panels, saves (`unspool.meta.v1`), update check · `src/audio.js` synth. CSS in `index.html` (Lilita One + Nunito bundled). Build `npm install && npm run build`; icons `node tools/make_icon.mjs`.
Tests (serve dist with `sh tools/serve.sh`, port 8131): `tests/shots.mjs` (P/L phone sizes with safe areas → /home/claude/shots; LEVEL=n), `tests/play.mjs` (plays levels through real taps, win → save, stuck → free Send back on Easy), `tests/offline.mjs` (offline boot + update reload). `window.__us` = { meta, g, lv, V, start(n), home() }.

## Ideas / next
Level select, daily puzzle, stars for no-boost wins, more shapes, hint button, undo.
