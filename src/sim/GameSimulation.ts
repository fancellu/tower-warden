import { ECONOMY, killReward } from '../data/economy';
import { ECLIPSE_RADIUS, META_MODULES, REACTOR_CREDITS, type MetaModuleDef } from '../data/metaModules';
import { SECTORS, type SectorDef, type WaveDef } from '../data/sectors';
import { TOWER_LIST, type TowerId } from '../data/towers';
import { applyDamageToEnemy, findDensestEnemyCluster, type MetaCombatModifiers } from './CombatSystem';
import { EnemySystem, type EnemyInstance } from './EnemySystem';
import { FluidFlowField } from './FluidFlowField';
import { GridMap } from './GridMap';
import { createInitialMetaState, MetaSystem } from './MetaSystem';
import { ResonanceSystem, type PowerResult, type ResonancePowerId } from './ResonanceSystem';
import { TowerSystem, type TowerInstance } from './TowerSystem';
import { WaveDirector } from './WaveDirector';

export interface SimStepHooks {
  onWaveStarted?: (wave: WaveDef, newlyUnlocked: string[]) => void;
  onWaveCleared?: (wave: WaveDef, victory: boolean) => void;
  onAfterWaveStep?: () => void;
  onAfterFluidStep?: (breached: boolean) => void;
  onShatter?: (x: number, z: number, dmg: number) => void;
  onAfterTowerStep?: () => void;
  onCoreHit?: (dmg: number, defeated: boolean) => void;
  onEnemyKilled?: (enemy: EnemyInstance, bounty: number) => void;
  onAfterEnemyStep?: () => void;
}

export interface ActiveSlotResult {
  ok: boolean;
  reason?: string;
  mod?: MetaModuleDef;
  targets?: EnemyInstance[];
  strikeCenter?: { x: number; z: number };
  struckEnemies?: EnemyInstance[];
  coatedTiles?: Array<{ x: number; y: number; z: number }>;
  slowedEnemies?: EnemyInstance[];
}

/**
 * Single source of truth for Tower Warden's gameplay simulation.
 * Used directly by GameEngine (with VFX/audio/HUD hooks) and extended by
 * HeadlessGame (with balance-bot telemetry and study scaling).
 */
export class GameSimulation {
  public readonly sector: SectorDef;
  public readonly grid: GridMap;
  public readonly flow: FluidFlowField;
  public readonly enemies = new EnemySystem();
  public readonly towers = new TowerSystem();
  public readonly resonance = new ResonanceSystem();
  public readonly waves = new WaveDirector();
  public readonly meta: MetaSystem;

  public credits: number;
  public hp: number;
  public readonly maxHp: number;
  public outcome: 'playing' | 'victory' | 'defeat' = 'playing';
  public time = 0;
  public creditsEarned = 0;
  public activeCooldowns = [0, 0, 0, 0];
  public activeOverclockTimer = 0;

  constructor(sectorIndex: number, meta?: MetaSystem) {
    this.sector = SECTORS[sectorIndex] ?? SECTORS[0];
    this.grid = new GridMap(this.sector);
    this.flow = new FluidFlowField(this.grid.size);
    FluidFlowField.markShortcuts(this.grid);
    this.flow.recompute(this.grid);
    this.meta = meta ?? new MetaSystem(createInitialMetaState());

    const mods = this.meta.computeModifiers();
    this.credits = Math.round(this.sector.startingCredits * mods.startingCreditMult);
    this.hp = this.sector.startingHp;
    this.maxHp = this.sector.startingHp;
  }

  public get combat(): MetaCombatModifiers {
    return this.meta.computeModifiers().combat;
  }

  public get waveNumber(): number {
    return this.waves.currentWaveIndex + 1;
  }

  public get fireRateMultiplier(): number {
    return this.resonance.getTowerFireRateMultiplier() * (this.activeOverclockTimer > 0 ? 1.65 : 1);
  }

  // ------------------------------------------------------------------ actions

  public startWave(
    onWaveStarted?: (wave: WaveDef, newlyUnlocked: string[]) => void
  ): { started: boolean; wave: WaveDef | null; earlyBonus: number; newlyUnlocked: string[] } {
    if (this.outcome !== 'playing') {
      return { started: false, wave: null, earlyBonus: 0, newlyUnlocked: [] };
    }
    const res = this.waves.startNextWave(this.sector);
    if (!res.started || !res.wave) {
      return { started: false, wave: null, earlyBonus: 0, newlyUnlocked: [] };
    }
    this.credits += res.earlyBonus;
    this.creditsEarned += res.earlyBonus;
    const newlyUnlocked = this.unlockWaveMilestones(res.wave);
    onWaveStarted?.(res.wave, newlyUnlocked);
    return { started: true, wave: res.wave, earlyBonus: res.earlyBonus, newlyUnlocked };
  }

