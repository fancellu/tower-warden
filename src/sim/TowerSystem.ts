import { buildCost, ECONOMY } from '../data/economy';
import {
  EVOLVED_TOWER_DEFS,
  FUSION_RECIPES,
  TOWER_DEFS,
  type DamageType,
  type FusionRecipe,
  type TargetPriority,
  type TowerDef,
  type TowerId,
  type TowerTierStats,
} from '../data/towers';
import { applyDamageToEnemy, findDensestEnemyCluster, type MetaCombatModifiers } from './CombatSystem';
import type { EnemyInstance, EnemySystem } from './EnemySystem';
import type { FluidFlowField } from './FluidFlowField';
import type { GridMap } from './GridMap';

export interface TowerInstance {
  id: string;
  def: TowerDef;
  x: number;
  z: number;
  tier: 0 | 1 | 2;
  totalSpent: number;
  priority: TargetPriority;
  cooldown: number;
  disabledTimer: number;
  buildAnimTimer: number; // holo-scaffold animation countdown
  turretAngle: number;
  auraRangeBonus: number;
  /** Fire-rate multiplier from a Chrono Anchor field (1 = none). */
  hasteMult: number;
  /** Evolved-tower ability countdown (Chrono time stop, Mobius recharge). */
  evoTimer: number;
  /** Evolved-tower alternating state (Thermocline: 0 = ice shell next, 1 = fire). */
  evoPhase: number;
  kills: number;
  damageDealt: number;
}

export interface TowerAttackVisual {
  kind:
    | 'beam'
    | 'projectile'
    | 'chain'
    | 'aoe_ring'
    | 'warp'
    // Evolved-tower visuals (drawn by PowerEffects)
    | 'rail'
    | 'hazard'
    | 'orbital'
    | 'infect'
    | 'timestop'
    | 'fracture'
    | 'conduct'
    | 'mobius';
  color: string;
  damageType: DamageType;
  points: Array<{ x: number; y: number; z: number }>;
  radius?: number;
  /** Seconds a lingering visual (hazards) stays up. */
  duration?: number;
  accent?: string;
  /** Extra positions some visuals need (Cryo-Arc: the tiles it just froze). */
  secondary?: Array<{ x: number; y: number; z: number }>;
}

/** A lingering ground effect: a line segment (or circle when both ends match) with a radius. */
export interface Hazard {
  kind: 'fire' | 'tar';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  radius: number;
  dps: number;
  slow: number;
  timer: number;
}

interface Infection {
  timer: number;
  x: number;
  z: number;
}

const INFECTION_ARC_DAMAGE = 45;
const INFECTION_ARC_RANGE = 2.6;
const MAX_MOBIUS_LOOPS = 3;

let nextTowerUid = 1;

function distToSegment(px: number, pz: number, h: Hazard): number {
  const dx = h.x2 - h.x1;
  const dz = h.z2 - h.z1;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - h.x1) * dx + (pz - h.z1) * dz) / len2)) : 0;
  return Math.hypot(px - (h.x1 + dx * t), pz - (h.z1 + dz * t));
}

export class TowerSystem {
  public towers: TowerInstance[] = [];
  public recentVisuals: TowerAttackVisual[] = [];
  public hazards: Hazard[] = [];
  /** Botnet infections by enemy id (shared by every Hive). */
  public infected = new Map<number, Infection>();
  /** How many times each enemy has been looped by a Mobius Gate. */
  private mobiusLoops = new Map<number, number>();
  private infectArcTimer = 0;

  public getStats(tower: TowerInstance): TowerTierStats {
    return tower.def.tiers[tower.tier];
  }

  public getEffectiveRange(tower: TowerInstance): number {
    return this.getStats(tower).range * (1 + tower.auraRangeBonus);
  }

  /** Current price of building a new tower of this type (rises with every tower owned). */
  public buildCost(towerId: TowerId): number {
    return buildCost(TOWER_DEFS[towerId].tiers[0].cost, this.towers.length);
  }

  public placeTower(
    towerId: TowerId,
    x: number,
    z: number,
    grid: GridMap,
    credits: number,
    mods: MetaCombatModifiers
  ): { tower: TowerInstance | null; cost: number; reason?: string } {
    if (this.towers.length >= ECONOMY.maxTowers) {
      return { tower: null, cost: 0, reason: `Tower limit reached (${ECONOMY.maxTowers}) — upgrade, fuse or sell` };
    }
    if (!grid.canPlaceTower(x, z, towerId)) {
      return { tower: null, cost: 0, reason: 'Cannot place here' };
    }
    const def = TOWER_DEFS[towerId];
    const cost = this.buildCost(towerId);
    if (credits < cost) {
      return { tower: null, cost: 0, reason: `Need ${cost} Credits` };
    }

    const tile = grid.get(x, z)!;
    const tower = this.createInstance(def, x, z, 0, cost);
    tower.priority =
      towerId === 'aegis' ? 'cloak_air' : towerId === 'napalm' || towerId === 'resin' ? 'densest' : 'closest';

    tile.towerInstanceId = tower.id;
    if (towerId === 'hardlight') {
      const maxHp = Math.round((def.tiers[0].shieldMaxHp ?? 260) * mods.hardlightHpMult);
      tile.barrierActive = true;
      tile.barrierMaxHp = maxHp;
      tile.barrierHp = maxHp;
      grid.dirtyFlow = true;
    } else {
      tile.kind = 'tower';
      grid.dirtyVisuals = true;
    }

    this.towers.push(tower);
    return { tower, cost };
  }

