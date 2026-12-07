# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite dev server on :5173 (host: true). Append ?mute=1 to the URL to start muted
npm run typecheck    # tsc --noEmit (strict; noUnusedLocals/noUnusedParameters are errors — prefix unused params with _)
npm test             # vitest run (node environment, globals enabled)
npm run build        # typecheck + vite build -> dist/

npx vitest run src/sim/__tests__/fluidErosion.test.ts   # single test file
npx vitest run -t "Warp Gate"                            # single test by name

npm run balance                                          # bots play every sector headless (vite-node), report win%/HP left
npm run balance -- --sweep                               # + each sector's breaking point (enemy-HP multiplier bots survive)
npm run balance -- --fusion --sector 1                   # each fusion recipe vs its two unfused T3 towers
npm run balance -- --erosion --sectors 2 --verbose      # shortcut scan + outcomes with erosion x0/x1/x3 (breaches, shortcut breach wave, route length)
npm run balance -- --erosion --nobrace --hardness 0.2   # same, with bots that never defend shortcut ridges / a trial shortcut toughness
npm run balance -- --seeds 12 --sectors 0,3 --profiles expert,casual --verbose
```

### Balance tooling

`src/sim/HeadlessGame.ts` is a render-free copy of `GameEngine.stepSimulation` and its player actions (place/upgrade/fuse/powers). **When you change the engine's sim step or wave/credit/unlock rules, mirror it there**, or bot results drift from the real game. `src/sim/bot/` holds the scripted player (`BalanceBot`, profiles `expert`/`nofuse`/`solid`/`casual`), the seeded runner (it swaps `Math.random` for a seeded PRNG) and the CLI. Bots play with no meta modules, so the real game (with passives/actives) is easier than the bots' numbers. Difficulty knobs: per-sector `enemyHpMult` in `data/sectors.ts`, plus the per-wave HP ramp in `WaveDirector.update`.

There is no linter. Tests live only in `src/sim/__tests__/` and cover only the headless simulation — they must not import Three.js, React, or anything touching the DOM. Tests use hard-coded tile coordinates from `SECTORS[0]`'s layout (e.g. path `(5,8)` next to ridge `(5,7)`, wall `(7,4)`), so editing sector 01's layout will likely break them. Construct `MetaSystem` with `createInitialMetaState()` in tests to bypass `localStorage`.

## Art direction

**Vaporwave × Blade Runner.** It combines late-20th-century nostalgic kitsch with rain-slicked, neon-drenched cyberpunk dystopia. Blade Runner brings the grit, mood and industrial weight; vaporwave pushes that retro-futurism into something glossy, dreamlike and hyper-saturated. Every visual change should serve this direction, whether it adds or removes something. Readability of the board (lanes, pads, ridges, enemies, tower ranges) still beats atmosphere: effects sit around and over the board, never in place of it.

- **Megastructures & brutalism.** Towering brutalist blocks, Tyrell-style ziggurats and dense verticality, paired with perspective grids, wireframe horizons and classical marble busts. *In game:* the board is an arcology rooftop above a canyon of concrete megablocks with setbacks; two stepped ziggurats; a neon perspective grid as the city floor; a hologram classical bust over a plaza.
- **Neon & atmospheric light.** Harsh backlighting, moody fog, rain-soaked reflections and volumetric beams cutting through smog, all shifted toward pastel magenta, electric cyan, violet and warm amber. *In game:* exponential fog (light on the board, heavy on the city), drifting smog layers, sweeping searchlight cones, rain streaks and splashes, a neon-strip environment map so glossy wet lanes mirror colour, and a sliced sun glowing through the haze.
- **Retro-tech & advertising.** Giant holographic billboards, CRT monitors, low-res 3D renders, vintage Japanese signage and corporate logos, mixed with 1980s/90s consumer nostalgia. *In game:* animated rooftop holo-ads with scanlines and tearing, vertical kanji shop signs, flying traffic with light trails. Brands are invented (no real or film trademarks).
- **Grime vs. gloss.** Wet asphalt, condensation, brushed metal and weathered concrete against chrome reflections, glass and smooth plastic gradients. *In game:* rain-stained concrete facades with lit windows, weathered deck-plate pads, glossier wet lanes and chrome or neon tower trims.
- **Analog & digital artifacts.** VHS tracking lines, scanlines, chromatic aberration, film grain, light leaks, and halation around bright highlights. *In game:* `RetroFilmShader`, toggled with the FX button, kept subtle enough that HUD-adjacent edges stay readable.
- **Colour & contrast.** High-contrast split lighting (cool blues and cyans against warm oranges and magentas), lifted shadows, and heavy bloom or glow. *In game:* the film pass split-tones shadows cool and highlights warm and lifts the blacks; UnrealBloom picks out emissives.

## Architecture

React 19 + Zustand UI layered over a Three.js canvas (pinned exactly to `0.187.0`; post-processing imported from `three/examples/jsm/...`), with a headless simulation core. All visuals and audio are generated in code — there are no asset files.

### Layers and data flow

- **`src/data/`** — static definitions. Sectors define a 24×24 ASCII `layout` (`P` path, `W` wall, `R` ridge, `S` spawn, `C` core, `.` build pad); every sector's 10 waves come from the shared `buildWaves(sectorIndex)` generator (bosses at waves 5 and 10), not hand-written lists.
- **`src/sim/`** — pure simulation classes, no rendering. `GridMap` holds `TileState[]`, the shared world state that every system mutates directly. `FluidFlowField` runs fluid diffusion/erosion and a Dijkstra flow field from the core. `EnemySystem`, `TowerSystem`, `WaveDirector`, `ResonanceSystem` (Light/Dark bar), `MetaSystem` (persistent progression) are classes; `CombatSystem` is the `applyDamageToEnemy` function plus `MetaCombatModifiers`. Systems emit side-effects through callbacks and "recent*" queues (`grid.recentBreaches`, `grid.recentErosions`, `towers.recentVisuals`, `enemies.recentBossEvents`) that the engine drains each frame for VFX/audio/alerts.
- **`src/engine/GameEngine.ts`** — the orchestrator; the only place wiring sim ↔ rendering ↔ audio ↔ UI. Owns one instance of each sim system and runs the `requestAnimationFrame` loop: raw dt is capped at 0.05s; `simDt` is 0 when paused or after victory/defeat and ×2 at 2X speed. `stepSimulation` order: waves → fluid/erosion → towers → enemies → resonance/audio mood. Then scene sync + render every frame (rendering continues while paused). `loadSector()` recreates all sim systems except `MetaSystem`.
- **`src/engine/SceneManager.ts`** — Three scene, `EffectComposer` + `UnrealBloomPass`, isometric camera rig, and per-entity mesh maps (`towerMeshes`, `enemyMeshes`) reconciled against sim state each frame (one mesh per tile/tower/enemy; no instancing). Tile meshes are only re-synced when `grid.dirtyVisuals` is set. **`InputController.ts`** maps mouse/keyboard/touch to callbacks supplied by GameEngine; keys `1`–`8` index into `TOWER_LIST` order (the `hotkey` field on tower defs is display-only).
- **`src/procedural/`** — `MeshFactory` (tower/enemy/core/portal groups), `CityscapeFactory` (the megacity backdrop), `ShaderLibrary` (GLSL `ShaderMaterial`s with `uTime` uniforms, plus the post-pass shaders), `TextureFactory` (canvas textures, including facades, sign atlas and animated holo-ads), `AudioEngine` (Web Audio synth + `setInterval` sequencer; inert until `unlock()` is called from a user gesture). **SceneManager finds sub-objects by name** (`turretHead`, `hardlightShield`, `holoScaffold`, `airShadow`, `airTether`, `hpBg`, `hpFill`, `coreCrystal`, `coreRing`, `spawnRing`) — keep these when editing MeshFactory. Enemies are built per id by `ENEMY_BUILDERS` in MeshFactory: `children[0]` must be the `enemyBody` group (all visual parts; the whole thing fades when cloaked), whose `userData.mainMat` is the hull material that status effects tint (`baseEmissive`/`baseEmissiveIntensity` restore it). Idle animation is a closure in `group.userData.animate`, driven by `animateEnemyMesh` on the game clock (frozen when paused or the enemy is frozen).
- **`src/store/gameStore.ts`** — Zustand store as a one-way bridge. The engine builds a `HudSnapshot` in `syncHudImmediate()` (called after actions and auto-invoked every ~0.1s) and pushes it via `pushSnapshot`. Game state is **not** owned by Zustand; to surface new state, extend `HudSnapshot` and the snapshot builder in `GameEngine.syncHudImmediate`. The store only owns modal open flags.
- **`src/ui/`** — React overlay components receive the `GameEngine` instance as an `engine` prop (from `App.tsx`), read display state from the store, and call engine methods for actions. `MetaWorkshop` calls `engine.meta.*` directly and then `engine.syncHudImmediate()` to refresh. Styling is inline styles plus a few classes in `src/index.css` (`neon-panel`, `tower-card`).

- **Backdrop & post (`CityscapeFactory`, `ShaderLibrary`).** The camera's pitch is fixed at ~35°, so the view spans ~22–48° *down* and never shows sky; whatever frames the board has to be *below* it. The board is the roof of an arcology (facade box under the slab) above a megacity canyon built by `buildCityscape()`. That backdrop is seeded, so it looks the same on every load. Building tops rise with distance from the board, so near blocks never occlude it. Static geometry is merged per material, with instanced flying cars, plus animated `HoloAdTexture` canvases, searchlights, smog planes, a hologram bust and the `createHorizonGridMaterial` floor. Composer chain: `RenderPass → HazeSunShader → UnrealBloom → OutputPass → RetroFilmShader`. The vaporwave sun is **screen-space**, blended into each pixel by its fog amount read from a depth texture on the composer targets; a sun mesh in the world would be off-frame or buried in the city. The film pass runs after OutputPass, on display-referred colour, and is toggled by the HUD **FX** button (`tower-warden-fx-v1`, `?fx=0|1`). Its `uGlitch` is driven by camera-shake trauma and bloom kicks. In dev, `window.__engine` exposes the engine, so a script can move `sceneMgr.camera` freely to inspect the backdrop.

### Where things are keyed (non-obvious coupling)

- Tower behaviour is branched on `def.id` inside `TowerSystem.fireTower`/`update` (warp, tesla, hardlight, resin, aegis special-cased; others fall through to AoE-if-`aoeRadius` or single-target beam), plus `GridMap.canPlaceTower` (hardlight goes on path/breached tiles) and `MeshFactory.buildTowerMesh`. A new tower needs entries in all of these.
- **Tower fusion:** two adjacent T3 base towers fuse (`TowerSystem.fuseTowers`, recipes in `FUSION_RECIPES`) into an evolved tower from `EVOLVED_TOWER_DEFS` (ids typed `EvolvedTowerId`; use `getTowerDef` for any id). `TOWER_DEFS`/`TOWER_LIST` stay base-only, since they drive the build dock, hotkeys and unlocks. Evolved behaviour is switched on `def.id` in `TowerSystem.fireTower` (plus `updateMobius`/`updateChrono`, the shared `hazards` and `infected` state). Their meshes come from `buildEvolvedTowerMesh` (idle animation in `userData.animate`), and their new `TowerAttackVisual` kinds are drawn by `PowerEffects.towerVisual`; anything it returns false for falls through to `SceneManager.spawnAttackVisuals`. Each evolved stat line is repeated across the tier tuple and sits at tier 2, so it can't upgrade.
- **Passive** meta modules take effect in `MetaSystem.computeModifiers()`, switched on **module id**. **Active** modules take effect in `GameEngine.triggerActiveSlot()`, switched on **`effectKey`**. Evolved modules come from `recipe` pairs in `data/metaModules.ts` (`findMergeResult`).
- Boss abilities are switched on `def.bossAbility` in `EnemySystem.triggerBossAbility`; Tidal Overlord's erosion multiplier is applied in `GameEngine.stepSimulation`.
- Power/active-module VFX live in `engine/PowerEffects.ts` and are dispatched from `GameEngine.playResonancePowerFx` / `triggerActiveSlot`; targeted powers report their strike point via `PowerResult.target` from `ResonanceSystem.activatePower`. A new power needs a visual there too, or it fires invisibly.
- Resonance powers: the `R` key fires only the default per zone (`blackout_surge` in dark, `solar_flare` otherwise); `corrupted_overclock` and `hardlight_restoration` are reachable only via HUD buttons.
- Tower unlocks: `unlockWave` milestones are applied in `GameEngine.startNextWave`; early unlocks cost `unlockShardCost` via `MetaSystem.purchaseTowerUnlock`. Unlocked towers are persisted in meta state.

### Core mechanic

Ground enemies deposit `fluidDepth` on their tile; `FluidFlowField.stepFluidAndErosion` diffuses it, damages adjacent Hardlight barriers, and erodes adjacent walls/ridges (`GridMap.applyErosion`, also called directly by `EnemySystem`). At `integrity` 0 a tile becomes `breached` (passable) and `grid.dirtyFlow` triggers a flow-field recompute; ridges with `fluidDepth > 1.2` are also traversable as spill-over. Route cost includes pooled fluid, and routes are replanned every `ROUTE_REPLAN_INTERVAL` (1.5s), so a flooded lane steadily diverts traffic; where two routes tie, `sampleFlow(..., enemyId)` splits enemies between them.

**Shortcut ridges are what make erosion matter.** Most breaches are dead-end notches. At load, `FluidFlowField.markShortcuts` sets `TileState.shortcutGain` on each wall/ridge whose breach shortens some spawn's route. Those tiles erode at `SHORTCUT_HARDNESS` (0.15×), are drawn amber, raise a "RIDGE FAILING" alert at 40% and a "SHORTCUT BREACHED" alert when they go, and bots with `braceShortcutsAt` build a tower on them (occupied tiles can't erode). When editing layouts, design shortcuts deliberately: a single `R` where a lane runs straight into it (pile-up corner), backed by a hidden `P` channel to a later point of the route that touches no other path tile. Check them with `npm run balance -- --erosion`; undefended (`--nobrace`) they should fail around waves 4–7. Avoid making two routes exactly equal unless you want the swarm split across both. Tower effects (freeze → `frozenTimer`, resin → `resinCoat`, fire evaporation, barriers) all act on the same `TileState`, so changes to tile fields usually need coordinated edits across `GridMap`, `FluidFlowField`, `EnemySystem`, `TowerSystem`, `CombatSystem`, and `SceneManager.syncTiles` (set `dirtyVisuals`).

### Persistence

Only `MetaSystem` (`localStorage` key `tower-warden-meta-v1`: shards, slots, equipped/owned modules, cleared sectors, unlocked towers) the "seen guide" flag (`tower-warden-seen-guide-v1` in `gameStore.ts`) and the FX toggle (`tower-warden-fx-v1` in `GameEngine.ts`) persist. All guard against `localStorage` being unavailable.
