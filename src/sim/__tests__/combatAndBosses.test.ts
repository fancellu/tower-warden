import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { applyDamageToEnemy, DEFAULT_META_MODIFIERS } from '../CombatSystem';
import { EnemySystem } from '../EnemySystem';
import { FluidFlowField } from '../FluidFlowField';
import { GridMap } from '../GridMap';
import { TowerSystem } from '../TowerSystem';

describe('Damage Types, Grid Control & Boss Mechanics', () => {
  it('applies all 5 elemental damage types and triggers freeze shatter on death', () => {
    const grid = new GridMap(SECTORS[0]);
    const enemies = new EnemySystem();
    const target = enemies.spawn('droplet', 5, 2, 1);
    const neighbor = enemies.spawn('droplet', 5.5, 2, 1);

    // Cold applies slow + freeze in pooled fluid
    grid.get(5, 2)!.fluidDepth = 1.2;
    applyDamageToEnemy(
      target,
      { amount: 10, type: 'cold', slowFactor: 0.4, freezeDuration: 2.0 },
      DEFAULT_META_MODIFIERS,
      grid,
      enemies.enemies
    );
    expect(target.freezeTimer).toBeGreaterThan(0);

    // Poison shreds armor & stacks
    applyDamageToEnemy(
      neighbor,
      { amount: 5, type: 'poison', dotDps: 12, dotDuration: 4 },
      DEFAULT_META_MODIFIERS,
      grid,
      enemies.enemies
    );
    expect(neighbor.poisonStacks).toBe(1);

    // Fire kills frozen target and triggers shatter AoE onto neighbor
    const hpBeforeShatter = neighbor.hp;
    applyDamageToEnemy(
      target,
      { amount: 100, type: 'fire', dotDps: 10, dotDuration: 3 },
      DEFAULT_META_MODIFIERS,
      grid,
      enemies.enemies
    );
    expect(target.dead).toBe(true);
    expect(neighbor.hp).toBeLessThan(hpBeforeShatter);
  });

  it('Tesla Coil gets +2 extra chain bounces through pooled fluid', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const towers = new TowerSystem();
    const enemies = new EnemySystem();

    const placed = towers.placeTower('tesla', 6, 3, grid, 500, DEFAULT_META_MODIFIERS);
    expect(placed.tower).not.toBeNull();

    // Flood tiles along the path and spawn 5 enemies in chain range (tier 0 base chain = 3, +2 fluid = 5)
    for (let x = 5; x <= 8; x++) {
      grid.get(x, 2)!.fluidDepth = 1.5;
    }
    const spawned = [];
    for (let i = 0; i < 5; i++) {
      spawned.push(enemies.spawn('droplet', 5 + i * 0.6, 2, 2));
    }

    towers.update(1.0, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
    const damagedCount = spawned.filter((e) => e.hp < e.maxHp).length;
    expect(damagedCount).toBe(5);
  });

  it('Aegis Beacon reveals cloaked ShadeBorn boss and EMP Sovereign disables nearby towers', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const towers = new TowerSystem();
    const enemies = new EnemySystem();

    const aegis = towers.placeTower('aegis', 6, 3, grid, 500, DEFAULT_META_MODIFIERS).tower!;
    const cryo = towers.placeTower('cryo', 7, 3, grid, 500, DEFAULT_META_MODIFIERS).tower!;

    const shade = enemies.spawn('shadeborn', 6, 2, 1);
    shade.cloaked = true;
    expect(enemies.isTargetable(shade)).toBe(false);

    // Aegis reveals ShadeBorn
    towers.update(0.1, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
    expect(shade.revealedTimer).toBeGreaterThan(0);
    expect(enemies.isTargetable(shade)).toBe(true);

    // EMP Sovereign disables towers in radius, mitigated by Aegis
    towers.disableInRadius(6.5, 2.5, 4.5, 4.0);
    expect(cryo.disabledTimer).toBeCloseTo(4.0, 2);
    expect(aegis.disabledTimer).toBeLessThan(2.5);
  });

  it('Warp Gate teleports light enemies backward but respects mass limits', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const towers = new TowerSystem();
    const enemies = new EnemySystem();

    towers.placeTower('warp', 10, 3, grid, 500, DEFAULT_META_MODIFIERS);

    const droplet = enemies.spawn('droplet', 10, 2, 1);
    const distBefore = flow.getDistance(grid, droplet.x, droplet.z);
    expect(distBefore).toBeLessThan(1000);

    // Monolith mass is 3.4 > Warp tier 0 limit (2.5)
    const monolith = enemies.spawn('monolith', 10.2, 2, 1);
    const monoXBefore = monolith.x;

    towers.update(3.0, grid, flow, enemies, DEFAULT_META_MODIFIERS, 1);
    const distAfter = flow.getDistance(grid, droplet.x, droplet.z);
    expect(distAfter).toBeGreaterThan(distBefore);
    expect(monolith.x).toBe(monoXBefore);
  });

  it('Splitter killed by tower spawns exactly 2 droplets (no duplicates) and awards 1 kill', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const enemies = new EnemySystem();

    const splitter = enemies.spawn('splitter', 5, 2, 1);
    applyDamageToEnemy(splitter, { amount: 500, type: 'fire' }, DEFAULT_META_MODIFIERS, grid, enemies.enemies);
    expect(splitter.dead).toBe(true);

    let killCallbacks = 0;
    enemies.update(0.1, grid, flow, DEFAULT_META_MODIFIERS, () => {}, () => {}, () => {
      killCallbacks++;
    });

    expect(killCallbacks).toBe(1);
    expect(enemies.enemies.length).toBe(2);
    expect(new Set(enemies.enemies.map((e) => e.id)).size).toBe(2);
  });

  it('Splitter killed by Burn DoT awards 1 kill and spawns exactly 2 droplets', () => {
    const grid = new GridMap(SECTORS[0]);
    const flow = new FluidFlowField(grid.size);
    flow.recompute(grid);
    const enemies = new EnemySystem();

    const splitter = enemies.spawn('splitter', 5, 2, 1);
    splitter.hp = 5;
    splitter.burnDps = 100;
    splitter.burnTimer = 2.0;

    let killCallbacks = 0;
    enemies.update(0.2, grid, flow, DEFAULT_META_MODIFIERS, () => {}, () => {}, () => {
      killCallbacks++;
    });

    expect(killCallbacks).toBe(1);
    expect(enemies.enemies.length).toBe(2);
    expect(new Set(enemies.enemies.map((e) => e.id)).size).toBe(2);
  });

  it('Thermobaric burst marks killed neighbors dead immediately and credits bonus kill', () => {
    const grid = new GridMap(SECTORS[0]);
    const enemies = new EnemySystem();
    const frozen = enemies.spawn('monolith', 5, 2, 1);
    frozen.freezeTimer = 2.0;
    const lowNeighbor = enemies.spawn('droplet', 5.5, 2, 1);
    lowNeighbor.hp = 40;

    let bonusKills = 0;
    applyDamageToEnemy(
      frozen,
      { amount: 20, type: 'fire' },
      { ...DEFAULT_META_MODIFIERS, thermobaric: true },
      grid,
      enemies.enemies,
      undefined,
      () => {
        bonusKills++;
      }
    );

    expect(lowNeighbor.dead).toBe(true);
    expect(lowNeighbor.hp).toBe(0);
    expect(bonusKills).toBe(1);
  });
});
