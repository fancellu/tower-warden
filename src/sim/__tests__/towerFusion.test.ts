import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import type { TowerId } from '../../data/towers';
import { DEFAULT_META_MODIFIERS } from '../CombatSystem';
import { EnemySystem } from '../EnemySystem';
import { FluidFlowField } from '../FluidFlowField';
import { GridMap } from '../GridMap';
import { TowerSystem } from '../TowerSystem';

const noop = () => {};
const DT = 1 / 60;
const RICH = 99999;

function setup() {
  const grid = new GridMap(SECTORS[0]);
  const flow = new FluidFlowField(grid.size);
  flow.recompute(grid);
  return { grid, flow, towers: new TowerSystem(), enemies: new EnemySystem() };
}

function maxTower(towers: TowerSystem, grid: GridMap, id: TowerId, x: number, z: number) {
  const t = towers.placeTower(id, x, z, grid, RICH, DEFAULT_META_MODIFIERS).tower!;
  expect(t).not.toBeNull();
  towers.upgradeTower(t.id, grid, RICH, DEFAULT_META_MODIFIERS);
  towers.upgradeTower(t.id, grid, RICH, DEFAULT_META_MODIFIERS);
  expect(t.tier).toBe(2);
  return t;
}

describe('Tower fusion', () => {
  it('fuses two adjacent max-tier towers into their evolution and frees the second tile', () => {
    const { grid, towers } = setup();
    // Sector 01 pads (6,6) and (7,6) sit side by side inside the walled block
    const cryo = maxTower(towers, grid, 'cryo', 6, 6);
    const tesla = maxTower(towers, grid, 'tesla', 7, 6);
    const spent = cryo.totalSpent + tesla.totalSpent;

    expect(towers.fusionRecipe(cryo, tesla)?.result).toBe('cryoarc');
    const res = towers.fuseTowers(cryo.id, tesla.id, grid, RICH);

    expect(res.tower?.def.id).toBe('cryoarc');
    expect(res.tower?.x).toBe(6);
    expect(towers.towers).toHaveLength(1);
    expect(res.tower!.totalSpent).toBe(spent + res.cost);
    expect(grid.get(6, 6)!.towerInstanceId).toBe(res.tower!.id);
    expect(grid.get(7, 6)!.towerInstanceId).toBeNull();
    expect(grid.get(7, 6)!.kind).toBe(grid.get(7, 6)!.baseKind);
  });

  it('refuses towers below max tier, non-adjacent pairs, unknown pairs and short funds', () => {
    const { grid, towers } = setup();
    const cryo = maxTower(towers, grid, 'cryo', 6, 6);
    const lowTesla = towers.placeTower('tesla', 7, 6, grid, RICH, DEFAULT_META_MODIFIERS).tower!;
    expect(towers.fusionRecipe(cryo, lowTesla)).toBeNull();

    const farTesla = maxTower(towers, grid, 'tesla', 9, 6);
    expect(towers.fusionRecipe(cryo, farTesla)).toBeNull();

    const cryo2 = maxTower(towers, grid, 'cryo', 6, 7);
    expect(towers.fusionRecipe(cryo, cryo2)).toBeNull();

    towers.upgradeTower(lowTesla.id, grid, RICH, DEFAULT_META_MODIFIERS);
    towers.upgradeTower(lowTesla.id, grid, RICH, DEFAULT_META_MODIFIERS);
    expect(towers.fuseTowers(cryo.id, lowTesla.id, grid, 10).tower).toBeNull();
    expect(towers.towers).toHaveLength(4);
  });

  it('Mobius Gate takes the pylon\'s lane tile, stops blocking it, and loops each enemy at most three times', () => {
    const { grid, flow, towers, enemies } = setup();
    // Lane row 8 runs west from x=14; pad (8,7) sits just north of lane tile (8,8)
    const warp = maxTower(towers, grid, 'warp', 8, 7);
    const pylon = maxTower(towers, grid, 'hardlight', 8, 8);
    const res = towers.fuseTowers(warp.id, pylon.id, grid, RICH);
    expect(res.tower?.def.id).toBe('mobius');
    expect(res.tower?.x).toBe(8);
    expect(res.tower?.z).toBe(8);
    expect(grid.get(8, 8)!.barrierActive).toBe(false);
    flow.recompute(grid);
    expect(grid.isGroundPassable(8, 8)).toBe(true);

    const e = enemies.spawn('droplet', 11, 8, 50);
    let flings = 0;
    let last = { x: e.x, z: e.z };
    let passed = false;
    for (let i = 0; i < 60 * 60 && !passed; i++) {
      towers.update(DT, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
      enemies.update(DT, grid, flow, DEFAULT_META_MODIFIERS, noop, noop, noop);
      if (Math.hypot(e.x - last.x, e.z - last.z) > 1.5) flings++;
      last = { x: e.x, z: e.z };
      passed = Math.abs(e.z - 8) < 0.3 && e.x <= 6.5;
    }
    // Three loops back up the lane, then it is let through
    expect(flings).toBe(3);
    expect(e.x).toBeLessThanOrEqual(6.5);
  });

  it('Plasma Railgun pierces every enemy on its line and leaves a burning trail', () => {
    const { grid, flow, towers, enemies } = setup();
    const napalm = maxTower(towers, grid, 'napalm', 9, 7);
    const tesla = maxTower(towers, grid, 'tesla', 10, 7);
    const rail = towers.fuseTowers(napalm.id, tesla.id, grid, RICH).tower!;
    expect(rail.def.id).toBe('railgun');

    // Three held-in-place droplets in a column straight south of the railgun at (9,7)
    const victims = [enemies.spawn('droplet', 9, 9, 50), enemies.spawn('droplet', 9, 10.5, 50), enemies.spawn('droplet', 9, 12, 50)];
    victims.forEach((v) => (v.stunTimer = 99));
    towers.update(DT, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);

    expect(victims.every((v) => v.hp < v.maxHp)).toBe(true);
    expect(towers.hazards.length).toBe(1);
    expect(towers.hazards[0].kind).toBe('fire');
  });

  it('Botnet infection spreads from host to host', () => {
    const { grid, flow, towers, enemies } = setup();
    const malware = maxTower(towers, grid, 'malware', 6, 6);
    const tesla = maxTower(towers, grid, 'tesla', 7, 6);
    const hive = towers.fuseTowers(malware.id, tesla.id, grid, RICH).tower!;
    expect(hive.def.id).toBe('botnet');

    // A tight pack on lane row 8, all frozen in place
    const pack = [6, 7, 8, 9, 10].map((x) => enemies.spawn('sludge', x, 8, 50));
    pack.forEach((p) => (p.stunTimer = 99));
    for (let i = 0; i < 60 * 4; i++) {
      towers.update(DT, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
    }
    expect(towers.infected.size).toBeGreaterThanOrEqual(3);
  });
});
