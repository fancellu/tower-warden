import type { DamageType } from '../data/towers';
import type { EnemyInstance } from './EnemySystem';
import type { GridMap } from './GridMap';

export interface MetaCombatModifiers {
  coldDamageMult: number;
  freezeBonusDuration: number;
  electricityDamageMult: number;
  bonusChainCount: number;
  slowBonus: number;
  resinResistanceBonus: number;
  dotDamageMult: number;
  hardlightHpMult: number;
  hardlightRegenRate: number;
  hardlightReflect: number;
  superconductor: boolean;
  thermobaric: boolean;
}

export const DEFAULT_META_MODIFIERS: MetaCombatModifiers = {
  coldDamageMult: 1,
  freezeBonusDuration: 0,
  electricityDamageMult: 1,
  bonusChainCount: 0,
  slowBonus: 0,
  resinResistanceBonus: 0,
  dotDamageMult: 1,
  hardlightHpMult: 1,
  hardlightRegenRate: 0.02,
  hardlightReflect: 0,
  superconductor: false,
  thermobaric: false,
};

export function findDensestEnemyCluster(
  enemies: EnemyInstance[],
  radius: number,
  fallback: { x: number; z: number }
): { x: number; z: number } {
  const active = enemies.filter((e) => !e.dead && !e.reachedCore);
  if (active.length === 0) return fallback;

  let best = active[0];
  let bestNeighbors = -1;
  for (const candidate of active) {
    let count = 0;
    for (const other of active) {
      if (Math.hypot(other.x - candidate.x, other.z - candidate.z) <= radius) {
        count++;
      }
    }
    if (count > bestNeighbors) {
      bestNeighbors = count;
      best = candidate;
    }
  }
  return { x: best.x, z: best.z };
}

export interface DamageEvent {
  amount: number;
  type: DamageType;
  sourceX?: number;
  sourceZ?: number;
  slowFactor?: number;
  freezeDuration?: number;
  dotDps?: number;
  dotDuration?: number;
  isAoE?: boolean;
}

export function applyDamageToEnemy(
  enemy: EnemyInstance,
  event: DamageEvent,
  mods: MetaCombatModifiers,
  grid?: GridMap,
  allEnemies?: EnemyInstance[],
  onShatter?: (x: number, z: number, dmg: number) => void,
  onBonusKill?: () => void
): number {
  if (enemy.dead) return 0;

  let raw = event.amount;

  // Type-specific multipliers & meta synergies
  if (event.type === 'cold') {
    raw *= mods.coldDamageMult;
  } else if (event.type === 'electricity') {
    raw *= mods.electricityDamageMult;
    if (mods.superconductor && (enemy.slowTimer > 0 || enemy.freezeTimer > 0)) {
      raw *= 1.45;
    }
  } else if (event.type === 'fire' || event.type === 'poison') {
    if (event.isAoE && grid) {
      // Pooled/clumped enemies take bonus AoE pressure
      const tile = grid.get(Math.round(enemy.x), Math.round(enemy.z));
      if (tile && tile.fluidDepth > 0.8) raw *= 1.15;
    }
  }

  // Weakness / Resistance
  if (enemy.def.weakness === event.type) raw *= 1.35;
  if (enemy.def.resist === event.type || enemy.dynamicResist === event.type) raw *= 0.65;

  // Armor mitigation (poison ignores most armor and shreds it)
  const effectiveArmor =
    event.type === 'poison'
      ? Math.max(0, enemy.currentArmor * 0.25)
      : enemy.currentArmor;
  const finalDmg = Math.max(1, raw - effectiveArmor);

  enemy.hp -= finalDmg;

  // AoE hits briefly reveal cloaked bosses like ShadeBorn
  if (event.isAoE && enemy.cloaked) {
    enemy.revealedTimer = Math.max(enemy.revealedTimer, 1.5);
  }

  // Apply status effects by damage type
  if (event.type === 'cold') {
    const slow = Math.min(0.85, (event.slowFactor ?? 0.4) + mods.slowBonus * 0.5);
    enemy.slowAmount = Math.max(enemy.slowAmount, slow);
    enemy.slowTimer = Math.max(enemy.slowTimer, 2.5);
    const tile = grid?.get(Math.round(enemy.x), Math.round(enemy.z));
    const inPool = (tile?.fluidDepth ?? 0) > 0.65;
    if (event.freezeDuration && (inPool || Math.random() < 0.35)) {
      enemy.freezeTimer = Math.max(
        enemy.freezeTimer,
        event.freezeDuration + mods.freezeBonusDuration
      );
      if (tile && inPool) {
        tile.frozenTimer = Math.max(tile.frozenTimer, 2.0);
      }
    }
  } else if (event.type === 'slow') {
    const slow = Math.min(0.88, (event.slowFactor ?? 0.5) + mods.slowBonus);
    enemy.slowAmount = Math.max(enemy.slowAmount, slow);
    enemy.slowTimer = Math.max(enemy.slowTimer, 3.0);
  } else if (event.type === 'fire') {
    enemy.burnDps = Math.max(enemy.burnDps, (event.dotDps ?? 12) * mods.dotDamageMult);
    enemy.burnTimer = Math.max(enemy.burnTimer, event.dotDuration ?? 3.5);
    enemy.currentArmor = Math.max(0, enemy.currentArmor - 0.5);
    // Evaporate fluid on fire impact
    const tile = grid?.get(Math.round(enemy.x), Math.round(enemy.z));
    if (tile) tile.fluidDepth = Math.max(0, tile.fluidDepth - 0.22);

    // Thermobaric Virus evolved synergy: hitting frozen enemy triggers thermal shock shatter!
    if (mods.thermobaric && enemy.freezeTimer > 0 && allEnemies) {
      enemy.freezeTimer = 0;
      for (const other of allEnemies) {
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= 2.1) {
          other.hp -= 120;
          if (other.hp <= 0) {
            other.hp = 0;
            other.dead = true;
            onBonusKill?.();
          }
        }
      }
      onShatter?.(enemy.x, enemy.z, 120);
    }
  } else if (event.type === 'poison') {
    enemy.poisonStacks = Math.min(6, enemy.poisonStacks + 1);
    enemy.poisonDps = (event.dotDps ?? 16) * mods.dotDamageMult;
    enemy.poisonTimer = Math.max(enemy.poisonTimer, event.dotDuration ?? 5.0);
    enemy.currentArmor = Math.max(0, enemy.currentArmor - 1.0);
  }

  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.dead = true;
    // Frozen shatter burst on death
    if (enemy.freezeTimer > 0 && allEnemies) {
      const shatterDmg = Math.max(25, enemy.def.hp * 0.25);
      for (const other of allEnemies) {
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= 1.8) {
          other.hp -= shatterDmg;
          if (other.hp <= 0) {
            other.hp = 0;
            other.dead = true;
            onBonusKill?.();
          }
        }
      }
      onShatter?.(enemy.x, enemy.z, shatterDmg);
    }
    // Viral poison spread on death
    if (enemy.poisonStacks > 0 && allEnemies) {
      for (const other of allEnemies) {
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= 1.7) {
          other.poisonStacks = Math.min(6, other.poisonStacks + 1);
          other.poisonDps = Math.max(other.poisonDps, enemy.poisonDps);
          other.poisonTimer = Math.max(other.poisonTimer, 3.0);
        }
      }
    }
  }

  return finalDmg;
}
