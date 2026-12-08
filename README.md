# TOWER WARDEN // Synthwave Erosion TD

An isometric 3D Vaporwave × Blade Runner tower defense game built with **TypeScript**, **React 19**, **Zustand**, and **Three.js `r187` (`0.187.0`)** — featuring **100% code-generated textures, shaders, 3D geometry, sound effects, and adaptive synthwave music**.

**[▶ Play it live: tower-warden.vercel.app](https://tower-warden.vercel.app/)**

---

## Screenshots

![Field Manual — the first screen on a fresh load](docs/field-manual.png)
*The Field Manual greets new players on first load.*

![Sector select](docs/sector-select.png)
*Five sectors, each with its own layout, clear bonus and difficulty.*

![Meta-Deck Workshop](docs/meta-workshop.png)
*The Meta-Deck Workshop: unlock tower blueprints, spend Neon Shards on passive and active modules, and merge pairs into Evolved Modules.*

![Neon Promenade — sector 01](docs/neon-promenade.png)
*Sector 01, Neon Promenade: an arcology rooftop above the megacity, with Cryo and Napalm towers covering the lane.*

![Sunset Spire — sector 03](docs/sunset-spire.png)
*Sector 03, Sunset Spire: mid-wave, with enemies pooling against the defences.*

![Eclipse Citadel — sector 05](docs/eclipse-citadel.png)
*Sector 05, Eclipse Citadel: a full 12-tower build under the haze sun. The amber blocks are shortcut ridges, which breach if the swarm erodes them.*

---

## Key Features

- **Vaporwave × Blade Runner Visuals**: Narrow-FOV isometric camera (`26°`) over a floating neon-grid sector slab, wet-asphalt specular reflections, sliced sunset horizon, diagonal neon rain, brutalist skyline silhouettes, holographic build scaffolds, and `UnrealBloomPass` post-processing.
- **Digital-Fluid Terrain & Erosion**:
  - Ground enemies behave like digital fluid: they deposit `fluidDepth`, pool against bottlenecks and Hardlight barriers, spill over flooded low ridges, and **erode adjacent walls/ridges** until they breach into glowing new channels and trigger live Dijkstra flow-field rerouting.
- **8 Towers & 5 Damage Types**:
  - `[1]` **Cryo Spire** (*Cold*): Chills targets, freezes pooled fluid solid (halting erosion), and triggers AoE shatter bursts on death.
  - `[2]` **Synth-Resin Vat** (*Slow*): Clumps enemies for AoE setups and coats neighboring walls/ridges to cut erosion by 65%.
  - `[3]` **Napalm Prism** (*Fire*): AoE burn DoT, melts armor, and evaporates pooled fluid.
  - `[4]` **Tesla Coil** (*Electricity*): Chain lightning that hits Ground & Air and gains **+2 extra bounces** across deep pooled fluid.
  - `[5]` **Malware Injector** (*Poison*): Stacking corrosive DoT that shreds armor and spreads virally on death.
  - `[6]` **Hardlight Pylon** (*Grid Control*): Deploys transparent animated hex shields directly on lanes/breaches to block fluid flow and absorb pressure.
  - `[7]` **Warp Gate** (*Grid Control*): Teleports enemies (up to a mass limit) backward along the flow field into kill-boxes.
  - `[8]` **Aegis Beacon** (*Support / AA*): Reveals cloaked enemies, boosts nearby tower range, mitigates EMP disables, and fires anti-air pulses.
- **Target Prioritization**: Per-tower targeting (`Closest to Core`, `Highest HP`, `Lowest HP`, `Densest Cluster`, `Cloaked / Air`), editable even while paused.
- **Ground, Air & Boss Enemies**:
  - 5 Ground fluid-coupled units (*Data-Droplet*, *Viscous Sludge*, *Surge Skimmer*, *Armored Monolith*, *Binary Splitter*), 3 Air units (*Neon Drone*, *Holo-Manta*, *Shielded Zephyr*), and 4 Bosses:
    - **ShadeBorn**: Phases invisible (countered by Aegis Beacon or AoE).
    - **EMP Sovereign**: Pulses to temporarily deactivate nearby towers.
    - **Tidal Overlord**: Speed aura and accelerated terrain erosion.
    - **Prism Leviathan**: Flying boss that summons Drone escorts and cycles elemental resistances.
- **Light / Dark Resonance Bar**:
  - **Dark Zone (`< 30%`)**: Unlocks emergency clearance powers (*Blackout Surge* fluid vaporizer, *Corrupted Overclock* +80% fire rate).
  - **Light Zone (`> 70%`)**: Unlocks offense & restoration powers (*Solar Flare* orbital beam, *Hardlight Restoration* terrain/shield repair) plus passive bonuses.
- **Meta-Progression, Sell-to-Pivot & Slot Merging**:
  - Start with **1 Active Slot** and **1 Passive Slot**, unlocking up to **4 each** using **Neon Shards**.
  - **Sell any chip** for an 85% Shard refund to free slots and pivot builds.
  - **Merge compatible pairs** into 6 **Evolved Modules** (such as *Superconductor Grid*, *Geo-Architect*, *Eclipse Annihilator*, *Synth Bastion*, *Hyper Reactor*, and *Thermobaric Virus*), or split them back anytime.
- **100% Procedural Audio**: Web Audio API 108 BPM synthwave/Blade Runner adaptive soundtrack and synthesized elemental SFX.

---

## Controls

Supports **Mouse + Keyboard** and **Tablet Touch** (no gamepad/controller required).

| Input | Action |
| :--- | :--- |
| `Space` | Pause / Unpause (tactical planning, inspection & camera remain active) |
| `1` – `8` | Select tower to build (`Esc` or Right-Click cancels) |
| Left-Click / Tap | Place selected tower or inspect existing tower |
| Right-Drag / Two-Finger Drag | Pan isometric camera |
| Scroll Wheel / Two-Finger Pinch | Zoom camera |
| `Q` / `E` | Rotate camera 90° |
| `F` | Toggle `1X` / `2X` simulation speed |
| `U` / `S` / `T` | Upgrade / Sell / Cycle target priority on selected tower |
| `Z` / `X` / `C` / `V` | Trigger equipped Active Meta Slots 1–4 |
| `R` | Trigger Light/Dark Resonance Power |

---

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

- `npm run dev` — Start Vite development server
- `npm run typecheck` — Run TypeScript type-checking (`tsc --noEmit`)
- `npm test` — Run Vitest simulation & progression tests
- `npm run build` — Typecheck and build production bundle to `dist/`

---

## Project Structure

```text
src/
├── data/          # Tower, enemy, sector (5 playable sectors), and meta-evolution definitions
├── sim/           # GridMap, FluidFlowField, CombatSystem, TowerSystem, EnemySystem, ResonanceSystem, MetaSystem, WaveDirector
├── procedural/    # Code-only textures, GLSL shaders, 3D meshes, and Web Audio synthesizer
├── engine/        # Three.js r187 SceneManager, InputController, and GameEngine loop
├── store/         # Zustand HUD & modal state bridge
└── ui/            # HUD, BuildDock, InspectorPanel, MetaWorkshop, SectorSelect, PauseOverlay
```