  private createInstance(def: TowerDef, x: number, z: number, tier: 0 | 1 | 2, spent: number): TowerInstance {
    return {
      id: `tw_${nextTowerUid++}`,
      def,
      x,
      z,
      tier,
      totalSpent: spent,
      priority: 'closest',
      cooldown: 0,
      disabledTimer: 0,
      buildAnimTimer: 1.1,
      turretAngle: 0,
      auraRangeBonus: 0,
      hasteMult: 1,
      evoTimer: 0,
      evoPhase: 0,
      kills: 0,
      damageDealt: 0,
    };
  }

  public upgradeTower(
    towerId: string,
    grid: GridMap,
    credits: number,
    mods: MetaCombatModifiers
  ): { upgraded: boolean; cost: number } {
    const tower = this.towers.find((t) => t.id === towerId);
    if (!tower || tower.tier >= 2) return { upgraded: false, cost: 0 };

    const nextTier = (tower.tier + 1) as 1 | 2;
    const cost = tower.def.tiers[nextTier].cost;
    if (credits < cost) return { upgraded: false, cost: 0 };

    tower.tier = nextTier;
    tower.totalSpent += cost;
    tower.buildAnimTimer = 0.9;

    if (tower.def.id === 'hardlight') {
      const tile = grid.get(tower.x, tower.z);
      if (tile) {
        const maxHp = Math.round((tower.def.tiers[nextTier].shieldMaxHp ?? 500) * mods.hardlightHpMult);
        tile.barrierActive = true;
        tile.barrierMaxHp = maxHp;
        tile.barrierHp = maxHp;
      }
    }

    return { upgraded: true, cost };
  }

  public sellTower(towerId: string, grid: GridMap): number {
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx === -1) return 0;

