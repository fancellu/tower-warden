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
npm run balance -- --seeds 12 --sectors 0,3 --profiles expert,casual --verbose
```

### Balance tooling

`src/sim/HeadlessGame.ts` is a render-free copy of `GameEngine.stepSimulation` and its player actions (place/upgrade/fuse/powers). **When you change the engine's sim step or wave/credit/unlock rules, mirror it there**, or bot results drift from the real game. `src/sim/bot/` holds the scripted player (`BalanceBot`, profiles `expert`/`nofuse`/`solid`/`casual`), the seeded runner (it swaps `Math.random` for a seeded PRNG) and the CLI. Bots play with no meta modules, so the real game (with passives/actives) is easier than the bots' numbers. Difficulty knobs: per-sector `enemyHpMult` in `data/sectors.ts`, plus the per-wave HP ramp in `WaveDirector.update`.

There is no linter. Tests live only in `src/sim/__tests__/` and cover only the headless simulation — they must not import Three.js, React, or anything touching the DOM. Tests use hard-coded tile coordinates from `SECTORS[0]`'s layout (e.g. path `(5,8)` next to ridge `(5,7)`, wall `(7,4)`), so editing sector 01's layout will likely break them. Construct `MetaSystem` with `createInitialMetaState()` in tests to bypass `localStorage`.

## Architecture

React 19 + Zustand UI layered over a Three.js canvas (pinned exactly to `0.187.0`; post-processing imported from `three/examples/jsm/...`), with a headless simulation core. All visuals and audio are generated in code — there are no asset files.

### Layers and data flow

- **`src/data/`** — static definitions. Sectors define a 24×24 ASCII `layout` (`P` path, `W` wall, `R` ridge, `S` spawn, `C` core, `.` build pad); every sector's 10 waves come from the shared `buildWaves(sectorIndex)` generator (bosses at waves 5 and 10), not hand-written lists.
- **`src/sim/`** — pure simulation classes, no rendering. `GridMap` holds `TileState[]`, the shared world state that every system mutates directly. `FluidFlowField` runs fluid diffusion/erosion and a Dijkstra flow field from the core. `EnemySystem`, `TowerSystem`, `WaveDirector`, `ResonanceSystem` (Light/Dark bar), `MetaSystem` (persistent progression) are classes; `CombatSystem` is the `applyDamageToEnemy` function plus `MetaCombatModifiers`. Systems emit side-effects through callbacks and "recent*" queues (`grid.recentBreaches`, `grid.recentErosions`, `towers.recentVisuals`, `enemies.recentBossEvents`) that the engine drains each frame for VFX/audio/alerts.
- **`src/engine/GameEngine.ts`** — the orchestrator; the only place wiring sim ↔ rendering ↔ audio ↔ UI. Owns one instance of each sim system and runs the `requestAnimationFrame` loop: raw dt is capped at 0.05s; `simDt` is 0 when paused or after victory/defeat and ×2 at 2X speed. `stepSimulation` order: waves → fluid/erosion → towers → enemies → resonance/audio mood. Then scene sync + render every frame (rendering continues while paused). `loadSector()` recreates all sim systems except `MetaSystem`.
- **`src/engine/SceneManager.ts`** — Three scene, `EffectComposer` + `UnrealBloomPass`, isometric camera rig, and per-entity mesh maps (`towerMeshes`, `enemyMeshes`) reconciled against sim state each frame (one mesh per tile/tower/enemy; no instancing). Tile meshes are only re-synced when `grid.dirtyVisuals` is set. **`InputController.ts`** maps mouse/keyboard/touch to callbacks supplied by GameEngine; keys `1`–`8` index into `TOWER_LIST` order (the `hotkey` field on tower defs is display-only).
- **`src/procedural/`** — `MeshFactory` (tower/enemy/core/portal/skyline groups), `ShaderLibrary` (GLSL `ShaderMaterial`s with `uTime` uniforms), `TextureFactory` (canvas textures), `AudioEngine` (Web Audio synth + `setInterval` sequencer; inert until `unlock()` is called from a user gesture). **SceneManager finds sub-objects by name** (`turretHead`, `hardlightShield`, `holoScaffold`, `airShadow`, `airTether`, `hpBg`, `hpFill`, `coreCrystal`, `coreRing`, `spawnRing`) — keep these when editing MeshFactory. Enemies are built per id by `ENEMY_BUILDERS` in MeshFactory: `children[0]` must be the `enemyBody` group (all visual parts; the whole thing fades when cloaked), whose `userData.mainMat` is the hull material that status effects tint (`baseEmissive`/`baseEmissiveIntensity` restore it). Idle animation is a closure in `group.userData.animate`, driven by `animateEnemyMesh` on the game clock (frozen when paused or the enemy is frozen).
- **`src/store/gameStore.ts`** — Zustand store as a one-way bridge. The engine builds a `HudSnapshot` in `syncHudImmediate()` (called after actions and auto-invoked every ~0.1s) and pushes it via `pushSnapshot`. Game state is **not** owned by Zustand; to surface new state, extend `HudSnapshot` and the snapshot builder in `GameEngine.syncHudImmediate`. The store only owns modal open flags.
- **`src/ui/`** — React overlay components receive the `GameEngine` instance as an `engine` prop (from `App.tsx`), read display state from the store, and call engine methods for actions. `MetaWorkshop` calls `engine.meta.*` directly and then `engine.syncHudImmediate()` to refresh. Styling is inline styles plus a few classes in `src/index.css` (`neon-panel`, `tower-card`).

### Where things are keyed (non-obvious coupling)

- Tower behaviour is branched on `def.id` inside `TowerSystem.fireTower`/`update` (warp, tesla, hardlight, resin, aegis special-cased; others fall through to AoE-if-`aoeRadius` or single-target beam), plus `GridMap.canPlaceTower` (hardlight goes on path/breached tiles) and `MeshFactory.buildTowerMesh`. A new tower needs entries in all of these.
- **Tower fusion:** two adjacent T3 base towers fuse (`TowerSystem.fuseTowers`, recipes in `FUSION_RECIPES`) into an evolved tower from `EVOLVED_TOWER_DEFS` (ids typed `EvolvedTowerId`; use `getTowerDef` for any id). `TOWER_DEFS`/`TOWER_LIST` stay base-only, since they drive the build dock, hotkeys and unlocks. Evolved behaviour is switched on `def.id` in `TowerSystem.fireTower` (plus `updateMobius`/`updateChrono`, the shared `hazards` and `infected` state). Their meshes come from `buildEvolvedTowerMesh` (idle animation in `userData.animate`), and their new `TowerAttackVisual` kinds are drawn by `PowerEffects.towerVisual`; anything it returns false for falls through to `SceneManager.spawnAttackVisuals`. Each evolved stat line is repeated across the tier tuple and sits at tier 2, so it can't upgrade.
- **Passive** meta modules take effect in `MetaSystem.computeModifiers()`, switched on **module id**. **Active** modules take effect in `GameEngine.triggerActiveSlot()`, switched on **`effectKey`**. Evolved modules come from `recipe` pairs in `data/metaModules.ts` (`findMergeResult`).
- Boss abilities are switched on `def.bossAbility` in `EnemySystem.triggerBossAbility`; Tidal Overlord's erosion multiplier is applied in `GameEngine.stepSimulation`.
- Power/active-module VFX live in `engine/PowerEffects.ts` and are dispatched from `GameEngine.playResonancePowerFx` / `triggerActiveSlot`; targeted powers report their strike point via `PowerResult.target` from `ResonanceSystem.activatePower`. A new power needs a visual there too, or it fires invisibly.
- Resonance powers: the `R` key fires only the default per zone (`blackout_surge` in dark, `solar_flare` otherwise); `corrupted_overclock` and `hardlight_restoration` are reachable only via HUD buttons.
- Tower unlocks: `unlockWave` milestones are applied in `GameEngine.startNextWave`; early unlocks cost `unlockShardCost` via `MetaSystem.purchaseTowerUnlock`. Unlocked towers are persisted in meta state.

### Core mechanic

Ground enemies deposit `fluidDepth` on their tile; `FluidFlowField.stepFluidAndErosion` diffuses it, damages adjacent Hardlight barriers, and erodes adjacent walls/ridges (`GridMap.applyErosion`, also called directly by `EnemySystem`). At `integrity` 0 a tile becomes `breached` (passable) and `grid.dirtyFlow` triggers a flow-field recompute; ridges with `fluidDepth > 1.2` are also traversable as spill-over. Tower effects (freeze → `frozenTimer`, resin → `resinCoat`, fire evaporation, barriers) all act on the same `TileState`, so changes to tile fields usually need coordinated edits across `GridMap`, `FluidFlowField`, `EnemySystem`, `TowerSystem`, `CombatSystem`, and `SceneManager.syncTiles` (set `dirtyVisuals`).

### Persistence

Only `MetaSystem` (`localStorage` key `tower-warden-meta-v1`: shards, slots, equipped/owned modules, cleared sectors, unlocked towers) and the "seen guide" flag (`tower-warden-seen-guide-v1` in `gameStore.ts`) persist. Both guard against `localStorage` being unavailable.
