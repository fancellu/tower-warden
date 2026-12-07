import { ECONOMY, killReward } from '../data/economy';
import { ECLIPSE_RADIUS, META_MODULES, REACTOR_CREDITS } from '../data/metaModules';
import { SECTORS, type SectorDef, type WaveDef } from '../data/sectors';
import { TOWER_LIST, type TowerId } from '../data/towers';
import { applyDamageToEnemy, findDensestEnemyCluster } from './CombatSystem';
import { EnemySystem } from './EnemySystem';
import { FluidFlowField } from './FluidFlowField';
import { GridMap } from './GridMap';
import { createInitialMetaState, MetaSystem, type MetaSaveState } from './MetaSystem';
import { ResonanceSystem, type ResonancePowerId } from './ResonanceSystem';
import { TowerSystem } from './TowerSystem';
import { WaveDirector } from './WaveDirector';

/**
 * A render-free copy of GameEngine's game loop, for bots and balance runs.
 * It mirrors GameEngine.stepSimulation (waves -> fluid/erosion -> towers -> enemies -> resonance)
 * and its player actions, minus VFX/audio/HUD. Keep the two in step when changing either.
 */
export interface HeadlessOptions {
  /** Extra multiplier on every enemy's HP, on top of the wave scaling (for difficulty sweeps). */
  enemyHpScale?: number;
  meta?: MetaSaveState;
  /** Scales all wall/ridge erosion (fluid pressure and enemy contact). 0 turns erosion off. For studies. */
  erosionScale?: number;
}

export interface WaveLog {
  wave: number;
  hpLost: number;
  leaks: number;
  creditsAtStart: number;
}

export class HeadlessGame {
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
  public outcome: 'playing' | 'victory' | 'defeat' = 'playing';
  public time = 0;
  public creditsEarned = 0;
  public readonly waveLog: WaveLog[] = [];
  /** Every tile that breached, and the wave it happened in. */
  public readonly breaches: { x: number; z: number; wave: number }[] = [];
  /** Total wall/ridge integrity removed by erosion (1 = one tile's worth). */
  public erosionDone = 0;

  public activeCooldowns = [0, 0, 0, 0];
  private activeOverclockTimer = 0;
  private readonly hpScale: number;
  private readonly scaled = new WeakSet<object>();

  constructor(sectorIndex: number, opts: HeadlessOptions = {}) {
    this.sector = SECTORS[sectorIndex];
    this.grid = new GridMap(this.sector);
    this.flow = new FluidFlowField(this.grid.size);
    FluidFlowField.markShortcuts(this.grid);
    this.flow.recompute(this.grid);
    // Measure (and optionally scale) every erosion hit, from fluid pressure or enemy contact alike
    const scale = opts.erosionScale ?? 1;
    const applyErosion = this.grid.applyErosion.bind(this.grid);
    this.grid.applyErosion = (x, z, amount, resist) => {
      const before = this.grid.get(x, z)?.integrity ?? 0;
      const breached = applyErosion(x, z, amount * scale, resist);
      this.erosionDone += before - (this.grid.get(x, z)?.integrity ?? before);
      if (breached) this.breaches.push({ x, z, wave: this.waveNumber });
      return breached;
    };
    this.meta = new MetaSystem(opts.meta ?? createInitialMetaState());
    this.hpScale = opts.enemyHpScale ?? 1;
    const mods = this.meta.computeModifiers();
    this.credits = Math.round(this.sector.startingCredits * mods.startingCreditMult);
    this.hp = this.sector.startingHp;
  }

  get combat() {
    return this.meta.computeModifiers().combat;
  }

  get waveNumber(): number {
    return this.waves.currentWaveIndex + 1;
  }

  // ------------------------------------------------------------------ actions

  public startNextWave(): boolean {
    if (this.outcome !== 'playing') return false;
    const res = this.waves.startNextWave(this.sector);
    if (!res.started || !res.wave) return false;
    this.credits += res.earlyBonus;
    this.creditsEarned += res.earlyBonus;
    this.onWaveStarted(res.wave);
    return true;
  }

  private onWaveStarted(wave: WaveDef): void {
    for (const def of TOWER_LIST) {
      if (def.unlockWave <= wave.waveNumber) this.meta.unlockTower(def.id);
    }
    this.waveLog.push({ wave: wave.waveNumber, hpLost: 0, leaks: 0, creditsAtStart: this.credits });
  }

  public place(id: TowerId, x: number, z: number): boolean {
    if (!this.meta.isTowerUnlocked(id)) return false;
    const res = this.towers.placeTower(id, x, z, this.grid, this.credits, this.combat);
    if (!res.tower) return false;
    this.spend(res.cost);
    if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
    return true;
  }

  public upgrade(towerId: string): boolean {
    const res = this.towers.upgradeTower(towerId, this.grid, this.credits, this.combat);
    if (!res.upgraded) return false;
    this.spend(res.cost);
    return true;
  }

  public fuse(aId: string, bId: string): boolean {
    const res = this.towers.fuseTowers(aId, bId, this.grid, this.credits);
    if (!res.tower) return false;
    this.spend(res.cost);
    if (this.grid.dirtyFlow) this.flow.recompute(this.grid);
    return true;
  }

  public power(id?: ResonancePowerId): boolean {
    if (this.outcome !== 'playing') return false;
    const chosen = id ?? (this.resonance.getZone() === 'dark' ? 'blackout_surge' : 'solar_flare');
    return this.resonance.activatePower(chosen, this.grid, this.enemies, this.towers, this.combat).ok;
  }