  protected unlockWaveMilestones(wave: WaveDef): string[] {
    const newlyUnlocked: string[] = [];
    for (const def of TOWER_LIST) {
      if (def.unlockWave <= wave.waveNumber && this.meta.unlockTower(def.id)) {
        newlyUnlocked.push(def.name);
      }
    }
    return newlyUnlocked;
  }

  public placeTower(
    id: TowerId,
    x: number,
    z: number
  ): { tower: TowerInstance | null; cost: number; reason?: string } {
    if (this.outcome !== 'playing') return { tower: null, cost: 0, reason: 'Sector ended' };
    if (!this.meta.isTowerUnlocked(id)) return { tower: null, cost: 0, reason: 'Tower locked' };
    const res = this.towers.placeTower(id, x, z, this.grid, this.credits, this.combat);
    if (!res.tower) return res;
    this.spend(res.cost);
    if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
    return res;
  }

  public upgradeTower(
    towerId: string
  ): { upgraded: boolean; cost: number; tower: TowerInstance | null } {
    if (this.outcome !== 'playing') return { upgraded: false, cost: 0, tower: null };
    const res = this.towers.upgradeTower(towerId, this.grid, this.credits, this.combat);
    if (!res.upgraded) return { upgraded: false, cost: 0, tower: null };
    this.spend(res.cost);
    const tower = this.towers.towers.find((t) => t.id === towerId) ?? null;
    return { upgraded: true, cost: res.cost, tower };
  }

  public sellTower(towerId: string): number {
    const refund = this.towers.sellTower(towerId, this.grid);
    if (refund > 0) {
      this.credits += refund;
      if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
    }
    return refund;
  }

  public fuseTowers(
    aId: string,
    bId: string
  ): { tower: TowerInstance | null; cost: number; reason?: string } {
    if (this.outcome !== 'playing') return { tower: null, cost: 0, reason: 'Sector ended' };
    const res = this.towers.fuseTowers(aId, bId, this.grid, this.credits);
    if (!res.tower) return res;
    this.spend(res.cost);
    if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
    return res;
  }

  public activateResonancePower(
    powerId?: ResonancePowerId
  ): { chosen: ResonancePowerId; result: PowerResult } {
    const chosen: ResonancePowerId =
      powerId ?? (this.resonance.getZone() === 'dark' ? 'blackout_surge' : 'solar_flare');
    if (this.outcome !== 'playing') {
      return { chosen, result: { ok: false, message: 'Sector ended' } };
    }
    const result = this.resonance.activatePower(
      chosen,
      this.grid,
      this.enemies,
      this.towers,
      this.combat
    );
    return { chosen, result };
  }

  public triggerActiveSlot(slotIndex: number): ActiveSlotResult {
    if (this.outcome !== 'playing') return { ok: false };
    const modId = this.meta.state.equippedActive[slotIndex];
    if (!modId) return { ok: false };
    if ((this.activeCooldowns[slotIndex] ?? 0) > 0) {
      return {
        ok: false,
        reason: `Module cooling down (${this.activeCooldowns[slotIndex].toFixed(1)}s)`,
      };
    }

    const mod = META_MODULES[modId];
    if (!mod) return { ok: false };
    const mods = this.combat;
    const all = this.enemies.enemies;
    const result: ActiveSlotResult = { ok: true, mod };

    if (mod.effectKey === 'active_emp' || mod.effectKey === 'evolved_eclipse') {
      result.targets = [...all];
      for (const e of all) {
        e.stunTimer = Math.max(e.stunTimer, 2.8);
        e.revealedTimer = Math.max(e.revealedTimer, 4.5);
      }
      if (mod.effectKey === 'evolved_eclipse') {
        const c = findDensestEnemyCluster(all, ECLIPSE_RADIUS, this.grid.corePos);
        const struck = all.filter((e) => Math.hypot(e.x - c.x, e.z - c.z) <= ECLIPSE_RADIUS);
        for (const e of struck) {
          e.stunTimer = Math.max(e.stunTimer, 3.5);
          applyDamageToEnemy(e, { amount: 720, type: 'fire', isAoE: true }, mods, this.grid, all);
        }
        result.strikeCenter = c;
        result.struckEnemies = struck;
      }
    } else if (mod.effectKey === 'active_lance') {
      const c = findDensestEnemyCluster(all, 3.6, this.grid.corePos);
      for (const e of all) {
        if (Math.hypot(e.x - c.x, e.z - c.z) > 3.6) continue;
        applyDamageToEnemy(e, { amount: 210, type: 'fire', isAoE: true }, mods, this.grid, all);
        applyDamageToEnemy(e, { amount: 210, type: 'electricity', isAoE: true }, mods, this.grid, all);
      }
      result.strikeCenter = c;
    } else if (mod.effectKey === 'active_repair' || mod.effectKey === 'evolved_geo') {
      const geo = mod.effectKey === 'evolved_geo';
      this.grid.repairTerrain(12, 12, 24, geo ? 0.8 : 0.55);
      if (geo) {
        const coated: Array<{ x: number; y: number; z: number }> = [];
        for (const t of this.grid.tiles) {
          if (t.kind === 'wall' || t.kind === 'ridge') {
            this.grid.reinforceTile(t.x, t.z, 1.0);
            coated.push({ x: t.x, y: t.elevation, z: t.z });
          }
        }
        const slowed: EnemyInstance[] = [];
        for (const e of all) {
          if (e.def.domain !== 'ground') continue;
          e.slowAmount = Math.max(e.slowAmount, 0.65);
          e.slowTimer = Math.max(e.slowTimer, 4.0);
          slowed.push(e);
        }
        result.coatedTiles = coated;
        result.slowedEnemies = slowed;
      }
    } else if (mod.effectKey === 'active_overclock' || mod.effectKey === 'evolved_reactor') {
      this.activeOverclockTimer = mod.effectKey === 'evolved_reactor' ? 8.0 : 7.0;
      this.towers.cleanseAllEmp();
      if (mod.effectKey === 'evolved_reactor') {
        this.credits += REACTOR_CREDITS;
        this.creditsEarned += REACTOR_CREDITS;
      }
    }

    this.activeCooldowns[slotIndex] = mod.cooldown ?? 22;
    return result;
  }

