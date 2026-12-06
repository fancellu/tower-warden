import {
  TOWER_DEFS,
  type DamageType,
  type TargetPriority,
  type TowerDef,
  type TowerId,
  type TowerTierStats,
} from '../data/towers';
import { applyDamageToEnemy, type MetaCombatModifiers } from './CombatSystem';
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
  kills: number;
  damageDealt: number;
}

export interface TowerAttackVisual {
  kind: 'beam' | 'projectile' | 'chain' | 'aoe_ring' | 'warp';
  color: string;
  damageType: DamageType;
  points: Array<{ x: number; y: number; z: number }>;
  radius?: number;
}

let nextTowerUid = 1;

export class TowerSystem {
  public towers: TowerInstance[] = [];
  public recentVisuals: TowerAttackVisual[] = [];

  public getStats(tower: TowerInstance): TowerTierStats {
    return tower.def.tiers[tower.tier];
  }

  public getEffectiveRange(tower: TowerInstance): number {
    return this.getStats(tower).range * (1 + tower.auraRangeBonus);
  }

  public placeTower(
    towerId: TowerId,
    x: number,
    z: number,
    grid: GridMap,
    credits: number,
    mods: MetaCombatModifiers
  ): { tower: TowerInstance | null; cost: number } {
    if (!grid.canPlaceTower(x, z, towerId)) {
      return { tower: null, cost: 0 };
    }
    const def = TOWER_DEFS[towerId];
    const cost = def.tiers[0].cost;
    if (credits < cost) {
      return { tower: null, cost: 0 };
    }

    const tile = grid.get(x, z)!;
    const id = `tw_${nextTowerUid++}`;
    const tower: TowerInstance = {
      id,
      def,
      x,
      z,
      tier: 0,
      totalSpent: cost,
      priority: towerId === 'aegis' ? 'cloak_air' : towerId === 'napalm' || towerId === 'resin' ? 'densest' : 'closest',
      cooldown: 0,
      disabledTimer: 0,
      buildAnimTimer: 1.1,
      turretAngle: 0,
      auraRangeBonus: 0,
      kills: 0,
      damageDealt: 0,
    };

    tile.towerInstanceId = id;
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
    const tile = grid.get(tower.x, tower.z);
    if (tile) {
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
    this.towers.splice(idx, 1);
    return refund;
  }

  public disableInRadius(cx: number, cz: number, radius: number, duration: number): void {
    const r2 = radius * radius;
    for (const t of this.towers) {
      const dx = t.x - cx;
      const dz = t.z - cz;
      if (dx * dx + dz * dz <= r2) {
        // Aegis beacons mitigate EMP duration by 50%
        const mult = t.def.id === 'aegis' ? 0.45 : 1.0;
        t.disabledTimer = Math.max(t.disabledTimer, duration * mult);
      }
    }
  }

  public cleanseAllEmp(): void {
    for (const t of this.towers) {
      t.disabledTimer = 0;
    }
  }

  public update(
    dt: number,
    grid: GridMap,
    flow: FluidFlowField,
    enemySys: EnemySystem,
    mods: MetaCombatModifiers,
    fireRateMultiplier = 1,
    onShatter?: (x: number, z: number, dmg: number) => void
  ): void {
    // 1. Reset aura bonuses and apply Aegis Beacon buffs + cloak detection
    for (const t of this.towers) {
      t.auraRangeBonus = 0;
    }

    for (const t of this.towers) {
      if (t.def.id === 'aegis' && t.disabledTimer <= 0) {
        const stats = this.getStats(t);
        const auraR = stats.range;
        for (const other of this.towers) {
          if (other.id === t.id) continue;
          if (Math.hypot(other.x - t.x, other.z - t.z) <= auraR) {
            other.auraRangeBonus = Math.max(other.auraRangeBonus, stats.rangeAuraBonus ?? 0.14);
          }
        }
        // Reveal any cloaked enemies within Aegis detection radius
        for (const e of enemySys.enemies) {
          if (!e.dead && e.cloaked && Math.hypot(e.x - t.x, e.z - t.z) <= auraR) {
            e.revealedTimer = Math.max(e.revealedTimer, 0.5);
          }
        }
      }
    }

    // 2. Tower ticks, barrier regen, resin terrain coat, and targeting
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

      // Synth-Resin Vat coats neighboring walls/ridges to reduce erosion
      if (t.def.id === 'resin') {
        const stats = this.getStats(t);
        for (let oz = -2; oz <= 2; oz++) {
          for (let ox = -2; ox <= 2; ox++) {
            const tile = grid.get(t.x + ox, t.z + oz);
            if (tile && (tile.kind === 'wall' || tile.kind === 'ridge')) {
              if (Math.hypot(ox, oz) <= stats.range * 0.65) {
                tile.resinCoat = Math.min(1, tile.resinCoat + 0.15 * dt);
              }
            }
          }
        }
      }

      const stats = this.getStats(t);
      if (stats.fireRate <= 0) continue;

      t.cooldown -= dt * fireRateMultiplier;
      if (t.cooldown > 0) continue;

      const range = this.getEffectiveRange(t);
      const target = this.selectTarget(t, range, grid, flow, enemySys);
      if (!target) continue;

      t.cooldown = 1 / stats.fireRate;
      t.turretAngle = Math.atan2(target.x - t.x, target.z - t.z);

      this.fireTower(t, target, stats, grid, flow, enemySys, mods, onShatter);
    }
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
    onShatter?: (x: number, z: number, dmg: number) => void
  ): void {
    const startPt = { x: tower.x, y: 1.05, z: tower.z };
    const creditBonusKill = () => {
      tower.kills++;
    };

    // Warp Gate: teleports enemy backward along the flow field
    if (tower.def.id === 'warp') {
      const stepsBack = stats.warpStepsBack ?? 5;
      const dest = this.findBackwardTile(target.x, target.z, stepsBack, grid, flow);
      const oldPt = { x: target.x, y: target.y, z: target.z };
      target.x = dest.x;
      target.z = dest.z;
      const dmg = applyDamageToEnemy(
        target,
        { amount: stats.damage, type: 'control' },
        mods,
        grid,
        enemySys.enemies,
        onShatter,
        creditBonusKill
      );
      tower.damageDealt += dmg;
      if (target.dead) tower.kills++;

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
      const maxChains =
        (stats.chainCount ?? 3) + fluidConductivity + mods.bonusChainCount;

      const hitIds = new Set<number>();
      const points: Array<{ x: number; y: number; z: number }> = [startPt];
      let current: EnemyInstance | null = target;

      for (let hop = 0; hop < maxChains && current; hop++) {
        hitIds.add(current.id);
        points.push({ x: current.x, y: current.y, z: current.z });
        const dmg = applyDamageToEnemy(
          current,
          { amount: stats.damage * Math.pow(0.86, hop), type: 'electricity' },
          mods,
          grid,
          enemySys.enemies,
          onShatter,
          creditBonusKill
        );
        tower.damageDealt += dmg;
        if (current.dead) tower.kills++;

        // Find next jump
        let nextJump: EnemyInstance | null = null;
        let bestDist = 3.1;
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

      this.recentVisuals.push({
        kind: 'chain',
        color: tower.def.color,
        damageType: 'electricity',
        points,
      });
      return;
    }

    // AoE Towers (Napalm, Cryo, Resin)
    if (stats.aoeRadius && stats.aoeRadius > 0) {
      const radius = stats.aoeRadius;
      for (const e of enemySys.enemies) {
        if (e.dead || e.reachedCore) continue;
        if (e.def.domain === 'ground' && !tower.def.canHitGround) continue;
        if (e.def.domain === 'air' && !tower.def.canHitAir) continue;
        if (Math.hypot(e.x - target.x, e.z - target.z) <= radius) {
          const dmg = applyDamageToEnemy(
            e,
            {
              amount: stats.damage,
              type: tower.def.damageType,
              slowFactor: stats.slowFactor,
              freezeDuration: stats.freezeDuration,
              dotDps: stats.dotDps,
              dotDuration: stats.dotDuration,
              isAoE: true,
            },
            mods,
            grid,
            enemySys.enemies,
            onShatter,
            creditBonusKill
          );
          tower.damageDealt += dmg;
          if (e.dead) tower.kills++;
        }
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
    const dmg = applyDamageToEnemy(
      target,
      {
        amount: stats.damage,
        type: tower.def.damageType,
        dotDps: stats.dotDps,
        dotDuration: stats.dotDuration,
      },
      mods,
      grid,
      enemySys.enemies,
      onShatter,
      creditBonusKill
    );
    tower.damageDealt += dmg;
    if (target.dead) tower.kills++;

    this.recentVisuals.push({
      kind: 'beam',
      color: tower.def.color,
      damageType: tower.def.damageType,
      points: [startPt, { x: target.x, y: target.y, z: target.z }],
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
