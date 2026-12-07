import type { EnemySystem } from './EnemySystem';
import type { GridMap } from './GridMap';
import type { TowerSystem } from './TowerSystem';
import {
  applyDamageToEnemy,
  findDensestEnemyCluster,
  type MetaCombatModifiers,
} from './CombatSystem';

export type ResonanceZone = 'dark' | 'neutral' | 'light';

export type ResonancePowerId =
  | 'blackout_surge'
  | 'corrupted_overclock'
  | 'solar_flare'
  | 'hardlight_restoration';

export interface PowerResult {
  ok: boolean;
  message: string;
  /** Where a targeted power struck, for VFX. */
  target?: { x: number; z: number; radius: number };
  /** Tiles whose pooled fluid Blackout Surge vaporized. */
  vaporized?: Array<{ x: number; z: number }>;
}

export class ResonanceSystem {
  public value = 55; // 0..100
  public overclockTimer = 0;
  public overheatPenaltyTimer = 0;
  public powerCooldown = 0;

  public getZone(): ResonanceZone {
    if (this.value < 30) return 'dark';
    if (this.value > 70) return 'light';
    return 'neutral';
  }

  public update(dt: number, credits: number, startingCredits: number): void {
    if (this.overclockTimer > 0) this.overclockTimer = Math.max(0, this.overclockTimer - dt);
    if (this.overheatPenaltyTimer > 0) {
      this.overheatPenaltyTimer = Math.max(0, this.overheatPenaltyTimer - dt);
    }
    if (this.powerCooldown > 0) this.powerCooldown = Math.max(0, this.powerCooldown - dt);

    // Resonance drifts toward spending vs hoarding ratio:
    // Low unspent credits (<35% of baseline) pulls toward Dark (<30) for emergency clearance;
    // High saved credits (>90% of baseline) pushes toward Light (>70) for Solar perks.
    const ratio = credits / Math.max(120, startingCredits);
    const target = Math.max(8, Math.min(95, ratio * 72));
    this.value += (target - this.value) * Math.min(1, dt * 0.22);
  }

  public onTowerSpent(cost: number): void {
    this.value = Math.max(0, this.value - cost * 0.08);
  }

  public onEnemyKilled(): void {
    this.value = Math.min(100, this.value + 0.65);
  }

  public getTowerFireRateMultiplier(): number {
    if (this.overclockTimer > 0) return 1.8;
    if (this.overheatPenaltyTimer > 0) return 0.78;
    if (this.getZone() === 'light') return 1.12;
    return 1.0;
  }

  public activatePower(
    power: ResonancePowerId,
    grid: GridMap,
    enemySys: EnemySystem,
    towerSys: TowerSystem,
    mods: MetaCombatModifiers
  ): PowerResult {
    if (this.powerCooldown > 0) {
      return { ok: false, message: `Resonance recharging (${this.powerCooldown.toFixed(1)}s)` };
    }
    const zone = this.getZone();

    if (power === 'blackout_surge' || power === 'corrupted_overclock') {
      if (zone !== 'dark') {
        return { ok: false, message: 'Spend Credits below 30% Resonance to unlock Dark Powers' };
      }
      if (power === 'blackout_surge') {
        // Vaporizes pooled fluid and blasts enemies in the highest-fluid cluster
        let bestX = grid.corePos.x;
        let bestZ = grid.corePos.z;
        let bestFluid = -1;
        for (const t of grid.tiles) {
          if (t.fluidDepth > bestFluid) {
            bestFluid = t.fluidDepth;
            bestX = t.x;
            bestZ = t.z;
          }
        }
        const vaporized: Array<{ x: number; z: number }> = [];
        for (const t of grid.tiles) {
          if (Math.hypot(t.x - bestX, t.z - bestZ) <= 4.5) {
            if (t.fluidDepth > 0.05) vaporized.push({ x: t.x, z: t.z });
            t.fluidDepth = 0;
          }
        }
        for (const e of enemySys.enemies) {
          if (Math.hypot(e.x - bestX, e.z - bestZ) <= 4.5) {
            applyDamageToEnemy(e, { amount: 260, type: 'electricity', isAoE: true }, mods, grid, enemySys.enemies);
            e.stunTimer = Math.max(e.stunTimer, 2.0);
          }
        }
        this.powerCooldown = 14;
        return {
          ok: true,
          message: 'BLACKOUT SURGE // Fluid vaporized!',
          target: { x: bestX, z: bestZ, radius: 4.5 },
          vaporized,
        };
      } else {
        this.overclockTimer = 7.0;
        this.overheatPenaltyTimer = 10.0;
        this.powerCooldown = 16;
        return { ok: true, message: 'CORRUPTED OVERCLOCK // +80% Tower Speed!' };
      }
    }

    // Light powers
    if (zone !== 'light') {
      return { ok: false, message: 'Save Credits above 70% Resonance to unlock Light Powers' };
    }
    if (power === 'solar_flare') {
      // Hits highest-density cluster + strips cloaks
      const { x: targetX, z: targetZ } = findDensestEnemyCluster(
        enemySys.enemies,
        4.5,
        grid.corePos
      );
      for (const e of enemySys.enemies) {
        if (Math.hypot(e.x - targetX, e.z - targetZ) <= 4.5) {
          e.revealedTimer = Math.max(e.revealedTimer, 4.0);
          applyDamageToEnemy(
            e,
            { amount: 340, type: 'fire', dotDps: 30, dotDuration: 3.5, isAoE: true },
            mods,
            grid,
            enemySys.enemies
          );
        }
      }
      this.value = Math.max(45, this.value - 22);
      this.powerCooldown = 14;
      return {
        ok: true,
        message: 'SOLAR FLARE // Orbital beam discharged!',
        target: { x: targetX, z: targetZ, radius: 4.5 },
      };
    }

    // hardlight_restoration
    grid.repairTerrain(12, 12, 24, 0.55);
    towerSys.cleanseAllEmp();
    this.value = Math.max(45, this.value - 20);
    this.powerCooldown = 15;
    return { ok: true, message: 'HARDLIGHT RESTORATION // Terrain & shields repaired!' };
  }
}
