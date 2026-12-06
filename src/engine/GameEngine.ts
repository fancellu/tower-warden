import { META_MODULES } from '../data/metaModules';
import { SECTORS, type SectorDef } from '../data/sectors';
import {
  TARGET_PRIORITY_ORDER,
  TOWER_DEFS,
  TOWER_LIST,
  type TowerId,
} from '../data/towers';
import { AudioEngine } from '../procedural/AudioEngine';
import { applyDamageToEnemy, findDensestEnemyCluster } from '../sim/CombatSystem';
import { EnemySystem } from '../sim/EnemySystem';
import { FluidFlowField } from '../sim/FluidFlowField';
import { GridMap } from '../sim/GridMap';
import { MetaSystem } from '../sim/MetaSystem';
import { ResonanceSystem, type ResonancePowerId } from '../sim/ResonanceSystem';
import { TowerSystem } from '../sim/TowerSystem';
import { WaveDirector } from '../sim/WaveDirector';
import {
  useGameStore,
  type SelectedEnemySnapshot,
  type SelectedTileSnapshot,
  type SelectedTowerSnapshot,
} from '../store/gameStore';
import { InputController } from './InputController';
import { SceneManager } from './SceneManager';

export class GameEngine {
  public readonly sceneMgr: SceneManager;
  public readonly audio = new AudioEngine();
  public readonly meta = new MetaSystem();

  private readonly input: InputController;
  private sector: SectorDef = SECTORS[0];
  private grid!: GridMap;
  private flow!: FluidFlowField;
  private enemies!: EnemySystem;
  private towers!: TowerSystem;
  private resonance!: ResonanceSystem;
  private waves!: WaveDirector;

  private credits = 300;
  private hp = 25;
  private maxHp = 25;
  private paused = false;
  private gameSpeed: 1 | 2 = 1;
  private selectedBuildTower: TowerId | null = null;
  private selectedTowerId: string | null = null;
  private selectedEnemyId: number | null = null;
  private selectedTilePos: { x: number; z: number } | null = null;
  private activeCooldowns = [0, 0, 0, 0];
  private activeOverclockTimer = 0;
  private alertText: string | null = null;
  private alertTimer = 0;
  private coachTip: string | null = null;
  private outcome: 'playing' | 'victory' | 'defeat' = 'playing';

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  /** Game-clock time (stops when paused, runs 2x at 2X speed): drives enemy idle animation. */
  private simElapsedTime = 0;
  private uiSyncAccum = 0;
  private lastSyncedMetaVersion = -1;

  constructor(container: HTMLElement) {
    this.sceneMgr = new SceneManager(container);
    this.input = new InputController(this.sceneMgr, {
      onTogglePause: () => this.togglePause(),
      onToggleSpeed: () => this.toggleSpeed(),
      onSelectBuildTower: (id) => this.selectBuildTower(id),
      onGridTap: (x, z) => this.handleGridTap(x, z),
      onGridHover: (x, z) => this.handleGridHover(x, z),
      onUpgradeSelected: () => this.upgradeSelectedTower(),
      onSellSelected: () => this.sellSelectedTower(),
      onCyclePriority: () => this.cycleSelectedPriority(),
      onTriggerActiveSlot: (idx) => this.triggerActiveSlot(idx),
      onTriggerResonancePower: () => this.triggerDefaultResonancePower(),
      onUserGesture: () => this.audio.unlock(),
      isModalOpen: () => {
        const st = useGameStore.getState();
        return st.metaModalOpen || st.sectorModalOpen || st.guideModalOpen;
      },
    });

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mute') === '1') {
      this.audio.setMuted(true);
    }

    this.loadSector(0);
    window.addEventListener('resize', this.handleResize);
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private handleResize = (): void => {
    const parent = this.sceneMgr.renderer.domElement.parentElement;
    if (parent) {
      this.sceneMgr.resize(parent.clientWidth, parent.clientHeight);
    }
  };

