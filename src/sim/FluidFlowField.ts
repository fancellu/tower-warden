import { GridMap } from './GridMap';

const DIRS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const BARRIER_STEP_COST = 30;

export class FluidFlowField {
  public readonly distance: Float32Array;
  public readonly dirX: Float32Array;
  public readonly dirZ: Float32Array;
  private readonly size: number;

  constructor(size: number) {
    this.size = size;
    const len = size * size;
    this.distance = new Float32Array(len);
    this.dirX = new Float32Array(len);
    this.dirZ = new Float32Array(len);
  }

  /**
   * Computes a Dijkstra distance & flow field from the Core across passable tiles,
   * while allowing spillover paths across flooded low ridges/barriers as high-cost routes.
   */
  public recompute(grid: GridMap): void {
    this.distance.fill(1e6);
    this.dirX.fill(0);
    this.dirZ.fill(0);

    const queue: number[] = [];
    const coreIdx = grid.idx(grid.corePos.x, grid.corePos.z);
    this.distance[coreIdx] = 0;
    queue.push(coreIdx);

    // Simple priority queue via sorted insertion or bucketed BFS (grid is 24x24 = 576 tiles, so fast array min-pop is <0.05ms)
    while (queue.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < queue.length; i++) {
        if (this.distance[queue[i]] < this.distance[queue[bestPos]]) {
          bestPos = i;
        }
      }
      const curIdx = queue[bestPos];
      queue[bestPos] = queue[queue.length - 1];
      queue.pop();

      const cx = curIdx % this.size;
      const cz = Math.floor(curIdx / this.size);
      const curDist = this.distance[curIdx];

      for (const [dx, dz] of DIRS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!grid.inBounds(nx, nz)) continue;

        const tile = grid.get(nx, nz)!;
        let stepCost = Infinity;
        if (grid.isGroundPassable(nx, nz)) {
          // Slight penalty through thick pooled fluid so fluid spreads organically around bottlenecks
          stepCost = 1 + tile.fluidDepth * 0.15;
        } else if (tile.barrierActive && tile.barrierHp > 0) {
          // Active Hardlight barrier: expensive enough that swarms take a reasonable detour,
          // but always routable so a fully blocked lane makes enemies push into the shield
          // (and attack it) instead of having no path and stalling the wave forever.
          stepCost = BARRIER_STEP_COST;
        } else if (tile.kind === 'ridge' && tile.fluidDepth > 1.2) {
          // Spill-over over flooded low ridges!
          stepCost = 4.5;
        } else if (tile.barrierActive && tile.barrierHp <= 0) {
          stepCost = 1.5;
        }

        if (!Number.isFinite(stepCost)) continue;
        const nIdx = grid.idx(nx, nz);
        const nextDist = curDist + stepCost;
        if (nextDist < this.distance[nIdx]) {
          this.distance[nIdx] = nextDist;
          queue.push(nIdx);
        }
      }
    }

    // Build unit flow vectors pointing toward lowest distance neighbor
    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const i = grid.idx(x, z);
        if (x === grid.corePos.x && z === grid.corePos.z) continue;

        let bestDist = this.distance[i];
        let vx = 0;
        let vz = 0;
        for (const [dx, dz] of DIRS) {
          const nx = x + dx;
          const nz = z + dz;
          if (!grid.inBounds(nx, nz)) continue;
          const nd = this.distance[grid.idx(nx, nz)];
          if (nd < bestDist) {
            bestDist = nd;
            vx = dx;
            vz = dz;
          }
        }

        // Fallback: if on a non-passable tile, steer back toward the nearest passable road/breach tile
        if (vx === 0 && vz === 0) {
          let bestRoadDist = Infinity;
          let bestRx = 0;
          let bestRz = 0;
          for (const t of grid.tiles) {
            if (!grid.isGroundPassable(t.x, t.z)) continue;
            const d = Math.hypot(t.x - x, t.z - z);
            if (d < bestRoadDist) {
              bestRoadDist = d;
              bestRx = t.x - x;
              bestRz = t.z - z;
            }
          }
          if (bestRoadDist < Infinity && bestRoadDist > 0.01) {
            vx = bestRx / bestRoadDist;
            vz = bestRz / bestRoadDist;
          } else {
            const toCoreX = grid.corePos.x - x;
            const toCoreZ = grid.corePos.z - z;
            const mag = Math.hypot(toCoreX, toCoreZ) || 1;
            vx = toCoreX / mag;
            vz = toCoreZ / mag;
          }
        }
        this.dirX[i] = vx;
        this.dirZ[i] = vz;
      }
    }

    grid.dirtyFlow = false;
  }

  /**
   * Simulates digital fluid diffusion, pooling pressure against walls/barriers,
   * barrier damage from fluid pressure, and wall/ridge erosion leading to breaches.
   */
  public stepFluidAndErosion(
    grid: GridMap,
    dt: number,
    erosionMultiplier = 1,
    resinResistanceBonus = 0
  ): boolean {
    let anyBreach = false;

    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const t = grid.get(x, z)!;

        if (t.frozenTimer > 0) {
          t.frozenTimer = Math.max(0, t.frozenTimer - dt);
        }
        if (t.resinCoat > 0) {
          t.resinCoat = Math.max(0, t.resinCoat - dt * 0.03);
        }

        // Evaporate fluid naturally over time
        if (t.fluidDepth > 0) {
          const evap = t.frozenTimer > 0 ? 0.04 : 0.14;
          t.fluidDepth = Math.max(0, t.fluidDepth - evap * dt);
        }

        if (t.fluidDepth <= 0.18) continue;

        // Diffuse fluid slightly to lower-depth passable neighbors & erode adjacent barriers/walls
        for (const [dx, dz] of DIRS) {
          const nx = x + dx;
          const nz = z + dz;
          const n = grid.get(nx, nz);
          if (!n) continue;

          if (grid.isGroundPassable(nx, nz) && n.fluidDepth < t.fluidDepth - 0.1) {
            const flow = (t.fluidDepth - n.fluidDepth) * 0.65 * dt;
            t.fluidDepth -= flow * 0.5;
            n.fluidDepth = Math.min(3, n.fluidDepth + flow * 0.5);
          } else if (n.barrierActive && n.barrierHp > 0 && t.fluidDepth > 0.45) {
            // Pooled fluid presses against Hardlight barrier
            const pressureDmg = t.fluidDepth * 14 * erosionMultiplier * dt;
            n.barrierHp = Math.max(0, n.barrierHp - pressureDmg);
            if (n.barrierHp <= 0) {
              grid.dirtyFlow = true;
            }
          } else if (grid.isErodible(nx, nz) && t.fluidDepth > 0.55 && t.frozenTimer <= 0) {
            // High fluid depth erodes adjacent walls & ridges
            const erosionDmg = (t.fluidDepth - 0.35) * 0.11 * erosionMultiplier * dt;
            if (grid.applyErosion(nx, nz, erosionDmg, resinResistanceBonus)) {
              anyBreach = true;
              // Fluid spills into newly carved channel!
              const spilled = Math.min(t.fluidDepth * 0.45, 0.8);
              t.fluidDepth -= spilled;
              n.fluidDepth = Math.min(3, n.fluidDepth + spilled);
            }
          }
        }
      }
    }

    if (grid.dirtyFlow) {
      this.recompute(grid);
    }
    return anyBreach;
  }

  public getDistance(grid: GridMap, wx: number, wz: number): number {
    const x = Math.max(0, Math.min(this.size - 1, Math.round(wx)));
    const z = Math.max(0, Math.min(this.size - 1, Math.round(wz)));
    return this.distance[grid.idx(x, z)];
  }

  public sampleFlow(grid: GridMap, wx: number, wz: number): { vx: number; vz: number } {
    const x = Math.max(0, Math.min(this.size - 1, Math.round(wx)));
    const z = Math.max(0, Math.min(this.size - 1, Math.round(wz)));
    const i = grid.idx(x, z);
    return { vx: this.dirX[i], vz: this.dirZ[i] };
  }
}