    const tower = this.towers[idx];
    const refund = Math.round(tower.totalSpent * 0.75);
    this.releaseTile(tower, grid);
    this.towers.splice(idx, 1);
    return refund;
  }

  /** Frees a tower's tile (dropping its barrier if it had one). */
  private releaseTile(tower: TowerInstance, grid: GridMap): void {
    const tile = grid.get(tower.x, tower.z);
    if (!tile) return;
    tile.towerInstanceId = null;
    if (tower.def.id === 'hardlight') {
      tile.barrierActive = false;
      tile.barrierHp = 0;
      tile.barrierMaxHp = 0;
      grid.dirtyFlow = true;
    } else {
      tile.kind = tile.baseKind;
      grid.dirtyVisuals = true;
    }
  }

  // ------------------------------------------------------------------ fusion

  /** The recipe two towers make together, or null (both must be max-tier base towers, side by side). */
  public fusionRecipe(a: TowerInstance, b: TowerInstance): FusionRecipe | null {
    if (a.id === b.id || a.def.evolvedFrom || b.def.evolvedFrom) return null;
    if (a.tier < 2 || b.tier < 2) return null;
    if (Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) !== 1) return null;
    return (
      FUSION_RECIPES.find(
        (r) =>
          (r.ingredients[0] === a.def.id && r.ingredients[1] === b.def.id) ||
          (r.ingredients[1] === a.def.id && r.ingredients[0] === b.def.id)
      ) ?? null
    );
  }

  /** Towers adjacent to `tower` (8-neighbourhood). */
  public neighbours(tower: TowerInstance): TowerInstance[] {
    return this.towers.filter(
      (o) => o.id !== tower.id && Math.max(Math.abs(o.x - tower.x), Math.abs(o.z - tower.z)) === 1
    );
  }

  /**
   * Fuses two adjacent max-tier towers into their evolution. The result stands on `aId`'s tile,
   * except path-placed evolutions (Mobius Gate), which take the path-placed ingredient's tile.
   * The evolved tower inherits both towers' spend (for resale), kills and damage.
   */
  public fuseTowers(
    aId: string,
    bId: string,
    grid: GridMap,
    credits: number
  ): { tower: TowerInstance | null; cost: number; freed?: { x: number; z: number }; reason?: string } {
    const a = this.towers.find((t) => t.id === aId);
    const b = this.towers.find((t) => t.id === bId);
    if (!a || !b) return { tower: null, cost: 0, reason: 'Tower missing' };
    const recipe = this.fusionRecipe(a, b);
    if (!recipe) return { tower: null, cost: 0, reason: 'These towers cannot fuse' };
    if (credits < recipe.cost) return { tower: null, cost: 0, reason: `Need ${recipe.cost} Credits to fuse` };

    const def = EVOLVED_TOWER_DEFS[recipe.result];
    const host = def.placeOnPath ? (a.def.placeOnPath ? a : b) : a;
    const other = host === a ? b : a;

    this.releaseTile(a, grid);
    this.releaseTile(b, grid);
    this.towers = this.towers.filter((t) => t.id !== a.id && t.id !== b.id);

    const tower = this.createInstance(def, host.x, host.z, 2, a.totalSpent + b.totalSpent + recipe.cost);
    tower.priority = def.id === 'helios' ? 'densest' : host.priority;
    tower.kills = a.kills + b.kills;
    tower.damageDealt = a.damageDealt + b.damageDealt;
    tower.buildAnimTimer = 1.4;
    tower.evoTimer = def.tiers[2].abilityInterval ?? 0;

    const tile = grid.get(host.x, host.z)!;
    tile.towerInstanceId = tower.id;
    if (!def.placeOnPath) tile.kind = 'tower';
    grid.dirtyVisuals = true;
    grid.dirtyFlow = true;

    this.towers.push(tower);
    return { tower, cost: recipe.cost, freed: { x: other.x, z: other.z } };
  }

  // ------------------------------------------------------------------ status

  public disableInRadius(cx: number, cz: number, radius: number, duration: number): void {
    const r2 = radius * radius;
    for (const t of this.towers) {
      const dx = t.x - cx;
      const dz = t.z - cz;
      if (dx * dx + dz * dz <= r2) {
        // Aegis-family beacons mitigate EMP duration by 55%
        const mult = t.def.canDetectCloak ? 0.45 : 1.0;
        t.disabledTimer = Math.max(t.disabledTimer, duration * mult);
      }
    }
  }

  public cleanseAllEmp(): void {
    for (const t of this.towers) {
      t.disabledTimer = 0;
    }
  }

  // ------------------------------------------------------------------ update

  public update(
    dt: number,
    grid: GridMap,
    flow: FluidFlowField,
    enemySys: EnemySystem,
    mods: MetaCombatModifiers,
    fireRateMultiplier = 1,
    onShatter?: (x: number, z: number, dmg: number) => void,
    resonance = 55
  ): void {
    // 1. Auras: Aegis-family range boost + cloak sight, Chrono Anchor time fields
    for (const t of this.towers) {
      t.auraRangeBonus = 0;
      t.hasteMult = 1;
    }

    for (const t of this.towers) {
      if (t.disabledTimer > 0) continue;
      const stats = this.getStats(t);
      const auraR = stats.range;
      if (stats.rangeAuraBonus) {
        for (const other of this.towers) {
          if (other.id === t.id) continue;
          if (Math.hypot(other.x - t.x, other.z - t.z) <= auraR) {
            other.auraRangeBonus = Math.max(other.auraRangeBonus, stats.rangeAuraBonus);
          }
        }
      }
      if (t.def.canDetectCloak) {
        for (const e of enemySys.enemies) {
          if (!e.dead && e.cloaked && Math.hypot(e.x - t.x, e.z - t.z) <= auraR) {
            e.revealedTimer = Math.max(e.revealedTimer, 0.5);
          }
        }
      }
      if (t.def.id === 'chrono') {
        for (const other of this.towers) {
          if (other.id !== t.id && Math.hypot(other.x - t.x, other.z - t.z) <= auraR) {
            other.hasteMult = Math.max(other.hasteMult, stats.hasteMult ?? 1.35);
          }
        }
        for (const e of enemySys.enemies) {
          if (e.dead || Math.hypot(e.x - t.x, e.z - t.z) > auraR) continue;
          e.slowAmount = Math.max(e.slowAmount, stats.fieldSlow ?? 0.45);
          e.slowTimer = Math.max(e.slowTimer, 0.25);
        }
      }
    }

    // 2. Lingering hazards and the Botnet infection network
    this.updateHazards(dt, grid, enemySys, mods);
    this.updateInfections(dt, grid, enemySys, mods, onShatter);

    // 3. Tower ticks, barrier regen, resin terrain coat, and targeting
    for (const t of this.towers) {
      if (t.buildAnimTimer > 0) {
        t.buildAnimTimer = Math.max(0, t.buildAnimTimer - dt);
      }
      if (t.disabledTimer > 0) {
        t.disabledTimer = Math.max(0, t.disabledTimer - dt);
        continue;
      }

      // Hardlight barrier passive shield regen
      if (t.def.id === 'hardlight') {
        const tile = grid.get(t.x, t.z);
        if (tile && tile.barrierActive) {
          const maxHp = Math.round((this.getStats(t).shieldMaxHp ?? 260) * mods.hardlightHpMult);
          tile.barrierMaxHp = maxHp;
          if (tile.barrierHp > 0 && tile.barrierHp < maxHp) {
            tile.barrierHp = Math.min(maxHp, tile.barrierHp + maxHp * mods.hardlightRegenRate * dt);
          }
        }
        continue;
      }

      // Synth-Resin Vat (and Magma Foundry) coat neighbouring walls/ridges to reduce erosion
      if (t.def.id === 'resin' || t.def.id === 'foundry') {
        this.coatTerrain(t, dt, grid, t.def.id === 'foundry');
      }

      if (t.def.id === 'mobius') {
        this.updateMobius(t, dt, grid, flow, enemySys, mods, onShatter);
        continue;
      }

      // Chrono Anchor runs its time stop, then fires its inherited Aegis pulse below
      if (t.def.id === 'chrono') this.updateChrono(t, dt, enemySys);

      const stats = this.getStats(t);
      if (stats.fireRate <= 0) continue;

      t.cooldown -= dt * fireRateMultiplier * t.hasteMult;
      if (t.cooldown > 0) continue;

      const range = this.getEffectiveRange(t);
      const target = this.selectTarget(t, range, grid, flow, enemySys);
      if (!target) continue;

      t.cooldown = 1 / stats.fireRate;
      t.turretAngle = Math.atan2(target.x - t.x, target.z - t.z);

      this.fireTower(t, target, stats, grid, flow, enemySys, mods, onShatter, resonance);
    }
  }

  private coatTerrain(t: TowerInstance, dt: number, grid: GridMap, recast: boolean): void {
    const stats = this.getStats(t);
    const reach = recast ? 2.6 : stats.range * 0.65;
    for (let oz = -3; oz <= 3; oz++) {
      for (let ox = -3; ox <= 3; ox++) {
        if (Math.hypot(ox, oz) > reach) continue;
        const tile = grid.get(t.x + ox, t.z + oz);
        if (!tile || (tile.kind !== 'wall' && tile.kind !== 'ridge')) continue;
        tile.resinCoat = Math.min(1, tile.resinCoat + 0.15 * dt);
        if (recast && tile.integrity < 1) {
          // Magma Foundry slowly re-casts eroded terrain
          tile.integrity = Math.min(1, tile.integrity + 0.035 * dt);
          const baseElev = tile.kind === 'wall' ? 0.85 : 0.48;
          tile.elevation = 0.06 + (baseElev - 0.06) * tile.integrity;
          grid.dirtyVisuals = true;
        }
      }
    }
  }

  private updateHazards(dt: number, grid: GridMap, enemySys: EnemySystem, mods: MetaCombatModifiers): void {
    if (this.hazards.length === 0) return;
    for (const h of this.hazards) h.timer -= dt;
    this.hazards = this.hazards.filter((h) => h.timer > 0);

    for (const e of enemySys.enemies) {
      if (e.dead || e.reachedCore || e.def.domain !== 'ground') continue;
      for (const h of this.hazards) {
        if (distToSegment(e.x, e.z, h) > h.radius) continue;
        e.burnDps = Math.max(e.burnDps, h.dps * mods.dotDamageMult);
        e.burnTimer = Math.max(e.burnTimer, 0.6);
        if (h.slow > 0) {
          e.slowAmount = Math.max(e.slowAmount, h.slow);
          e.slowTimer = Math.max(e.slowTimer, 0.3);
        }
        const tile = grid.get(Math.round(e.x), Math.round(e.z));
        if (tile) tile.fluidDepth = Math.max(0, tile.fluidDepth - 0.8 * dt);
      }
    }
  }

  /**
   * Botnet: every interval, each infected enemy arcs to the nearest clean enemy, damaging and
   * infecting it (up to the Hive cap). When a host dies its infection jumps to the two nearest.
   */
  private updateInfections(
    dt: number,
    grid: GridMap,
    enemySys: EnemySystem,
    mods: MetaCombatModifiers,
    onShatter?: (x: number, z: number, dmg: number) => void
  ): void {
    if (this.infected.size === 0) return;
    const hive = this.towers.find((t) => t.def.id === 'botnet');
    const cap = hive ? (this.getStats(hive).chainCount ?? 12) : 0;
    const byId = new Map(enemySys.enemies.map((e) => [e.id, e]));

    const jumpFrom: Array<{ x: number; z: number }> = [];
    for (const [id, inf] of this.infected) {
      const e = byId.get(id);
      inf.timer -= dt;
      if (!e || e.dead || e.reachedCore) {
        if (e?.dead || !e) jumpFrom.push({ x: e?.x ?? inf.x, z: e?.z ?? inf.z });
        this.infected.delete(id);
        continue;
      }
      inf.x = e.x;
      inf.z = e.z;
      if (inf.timer <= 0) this.infected.delete(id);
    }

    const infect = (from: { x: number; z: number }, maxTargets: number) => {
      const near = enemySys.enemies
        .filter((o) => enemySys.isTargetable(o) && !this.infected.has(o.id))
        .map((o) => ({ o, d: Math.hypot(o.x - from.x, o.z - from.z) }))
        .filter((c) => c.d <= INFECTION_ARC_RANGE)
        .sort((p, q) => p.d - q.d)
        .slice(0, maxTargets);
      for (const { o } of near) {
        if (this.infected.size >= cap) return;
        const dmg = applyDamageToEnemy(
          o,
          { amount: INFECTION_ARC_DAMAGE, type: 'electricity', dotDps: 24, dotDuration: 4 },
          mods,
          grid,
          enemySys.enemies,
          onShatter
        );
        applyDamageToEnemy(o, { amount: 1, type: 'poison', dotDps: 24, dotDuration: 5 }, mods, grid, enemySys.enemies);
        if (hive) {
          hive.damageDealt += dmg;
          if (o.dead) hive.kills++;
        }
        this.infected.set(o.id, { timer: 6, x: o.x, z: o.z });
        this.recentVisuals.push({
          kind: 'infect',
          color: '#5cff9d',
          damageType: 'poison',
          points: [
            { x: from.x, y: 0.7, z: from.z },
            { x: o.x, y: o.y + o.def.scale * 0.4, z: o.z },
          ],
        });
      }
    };

    for (const j of jumpFrom) infect(j, 2);

    this.infectArcTimer -= dt;
    if (this.infectArcTimer <= 0) {
      this.infectArcTimer = hive ? (this.getStats(hive).abilityInterval ?? 0.8) : 0.8;
      for (const inf of [...this.infected.values()]) infect(inf, 1);
    }
  }

  /** Mobius Gate: fling non-boss ground enemies stepping into the portal back down the lane. */
  private updateMobius(
    t: TowerInstance,
    dt: number,
    grid: GridMap,
    flow: FluidFlowField,
    enemySys: EnemySystem,
    mods: MetaCombatModifiers,
    onShatter?: (x: number, z: number, dmg: number) => void
  ): void {
    const stats = this.getStats(t);
    if (t.evoTimer > 0) t.evoTimer -= dt;
    for (const e of enemySys.enemies) {
      if (e.dead || e.reachedCore || e.def.domain !== 'ground') continue;
      if (Math.hypot(e.x - t.x, e.z - t.z) > stats.range) continue;

      const loops = this.mobiusLoops.get(e.id) ?? 0;
      if (e.def.isBoss || e.def.mass > (stats.warpMassLimit ?? 6) || loops >= MAX_MOBIUS_LOOPS) {
        e.slowAmount = Math.max(e.slowAmount, 0.5);
        e.slowTimer = Math.max(e.slowTimer, 1.0);
        continue;
      }
      if (t.evoTimer > 0) continue;

      const from = { x: e.x, y: e.y, z: e.z };
      const dest = this.findBackwardTile(e.x, e.z, stats.warpStepsBack ?? 9, grid, flow);
      e.x = dest.x;
      e.z = dest.z;
      this.mobiusLoops.set(e.id, loops + 1);
      e.stunTimer = Math.max(e.stunTimer, 0.8);
      t.evoTimer = 0.2;
      const dmg = applyDamageToEnemy(e, { amount: stats.damage, type: 'control' }, mods, grid, enemySys.enemies, onShatter, () => t.kills++);
      t.damageDealt += dmg;
      if (e.dead) t.kills++;
      this.recentVisuals.push({
        kind: 'mobius',
        color: t.def.color,
        accent: t.def.accentColor,
        damageType: 'control',
        points: [from, { x: dest.x, y: e.y, z: dest.z }],
      });
    }
  }

  /** Chrono Anchor: periodic time stop on everything inside the field. */
  private updateChrono(t: TowerInstance, dt: number, enemySys: EnemySystem): void {
    const stats = this.getStats(t);
    t.evoTimer -= dt;
    if (t.evoTimer > 0) return;
    const inField = enemySys.enemies.filter(
      (e) => !e.dead && !e.reachedCore && Math.hypot(e.x - t.x, e.z - t.z) <= stats.range
    );
    if (inField.length === 0) {
      t.evoTimer = 0.5; // wait for something to stop
      return;
    }
    t.evoTimer = stats.abilityInterval ?? 9;
    for (const e of inField) {
      e.stunTimer = Math.max(e.stunTimer, e.def.isBoss ? 0.6 : 1.6);
    }
    this.recentVisuals.push({
      kind: 'timestop',
      color: t.def.color,
      accent: t.def.accentColor,
      damageType: 'support',
      points: [{ x: t.x, y: 0.3, z: t.z }, ...inField.slice(0, 24).map((e) => ({ x: e.x, y: e.y + e.def.scale * 0.4, z: e.z }))],
      radius: stats.range,
    });
  }

  private selectTarget(
    tower: TowerInstance,
    range: number,
    grid: GridMap,
    flow: FluidFlowField,
    enemySys: EnemySystem
  ): EnemyInstance | null {
    const candidates: EnemyInstance[] = [];
    for (const e of enemySys.enemies) {
      if (!enemySys.isTargetable(e)) continue;
      if (e.def.domain === 'ground' && !tower.def.canHitGround) continue;
      if (e.def.domain === 'air' && !tower.def.canHitAir) continue;
      if (tower.def.id === 'warp' && e.def.mass > (this.getStats(tower).warpMassLimit ?? 2.5)) {
        continue;
      }
      if (Math.hypot(e.x - tower.x, e.z - tower.z) <= range) {
        candidates.push(e);
      }
    }
    if (candidates.length === 0) return null;

    const prio = tower.priority;
    let best = candidates[0];
    let bestScore = -Infinity;

    for (const c of candidates) {
      let score = 0;
      if (prio === 'closest') {
        score = -flow.getDistance(grid, c.x, c.z);
      } else if (prio === 'highest_hp') {
        score = c.hp;
      } else if (prio === 'lowest_hp') {
        score = -c.hp;
      } else if (prio === 'densest') {
        let neighbors = 0;
        for (const o of candidates) {
          if (Math.hypot(o.x - c.x, o.z - c.z) <= 1.8) neighbors++;
        }
        score = neighbors * 100 - flow.getDistance(grid, c.x, c.z);
      } else if (prio === 'cloak_air') {
        score =
          (c.cloaked || c.revealedTimer > 0 ? 1000 : 0) +
          (c.def.domain === 'air' ? 500 : 0) -
          flow.getDistance(grid, c.x, c.z);
      }

      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  private fireTower(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    grid: GridMap,
    flow: FluidFlowField,
    enemySys: EnemySystem,
    mods: MetaCombatModifiers,
    onShatter?: (x: number, z: number, dmg: number) => void,
    resonance = 55
  ): void {
    const startPt = { x: tower.x, y: 1.05, z: tower.z };
    const creditBonusKill = () => {
      tower.kills++;
    };
    const hit = (e: EnemyInstance, event: Parameters<typeof applyDamageToEnemy>[1]) => {
      const dmg = applyDamageToEnemy(e, event, mods, grid, enemySys.enemies, onShatter, creditBonusKill);
      tower.damageDealt += dmg;
      if (e.dead && dmg > 0) tower.kills++;
      return dmg;
    };

    switch (tower.def.id) {
      case 'cryoarc':
        this.fireCryoArc(tower, target, stats, grid, enemySys, hit);
        return;
      case 'thermocline':
        this.fireThermocline(tower, target, stats, enemySys, hit);
        return;
      case 'railgun':
        this.fireRailgun(tower, target, stats, grid, enemySys, hit);
        return;
      case 'foundry':
        this.fireFoundry(tower, target, stats, enemySys, hit);
        return;
      case 'botnet':
        hit(target, { amount: stats.damage, type: 'poison', dotDps: stats.dotDps, dotDuration: stats.dotDuration });
        if (!target.dead && this.infected.size < (stats.chainCount ?? 12)) {
          this.infected.set(target.id, { timer: stats.dotDuration ?? 8, x: target.x, z: target.z });
        }
        this.recentVisuals.push({
          kind: 'beam',
          color: tower.def.color,
          damageType: 'poison',
          points: [startPt, { x: target.x, y: target.y, z: target.z }],
        });
        return;
      case 'helios':
        this.fireHelios(tower, target, stats, grid, enemySys, hit, resonance);
        return;
    }

    // Warp Gate: teleports enemy backward along the flow field
    if (tower.def.id === 'warp') {
      const stepsBack = stats.warpStepsBack ?? 5;
      const dest = this.findBackwardTile(target.x, target.z, stepsBack, grid, flow);
      const oldPt = { x: target.x, y: target.y, z: target.z };
      target.x = dest.x;
      target.z = dest.z;
      hit(target, { amount: stats.damage, type: 'control' });

      // Drain local fluid pressure
      const tile = grid.get(Math.round(oldPt.x), Math.round(oldPt.z));
      if (tile) tile.fluidDepth = Math.max(0, tile.fluidDepth - 0.35);

      this.recentVisuals.push({
        kind: 'warp',
        color: tower.def.color,
        damageType: 'control',
        points: [startPt, oldPt, { x: dest.x, y: target.y, z: dest.z }],
      });
      return;
    }

    // Tesla Coil: Chain Lightning with extra bounces across pooled fluid
    if (tower.def.id === 'tesla') {
      const targetTile = grid.get(Math.round(target.x), Math.round(target.z));
      const fluidConductivity = (targetTile?.fluidDepth ?? 0) > 0.65 ? 2 : 0;
      const maxChains = (stats.chainCount ?? 3) + fluidConductivity + mods.bonusChainCount;
      const points = this.chain(target, maxChains, 3.1, enemySys, (e, hop) =>
        hit(e, { amount: stats.damage * Math.pow(0.86, hop), type: 'electricity' })
      );
      this.recentVisuals.push({ kind: 'chain', color: tower.def.color, damageType: 'electricity', points: [startPt, ...points] });
      return;
    }

    // AoE Towers (Napalm, Cryo, Resin)
    if (stats.aoeRadius && stats.aoeRadius > 0) {
      const radius = stats.aoeRadius;
      for (const e of this.enemiesInRadius(tower, target.x, target.z, radius, enemySys)) {
        hit(e, {
          amount: stats.damage,
          type: tower.def.damageType,
          slowFactor: stats.slowFactor,
          freezeDuration: stats.freezeDuration,
          dotDps: stats.dotDps,
          dotDuration: stats.dotDuration,
          isAoE: true,
        });
      }

      this.recentVisuals.push({
        kind: 'aoe_ring',
        color: tower.def.color,
        damageType: tower.def.damageType,
        points: [startPt, { x: target.x, y: target.y, z: target.z }],
        radius,
      });
      return;
    }

    // Single-target precision beam (Malware, Aegis)
    hit(target, {
      amount: stats.damage,
      type: tower.def.damageType,
      dotDps: stats.dotDps,
      dotDuration: stats.dotDuration,
    });

    this.recentVisuals.push({
      kind: 'beam',
      color: tower.def.color,
      damageType: tower.def.damageType,
      points: [startPt, { x: target.x, y: target.y, z: target.z }],
    });
  }

  private enemiesInRadius(tower: TowerInstance, x: number, z: number, radius: number, enemySys: EnemySystem): EnemyInstance[] {
    return enemySys.enemies.filter(
      (e) =>
        !e.dead &&
        !e.reachedCore &&
        (e.def.domain === 'ground' ? tower.def.canHitGround : tower.def.canHitAir) &&
        Math.hypot(e.x - x, e.z - z) <= radius
    );
  }

  /** Chain lightning: hits `first`, then hops to the nearest unhit target within `hopRange`. */
  private chain(
    first: EnemyInstance,
    maxHops: number,
    hopRange: number,
    enemySys: EnemySystem,
    strike: (e: EnemyInstance, hop: number) => void
  ): Array<{ x: number; y: number; z: number }> {
    const hitIds = new Set<number>();
    const points: Array<{ x: number; y: number; z: number }> = [];
    let current: EnemyInstance | null = first;
    for (let hop = 0; hop < maxHops && current; hop++) {
      hitIds.add(current.id);
      points.push({ x: current.x, y: current.y, z: current.z });
      strike(current, hop);
      let nextJump: EnemyInstance | null = null;
      let bestDist = hopRange;
      for (const e of enemySys.enemies) {
        if (hitIds.has(e.id) || !enemySys.isTargetable(e)) continue;
        const d = Math.hypot(e.x - current.x, e.z - current.z);
        if (d < bestDist) {
          bestDist = d;
          nextJump = e;
        }
      }
      current = nextJump;
    }
    return points;
  }

  /** Cryo-Arc Conduit: freeze pools in range, chain without falloff on chilled foes, conduct through ice. */
  private fireCryoArc(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    grid: GridMap,
    enemySys: EnemySystem,
    hit: (e: EnemyInstance, ev: Parameters<typeof applyDamageToEnemy>[1]) => number
  ): void {
    const range = this.getEffectiveRange(tower);
    const r = Math.ceil(range);
    const iced: Array<{ x: number; y: number; z: number }> = [];
    for (let oz = -r; oz <= r; oz++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.hypot(ox, oz) > range) continue;
        const tile = grid.get(tower.x + ox, tower.z + oz);
        if (!tile || (tile.fluidDepth < 0.3 && tile.frozenTimer <= 0)) continue;
        if (tile.frozenTimer <= 0) iced.push({ x: tile.x, y: 0.3, z: tile.z });
        tile.frozenTimer = Math.max(tile.frozenTimer, 2.6);
        grid.dirtyVisuals = true;
      }
    }

    const chilled = (e: EnemyInstance) => e.freezeTimer > 0 || e.slowTimer > 0;
    const hitIds = new Set<number>();
    const points = this.chain(target, (stats.chainCount ?? 6), 3.4, enemySys, (e, hop) => {
      hitIds.add(e.id);
      const falloff = chilled(e) ? 1 : Math.pow(0.86, hop);
      hit(e, { amount: stats.damage * falloff, type: 'electricity' });
      hit(e, { amount: stats.damage * 0.2, type: 'cold', slowFactor: stats.slowFactor, freezeDuration: stats.freezeDuration });
    });

    // Lightning conducts through the ice to everyone standing on a frozen tile
    const conducted: Array<{ x: number; y: number; z: number }> = [];
    for (const e of enemySys.enemies) {
      if (hitIds.has(e.id) || !enemySys.isTargetable(e) || e.def.domain !== 'ground') continue;
      if (Math.hypot(e.x - tower.x, e.z - tower.z) > range) continue;
      const tile = grid.get(Math.round(e.x), Math.round(e.z));
      if (!tile || tile.frozenTimer <= 0) continue;
      hit(e, { amount: stats.damage * 0.6, type: 'electricity' });
      conducted.push({ x: e.x, y: e.y + e.def.scale * 0.3, z: e.z });
    }

    this.recentVisuals.push({
      kind: 'chain',
      color: tower.def.color,
      damageType: 'electricity',
      points: [{ x: tower.x, y: 1.1, z: tower.z }, ...points],
    });
    if (iced.length > 0 || conducted.length > 0) {
      this.recentVisuals.push({
        kind: 'conduct',
        color: tower.def.color,
        accent: tower.def.accentColor,
        damageType: 'electricity',
        // tower base, then every enemy the ice conducted into
        points: [{ x: tower.x, y: 0.35, z: tower.z }, ...conducted.slice(0, 24)],
        secondary: iced.slice(0, 30),
      });
    }
  }

  /** Thermocline Mortar: alternate ice/fire shells; the opposite status fractures for double damage. */
  private fireThermocline(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    enemySys: EnemySystem,
    hit: (e: EnemyInstance, ev: Parameters<typeof applyDamageToEnemy>[1]) => number
  ): void {
    const ice = tower.evoPhase === 0;
    tower.evoPhase = ice ? 1 : 0;
    const radius = stats.aoeRadius ?? 2.3;
    const fractured: Array<{ x: number; y: number; z: number }> = [];

    for (const e of this.enemiesInRadius(tower, target.x, target.z, radius, enemySys)) {
      const fracture = ice ? e.burnTimer > 0 : e.freezeTimer > 0 || e.slowTimer > 0;
      if (fracture) {
        e.currentArmor = 0;
        if (ice) {
          e.burnTimer = 0;
        } else {
          e.freezeTimer = 0;
          e.slowTimer = 0;
          e.slowAmount = 0;
        }
        fractured.push({ x: e.x, y: e.y + e.def.scale * 0.4, z: e.z });
      }
      hit(e, {
        amount: stats.damage * (fracture ? 2 : 1),
        type: ice ? 'cold' : 'fire',
        slowFactor: stats.slowFactor,
        freezeDuration: stats.freezeDuration,
        dotDps: stats.dotDps,
        dotDuration: stats.dotDuration,
        isAoE: true,
      });
    }

    this.recentVisuals.push({
      kind: 'aoe_ring',
      color: ice ? '#9ef9ff' : '#ff7b29',
      damageType: ice ? 'cold' : 'fire',
      points: [{ x: tower.x, y: 1.05, z: tower.z }, { x: target.x, y: target.y, z: target.z }],
      radius,
    });
    if (fractured.length > 0) {
      this.recentVisuals.push({
        kind: 'fracture',
        color: ice ? '#9ef9ff' : '#ff7b29',
        accent: ice ? '#ff7b29' : '#9ef9ff',
        damageType: ice ? 'cold' : 'fire',
        points: fractured.slice(0, 16),
      });
    }
  }

  /** Plasma Railgun: pierce every enemy on a long line, stun them and leave a burning trail. */
  private fireRailgun(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    grid: GridMap,
    enemySys: EnemySystem,
    hit: (e: EnemyInstance, ev: Parameters<typeof applyDamageToEnemy>[1]) => number
  ): void {
    const dx = target.x - tower.x;
    const dz = target.z - tower.z;
    const len = Math.hypot(dx, dz) || 1;
    const reach = this.getEffectiveRange(tower);
    const end = { x: tower.x + (dx / len) * reach, z: tower.z + (dz / len) * reach };
    const line: Hazard = {
      kind: 'fire',
      x1: tower.x + (dx / len) * 0.6,
      z1: tower.z + (dz / len) * 0.6,
      x2: end.x,
      z2: end.z,
      radius: 0.6,
      dps: stats.hazardDps ?? 40,
      slow: 0,
      timer: stats.hazardDuration ?? 3,
    };

    for (const e of enemySys.enemies) {
      if (!enemySys.isTargetable(e) || distToSegment(e.x, e.z, line) > 0.65) continue;
      hit(e, { amount: stats.damage, type: 'fire', dotDps: stats.hazardDps, dotDuration: 2.5, isAoE: true });
      e.stunTimer = Math.max(e.stunTimer, 0.35);
    }

    // Boil off fluid along the line
    for (let s = 0; s <= reach; s += 0.5) {
      const tile = grid.get(Math.round(tower.x + (dx / len) * s), Math.round(tower.z + (dz / len) * s));
      if (tile) tile.fluidDepth = Math.max(0, tile.fluidDepth - 0.6);
    }

    this.hazards.push(line);
    this.recentVisuals.push({
      kind: 'rail',
      color: tower.def.color,
      accent: tower.def.accentColor,
      damageType: 'fire',
      points: [{ x: tower.x, y: 1.0, z: tower.z }, { x: end.x, y: 0.9, z: end.z }],
    });
    this.recentVisuals.push({
      kind: 'hazard',
      color: '#ff7b29',
      accent: '#ffd166',
      damageType: 'fire',
      points: [{ x: line.x1, y: 0.3, z: line.z1 }, { x: line.x2, y: 0.3, z: line.z2 }],
      radius: line.radius,
      duration: line.timer,
    });
  }

  /** Magma Foundry: impact splash plus a burning tar pool that slows. */
  private fireFoundry(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    enemySys: EnemySystem,
    hit: (e: EnemyInstance, ev: Parameters<typeof applyDamageToEnemy>[1]) => number
  ): void {
    const radius = stats.aoeRadius ?? 1.6;
    for (const e of this.enemiesInRadius(tower, target.x, target.z, radius, enemySys)) {
      hit(e, { amount: stats.damage, type: 'fire', dotDps: stats.hazardDps, dotDuration: 2, isAoE: true });
    }
    const pool: Hazard = {
      kind: 'tar',
      x1: target.x,
      z1: target.z,
      x2: target.x,
      z2: target.z,
      radius,
      dps: stats.hazardDps ?? 32,
      slow: stats.slowFactor ?? 0.65,
      timer: stats.hazardDuration ?? 4.5,
    };
    this.hazards.push(pool);
    this.recentVisuals.push({
      kind: 'aoe_ring',
      color: tower.def.color,
      damageType: 'fire',
      points: [{ x: tower.x, y: 1.05, z: tower.z }, { x: target.x, y: target.y, z: target.z }],
      radius,
    });
    this.recentVisuals.push({
      kind: 'hazard',
      color: '#ff6a1f',
      accent: '#ff2a85',
      damageType: 'fire',
      points: [{ x: target.x, y: 0.3, z: target.z }],
      radius,
      duration: pool.timer,
    });
  }

  /** Helios Array: orbital strike on the densest cluster, scaled by Light resonance. */
  private fireHelios(
    tower: TowerInstance,
    target: EnemyInstance,
    stats: TowerTierStats,
    grid: GridMap,
    enemySys: EnemySystem,
    hit: (e: EnemyInstance, ev: Parameters<typeof applyDamageToEnemy>[1]) => number,
    resonance: number
  ): void {
    const radius = stats.aoeRadius ?? 2.2;
    const range = this.getEffectiveRange(tower);
    const inRange = enemySys.enemies.filter(
      (e) => enemySys.isTargetable(e) && Math.hypot(e.x - tower.x, e.z - tower.z) <= range
    );
    const c = findDensestEnemyCluster(inRange, radius, { x: target.x, z: target.z });
    const solarMult = 0.7 + Math.max(0, Math.min(100, resonance)) / 100;
    for (const e of this.enemiesInRadius(tower, c.x, c.z, radius, enemySys)) {
      e.revealedTimer = Math.max(e.revealedTimer, 2);
      hit(e, { amount: stats.damage * solarMult, type: 'fire', dotDps: stats.dotDps, dotDuration: stats.dotDuration, isAoE: true });
    }
    for (let oz = -2; oz <= 2; oz++) {
      for (let ox = -2; ox <= 2; ox++) {
        if (Math.hypot(ox, oz) > radius) continue;
        const tile = grid.get(Math.round(c.x) + ox, Math.round(c.z) + oz);
        if (tile) tile.fluidDepth = 0;
      }
    }
    this.recentVisuals.push({
      kind: 'orbital',
      color: tower.def.color,
      accent: tower.def.accentColor,
      damageType: 'fire',
      points: [{ x: tower.x, y: 1.4, z: tower.z }, { x: c.x, y: 0.3, z: c.z }],
      radius,
    });
  }

  private findBackwardTile(
    wx: number,
    wz: number,
    steps: number,
    grid: GridMap,
    flow: FluidFlowField
  ): { x: number; z: number } {
    let cx = Math.max(0, Math.min(grid.size - 1, Math.round(wx)));
    let cz = Math.max(0, Math.min(grid.size - 1, Math.round(wz)));

    for (let s = 0; s < steps; s++) {
      let bestX = cx;
      let bestZ = cz;
      let bestDist = flow.getDistance(grid, cx, cz);
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!grid.isGroundPassable(nx, nz)) continue;
        const d = flow.getDistance(grid, nx, nz);
        if (d > bestDist && d < 1e5) {
          bestDist = d;
          bestX = nx;
          bestZ = nz;
        }
      }
      if (bestX === cx && bestZ === cz) break;
      cx = bestX;
      cz = bestZ;
    }
    return { x: cx, z: cz };
  }
}
