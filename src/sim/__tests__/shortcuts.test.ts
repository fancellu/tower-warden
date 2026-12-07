import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { FluidFlowField } from '../FluidFlowField';
import { GridMap } from '../GridMap';

function routes(grid: GridMap): number[] {
  const f = new FluidFlowField(grid.size);
  f.recompute(grid);
  return f.spawnRouteLengths(grid);
}

describe('Shortcut ridges', () => {
  it('every sector has at least one shortcut ridge, and breaching it really shortens a route', () => {
    for (const sector of SECTORS) {
      const grid = new GridMap(sector);
      FluidFlowField.markShortcuts(grid);
      const shortcuts = grid.tiles.filter((t) => t.shortcutGain > 0);
      expect(shortcuts.length, sector.name).toBeGreaterThan(0);
      const before = routes(grid);
      const t = shortcuts[0];
      grid.breachTile(t.x, t.z);
      const after = routes(grid);
      expect(Math.max(...before.map((b, i) => b - after[i])), sector.name).toBeCloseTo(t.shortcutGain, 0);
    }
  });

  it('shortcut ridges erode far slower than ordinary ridges, and not at all with a tower on them', () => {
    const grid = new GridMap(SECTORS[0]);
    FluidFlowField.markShortcuts(grid);
    const shortcut = grid.tiles.find((t) => t.shortcutGain > 0)!;
    const ordinary = grid.get(5, 7)!; // plain ridge beside the first lane
    expect(ordinary.shortcutGain).toBe(0);
    grid.applyErosion(shortcut.x, shortcut.z, 0.5);
    grid.applyErosion(ordinary.x, ordinary.z, 0.5);
    expect(1 - shortcut.integrity).toBeLessThan((1 - ordinary.integrity) * 0.5);
    shortcut.towerInstanceId = 'brace';
    const before = shortcut.integrity;
    grid.applyErosion(shortcut.x, shortcut.z, 0.5);
    expect(shortcut.integrity).toBe(before);
  });

  it('enemies split across two equally long routes instead of all taking the first one found', () => {
    const grid = new GridMap(SECTORS[0]);
    const f = new FluidFlowField(grid.size);
    f.recompute(grid);
    // Wherever a tie exists, odd and even enemy ids must be sent different ways
    for (const t of grid.tiles) {
      const i = grid.idx(t.x, t.z);
      if (f.altDirX[i] === 0 && f.altDirZ[i] === 0) continue;
      const a = f.sampleFlow(grid, t.x, t.z, 0);
      const b = f.sampleFlow(grid, t.x, t.z, 1);
      expect(a.vx !== b.vx || a.vz !== b.vz).toBe(true);
    }
  });
});
