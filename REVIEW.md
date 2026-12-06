# Code Review — Tower Warden

Reviewed every tracked file at commit `5849281`. These findings come from reading the code. Nothing was run or tested to reproduce them. They are ordered by severity. Nothing has been fixed yet.

## High

### 1. Split children are added to the enemy list twice

[src/sim/EnemySystem.ts:271-292](src/sim/EnemySystem.ts#L271-L292)

The cleanup loop runs `for (const e of this.enemies)`. When a dead `splitInto` enemy is found, it calls `this.spawn(...)`, which pushes the child onto `this.enemies`, the same array being iterated. It also pushes the child onto `alive`. `for...of` also visits elements appended during the loop, so the loop later reaches the child, sees it is alive, and pushes it onto `alive` a second time.

**Effect:** every Binary Splitter child shows up twice in `enemies`. It gets updated twice per frame (double speed, double fluid deposit, double erosion) and is hit twice by every AoE. The core is hit only once, because the second copy is skipped after `reachedCore` is set.

**Fix:** collect the children in a separate array and append them after the loop. Alternatively, iterate over a snapshot (`[...this.enemies]`) and don't push the children onto `alive` directly.

### 2. Enemies killed by damage over time are rewarded and split twice

[src/sim/EnemySystem.ts:126-140](src/sim/EnemySystem.ts#L126-L140) and [src/sim/EnemySystem.ts:273-286](src/sim/EnemySystem.ts#L273-L286)

When burn or poison kills an enemy in the main loop, the code sets `dead = true`, queues splits and calls `onKill(e)`. The cleanup loop then sees the same `dead` enemy, spawns its splits again and calls `onKill(e)` again.

**Effect:** a damage-over-time kill gives double credits and double resonance (`GameEngine` `onKill` → `credits += rewardCredits`, `resonance.onEnemyKilled()`). A Splitter killed this way produces 4 droplets instead of 2, and because of bug 1 some of them are duplicated.

**Fix:** leave the reward and split handling only in the cleanup loop. In the DoT branch, just mark the enemy dead and `continue`.

## Medium

### 3. GPU memory leak: Three.js objects are removed but never disposed

[src/engine/SceneManager.ts](src/engine/SceneManager.ts)

Each of these calls `worldRoot.remove(...)` without disposing the geometry or material:

- Temporary effects. Every attack creates a new `CylinderGeometry`/`SphereGeometry`/`RingGeometry` and a `MeshBasicMaterial` ([573-631](src/engine/SceneManager.ts#L573-L631)). Every erosion spark creates an `OctahedronGeometry` and a material ([633-663](src/engine/SceneManager.ts#L633-L663)). They are removed at [716-717](src/engine/SceneManager.ts#L716-L717).
- Tower meshes when they are upgraded or sold, and enemy meshes when the enemy dies or leaves ([459-461](src/engine/SceneManager.ts#L459-L461), [500-505](src/engine/SceneManager.ts#L500-L505), [562-567](src/engine/SceneManager.ts#L562-L567)). `buildTowerMesh` and `buildEnemyMesh` create new geometries and materials for every instance, including a `ShaderMaterial` for each Hardlight shield.
- Wall damage bars ([446-448](src/engine/SceneManager.ts#L446-L448)).
- In `loadSector`: the materials of each tile, the grid, path, cracked and roughness textures, and the sky `scene.background` texture are all recreated without disposing the old ones ([264-312](src/engine/SceneManager.ts#L264-L312)).

**Effect:** GPU memory grows with the number of attacks and enemies, so it likely gets worse on long sessions and higher sectors.

**Fix:** add a `disposeObject(obj)` helper that traverses the object and disposes each geometry and material. Better still, share geometries and materials for temporary effects and only vary color and opacity. Each enemy mesh needs its own material, because its opacity and emissive color are changed per enemy.

## Low

### 4. Gameplay hotkeys still work while a modal is open

[src/engine/InputController.ts:48-88](src/engine/InputController.ts#L48-L88)

Keys are ignored only when the focus is in an `<input>` or `<textarea>`. With the Meta Workshop or Sector Select open, `S` still sells the selected tower, `U` upgrades it and `Space` toggles pause.

### 5. The inventory "Equip" button always replaces slot 1

[src/ui/MetaWorkshop.tsx:334](src/ui/MetaWorkshop.tsx#L334)

`equipFromInventory(idx, 0)` always targets slot index 0. It moves whatever was in slot 1 back to the inventory, even when other slots are empty. It should use the first empty slot of the matching kind and fall back to slot 0.

### 6. Module and power descriptions don't match their effects

- **Solar Lance:** [metaModules.ts:99](src/data/metaModules.ts#L99) says "Fire+Elec AoE to densest cluster". [GameEngine.ts:369-378](src/engine/GameEngine.ts#L369-L378) deals fire damage only, aimed at `enemies[0]`.
- **Solar Flare:** the comment at [ResonanceSystem.ts:114](src/sim/ResonanceSystem.ts#L114) says "highest-density cluster", but the code also targets `enemies[0]`.
- **Geo-Architect:** [metaModules.ts:146](src/data/metaModules.ts#L146) says "reinforces walls", but no resin coat is applied.
- **Synth Bastion:** [metaModules.ts:169](src/data/metaModules.ts#L169) says "walls resist 80% erosion". It actually adds 0.3 to `resinResistanceBonus`, and total resistance is capped at 0.88 in `GridMap.applyErosion`.
- **Hardlight Aegis:** [metaModules.ts:55](src/data/metaModules.ts#L55) advertises "passive shield regen", but every Hardlight shield already regenerates without the module.

### 7. Hard-coded sector count

[src/ui/PauseOverlay.tsx:64](src/ui/PauseOverlay.tsx#L64) uses `sectorIndex < 4`. It should be `sectorIndex < SECTORS.length - 1`.

### 8. The HUD and build dock re-render 10 times a second

[src/ui/HUD.tsx:11](src/ui/HUD.tsx#L11) and [src/ui/BuildDock.tsx:15](src/ui/BuildDock.tsx#L15) subscribe to the whole store with `useGameStore()`. `syncHudImmediate` pushes a new snapshot every 0.1s, including `structuredClone(meta)` ([GameEngine.ts:677](src/engine/GameEngine.ts#L677)), so both components re-render every time, even when nothing changed. Using per-field selectors, or `useShallow`, would fix this.

### 9. Kills from shatter and Thermobaric damage aren't recorded on the spot

[src/sim/CombatSystem.ts:120-129](src/sim/CombatSystem.ts#L120-L129)

The Thermobaric burst lowers `other.hp` but never sets `dead`. The kill is only picked up on the next `EnemySystem.update`, and the tower that caused it never gets credit in `kills`. The death-shatter path ([141-154](src/sim/CombatSystem.ts#L141-L154)) does set `dead`, but it doesn't credit the tower either.

## Cleanup

- **No-op ternary** at [src/sim/TowerSystem.ts:150](src/sim/TowerSystem.ts#L150): both branches return `tile.baseKind`.
- **Unused code:**
  - `ResonanceSystem.getCritBonus()`
  - `TextureFactory.createHexShieldTexture()`
  - the `onBarrierHit` parameter of `FluidFlowField.stepFluidAndErosion`
  - the `onShatter` callbacks, which the engine never passes, so shatters have no visual effect
  - `TowerDef.placeOnPath`, since placement is hard-coded in `GridMap.canPlaceTower`
  - `SectorPalette.wallColor` and `ridgeColor`
- **`hotkey` field on tower definitions** is only displayed. The actual key binding comes from the order of `TOWER_LIST`, so the two can drift apart if the list is reordered.