  public loadSector(index: number): void {
    this.sector = SECTORS[index] ?? SECTORS[0];
    this.grid = new GridMap(this.sector);
    this.flow = new FluidFlowField(this.grid.size);
    this.flow.recompute(this.grid);

    this.enemies = new EnemySystem();
    this.towers = new TowerSystem();
    this.resonance = new ResonanceSystem();
    this.waves = new WaveDirector();

    const mods = this.meta.computeModifiers();
    this.credits = Math.round(this.sector.startingCredits * mods.startingCreditMult);
    this.hp = this.sector.startingHp;
    this.maxHp = this.sector.startingHp;
    this.paused = false;
    this.outcome = 'playing';
    this.selectedBuildTower = null;
    this.selectedTowerId = null;
    this.selectedEnemyId = null;
    this.selectedTilePos = null;
    this.activeCooldowns = [0, 0, 0, 0];
    this.activeOverclockTimer = 0;
    this.setAlert(`${this.sector.name} // Press Launch Wave or Space to plan`, 4.5);
    this.coachTip =
      'STEP 1: Pick Cryo [1] or Napalm [3] below, click any glowing grid pad near the cyan road, then hit LAUNCH WAVE 1.';

    this.sceneMgr.loadSector(this.sector, this.grid);
    this.syncHudImmediate();
  }

