import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { EnemySystem } from '../EnemySystem';
import { GridMap } from '../GridMap';
import { HeadlessGame } from '../HeadlessGame';
import { WaveDirector } from '../WaveDirector';
import { BOT_PROFILES } from '../bot/BalanceBot';
import { runOnce } from '../bot/runner';

describe('Wave auto-start', () => {
  it('reports waves launched by the intermission countdown, so the engine can unlock towers', () => {
    const sector = SECTORS[0];
    const grid = new GridMap(sector);
    const enemies = new EnemySystem();
    const director = new WaveDirector();
    director.startNextWave(sector);
    for (let i = 0; i < 40; i++) director.update(1.0, sector, grid, enemies, () => {});
    enemies.enemies = [];
    director.update(0.1, sector, grid, enemies, () => {}); // wave 1 cleared, countdown begins

    const started: number[] = [];
    for (let i = 0; i < 20; i++) director.update(1.0, sector, grid, enemies, () => {}, (w) => started.push(w.waveNumber));
    expect(started).toEqual([2]);
  });

  it('headless game unlocks Tesla when wave 2 starts by itself', () => {
    const game = new HeadlessGame(0);
    game.startNextWave();
    expect(game.meta.isTowerUnlocked('tesla')).toBe(false);
    for (let i = 0; i < 30 * 120 && game.waveNumber < 2; i++) {
      game.hp = 99;
      game.step(1 / 30);
    }
    expect(game.waveNumber).toBe(2);
    expect(game.meta.isTowerUnlocked('tesla')).toBe(true);
  });
});

describe('Balance bot', () => {
  it('plays sector 01 to the end deterministically', () => {
    const a = runOnce(0, BOT_PROFILES.expert, 1);
    const b = runOnce(0, BOT_PROFILES.expert, 1);
    expect(a.outcome).toBe('victory');
    expect(a.reachedWave).toBe(10);
    expect(b.hpLeft).toBe(a.hpLeft);
    expect(b.towers).toEqual(a.towers);
  });
});
