import { ENEMY_DEFS, type EnemyDef, type EnemyId } from '../data/enemies';
import type { DamageType } from '../data/towers';
import type { GridMap } from './GridMap';
import type { FluidFlowField } from './FluidFlowField';
import type { MetaCombatModifiers } from './CombatSystem';

export interface EnemyInstance {
  id: number;
  def: EnemyDef;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  currentArmor: number;
  dead: boolean;
  reachedCore: boolean;
  // Statuses
  slowAmount: number;
  slowTimer: number;
  freezeTimer: number;
  stunTimer: number;
  burnDps: number;
  burnTimer: number;
  poisonDps: number;
  poisonTimer: number;
  poisonStacks: number;
  // Boss / Stealth
  cloaked: boolean;
  revealedTimer: number;
  abilityTimer: number;
  speedBoostTimer: number;
  dynamicResist?: DamageType;
  weavePhase: number;
}

export interface BossEvent {
  kind: 'cloak' | 'emp_disable' | 'tidal_surge' | 'prism_summon';
  x: number;
  z: number;
  bossName: string;
}

let nextEnemyUid = 1;

export class EnemySystem {
  public enemies: EnemyInstance[] = [];
  public recentBossEvents: BossEvent[] = [];

  public spawn(enemyId: EnemyId, x: number, z: number, hpMultiplier = 1): EnemyInstance {
    const def = ENEMY_DEFS[enemyId];
    const maxHp = Math.round(def.hp * hpMultiplier);
    const inst: EnemyInstance = {
      id: nextEnemyUid++,
      def,
      x,
      z,
      y: def.domain === 'air' ? 2.35 : 0.35,
      vx: 0,
      vz: 0,
      hp: maxHp,
      maxHp,
      currentArmor: def.armor,
      dead: false,
      reachedCore: false,
      slowAmount: 0,
      slowTimer: 0,
      freezeTimer: 0,
      stunTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      poisonDps: 0,
      poisonTimer: 0,
      poisonStacks: 0,
      cloaked: false,
      revealedTimer: 0,
      abilityTimer: def.isBoss ? 5.0 : 0,
      speedBoostTimer: 0,
      weavePhase: Math.random() * Math.PI * 2,
    };
    this.enemies.push(inst);
    return inst;
  }

  public isTargetable(enemy: EnemyInstance): boolean {
    if (enemy.dead || enemy.reachedCore) return false;
    if (enemy.cloaked && enemy.revealedTimer <= 0) return false;
    return true;
  }

  public update(
    dt: number,
    grid: GridMap,
    flow: FluidFlowField,
    mods: MetaCombatModifiers,
    onDisableTowers: (cx: number, cz: number, radius: number, duration: number) => void,
    onCoreHit: (dmg: number) => void,
    onKill: (enemy: EnemyInstance) => void
  ): void {
    const spawnedSplits: Array<{ enemyId: EnemyId; x: number; z: number }> = [];

    for (const e of this.enemies) {
      if (e.dead || e.reachedCore) continue;

      // Decay status timers
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowAmount = 0;
      }
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.revealedTimer > 0) e.revealedTimer = Math.max(0, e.revealedTimer - dt);
      if (e.speedBoostTimer > 0) e.speedBoostTimer = Math.max(0, e.speedBoostTimer - dt);