  private spend(cost: number): void {
    this.credits -= cost;
    this.resonance.onTowerSpent(cost);
  }

  // ------------------------------------------------------------------ loop

  public step(dt: number, hooks?: SimStepHooks): void {
    if (this.outcome !== 'playing') return;
    this.time += dt;
    const { combat } = this.meta.computeModifiers();

    for (let i = 0; i < this.activeCooldowns.length; i++) {
      if (this.activeCooldowns[i] > 0) {
        this.activeCooldowns[i] = Math.max(0, this.activeCooldowns[i] - dt);
      }
    }
    if (this.activeOverclockTimer > 0) {
      this.activeOverclockTimer = Math.max(0, this.activeOverclockTimer - dt);
    }

    // 1. Wave spawns & completions
    this.waves.update(
      dt,
      this.sector,
      this.grid,
      this.enemies,
      (clearedWave) => {
        this.credits += ECONOMY.waveClearCredits;
        this.creditsEarned += ECONOMY.waveClearCredits;
        let victory = false;
        if (this.waves.sectorComplete && this.hp > 0) {
          this.outcome = 'victory';
          victory = true;
        }
        hooks?.onWaveCleared?.(clearedWave, victory);
      },
      (wave) => {
        const newlyUnlocked = this.unlockWaveMilestones(wave);
        hooks?.onWaveStarted?.(wave, newlyUnlocked);
      }
    );
    hooks?.onAfterWaveStep?.();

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
    hooks?.onAfterFluidStep?.(breached);
    this.grid.recentBreaches = [];
    this.grid.recentErosions = [];

    // 3. Towers attack
    this.towers.update(
      dt,
      this.grid,
      this.flow,
      this.enemies,
      combat,
      this.fireRateMultiplier,
      hooks?.onShatter,
      this.resonance.value
    );
    hooks?.onAfterTowerStep?.();
    this.towers.recentVisuals = [];

    // 4. Enemies update
    this.enemies.update(
      dt,
      this.grid,
      this.flow,
      combat,
      (cx, cz, r, dur) => this.towers.disableInRadius(cx, cz, r, dur),
      (coreDmg) => {
        this.hp = Math.max(0, this.hp - coreDmg);
        const defeated = this.hp <= 0;
        if (defeated) this.outcome = 'defeat';
        hooks?.onCoreHit?.(coreDmg, defeated);
      },
      (killed) => {
        const bounty = killReward(killed.def.rewardCredits);
        this.credits += bounty;
        this.creditsEarned += bounty;
        this.resonance.onEnemyKilled();
        hooks?.onEnemyKilled?.(killed, bounty);
      }
    );
    hooks?.onAfterEnemyStep?.();
    this.enemies.recentBossEvents = [];

    // 5. Resonance drift
    this.resonance.update(dt, this.credits, this.sector.startingCredits);
  }
}
