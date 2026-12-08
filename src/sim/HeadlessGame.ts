import type { WaveDef } from '../data/sectors';
import type { TowerId } from '../data/towers';
import { GameSimulation, type SimStepHooks } from './GameSimulation';
import { createInitialMetaState, MetaSystem, type MetaSaveState } from './MetaSystem';
import type { ResonancePowerId } from './ResonanceSystem';

/**
 * Headless simulation wrapper for bots and balance studies.
 * Inherits all gameplay rules directly from GameSimulation and adds
 * balance-run telemetry (waveLog, breaches, erosionDone) and study knobs
 * (enemyHpScale, erosionScale).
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

export class HeadlessGame extends GameSimulation {
  public readonly waveLog: WaveLog[] = [];
  /** Every tile that breached, and the wave it happened in. */
  public readonly breaches: { x: number; z: number; wave: number }[] = [];
  /** Total wall/ridge integrity removed by erosion (1 = one tile's worth). */
  public erosionDone = 0;

  private readonly hpScale: number;
  private readonly scaled = new WeakSet<object>();
  private readonly stepHooks: SimStepHooks;

  constructor(sectorIndex: number, opts: HeadlessOptions = {}) {
    super(sectorIndex, new MetaSystem(opts.meta ?? createInitialMetaState()));
    this.hpScale = opts.enemyHpScale ?? 1;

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

    this.stepHooks = {
      onWaveStarted: (wave) => this.recordWaveStart(wave),
      onAfterWaveStep: () => this.applyHpScale(),
      onCoreHit: (coreDmg) => {
        const log = this.waveLog[this.waveLog.length - 1];
        if (log) {
          log.hpLost += coreDmg;
          log.leaks++;
        }
      },
      onAfterEnemyStep: () => this.applyHpScale(),
    };
  }

  private recordWaveStart(wave: WaveDef): void {
    this.waveLog.push({ wave: wave.waveNumber, hpLost: 0, leaks: 0, creditsAtStart: this.credits });
  }

  // ------------------------------------------------------------------ bot convenience API

  public startNextWave(): boolean {
    return this.startWave((wave) => this.recordWaveStart(wave)).started;
  }

  public place(id: TowerId, x: number, z: number): boolean {
    return this.placeTower(id, x, z).tower !== null;
  }

  public upgrade(towerId: string): boolean {
    return this.upgradeTower(towerId).upgraded;
  }

  public fuse(aId: string, bId: string): boolean {
    return this.fuseTowers(aId, bId).tower !== null;
  }

  public power(id?: ResonancePowerId): boolean {
    return this.activateResonancePower(id).result.ok;
  }

  public triggerActive(slotIndex: number): boolean {
    return this.triggerActiveSlot(slotIndex).ok;
  }

  public override step(dt: number): void {
    super.step(dt, this.stepHooks);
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