      // DoT ticks
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.hp -= e.burnDps * dt;
      }
      if (e.poisonTimer > 0) {
        e.poisonTimer -= dt;
        e.hp -= e.poisonDps * (0.65 + e.poisonStacks * 0.35) * dt;
      }
      if (e.hp <= 0) {
        e.hp = 0;
        e.dead = true;
        continue;
      }

      // Boss abilities
      if (e.def.isBoss && e.def.bossAbility && e.stunTimer <= 0 && e.freezeTimer <= 0) {
        e.abilityTimer -= dt;
        if (e.abilityTimer <= 0) {
          this.triggerBossAbility(e, grid, onDisableTowers, spawnedSplits);
        }
      }

      // Movement
      if (e.freezeTimer > 0 || e.stunTimer > 0) {
        e.vx = 0;
        e.vz = 0;
        continue;
      }

      const boost = e.speedBoostTimer > 0 ? 1.45 : 1.0;
      let moveSpeed = e.def.speed * (1 - e.slowAmount) * boost;

      if (e.def.domain === 'ground') {
        const tx = Math.max(0, Math.min(grid.size - 1, Math.round(e.x)));
        const tz = Math.max(0, Math.min(grid.size - 1, Math.round(e.z)));
        const tile = grid.get(tx, tz)!;

        // Fluid pooling slows heavy traffic slightly & deposits fluid
        const poolDrag = Math.max(0.65, 1 - tile.fluidDepth * 0.12);
        moveSpeed *= poolDrag;

        const surgeBonus = e.speedBoostTimer > 0 && e.def.bossAbility === 'tidal_surge' ? 2.5 : 1;
        tile.fluidDepth = Math.min(3, tile.fluidDepth + e.def.fluidDeposit * surgeBonus * dt);

        // Sample flow from the current tile and steer toward the center of the next road tile
        // so ground units stay centered on cyan road lanes around 90-degree turns.
        const vec = flow.sampleFlow(grid, tx, tz, e.id);
        const targetX = tx + vec.vx;
        const targetZ = tz + vec.vz;
        const dxToTarget = targetX - e.x;
        const dzToTarget = targetZ - e.z;
        const magToTarget = Math.hypot(dxToTarget, dzToTarget) || 1;
        const steerX = dxToTarget / magToTarget;
        const steerZ = dzToTarget / magToTarget;

        const nextX = e.x + steerX * moveSpeed * dt;
        const nextZ = e.z + steerZ * moveSpeed * dt;
        const nx = Math.max(0, Math.min(grid.size - 1, Math.round(nextX)));
        const nz = Math.max(0, Math.min(grid.size - 1, Math.round(nextZ)));
        const nextTile = grid.get(nx, nz);

        // Enemies standing on a non-passable tile (e.g. a breach repaired back into a wall
        // under them, or a split child nudged off the lane) may always walk off it toward
        // the flow target, otherwise they'd be pulled back to the tile center forever.
        const onPassable =
          grid.isGroundPassable(tx, tz) || (tile.kind === 'ridge' && tile.fluidDepth > 1.2);
        const nextIsOwnTile = nx === tx && nz === tz;

        if (nextTile && nextTile.barrierActive && nextTile.barrierHp > 0 && !nextIsOwnTile) {
          // Pool against barrier and attack it
          tile.fluidDepth = Math.min(3, tile.fluidDepth + 0.5 * dt);
          const shieldHit = e.def.erosionPower * 18 * dt;
          nextTile.barrierHp = Math.max(0, nextTile.barrierHp - shieldHit);
          if (mods.hardlightReflect > 0) {
            e.hp -= mods.hardlightReflect * dt;
          }
          if (nextTile.barrierHp <= 0) {
            grid.dirtyFlow = true;
          }
          e.vx = 0;
          e.vz = 0;
        } else {
          const nextPassable =
            grid.isGroundPassable(nx, nz) ||
            Boolean(nextTile && nextTile.kind === 'ridge' && nextTile.fluidDepth > 1.2);
          if (nextPassable || !onPassable) {
            e.x = Math.max(0.2, Math.min(grid.size - 1.2, nextX));
            e.z = Math.max(0.2, Math.min(grid.size - 1.2, nextZ));
            e.vx = steerX * moveSpeed;
            e.vz = steerZ * moveSpeed;
          } else {
            // Pull back toward current passable tile center if straying toward a wall/pad
            const recX = tx - e.x;
            const recZ = tz - e.z;
            const recMag = Math.hypot(recX, recZ) || 1;
            e.x += (recX / recMag) * moveSpeed * dt;
            e.z += (recZ / recMag) * moveSpeed * dt;
            e.vx = (recX / recMag) * moveSpeed;
            e.vz = (recZ / recMag) * moveSpeed;
          }
        }

        // Erode adjacent walls/ridges when fluid pools
        if (tile.fluidDepth > 0.35) {
          for (const [ox, oz] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            if (grid.isErodible(tx + ox, tz + oz)) {
              grid.applyErosion(
                tx + ox,
                tz + oz,
                e.def.erosionPower * 0.055 * dt,
                mods.resinResistanceBonus
              );
            }
          }
        }
      } else {
        // Air units fly directly toward core with smooth weaving
        e.weavePhase += dt * 3.0;
        const dx = grid.corePos.x - e.x;
        const dz = grid.corePos.z - e.z;
        const dist = Math.hypot(dx, dz) || 1;
        const perpX = -dz / dist;
        const perpZ = dx / dist;
        const weave = Math.sin(e.weavePhase) * 0.35;
        const vx = (dx / dist + perpX * weave) * moveSpeed;
        const vz = (dz / dist + perpZ * weave) * moveSpeed;
        e.x += vx * dt;
        e.z += vz * dt;
        e.vx = vx;
        e.vz = vz;
      }

      // Check core arrival
      if (Math.hypot(e.x - grid.corePos.x, e.z - grid.corePos.z) <= 0.65) {
        e.reachedCore = true;
        onCoreHit(e.def.coreDamage);
      }
    }

    // Process all dead/reached-core units in one pass (DoT kills, tower kills, shatter kills)
    const alive: EnemyInstance[] = [];
    for (const e of this.enemies) {
      if (e.dead) {
        if (e.def.splitInto) {
          for (let s = 0; s < e.def.splitInto.count; s++) {
            const pos = this.splitPosition(e, grid);
            spawnedSplits.push({ enemyId: e.def.splitInto.enemyId, x: pos.x, z: pos.z });
          }
        }
        onKill(e);
        continue;
      }
      if (!e.reachedCore) {
        alive.push(e);
      }
    }
    this.enemies = alive;

    // Spawn any splits / summoned drones cleanly after iterating so none are duplicated
    for (const s of spawnedSplits) {
      this.spawn(s.enemyId, s.x, s.z, 1);
    }
  }

  /** Small random offset for a split child, kept on the parent's spot if the offset would leave the lane. */
  private splitPosition(parent: EnemyInstance, grid: GridMap): { x: number; z: number } {
    const x = parent.x + (Math.random() - 0.5) * 0.35;
    const z = parent.z + (Math.random() - 0.5) * 0.35;
    if (grid.isGroundPassable(Math.round(x), Math.round(z))) return { x, z };
    return { x: parent.x, z: parent.z };
  }

  private triggerBossAbility(
    boss: EnemyInstance,
    grid: GridMap,
    onDisableTowers: (cx: number, cz: number, radius: number, duration: number) => void,
    spawned: Array<{ enemyId: EnemyId; x: number; z: number }>
  ): void {
    const ability = boss.def.bossAbility;
    if (!ability) return;

    if (ability === 'cloak') {
      boss.cloaked = !boss.cloaked;
      boss.abilityTimer = boss.cloaked ? 4.2 : 6.0;
      if (boss.cloaked) {
        this.recentBossEvents.push({
          kind: 'cloak',
          x: boss.x,
          z: boss.z,
          bossName: boss.def.name,
        });
      }
    } else if (ability === 'emp_disable') {
      onDisableTowers(boss.x, boss.z, 4.5, 4.0);
      boss.abilityTimer = 8.5;
      this.recentBossEvents.push({
        kind: 'emp_disable',
        x: boss.x,
        z: boss.z,
        bossName: boss.def.name,
      });
    } else if (ability === 'tidal_surge') {
      boss.speedBoostTimer = 4.5;
      for (const other of this.enemies) {
        if (!other.dead && Math.hypot(other.x - boss.x, other.z - boss.z) <= 4.5) {
          other.speedBoostTimer = Math.max(other.speedBoostTimer, 4.5);
        }
      }
      const tile = grid.get(Math.round(boss.x), Math.round(boss.z));
      if (tile) tile.fluidDepth = Math.min(3, tile.fluidDepth + 1.5);
      boss.abilityTimer = 7.5;
      this.recentBossEvents.push({
        kind: 'tidal_surge',
        x: boss.x,
        z: boss.z,
        bossName: boss.def.name,
      });
    } else if (ability === 'prism_summon') {
      const resists: DamageType[] = ['fire', 'cold', 'electricity', 'poison'];
      boss.dynamicResist = resists[Math.floor(Math.random() * resists.length)];
      spawned.push({ enemyId: 'drone', x: boss.x - 0.5, z: boss.z });
      spawned.push({ enemyId: 'drone', x: boss.x + 0.5, z: boss.z });
      boss.abilityTimer = 9.0;
      this.recentBossEvents.push({
        kind: 'prism_summon',
        x: boss.x,
        z: boss.z,
        bossName: boss.def.name,
      });
    }
  }
}
