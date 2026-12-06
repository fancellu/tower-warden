import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { DEFAULT_META_MODIFIERS } from '../CombatSystem';
import { EnemySystem } from '../EnemySystem';
import { FluidFlowField } from '../FluidFlowField';
import { GridMap } from '../GridMap';
import { TowerSystem } from '../TowerSystem';

describe('FluidFlowField & Terrain Erosion', () => {
  it('computes valid flow vectors from every spawn toward core in all 5 sectors', () => {
    for (const sector of SECTORS) {
      const grid = new GridMap(sector);
      const flow = new FluidFlowField(grid.size);
      flow.recompute(grid);

      const coreDist = flow.getDistance(grid, grid.corePos.x, grid.corePos.z);
      expect(coreDist).toBe(0);
      expect(grid.spawns.length).toBeGreaterThan(0);
      for (const spawn of grid.spawns) {
        const spawnDist = flow.getDistance(grid, spawn.x, spawn.z);
        expect(spawnDist, `${sector.id} (${spawn.x},${spawn.z})`).toBeLessThan(200);
        expect(spawnDist).toBeGreaterThan(5);
      }
    }
  });

  it('pools fluid against a Hardlight barrier and erodes adjacent ridge to breach', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    const towers = new TowerSystem();
    flow.recompute(grid);

    // Place a Hardlight Pylon on path tile (6, 2)
    const placed = towers.placeTower('hardlight', 6, 2, grid, 500, DEFAULT_META_MODIFIERS);
    expect(placed.tower).not.toBeNull();
    flow.recompute(grid);

    const barrierTile = grid.get(6, 2)!;
    expect(barrierTile.barrierActive).toBe(true);
    expect(barrierTile.barrierHp).toBeGreaterThan(0);

    // Wall at (7, 4) adjacent to path at (7, 2) or ridge at (5, 6) adjacent to path at (5, 8)
    // In Sector 0 row 4 col 7 is 'W', row 3 col 7 is '.' — let's use wall (7, 4) and flood (7, 5) or (7, 8) -> wait: row 8 has P at 5..14, row 7 has R at 5 and R at 12, row 6 has R at 5 and R at 12!
    // So path (5, 8) is directly adjacent to ridge (5, 7)!
    const ridgeTile = grid.get(5, 7)!;
    expect(grid.isErodible(5, 7)).toBe(true);

    const floodTile = grid.get(5, 8)!;
    floodTile.fluidDepth = 2.6;

    let breached = false;
    for (let step = 0; step < 60; step++) {
      if (flow.stepFluidAndErosion(grid, 0.5, 1.0, 0)) {
        breached = true;
      }
      floodTile.fluidDepth = 2.6;
    }

    expect(breached).toBe(true);
    expect(ridgeTile.kind).toBe('breached');
    expect(ridgeTile.integrity).toBe(0);
  });

  it('allows spillover across flooded low ridges when fluid exceeds threshold', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    const ridge = grid.get(5, 7)!; // ridge adjacent to path (5, 8)
    expect(ridge.kind).toBe('ridge');

    flow.recompute(grid);
    const distBefore = flow.getDistance(grid, 5, 7);
    expect(distBefore).toBeGreaterThan(10000);

    ridge.fluidDepth = 1.8;
    flow.recompute(grid);
    const distAfter = flow.getDistance(grid, 5, 7);
    expect(distAfter).toBeLessThan(1000);
  });

  it('keeps ground enemies strictly on passable road tiles around 90-degree turns', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    const enemies = new EnemySystem();
    flow.recompute(grid);

    const spawn = grid.spawns[0];
    const runner = enemies.spawn('skimmer', spawn.x, spawn.z, 1);

    // Simulate 160 steps (16 seconds at 3.1 tiles/s -> traverses multiple 90-deg turns)
    for (let i = 0; i < 160; i++) {
      enemies.update(
        0.1,
        grid,
        flow,
        DEFAULT_META_MODIFIERS,
        () => {},
        () => {},
        () => {}
      );
      if (runner.reachedCore) break;
      const gx = Math.round(runner.x);
      const gz = Math.round(runner.z);
      expect(grid.isGroundPassable(gx, gz)).toBe(true);
    }
  });
});