  /** Mirrors GameEngine.triggerActiveSlot (sim effects only). */
  public triggerActive(slotIndex: number): boolean {
    if (this.outcome !== 'playing') return false;
    const modId = this.meta.state.equippedActive[slotIndex];
    if (!modId || (this.activeCooldowns[slotIndex] ?? 0) > 0) return false;
    const mod = META_MODULES[modId];
    if (!mod) return false;
    const mods = this.combat;
    const all = this.enemies.enemies;
    if (mod.effectKey === 'active_emp' || mod.effectKey === 'evolved_eclipse') {
      for (const e of all) {
        e.stunTimer = Math.max(e.stunTimer, 2.8);
        e.revealedTimer = Math.max(e.revealedTimer, 4.5);
      }
      if (mod.effectKey === 'evolved_eclipse') {
        const c = findDensestEnemyCluster(all, ECLIPSE_RADIUS, this.grid.corePos);
        for (const e of all) {
          if (Math.hypot(e.x - c.x, e.z - c.z) > ECLIPSE_RADIUS) continue;
          e.stunTimer = Math.max(e.stunTimer, 3.5);
          applyDamageToEnemy(e, { amount: 720, type: 'fire', isAoE: true }, mods, this.grid, all);
        }
      }
    } else if (mod.effectKey === 'active_lance') {
      const { x, z } = findDensestEnemyCluster(all, 3.6, this.grid.corePos);
      for (const e of all) {
        if (Math.hypot(e.x - x, e.z - z) > 3.6) continue;
        applyDamageToEnemy(e, { amount: 210, type: 'fire', isAoE: true }, mods, this.grid, all);
        applyDamageToEnemy(e, { amount: 210, type: 'electricity', isAoE: true }, mods, this.grid, all);
      }
    } else if (mod.effectKey === 'active_repair' || mod.effectKey === 'evolved_geo') {
      const geo = mod.effectKey === 'evolved_geo';
      this.grid.repairTerrain(12, 12, 24, geo ? 0.8 : 0.55);
      if (geo) {
        for (const t of this.grid.tiles) if (t.kind === 'wall' || t.kind === 'ridge') this.grid.reinforceTile(t.x, t.z, 1.0);
        for (const e of all) {
          if (e.def.domain !== 'ground') continue;
          e.slowAmount = Math.max(e.slowAmount, 0.65);
          e.slowTimer = Math.max(e.slowTimer, 4.0);
        }
      }
    } else if (mod.effectKey === 'active_overclock' || mod.effectKey === 'evolved_reactor') {
      this.activeOverclockTimer = mod.effectKey === 'evolved_reactor' ? 8.0 : 7.0;
      this.towers.cleanseAllEmp();
      if (mod.effectKey === 'evolved_reactor') this.credits += REACTOR_CREDITS;
    }
    this.activeCooldowns[slotIndex] = mod.cooldown ?? 22;
    return true;
  }

  private spend(cost: number): void {
    this.credits -= cost;
    this.resonance.onTowerSpent(cost);
  }

  // ------------------------------------------------------------------ loop

  public step(dt: number): void {
    if (this.outcome !== 'playing') return;
    this.time += dt;
    const { combat } = this.meta.computeModifiers();
    for (let i = 0; i < this.activeCooldowns.length; i++) {
      this.activeCooldowns[i] = Math.max(0, this.activeCooldowns[i] - dt);
    }
    this.activeOverclockTimer = Math.max(0, this.activeOverclockTimer - dt);

    this.waves.update(dt, this.sector, this.grid, this.enemies, () => {
      this.credits += ECONOMY.waveClearCredits;
      this.creditsEarned += ECONOMY.waveClearCredits;
      if (this.waves.sectorComplete && this.hp > 0) this.outcome = 'victory';
    }, (wave) => this.onWaveStarted(wave));
    this.applyHpScale();

    const tidalPresent = this.enemies.enemies.some(
      (e) => !e.dead && e.def.bossAbility === 'tidal_surge' && e.speedBoostTimer > 0
    );
    this.flow.stepFluidAndErosion(this.grid, dt, tidalPresent ? 2.5 : 1.0, combat.resinResistanceBonus);
    this.grid.recentBreaches = [];
    this.grid.recentErosions = [];

    this.towers.update(
      dt,
      this.grid,
      this.flow,
      this.enemies,
      combat,
      this.resonance.getTowerFireRateMultiplier() * (this.activeOverclockTimer > 0 ? 1.65 : 1),
      undefined,
      this.resonance.value
    );
    this.towers.recentVisuals = [];

    this.enemies.update(
      dt,
      this.grid,
      this.flow,
      combat,
      (cx, cz, r, dur) => this.towers.disableInRadius(cx, cz, r, dur),
      (coreDmg) => {
        this.hp = Math.max(0, this.hp - coreDmg);
        const log = this.waveLog[this.waveLog.length - 1];
        if (log) {
          log.hpLost += coreDmg;
          log.leaks++;
        }
        if (this.hp <= 0) this.outcome = 'defeat';
      },
      (killed) => {
        const bounty = killReward(killed.def.rewardCredits);
        this.credits += bounty;
        this.creditsEarned += bounty;
        this.resonance.onEnemyKilled();
      }
    );
    this.enemies.recentBossEvents = [];
    this.applyHpScale();

    this.resonance.update(dt, this.credits, this.sector.startingCredits);
  }

  private applyHpScale(): void {
    if (this.hpScale === 1) return;
    for (const e of this.enemies.enemies) {
      if (this.scaled.has(e)) continue;
      this.scaled.add(e);
      e.maxHp = Math.round(e.maxHp * this.hpScale);
      e.hp = e.hp * this.hpScale;
    }
  }
}
