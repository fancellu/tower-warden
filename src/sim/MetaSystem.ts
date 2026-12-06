import {
  findMergeResult,
  META_MODULES,
  SLOT_UNLOCK_COSTS,
  type MetaModuleDef,
} from '../data/metaModules';
import { STARTER_TOWER_IDS, TOWER_DEFS, type TowerId } from '../data/towers';
import { DEFAULT_META_MODIFIERS, type MetaCombatModifiers } from './CombatSystem';

export interface MetaSaveState {
  shards: number;
  activeSlotsUnlocked: number; // 1..4
  passiveSlotsUnlocked: number; // 1..4
  ownedModuleIds: string[]; // unequipped inventory (duplicates allowed by multiple entries)
  equippedActive: Array<string | null>; // length = activeSlotsUnlocked
  equippedPassive: Array<string | null>; // length = passiveSlotsUnlocked
  clearedSectors: string[];
  unlockedTowers: TowerId[];
}

const STORAGE_KEY = 'tower-warden-meta-v1';

export function createInitialMetaState(): MetaSaveState {
  return {
    shards: 40, // enough to buy a starter chip or save toward a 2nd slot
    activeSlotsUnlocked: 1,
    passiveSlotsUnlocked: 1,
    ownedModuleIds: [],
    equippedActive: [null],
    equippedPassive: [null],
    clearedSectors: [],
    unlockedTowers: [...STARTER_TOWER_IDS],
  };
}

export class MetaSystem {
  public state: MetaSaveState;
  public version = 1;

  constructor(initial?: MetaSaveState) {
    this.state = initial ? structuredClone(initial) : this.loadFromStorage();
    if (!Array.isArray(this.state.unlockedTowers) || this.state.unlockedTowers.length === 0) {
      this.state.unlockedTowers = [...STARTER_TOWER_IDS];
    }
  }

