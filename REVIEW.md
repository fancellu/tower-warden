# Code Review — Tower Warden

Reviewed every tracked file at commit `5849281`. The findings came from reading the code. Line references point to that commit.

## Status

All findings have been fixed. Each item's resolution was checked against the diff of the fix commit and the current code.

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | Split children added to the enemy list twice | High | Fixed in `c75404e` |
| 2 | DoT kills rewarded and split twice | High | Fixed in `c75404e` |
| 3 | GPU memory leak (no `dispose`) | Medium | Fixed in `c75404e` |
| 4 | Hotkeys work while a modal is open | Low | Fixed in `c75404e` |
| 5 | Inventory "Equip" always replaces slot 1 | Low | Fixed in `c75404e` |
| 6 | Module and power descriptions don't match their effects | Low | Fixed in `c75404e` |
| 7 | Hard-coded sector count | Low | Fixed in `c75404e` |
| 8 | HUD and build dock re-render 10×/s | Low | Fixed in `c75404e` |
| 9 | Shatter and Thermobaric kills not recorded | Low | Fixed in `c75404e` |
| — | Cleanup items | — | Fixed in `c75404e` |
| 10 | Wave soft-lock (found after the review) | High | Fixed in `eb83b3d` |

## High

### 1. Split children are added to the enemy list twice — FIXED

**Problem:** the cleanup loop in `EnemySystem.update` spawned children into `this.enemies` while iterating over it, so each child was pushed onto `alive` twice. Duplicated children moved, deposited fluid and took AoE damage twice per frame.

**Fix (`c75404e`):** dead enemies are resolved in one pass, then `this.enemies` is replaced, and only then are splits and summons spawned. Each child is added exactly once.

### 2. Enemies killed by damage over time are rewarded and split twice — FIXED

**Problem:** the DoT branch called `onKill` and queued splits, and then the cleanup loop did both again for the same enemy. That gave double credits and resonance, and 4 droplets instead of 2.

**Fix (`c75404e`):** the DoT branch now only marks the enemy `dead`. Rewards and splits happen only in the single death pass.

## Medium

### 3. GPU memory leak: Three.js objects removed but never disposed — FIXED

**Problem:** temporary effects, tower and enemy meshes, wall damage bars, and per-sector tile materials and textures were removed from the scene without disposing them.

**Fix (`c75404e`):**

- Added a `SceneManager.disposeObject()` helper. It skips shared geometries and the shared fluid material.
- Effects (ring, beam, flash, spark) and damage bars now use shared geometries, sized with `scale`.
- Removing a tower, enemy, effect or damage bar now disposes it.
- `loadSector` disposes the previous tile materials, textures (grid, path, cracked, roughness, sky), spawn lights and any active effects.
- `dispose()` releases everything.

## Low

### 4. Gameplay hotkeys still work while a modal is open — FIXED

**Fix (`c75404e`):** `InputController` takes an `isModalOpen` callback and ignores keys while the Meta, Sector or Guide modal is open.

### 5. The inventory "Equip" button always replaces slot 1 — FIXED

**Fix (`c75404e`):** `MetaWorkshop` equips into the first empty slot of the module's kind. It falls back to slot 1 only if every slot is full.

### 6. Module and power descriptions don't match their effects — FIXED

**Fix (`c75404e`):**

- **Solar Lance:** now deals 210 fire + 210 electricity damage at the densest cluster, found with `findDensestEnemyCluster`, and shows a ring effect.
- **Solar Flare:** now targets the densest cluster.
- **Geo-Architect:** now applies a full resin coat to every wall and ridge.
- **Synth Bastion:** the description now matches the effect: "+30% wall erosion resistance, 4× regen".
- **Hardlight Aegis:** now has a real effect. Base shield regen is 2%/s, Aegis raises it to 6%/s (3×) and Synth Bastion to 8%/s (4×).

> Balance note: base Hardlight regen dropped from 4%/s to 2%/s as part of this change.

### 7. Hard-coded sector count — FIXED

**Fix (`c75404e`):** `PauseOverlay` now uses `SECTORS.length - 1`.

### 8. The HUD and build dock re-render 10 times a second — FIXED

**Fix (`c75404e`):** `HUD` and `BuildDock` select fields with `useShallow`, and `BuildDock` rounds cooldowns to whole seconds. `GameEngine` keeps a `MetaSystem.version` counter and only clones `meta` into the snapshot when it has changed.

### 9. Kills from shatter and Thermobaric damage aren't recorded on the spot — FIXED

**Fix (`c75404e`):** both the Thermobaric burst and the death shatter now mark kills as `dead` straight away. `applyDamageToEnemy` takes an `onBonusKill` callback, which `TowerSystem` uses to credit `kills` to the tower that caused them. Shatters now also show a ring effect, because the engine passes `onShatter` to `towers.update`.

## Cleanup — FIXED (`c75404e`)

- **No-op ternary** in `TowerSystem.sellTower` replaced with `tile.kind = tile.baseKind`.
- **Removed:**
  - `ResonanceSystem.getCritBonus()`
  - `TextureFactory.createHexShieldTexture()`
  - the `onBarrierHit` parameter of `stepFluidAndErosion`
  - `SectorPalette.wallColor` and `ridgeColor`
- **`onShatter` is now wired up** for the shatter effect (see 9).
- **`TowerDef.placeOnPath`** is now used by `GridMap.canPlaceTower`.
- **The `hotkey` field** now sets the key binding (`InputController` matches on `t.hotkey`), so it can no longer drift from what's displayed.

## Found after the review

### 10. A wave can soft-lock with enemies that never die or reach the core — FIXED

**Symptom:** a wave shows as "LIVE" but no enemies are visible and the wave never ends. Seen in sector 02, wave 4.

**Causes:**

- **A Hardlight Pylon across the only lane left no route.** The flow field treated an active barrier as impassable. With the only lane blocked, the spawn's distance was 1,000,000 and enemies sat inside the spawn portal forever without attacking the barrier.
- **Ground enemies on a non-passable tile could never leave it.** This happened when a breach was repaired into a wall under an enemy, or a pylon was placed on one. Movement only stepped onto passable tiles, so the enemy was pulled back to the center of its own tile and stayed hidden inside the block.
- **Split children could spawn just off the lane** because of their random offset.

**Fix (`eb83b3d`):**

- **`FluidFlowField`:** routes through active barriers at a cost of `BARRIER_STEP_COST = 30`. Swarms still take a reasonable detour, and when there isn't one they push into the barrier and attack it.
- **`EnemySystem`:** an enemy on a non-passable tile may always move toward its flow target, and an enemy standing on a barrier tile walks out of it instead of freezing.
- **`EnemySystem.splitPosition`:** keeps a child on its parent's spot if the random offset would leave the lane.
- **`stuckEnemies.test.ts`:** three regression tests. They fail on the old code and pass now.

> Balance note: a pylon used to force a detour of any length. Now, if the detour is more than about 30 tiles longer, enemies break the barrier instead.
