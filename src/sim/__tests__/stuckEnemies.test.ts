import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { DEFAULT_META_MODIFIERS } from '../CombatSystem';
import { EnemySystem } from '../EnemySystem';
import { FluidFlowField } from '../FluidFlowField';
import { GridMap } from '../GridMap';
import { TowerSystem } from '../TowerSystem';

const noop = () => {};
const DT = 1 / 60;

describe('Wave soft-lock regressions (enemies that can never die or reach the core)', () => {
  it('a Hardlight Pylon blocking the only lane keeps a route, so enemies push into and break it', () => {
    const grid = new GridMap(SECTORS[1]);
    const flow = new FluidFlowField(grid.size);
    const towers = new TowerSystem();
    const enemies = new EnemySystem();

    // Sector 02's north spawn (2,1) feeds a single lane along row 2 — block it at (6,2)
    expect(towers.placeTower('hardlight', 6, 2, grid, 999, DEFAULT_META_MODIFIERS).tower).not.toBeNull();
    flow.recompute(grid);
    expect(flow.getDistance(grid, 2, 1)).toBeLessThan(1000);

    const e = enemies.spawn('droplet', 2, 1, 1);
    const barrier = grid.get(6, 2)!;
    let reached = false;
    for (let i = 0; i < 60 * 120 && !reached; i++) {
      flow.stepFluidAndErosion(grid, DT);
      towers.update(DT, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
      enemies.update(DT, grid, flow, DEFAULT_META_MODIFIERS, noop, () => (reached = true), noop);
      if (grid.dirtyFlow) flow.recompute(grid);
    }

    expect(barrier.barrierHp).toBe(0);
    expect(reached || e.reachedCore).toBe(true);
  });

  it('a ground enemy standing on a non-passable tile walks back onto the lane', () => {
    const grid = new GridMap(SECTORS[1]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const enemies = new EnemySystem();

    // (2,0) is a build pad directly above spawn (2,1)
    expect(grid.isGroundPassable(2, 0)).toBe(false);
    const e = enemies.spawn('droplet', 2.3, 0, 1);
    for (let i = 0; i < 60 * 3; i++) {
      enemies.update(DT, grid, flow, DEFAULT_META_MODIFIERS, noop, noop, noop);
    }
    expect(grid.isGroundPassable(Math.round(e.x), Math.round(e.z))).toBe(true);
  });

  it('a breach repaired back into a wall under an enemy does not trap it', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    const enemies = new EnemySystem();

    // Wall (7,4) borders open pads; breach it, put an enemy in it, then restore the wall
    expect(grid.get(7, 4)!.kind).toBe('wall');
    grid.breachTile(7, 4);
    const e = enemies.spawn('droplet', 7, 4, 1);
    grid.repairTerrain(7, 4, 1, 1);
    expect(grid.get(7, 4)!.kind).toBe('wall');
    flow.recompute(grid);

    for (let i = 0; i < 60 * 10; i++) {
      enemies.update(DT, grid, flow, DEFAULT_META_MODIFIERS, noop, noop, noop);
    }
    expect(grid.get(Math.round(e.x), Math.round(e.z))!.kind).not.toBe('wall');
  });
});
