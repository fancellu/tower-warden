import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { EnemySystem } from '../EnemySystem';
import { GridMap } from '../GridMap';
import { WaveDirector } from '../WaveDirector';

describe('WaveDirector sector completion', () => {
  it('marks sectorComplete true BEFORE invoking onWaveCleared on final wave', () => {
    const sector = SECTORS[0];
    const grid = new GridMap(sector);
    const enemies = new EnemySystem();
    const director = new WaveDirector();

    // Fast-forward to the final wave index
    director.currentWaveIndex = sector.waves.length - 2;
    const startRes = director.startNextWave(sector);
    expect(startRes.started).toBe(true);
    expect(director.currentWaveIndex).toBe(sector.waves.length - 1);

    // Advance enough time to flush spawnQueue, then clear enemies
    for (let i = 0; i < 40; i++) {
      director.update(1.0, sector, grid, enemies, () => {});
    }
    enemies.enemies = [];

    let observedCompleteInsideCallback = false;
    director.update(0.1, sector, grid, enemies, () => {
      observedCompleteInsideCallback = director.sectorComplete;
    });

    expect(director.sectorComplete).toBe(true);
    expect(observedCompleteInsideCallback).toBe(true);
  });
});
