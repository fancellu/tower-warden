import { describe, expect, it } from 'vitest';
import { buildCost, ECONOMY } from '../../data/economy';
import { SECTORS } from '../../data/sectors';
import { TOWER_DEFS } from '../../data/towers';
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

describe('Build tax', () => {
  it('raises the build price with every tower owned, but not upgrade prices', () => {
    const game = new HeadlessGame(0);
    game.credits = 10000;
    const base = TOWER_DEFS.cryo.tiers[0].cost;
    expect(game.towers.buildCost('cryo')).toBe(base);
    expect(game.place('cryo', 6, 6)).toBe(true);
    expect(game.place('cryo', 7, 6)).toBe(true);
    expect(game.towers.buildCost('cryo')).toBe(buildCost(base, 2));
    expect(game.towers.buildCost('cryo')).toBeGreaterThan(base);

    const before = game.credits;
    game.upgrade(game.towers.towers[0].id);
    expect(before - game.credits).toBe(TOWER_DEFS.cryo.tiers[1].cost);
  });
});

describe('Tower limit', () => {
  it('refuses builds past maxTowers', () => {
    const game = new HeadlessGame(0);
    for (const id of ['tesla', 'cryo'] as const) game.meta.unlockTower(id);
    game.credits = 1e7;
    let placed = 0;
    for (const t of game.grid.tiles) {
      if (placed >= ECONOMY.maxTowers + 3) break;
      if (game.grid.canPlaceTower(t.x, t.z, 'cryo') && game.place('cryo', t.x, t.z)) placed++;
    }
    expect(game.towers.towers).toHaveLength(ECONOMY.maxTowers);
    const res = game.towers.placeTower('cryo', 6, 6, game.grid, 1e7, game.combat);
    expect(res.tower).toBeNull();
    expect(res.reason).toMatch(/limit/i);
  });
});
