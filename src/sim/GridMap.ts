import type { SectorDef } from '../data/sectors';
import { TOWER_DEFS, type TowerId } from '../data/towers';

export type TileKind =
  | 'empty'
  | 'path'
  | 'wall'
  | 'ridge'
  | 'breached'
  | 'spawn'
  | 'core'
  | 'tower';

export interface TileState {
  x: number;
  z: number;
  kind: TileKind;
  baseKind: TileKind;
  elevation: number;
  integrity: number; // 0..1 (1 = intact, 0 = breached)
  fluidDepth: number; // 0..3
  resinCoat: number; // 0..1 (erosion resistance)
  frozenTimer: number; // >0 = frozen solid, halts erosion
  towerInstanceId: string | null;
  barrierActive: boolean;
  barrierHp: number;
  barrierMaxHp: number;
  /**
   * For walls/ridges: how many steps shorter some spawn's route becomes if this tile breaches
   * (0 = breaching it opens nothing). Set by FluidFlowField.markShortcuts when a sector loads.
   */
  shortcutGain: number;
}

export const GRID_SIZE = 24;
/** Erosion multiplier on walls/ridges that guard a shortcut (see TileState.shortcutGain). */
export let SHORTCUT_HARDNESS = 0.15;
/** For balance studies only. */
export function setShortcutHardness(v: number): void {
  SHORTCUT_HARDNESS = v;
}

export class GridMap {
  public readonly size = GRID_SIZE;
  public readonly tiles: TileState[];
  public readonly spawns: Array<{ x: number; z: number }> = [];
  public corePos: { x: number; z: number } = { x: 20, z: 20 };
  public dirtyFlow = true;
  public dirtyVisuals = true;
  public recentBreaches: Array<{ x: number; z: number }> = [];
  public recentErosions: Array<{ x: number; z: number; integrity: number }> = [];

  constructor(sector: SectorDef) {
    this.tiles = new Array(this.size * this.size);
    for (let z = 0; z < this.size; z++) {
      const row = sector.layout[z] ?? '.'.repeat(this.size);
      for (let x = 0; x < this.size; x++) {
        const ch = row[x] ?? '.';
        let kind: TileKind = 'empty';
        let elevation = 0.25;
        if (ch === 'P') {
          kind = 'path';
          elevation = 0.05;
        } else if (ch === 'W') {
          kind = 'wall';
          elevation = 0.85;
        } else if (ch === 'R') {
          kind = 'ridge';
          elevation = 0.48;
        } else if (ch === 'S') {
          kind = 'spawn';
          elevation = 0.1;
          this.spawns.push({ x, z });
        } else if (ch === 'C') {
          kind = 'core';
          elevation = 0.2;
          this.corePos = { x, z };
        }
        this.tiles[this.idx(x, z)] = {
          x,
          z,
          kind,
          baseKind: kind,
          elevation,
          integrity: 1,
          fluidDepth: 0,
          resinCoat: 0,
          frozenTimer: 0,
          towerInstanceId: null,
          barrierActive: false,
          barrierHp: 0,
          barrierMaxHp: 0,
          shortcutGain: 0,
        };
      }
    }
  }

  public idx(x: number, z: number): number {
    return z * this.size + x;
  }

  public inBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < this.size && z < this.size;
  }

  public get(x: number, z: number): TileState | undefined {
    if (!this.inBounds(x, z)) return undefined;
    return this.tiles[this.idx(x, z)];
  }

  public isGroundPassable(x: number, z: number): boolean {
    const t = this.get(x, z);
    if (!t) return false;
    if (t.barrierActive && t.barrierHp > 0) return false;
    return (
      t.kind === 'path' ||
      t.kind === 'breached' ||
      t.kind === 'spawn' ||
      t.kind === 'core'
    );
  }

  public isErodible(x: number, z: number): boolean {
    const t = this.get(x, z);
    if (!t) return false;
    return (t.kind === 'wall' || t.kind === 'ridge') && !t.towerInstanceId;
  }

  public canPlaceTower(x: number, z: number, towerId: TowerId): boolean {
    const t = this.get(x, z);
    if (!t || t.towerInstanceId !== null) return false;
    if (TOWER_DEFS[towerId].placeOnPath) {
      // Path-placed control towers go on lane paths or breached channels (never directly on spawn or core)
      return t.kind === 'path' || t.kind === 'breached';
    }
    return t.kind === 'empty' || t.kind === 'wall' || t.kind === 'ridge';
  }

  public applyErosion(x: number, z: number, amount: number, resinResistanceBonus = 0): boolean {
    const t = this.get(x, z);
    if (!t || !this.isErodible(x, z)) return false;
    if (t.frozenTimer > 0) return false;

    const resist = Math.min(0.88, t.resinCoat * 0.65 + resinResistanceBonus);
    // Shortcut ridges sit where the swarm piles up, so they are reinforced: a mid-game threat, not a wave-2 one
    const hardness = (t.kind === 'wall' ? 0.55 : 1.0) * (t.shortcutGain > 0 ? SHORTCUT_HARDNESS : 1);
    const delta = amount * hardness * (1 - resist);
    if (delta <= 0) return false;

    t.integrity = Math.max(0, t.integrity - delta);
    const baseElev = t.kind === 'wall' ? 0.85 : 0.48;
    t.elevation = 0.06 + (baseElev - 0.06) * t.integrity;
    this.dirtyVisuals = true;
    this.recentErosions.push({ x, z, integrity: t.integrity });

    if (t.integrity <= 0) {
      this.breachTile(x, z);
      return true;
    }
    return false;
  }

  public breachTile(x: number, z: number): void {
    const t = this.get(x, z);
    if (!t) return;
    t.kind = 'breached';
    t.integrity = 0;
    t.elevation = 0.04;
    this.dirtyFlow = true;
    this.dirtyVisuals = true;
    this.recentBreaches.push({ x, z });
  }

  public reinforceTile(x: number, z: number, amount: number): void {
    const t = this.get(x, z);
    if (!t) return;
    t.resinCoat = Math.min(1, t.resinCoat + amount);
    this.dirtyVisuals = true;
  }

  public repairTerrain(cx: number, cz: number, radius: number, amount: number): number {
    let repaired = 0;
    const r2 = radius * radius;
    for (const t of this.tiles) {
      const dx = t.x - cx;
      const dz = t.z - cz;
      if (dx * dx + dz * dz > r2) continue;

      // Evaporate excess pooled fluid
      if (t.fluidDepth > 0) {
        t.fluidDepth = Math.max(0, t.fluidDepth - amount * 1.5);
      }

      if (t.baseKind === 'wall' || t.baseKind === 'ridge') {
        if (t.kind === 'breached' && !t.towerInstanceId) {
          t.kind = t.baseKind;
          t.integrity = Math.min(1, amount);
          this.dirtyFlow = true;
          repaired++;
        } else if (t.integrity < 1) {
          t.integrity = Math.min(1, t.integrity + amount);
          repaired++;
        }
        const baseElev = t.kind === 'wall' ? 0.85 : 0.48;
        t.elevation = 0.06 + (baseElev - 0.06) * t.integrity;
      }

      if (t.barrierActive && t.barrierMaxHp > 0) {
        t.barrierHp = Math.min(t.barrierMaxHp, t.barrierHp + t.barrierMaxHp * amount);
      }
    }
    if (repaired > 0) this.dirtyVisuals = true;
    return repaired;
  }
}