  public loadFromStorage(): MetaSaveState {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as MetaSaveState;
          if (
            typeof parsed.shards === 'number' &&
            typeof parsed.activeSlotsUnlocked === 'number' &&
            typeof parsed.passiveSlotsUnlocked === 'number'
          ) {
            if (!Array.isArray(parsed.unlockedTowers) || parsed.unlockedTowers.length === 0) {
              parsed.unlockedTowers = [...STARTER_TOWER_IDS];
            }
            return parsed;
          }
        }
      }
    } catch {
      // Ignore corrupt storage and fall back
    }
    return createInitialMetaState();
  }

  public isTowerUnlocked(towerId: TowerId): boolean {
    return this.state.unlockedTowers.includes(towerId);
  }

  public unlockTower(towerId: TowerId): boolean {
    if (this.state.unlockedTowers.includes(towerId)) return false;
    this.state.unlockedTowers.push(towerId);
    this.saveToStorage();
    return true;
  }

  public purchaseTowerUnlock(towerId: TowerId): { ok: boolean; reason?: string } {
    if (this.isTowerUnlocked(towerId)) {
      return { ok: false, reason: 'Already unlocked' };
    }
    const def = TOWER_DEFS[towerId];
    if (this.state.shards < def.unlockShardCost) {
      return { ok: false, reason: `Need ${def.unlockShardCost} Shards` };
    }
    this.state.shards -= def.unlockShardCost;
    this.state.unlockedTowers.push(towerId);
    this.saveToStorage();
    return { ok: true };
  }

  public saveToStorage(): void {
    this.version++;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage quota issues
    }
  }

  public addShards(amount: number): void {
    this.state.shards += Math.max(0, Math.round(amount));
    this.saveToStorage();
  }

  public markSectorCleared(sectorId: string): void {
    if (!this.state.clearedSectors.includes(sectorId)) {
      this.state.clearedSectors.push(sectorId);
      this.saveToStorage();
    }
  }

  public unlockSlot(kind: 'active' | 'passive'): { ok: boolean; reason?: string } {
    const current =
      kind === 'active' ? this.state.activeSlotsUnlocked : this.state.passiveSlotsUnlocked;
    if (current >= 4) return { ok: false, reason: 'Maximum 4 slots already unlocked' };

    const nextSlot = current + 1;
    const cost = SLOT_UNLOCK_COSTS[nextSlot] ?? 150;
    if (this.state.shards < cost) {
      return { ok: false, reason: `Need ${cost} Shards to unlock slot ${nextSlot}` };
    }

    this.state.shards -= cost;
    if (kind === 'active') {
      this.state.activeSlotsUnlocked = nextSlot;
      this.state.equippedActive.push(null);
    } else {
      this.state.passiveSlotsUnlocked = nextSlot;
      this.state.equippedPassive.push(null);
    }
    this.saveToStorage();
    return { ok: true };
  }

  public buyModule(moduleId: string): { ok: boolean; reason?: string } {
    const mod = META_MODULES[moduleId];
    if (!mod || mod.tier !== 'base') return { ok: false, reason: 'Invalid base module' };
    if (this.state.shards < mod.costShards) {
      return { ok: false, reason: `Need ${mod.costShards} Shards` };
    }
    this.state.shards -= mod.costShards;

    // Auto-equip if there is an empty slot of matching kind
    const slots = mod.kind === 'active' ? this.state.equippedActive : this.state.equippedPassive;
    const emptyIdx = slots.findIndex((s) => s === null);
    if (emptyIdx !== -1) {
      slots[emptyIdx] = moduleId;
    } else {
      this.state.ownedModuleIds.push(moduleId);
    }
    this.saveToStorage();
    return { ok: true };
  }

  public equipFromInventory(invIndex: number, slotIndex: number): boolean {
    const moduleId = this.state.ownedModuleIds[invIndex];
    const mod = moduleId ? META_MODULES[moduleId] : undefined;
    if (!mod) return false;

    const slots = mod.kind === 'active' ? this.state.equippedActive : this.state.equippedPassive;
    if (slotIndex < 0 || slotIndex >= slots.length) return false;

    const previous = slots[slotIndex];
    slots[slotIndex] = moduleId;
    this.state.ownedModuleIds.splice(invIndex, 1);
    if (previous) {
      this.state.ownedModuleIds.push(previous);
    }
    this.saveToStorage();
    return true;
  }

  public unequipSlot(kind: 'active' | 'passive', slotIndex: number): boolean {
    const slots = kind === 'active' ? this.state.equippedActive : this.state.equippedPassive;
    const modId = slots[slotIndex];
    if (!modId) return false;
    slots[slotIndex] = null;
    this.state.ownedModuleIds.push(modId);
    this.saveToStorage();
    return true;
  }

  /**
   * Sell any owned or equipped module for 85% Shard refund to free up slots and pivot builds.
   */
  public sellEquipped(kind: 'active' | 'passive', slotIndex: number): number {
    const slots = kind === 'active' ? this.state.equippedActive : this.state.equippedPassive;
    const modId = slots[slotIndex];
    if (!modId) return 0;
    const mod = META_MODULES[modId];
    const refund = Math.round((mod?.costShards ?? 20) * 0.85);
    slots[slotIndex] = null;
    this.state.shards += refund;
    this.saveToStorage();
    return refund;
  }

  public sellInventory(invIndex: number): number {
    const modId = this.state.ownedModuleIds[invIndex];
    if (!modId) return 0;
    const mod = META_MODULES[modId];
    const refund = Math.round((mod?.costShards ?? 20) * 0.85);
    this.state.ownedModuleIds.splice(invIndex, 1);
    this.state.shards += refund;
    this.saveToStorage();
    return refund;
  }

  /**
   * Merge two compatible modules (from equipped slots or inventory) into an Evolved Module.
   * Frees up the second slot if both were equipped!
   */
  public mergeModules(
    sourceA: { area: 'active' | 'passive' | 'inventory'; index: number },
    sourceB: { area: 'active' | 'passive' | 'inventory'; index: number }
  ): { ok: boolean; evolved?: MetaModuleDef; reason?: string } {
    if (sourceA.area === sourceB.area && sourceA.index === sourceB.index) {
      return { ok: false, reason: 'Select two distinct modules to merge' };
    }

    const idA = this.peekModule(sourceA);
    const idB = this.peekModule(sourceB);
    if (!idA || !idB) return { ok: false, reason: 'Missing module for merge' };

    const result = findMergeResult(idA, idB);
    if (!result) return { ok: false, reason: 'No evolution recipe for this pair' };

    // Remove higher inventory index first if both are in inventory
    if (sourceA.area === 'inventory' && sourceB.area === 'inventory') {
      const hi = Math.max(sourceA.index, sourceB.index);
      const lo = Math.min(sourceA.index, sourceB.index);
      this.state.ownedModuleIds.splice(hi, 1);
      this.state.ownedModuleIds.splice(lo, 1);
    } else {
      this.clearSource(sourceA);
      this.clearSource(sourceB);
    }

    // Place evolved module into matching slot if free, otherwise inventory
    const slots = result.kind === 'active' ? this.state.equippedActive : this.state.equippedPassive;
    const emptyIdx = slots.findIndex((s) => s === null);
    if (emptyIdx !== -1) {
      slots[emptyIdx] = result.id;
    } else {
      this.state.ownedModuleIds.push(result.id);
    }

    this.saveToStorage();
    return { ok: true, evolved: result };
  }

  /**
   * Split an evolved module back into its two base chips so the player can pivot freely.
   */
  public unmergeModule(
    source: { area: 'active' | 'passive' | 'inventory'; index: number }
  ): boolean {
    const id = this.peekModule(source);
    if (!id) return false;
    const mod = META_MODULES[id];
    if (!mod || mod.tier !== 'evolved' || !mod.recipe) return false;

    this.clearSource(source);
    const [r1, r2] = mod.recipe;
    this.state.ownedModuleIds.push(r1, r2);
    this.saveToStorage();
    return true;
  }

  private peekModule(source: { area: 'active' | 'passive' | 'inventory'; index: number }): string | null {
    if (source.area === 'active') return this.state.equippedActive[source.index] ?? null;
    if (source.area === 'passive') return this.state.equippedPassive[source.index] ?? null;
    return this.state.ownedModuleIds[source.index] ?? null;
  }

  private clearSource(source: { area: 'active' | 'passive' | 'inventory'; index: number }): void {
    if (source.area === 'active') this.state.equippedActive[source.index] = null;
    else if (source.area === 'passive') this.state.equippedPassive[source.index] = null;
    else this.state.ownedModuleIds.splice(source.index, 1);
  }

  public computeModifiers(): {
    combat: MetaCombatModifiers;
    startingCreditMult: number;
    shardRewardMult: number;
  } {
    const combat: MetaCombatModifiers = { ...DEFAULT_META_MODIFIERS };
    let startingCreditMult = 1;
    let shardRewardMult = 1;

    for (const modId of this.state.equippedPassive) {
      if (!modId) continue;
      if (modId === 'cryo_core') {
        combat.coldDamageMult += 0.25;
        combat.freezeBonusDuration += 0.6;
      } else if (modId === 'tesla_capacitor') {
        combat.electricityDamageMult += 0.2;
        combat.bonusChainCount += 1;
      } else if (modId === 'resin_mastery') {
        combat.slowBonus += 0.15;
        combat.resinResistanceBonus += 0.15;
      } else if (modId === 'hardlight_aegis') {
        combat.hardlightHpMult += 0.4;
        combat.hardlightRegenRate = Math.max(combat.hardlightRegenRate, 0.06);
      } else if (modId === 'shard_miner') {
        startingCreditMult += 0.2;
        shardRewardMult += 0.25;
      } else if (modId === 'napalm_catalyst') {
        combat.dotDamageMult += 0.25;
      } else if (modId === 'superconductor_grid') {
        combat.coldDamageMult += 0.25;
        combat.electricityDamageMult += 0.25;
        combat.bonusChainCount += 2;
        combat.superconductor = true;
      } else if (modId === 'synth_bastion') {
        combat.hardlightHpMult += 0.7;
        combat.hardlightRegenRate = Math.max(combat.hardlightRegenRate, 0.08);
        combat.hardlightReflect += 24;
        combat.resinResistanceBonus += 0.3;
      } else if (modId === 'thermobaric_virus') {
        combat.coldDamageMult += 0.25;
        combat.dotDamageMult += 0.25;
        combat.thermobaric = true;
      }
    }

    return { combat, startingCreditMult, shardRewardMult };
  }
}
