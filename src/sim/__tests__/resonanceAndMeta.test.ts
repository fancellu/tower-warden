import { describe, expect, it } from 'vitest';
import { SECTORS } from '../../data/sectors';
import { DEFAULT_META_MODIFIERS } from '../CombatSystem';
import { EnemySystem } from '../EnemySystem';
import { GridMap } from '../GridMap';
import { createInitialMetaState, MetaSystem } from '../MetaSystem';
import { ResonanceSystem } from '../ResonanceSystem';
import { TowerSystem } from '../TowerSystem';

describe('Resonance Light/Dark & Meta Slot Progression', () => {
  it('switches between Dark, Neutral, and Light zones and triggers zone powers', () => {
    const grid = new GridMap(SECTORS[0]);
    const enemies = new EnemySystem();
    const towers = new TowerSystem();
    const res = new ResonanceSystem();

    expect(res.getZone()).toBe('neutral');

    // Spending pulls resonance into Dark (<30)
    res.value = 22;
    expect(res.getZone()).toBe('dark');
    const lightAttempt = res.activatePower('solar_flare', grid, enemies, towers, DEFAULT_META_MODIFIERS);
    expect(lightAttempt.ok).toBe(false);

    grid.get(5, 2)!.fluidDepth = 2.0;
    const darkAttempt = res.activatePower('blackout_surge', grid, enemies, towers, DEFAULT_META_MODIFIERS);
    expect(darkAttempt.ok).toBe(true);
    expect(grid.get(5, 2)!.fluidDepth).toBe(0);

    // High resonance unlocks Light (>70)
    res.powerCooldown = 0;
    res.value = 84;
    expect(res.getZone()).toBe('light');
    grid.applyErosion(7, 4, 0.8);
    const restoreAttempt = res.activatePower(
      'hardlight_restoration',
      grid,
      enemies,
      towers,
      DEFAULT_META_MODIFIERS
    );
    expect(restoreAttempt.ok).toBe(true);
    expect(grid.get(7, 4)!.integrity).toBeGreaterThan(0.9);
  });

  it('starts with 1 Active + 1 Passive slot, unlocks up to 4, sells to pivot, and merges evolutions', () => {
    const meta = new MetaSystem(createInitialMetaState());
    expect(meta.state.activeSlotsUnlocked).toBe(1);
    expect(meta.state.passiveSlotsUnlocked).toBe(1);

    meta.addShards(500);
    // Unlock passive slots up to 4
    expect(meta.unlockSlot('passive').ok).toBe(true);
    expect(meta.unlockSlot('passive').ok).toBe(true);
    expect(meta.unlockSlot('passive').ok).toBe(true);
    expect(meta.unlockSlot('passive').ok).toBe(false); // capped at 4
    expect(meta.state.passiveSlotsUnlocked).toBe(4);

    // Buy Cryo Core (25) and Tesla Capacitor (30), then merge into Superconductor Grid
    expect(meta.buyModule('cryo_core').ok).toBe(true);
    expect(meta.buyModule('tesla_capacitor').ok).toBe(true);
    expect(meta.state.equippedPassive[0]).toBe('cryo_core');
    expect(meta.state.equippedPassive[1]).toBe('tesla_capacitor');

    const mergeRes = meta.mergeModules(
      { area: 'passive', index: 0 },
      { area: 'passive', index: 1 }
    );
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.evolved?.id).toBe('superconductor_grid');
    // Merging freed slot 1!
    expect(meta.state.equippedPassive[0]).toBe('superconductor_grid');
    expect(meta.state.equippedPassive[1]).toBeNull();
    expect(meta.computeModifiers().combat.superconductor).toBe(true);

    // Unmerge splits back into base modules
    expect(meta.unmergeModule({ area: 'passive', index: 0 })).toBe(true);
    expect(meta.state.equippedPassive[0]).toBeNull();
    expect(meta.state.ownedModuleIds).toContain('cryo_core');
    expect(meta.state.ownedModuleIds).toContain('tesla_capacitor');

    // Sell to pivot refunds 85% Shards and removes from inventory
    const shardsBeforeSell = meta.state.shards;
    const refund = meta.sellInventory(0);
    expect(refund).toBeGreaterThan(0);
    expect(meta.state.shards).toBe(shardsBeforeSell + refund);
  });

  it('starts with only starter towers unlocked and unlocks more via waves or Shards', () => {
    const meta = new MetaSystem(createInitialMetaState());
    expect(meta.state.unlockedTowers).toEqual(['cryo', 'napalm']);
    expect(meta.isTowerUnlocked('tesla')).toBe(false);

    // Wave milestone unlock
    expect(meta.unlockTower('tesla')).toBe(true);
    expect(meta.isTowerUnlocked('tesla')).toBe(true);
    expect(meta.unlockTower('tesla')).toBe(false);

    // Early Shard unlock
    const early = meta.purchaseTowerUnlock('warp');
    expect(early.ok).toBe(true);
    expect(meta.isTowerUnlocked('warp')).toBe(true);
  });
});