  public togglePause(): void {
    this.paused = !this.paused;
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public toggleSpeed(): void {
    this.gameSpeed = this.gameSpeed === 1 ? 2 : 1;
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.syncHudImmediate();
  }

  public selectBuildTower(id: TowerId | null): void {
    if (id && !this.meta.isTowerUnlocked(id)) {
      const def = TOWER_DEFS[id];
      this.setAlert(`${def.name} locked — ${def.unlockHint} (or unlock early in META)`, 2.8);
      this.syncHudImmediate();
      return;
    }
    this.selectedBuildTower = this.selectedBuildTower === id ? null : id;
    if (this.selectedBuildTower) {
      this.selectedTowerId = null;
      this.selectedEnemyId = null;
      this.selectedTilePos = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      if (this.waves.currentWaveIndex < 0) {
        this.coachTip = `Now click a glowing purple grid pad near the cyan lane to place ${TOWER_DEFS[this.selectedBuildTower].name}.`;
      }
    }
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public startNextWave(): void {
    if (this.outcome !== 'playing') return;
    this.audio.unlock();
    const res = this.waves.startNextWave(this.sector);
    if (res.started && res.wave) {
      this.credits += res.earlyBonus;

      // Progressive tower milestone unlocking by wave number
      const newlyUnlocked: string[] = [];
      for (const def of TOWER_LIST) {
        if (def.unlockWave <= res.wave.waveNumber && this.meta.unlockTower(def.id)) {
          newlyUnlocked.push(def.name);
        }
      }

      if (newlyUnlocked.length > 0) {
        this.audio.playBuild();
        this.setAlert(`NEW TOWER UNLOCKED: ${newlyUnlocked.join(', ')}!`, 4.5);
      } else if (res.wave.isBossWave) {
        this.audio.playBossHorn();
        this.setAlert(`WARNING: ${res.wave.title} INBOUND`, 5.0);
      } else {
        this.setAlert(`${res.wave.title} DEPLOYED`, 3.0);
      }

      if (res.wave.waveNumber === 1) {
        this.coachTip =
          'TIP: Ground enemies leave glowing digital fluid that pools & erodes pink ridges. Press [SPACE] anytime to pause & plan.';
      } else if (res.wave.waveNumber === 2) {
        this.coachTip =
          'TESLA COIL UNLOCKED! It arcs +2 extra targets through pooled fluid and hits Air Drones coming in Wave 3.';
      } else if (res.wave.waveNumber === 3) {
        this.coachTip =
          'AIR INBOUND! Drones & Holo-Mantas fly over walls (note their ground shadow & altitude tether) — counter with Cryo [1] or Tesla [4]. Synth-Resin [2] unlocked to protect ridges!';
      } else if (res.wave.waveNumber === 5) {
        this.coachTip =
          'BOSS WAVE! Build an Aegis Beacon to reveal cloaked bosses and shield towers from EMP disables.';
      } else {
        this.coachTip = null;
      }

      this.syncHudImmediate();
    }
  }

  private handleGridHover(x: number | null, z: number | null): void {
    if (x === null || z === null || !this.selectedBuildTower) {
      this.sceneMgr.setHoverTile(null, null, false);
      return;
    }
    const valid = this.grid.canPlaceTower(x, z, this.selectedBuildTower);
    const range = TOWER_DEFS[this.selectedBuildTower].tiers[0].range;
    this.sceneMgr.setHoverTile(x, z, valid, range);
  }

  private handleGridTap(x: number, z: number): void {
    if (this.outcome !== 'playing') return;

    if (this.selectedBuildTower) {
      const mods = this.meta.computeModifiers().combat;
      const res = this.towers.placeTower(
        this.selectedBuildTower,
        x,
        z,
        this.grid,
        this.credits,
        mods
      );
      if (res.tower) {
        this.credits -= res.cost;
        this.resonance.onTowerSpent(res.cost);
        this.audio.playBuild();
        if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
        this.selectedTowerId = res.tower.id;
        this.selectedEnemyId = null;
        this.selectedTilePos = null;
        this.sceneMgr.showSelectedRange(x, z, this.towers.getEffectiveRange(res.tower));
        this.syncHudImmediate();
      } else {
        this.setAlert('Cannot place here or insufficient Credits', 2.2);
      }
      return;
    }

    // 1. Check if player clicked an enemy (ground or air) near (x, z)
    let closestEnemy = null as (typeof this.enemies.enemies)[number] | null;
    let closestDist = 0.95;
    for (const e of this.enemies.enemies) {
      if (e.dead || e.reachedCore) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d <= closestDist) {
        closestDist = d;
        closestEnemy = e;
      }
    }
    if (closestEnemy) {
      this.selectedEnemyId = closestEnemy.id;
      this.selectedTowerId = null;
      this.selectedTilePos = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      this.syncHudImmediate();
      return;
    }

    // 2. Otherwise check existing tower on tile
    const tile = this.grid.get(x, z);
    if (tile?.towerInstanceId) {
      this.selectedTowerId = tile.towerInstanceId;
      this.selectedEnemyId = null;
      this.selectedTilePos = null;
      const tw = this.towers.towers.find((t) => t.id === tile.towerInstanceId);
      if (tw) {
        this.sceneMgr.showSelectedRange(tw.x, tw.z, this.towers.getEffectiveRange(tw));
      }
      this.syncHudImmediate();
      return;
    }

    // 3. Otherwise inspect clicked road / wall / ridge / build pad tile
    this.selectedTowerId = null;
    this.selectedEnemyId = null;
    this.selectedTilePos = tile ? { x: tile.x, z: tile.z } : null;
    this.sceneMgr.showSelectedRange(null, null, 0);
    this.syncHudImmediate();
  }

  public upgradeSelectedTower(): void {
    if (!this.selectedTowerId) return;
    const mods = this.meta.computeModifiers().combat;
    const res = this.towers.upgradeTower(this.selectedTowerId, this.grid, this.credits, mods);
    if (res.upgraded) {
      this.credits -= res.cost;
      this.resonance.onTowerSpent(res.cost);
      this.audio.playBuild();
      const tw = this.towers.towers.find((t) => t.id === this.selectedTowerId);
      if (tw) this.sceneMgr.showSelectedRange(tw.x, tw.z, this.towers.getEffectiveRange(tw));
      this.syncHudImmediate();
    } else {
      this.setAlert('Max tier reached or insufficient Credits', 2.0);
    }
  }

  public sellSelectedTower(): void {
    if (!this.selectedTowerId) return;
    const refund = this.towers.sellTower(this.selectedTowerId, this.grid);
    if (refund > 0) {
      this.credits += refund;
      if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
      this.selectedTowerId = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      this.audio.playUiClick();
      this.syncHudImmediate();
    }
  }

  public cycleSelectedPriority(): void {
    if (!this.selectedTowerId) return;
    const tw = this.towers.towers.find((t) => t.id === this.selectedTowerId);
    if (!tw) return;
    const idx = TARGET_PRIORITY_ORDER.indexOf(tw.priority);
    tw.priority = TARGET_PRIORITY_ORDER[(idx + 1) % TARGET_PRIORITY_ORDER.length];
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public triggerResonancePower(powerId?: ResonancePowerId): void {
    if (this.outcome !== 'playing') return;
    const zone = this.resonance.getZone();
    const chosen: ResonancePowerId =
      powerId ?? (zone === 'dark' ? 'blackout_surge' : 'solar_flare');
    const mods = this.meta.computeModifiers().combat;
    const res = this.resonance.activatePower(chosen, this.grid, this.enemies, this.towers, mods);
    this.setAlert(res.message, 3.0);
    if (res.ok) this.audio.playAttack('electricity');
    this.syncHudImmediate();
  }

  private triggerDefaultResonancePower(): void {
    this.triggerResonancePower();
  }

  public triggerActiveSlot(slotIndex: number): void {
    if (this.outcome !== 'playing') return;
    const modId = this.meta.state.equippedActive[slotIndex];
    if (!modId) return;
    if ((this.activeCooldowns[slotIndex] ?? 0) > 0) {
      this.setAlert(`Module cooling down (${this.activeCooldowns[slotIndex].toFixed(1)}s)`, 1.8);
      return;
    }

    const mod = META_MODULES[modId];
    if (!mod) return;
    const mods = this.meta.computeModifiers().combat;

    if (mod.effectKey === 'active_emp' || mod.effectKey === 'evolved_eclipse') {
      const stunDur = mod.effectKey === 'evolved_eclipse' ? 3.5 : 2.8;
      for (const e of this.enemies.enemies) {
        e.stunTimer = Math.max(e.stunTimer, stunDur);
        e.revealedTimer = Math.max(e.revealedTimer, 4.5);
        if (mod.effectKey === 'evolved_eclipse') {
          applyDamageToEnemy(e, { amount: 720, type: 'fire', isAoE: true }, mods, this.grid, this.enemies.enemies);
        }
      }
      this.audio.playAttack('electricity');
    } else if (mod.effectKey === 'active_lance') {
      const { x: cx, z: cz } = findDensestEnemyCluster(
        this.enemies.enemies,
        3.6,
        this.grid.corePos
      );
      for (const e of this.enemies.enemies) {
        if (Math.hypot(e.x - cx, e.z - cz) <= 3.6) {
          applyDamageToEnemy(e, { amount: 210, type: 'fire', isAoE: true }, mods, this.grid, this.enemies.enemies);
          applyDamageToEnemy(e, { amount: 210, type: 'electricity', isAoE: true }, mods, this.grid, this.enemies.enemies);
        }
      }
      this.sceneMgr.spawnAttackVisuals([
        {
          kind: 'aoe_ring',
          color: '#ffd166',
          damageType: 'fire',
          points: [{ x: cx, y: 0.3, z: cz }],
          radius: 3.6,
        },
      ]);
      this.audio.playAttack('fire');
    } else if (mod.effectKey === 'active_repair' || mod.effectKey === 'evolved_geo') {
      const amt = mod.effectKey === 'evolved_geo' ? 0.8 : 0.55;
      this.grid.repairTerrain(12, 12, 24, amt);
      if (mod.effectKey === 'evolved_geo') {
        for (const t of this.grid.tiles) {
          if (t.kind === 'wall' || t.kind === 'ridge') {
            this.grid.reinforceTile(t.x, t.z, 1.0);
          }
        }
        for (const e of this.enemies.enemies) {
          if (e.def.domain === 'ground') {
            e.slowAmount = Math.max(e.slowAmount, 0.65);
            e.slowTimer = Math.max(e.slowTimer, 4.0);
          }
        }
      }
      this.audio.playBuild();
    } else if (mod.effectKey === 'active_overclock' || mod.effectKey === 'evolved_reactor') {
      this.activeOverclockTimer = mod.effectKey === 'evolved_reactor' ? 8.0 : 7.0;
      this.towers.cleanseAllEmp();
      if (mod.effectKey === 'evolved_reactor') {
        this.credits += 75;
      }
      this.audio.playBuild();
    }

    this.activeCooldowns[slotIndex] = mod.cooldown ?? 22;
    this.setAlert(`${mod.name.toUpperCase()} ACTIVATED`, 2.6);
    this.syncHudImmediate();
  }

  private setAlert(msg: string, duration = 3.0): void {
    this.alertText = msg;
    this.alertTimer = duration;
  }

  private loop = (now: number): void => {
    const rawDt = Math.min(0.05, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    this.elapsedTime += rawDt;

    if (this.alertTimer > 0) {
      this.alertTimer -= rawDt;
      if (this.alertTimer <= 0) this.alertText = null;
    }

    const simDt = this.paused || this.outcome !== 'playing' ? 0 : rawDt * this.gameSpeed;

    if (simDt > 0) {
      this.simElapsedTime += simDt;
      this.stepSimulation(simDt);
    }

    // Visual sync & post-processed render
    if (this.grid.dirtyVisuals) {
      this.sceneMgr.syncTiles(this.grid, this.sector);
    }
    this.sceneMgr.syncTowers(this.towers.towers, this.grid, this.elapsedTime);
    this.sceneMgr.syncEnemies(this.enemies.enemies, this.simElapsedTime);
    this.sceneMgr.updateEffects(rawDt, this.elapsedTime, this.resonance.getZone());
    this.sceneMgr.render();

    this.uiSyncAccum += rawDt;
    if (this.uiSyncAccum >= 0.1) {
      this.uiSyncAccum = 0;
      this.syncHudImmediate();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepSimulation(dt: number): void {
    const { combat, shardRewardMult } = this.meta.computeModifiers();

    for (let i = 0; i < this.activeCooldowns.length; i++) {
      if (this.activeCooldowns[i] > 0) {
        this.activeCooldowns[i] = Math.max(0, this.activeCooldowns[i] - dt);
      }
    }
    if (this.activeOverclockTimer > 0) {
      this.activeOverclockTimer = Math.max(0, this.activeOverclockTimer - dt);
    }

    // 1. Wave spawns
    this.waves.update(dt, this.sector, this.grid, this.enemies, (clearedWave) => {
      const shards = Math.round(clearedWave.shardReward * shardRewardMult);
      this.meta.addShards(shards);
      this.credits += 35;
      this.setAlert(`WAVE ${clearedWave.waveNumber} CLEARED (+${shards} Shards)`, 3.2);
      if (this.waves.sectorComplete && this.hp > 0) {
        this.outcome = 'victory';
        const clearBonus = Math.round(this.sector.clearShardBonus * shardRewardMult);
        this.meta.addShards(clearBonus);
        this.meta.markSectorCleared(this.sector.id);
        this.setAlert(`SECTOR CLEARED! +${clearBonus} Shards`, 6.0);
      }
    });

    // 2. Digital-fluid & erosion step
    const tidalPresent = this.enemies.enemies.some(
      (e) => !e.dead && e.def.bossAbility === 'tidal_surge' && e.speedBoostTimer > 0
    );
    const breached = this.flow.stepFluidAndErosion(
      this.grid,
      dt,
      tidalPresent ? 2.5 : 1.0,
      combat.resinResistanceBonus
    );
    if (breached || this.grid.recentBreaches.length > 0) {
      for (const b of this.grid.recentBreaches) {
        this.sceneMgr.spawnErosionSparks(b.x, b.z, true);
      }
      this.grid.recentBreaches = [];
      this.audio.playBreach();
      this.setAlert('TERRAIN BREACHED! Fluid cutting new channel', 2.8);
    }

    if (this.grid.recentErosions.length > 0) {
      // Spawn neon erosion sparkles on active eroding walls/ridges (capped per frame)
      const step = Math.max(1, Math.floor(this.grid.recentErosions.length / 4));
      for (let i = 0; i < this.grid.recentErosions.length; i += step) {
        const er = this.grid.recentErosions[i];
        if (Math.random() < 0.35) {
          this.sceneMgr.spawnErosionSparks(er.x, er.z, false);
        }
      }
      this.grid.recentErosions = [];
    }

    // 3. Towers attack
    const fireMult =
      this.resonance.getTowerFireRateMultiplier() * (this.activeOverclockTimer > 0 ? 1.65 : 1);
    this.towers.update(dt, this.grid, this.flow, this.enemies, combat, fireMult, (sx, sz) => {
      this.sceneMgr.spawnAttackVisuals([
        {
          kind: 'aoe_ring',
          color: '#4cf6ff',
          damageType: 'cold',
          points: [{ x: sx, y: 0.35, z: sz }],
          radius: 1.8,
        },
      ]);
    });
    if (this.towers.recentVisuals.length > 0) {
      this.sceneMgr.spawnAttackVisuals(this.towers.recentVisuals);
      this.audio.playAttack(this.towers.recentVisuals[0].damageType);
      this.towers.recentVisuals = [];
    }

    // 4. Enemies update
    this.enemies.update(
      dt,
      this.grid,
      this.flow,
      combat,
      (cx, cz, r, dur) => this.towers.disableInRadius(cx, cz, r, dur),
      (coreDmg) => {
        this.hp = Math.max(0, this.hp - coreDmg);
        if (this.hp <= 0) {
          this.outcome = 'defeat';
          this.setAlert('CORE BREACHED // SECTOR LOST', 6.0);
        }
      },
      (killed) => {
        this.credits += killed.def.rewardCredits;
        this.resonance.onEnemyKilled();
      }
    );

    if (this.enemies.recentBossEvents.length > 0) {
      const ev = this.enemies.recentBossEvents.shift()!;
      this.setAlert(`${ev.bossName.toUpperCase()}: ${ev.kind.replace('_', ' ').toUpperCase()}`, 2.8);
    }

    // 5. Resonance & adaptive soundtrack mood
    this.resonance.update(dt, this.credits, this.sector.startingCredits);
    const bossAlive = this.enemies.enemies.some((e) => e.def.isBoss && !e.dead);
    this.audio.setMood(this.resonance.getZone(), bossAlive);
  }

  public syncHudImmediate(): void {
    let selectedTower: SelectedTowerSnapshot | null = null;
    if (this.selectedTowerId) {
      const tw = this.towers.towers.find((t) => t.id === this.selectedTowerId);
      if (tw) {
        const stats = this.towers.getStats(tw);
        const tile = this.grid.get(tw.x, tw.z);
        selectedTower = {
          id: tw.id,
          towerId: tw.def.id,
          name: tw.def.name,
          tier: tw.tier,
          x: tw.x,
          z: tw.z,
          priority: tw.priority,
          range: this.towers.getEffectiveRange(tw),
          damage: stats.damage,
          upgradeCost: tw.tier < 2 ? tw.def.tiers[tw.tier + 1].cost : null,
          sellRefund: Math.round(tw.totalSpent * 0.75),
          disabledTimer: tw.disabledTimer,
          kills: tw.kills,
          damageDealt: Math.round(tw.damageDealt),
          shieldHp: tile?.barrierActive ? Math.round(tile.barrierHp) : undefined,
          shieldMaxHp: tile?.barrierActive ? tile.barrierMaxHp : undefined,
        };
      }
    }

    let selectedEnemy: SelectedEnemySnapshot | null = null;
    if (this.selectedEnemyId !== null) {
      const en = this.enemies.enemies.find(
        (e) => e.id === this.selectedEnemyId && !e.dead && !e.reachedCore
      );
      if (en) {
        const statuses: string[] = [];
        if (en.freezeTimer > 0) statuses.push(`FROZEN (${en.freezeTimer.toFixed(1)}s)`);
        if (en.slowTimer > 0) statuses.push(`SLOWED ${Math.round(en.slowAmount * 100)}%`);
        if (en.burnTimer > 0) statuses.push('BURNING');
        if (en.poisonTimer > 0) statuses.push(`POISON x${en.poisonStacks}`);
        if (en.stunTimer > 0) statuses.push('STUNNED');
        if (en.cloaked && en.revealedTimer <= 0) statuses.push('CLOAKED');
        if (en.speedBoostTimer > 0) statuses.push('SURGE BOOST');
        selectedEnemy = {
          id: en.id,
          name: en.def.name,
          domain: en.def.domain,
          isBoss: en.def.isBoss,
          hp: Math.round(en.hp),
          maxHp: en.maxHp,
          armor: Math.round(en.currentArmor * 10) / 10,
          speed: en.def.speed,
          mass: en.def.mass,
          fluidDeposit: en.def.fluidDeposit,
          erosionPower: en.def.erosionPower,
          weakness: en.def.weakness,
          resist: en.dynamicResist ?? en.def.resist,
          bossAbility: en.def.bossAbility,
          color: en.def.color,
          statuses,
        };
      } else {
        this.selectedEnemyId = null;
      }
    }

    let selectedTile: SelectedTileSnapshot | null = null;
    if (this.selectedTilePos) {
      const t = this.grid.get(this.selectedTilePos.x, this.selectedTilePos.z);
      if (t) {
        const labels: Record<string, string> = {
          path: 'Synth-Road Channel',
          breached: 'BREACHED CHANNEL',
          wall: 'Synth-Concrete Wall',
          ridge: 'Erodible Ridge',
          spawn: 'Enemy Spawn Portal',
          core: 'Core Nexus Beacon',
          empty: 'Build Pad',
          tower: 'Occupied Tower Pad',
        };
        const hints: Record<string, string> = {
          path: 'Ground enemies flow along this road and deposit digital fluid. You can place Hardlight Pylons directly on roads.',
          breached: 'Fluid eroded through a wall here! Enemies now shortcut through this channel. Repair via Light Restore or Terrain Patch.',
          wall: 'High wall blocking ground flow. Heavy pooled fluid will crack & breach this wall if left unchecked.',
          ridge: 'Low ridge — high fluid pressure can spill over it or erode it into a new path. Coat with Synth-Resin to protect.',
          spawn: 'Enemy fluid swarms emerge here.',
          core: 'Defend this beacon! Enemies reaching it drain Core HP.',
          empty: 'Open tactical pad — select a tower below to build here.',
          tower: 'Tower mounted on this pad.',
        };
        selectedTile = {
          x: t.x,
          z: t.z,
          kind: t.kind,
          label: labels[t.kind] ?? t.kind,
          integrity: t.integrity,
          fluidDepth: t.fluidDepth,
          resinCoat: t.resinCoat,
          barrierHp: Math.round(t.barrierHp),
          barrierMaxHp: t.barrierMaxHp,
          hint: hints[t.kind] ?? '',
        };
      }
    }

    const boss = this.enemies.enemies.find((e) => e.def.isBoss && !e.dead);
    const curWave = this.waves.getCurrentWave(this.sector);

    const metaChanged = this.meta.version !== this.lastSyncedMetaVersion;
    if (metaChanged) {
      this.lastSyncedMetaVersion = this.meta.version;
    }

    useGameStore.getState().pushSnapshot({
      sectorIndex: this.sector.index,
      sectorName: this.sector.name,
      waveNumber: Math.max(0, this.waves.currentWaveIndex + 1),
      totalWaves: this.sector.waves.length,
      waveTitle: curWave?.title ?? 'PRE-WAVE DEPLOYMENT',
      waveActive: this.waves.waveActive,
      intermissionTimer: this.waves.intermissionTimer,
      credits: this.credits,
      hp: this.hp,
      maxHp: this.maxHp,
      paused: this.paused,
      gameSpeed: this.gameSpeed,
      resonance: Math.round(this.resonance.value),
      resonanceZone: this.resonance.getZone(),
      resonanceCooldown: this.resonance.powerCooldown,
      overclockTimer: this.resonance.overclockTimer,
      activeCooldowns: [...this.activeCooldowns],
      selectedBuildTower: this.selectedBuildTower,
      selectedTower,
      selectedEnemy,
      selectedTile,
      alertText: this.alertText,
      coachTip: this.coachTip,
      bossActiveName: boss ? `${boss.def.name} (${Math.round(boss.hp)}/${boss.maxHp})` : null,
      sectorOutcome: this.outcome,
      muted: this.audio.isMuted(),
      ...(metaChanged ? { meta: structuredClone(this.meta.state) } : {}),
    });
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.audio.dispose();
    this.sceneMgr.dispose();
  }
}
