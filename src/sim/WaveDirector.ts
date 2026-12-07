import type { EnemyId } from '../data/enemies';
import type { SectorDef, WaveDef } from '../data/sectors';
import type { EnemySystem } from './EnemySystem';
import type { GridMap } from './GridMap';

interface ScheduledSpawn {
  enemyId: EnemyId;
  timeRemaining: number;
  spawnIdx: number;
}

export class WaveDirector {
  public currentWaveIndex = -1; // -1 = pre-wave 1
  public waveActive = false;
  public intermissionTimer = 6.0;
  public sectorComplete = false;
  private spawnQueue: ScheduledSpawn[] = [];
  private spawnCounter = 0;

  public getCurrentWave(sector: SectorDef): WaveDef | null {
    if (this.currentWaveIndex < 0 || this.currentWaveIndex >= sector.waves.length) return null;
    return sector.waves[this.currentWaveIndex];
  }

  public startNextWave(sector: SectorDef): { started: boolean; wave: WaveDef | null; earlyBonus: number } {
    if (this.waveActive || this.sectorComplete) {
      return { started: false, wave: null, earlyBonus: 0 };
    }
    const nextIdx = this.currentWaveIndex + 1;
    if (nextIdx >= sector.waves.length) {
      this.sectorComplete = true;
      return { started: false, wave: null, earlyBonus: 0 };
    }

    const earlyBonus = this.currentWaveIndex >= 0 ? Math.round(this.intermissionTimer * 4) : 0;
    this.currentWaveIndex = nextIdx;
    const wave = sector.waves[nextIdx];
    this.waveActive = true;
    this.spawnQueue = [];

    for (const group of wave.groups) {
      for (let i = 0; i < group.count; i++) {
        this.spawnQueue.push({
          enemyId: group.enemyId,
          timeRemaining: group.delay + i * group.interval,
          spawnIdx: this.spawnCounter++,
        });
      }
    }

    return { started: true, wave, earlyBonus };
  }

  public update(
    dt: number,
    sector: SectorDef,
    grid: GridMap,
    enemySys: EnemySystem,
    onWaveCleared: (wave: WaveDef) => void,
    /** Called when the intermission countdown launches the next wave by itself. */
    onAutoStart?: (wave: WaveDef) => void
  ): void {
    if (this.sectorComplete) return;

    if (!this.waveActive) {
      // Auto-countdown only after wave 1 has started, or let player launch wave 1 anytime
      if (this.currentWaveIndex >= 0) {
        this.intermissionTimer -= dt;
        if (this.intermissionTimer <= 0) {
          const res = this.startNextWave(sector);
          if (res.started && res.wave) onAutoStart?.(res.wave);
        }
      }
      return;
    }

    const hpMultiplier = (1 + this.currentWaveIndex * 0.14 + sector.index * 0.2) * sector.enemyHpMult;
    const remaining: ScheduledSpawn[] = [];
    for (const item of this.spawnQueue) {
      item.timeRemaining -= dt;
      if (item.timeRemaining <= 0) {
        const sp = grid.spawns[item.spawnIdx % Math.max(1, grid.spawns.length)] ?? { x: 2, z: 2 };
        enemySys.spawn(item.enemyId, sp.x, sp.z, hpMultiplier);
      } else {
        remaining.push(item);
      }
    }
    this.spawnQueue = remaining;

    if (this.spawnQueue.length === 0 && enemySys.enemies.length === 0) {
      this.waveActive = false;
      this.intermissionTimer = 8.0;
      const cleared = sector.waves[this.currentWaveIndex];
      if (this.currentWaveIndex >= sector.waves.length - 1) {
        this.sectorComplete = true;
      }
      if (cleared) onWaveCleared(cleared);
    }
  }
}
