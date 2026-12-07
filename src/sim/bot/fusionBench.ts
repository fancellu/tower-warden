import { SECTORS } from '../../data/sectors';
import { FUSION_RECIPES, TOWER_DEFS, type TowerId } from '../../data/towers';
import { HeadlessGame } from '../HeadlessGame';

/**
 * Measures each fusion recipe: the same two max-tier towers on the same tiles, fused vs unfused,
 * plus a small fixed support battery, facing sector 01's waves with an unkillable core.
 * Reports damage dealt and the core HP that leaked through (lower is better).
 */
const DT = 1 / 30;

interface BenchResult {
  damage: number;
  leaked: number;
  kills: number;
}

function laneTiles(game: HeadlessGame): Array<{ x: number; z: number }> {
  return game.grid.tiles.filter((t) => t.kind === 'path' || t.kind === 'spawn').map((t) => ({ x: t.x, z: t.z }));
}

function coverage(lane: Array<{ x: number; z: number }>, x: number, z: number, r: number): number {
  return lane.filter((p) => Math.hypot(p.x - x, p.z - z) <= r).length;
}

/** Tiles on the route ground enemies actually walk: downhill on the flow field from each spawn. */
function routeTiles(game: HeadlessGame): Set<string> {
  const out = new Set<string>();
  for (const sp of game.grid.spawns) {
    let x = sp.x;
    let z = sp.z;
    for (let guard = 0; guard < 600; guard++) {
      out.add(`${x},${z}`);
      let best = { x, z, d: game.flow.getDistance(game.grid, x, z) };
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!game.grid.inBounds(x + dx, z + dz)) continue;
        const d = game.flow.getDistance(game.grid, x + dx, z + dz);
        if (d < best.d) best = { x: x + dx, z: z + dz, d };
      }
      if (best.x === x && best.z === z) break;
      x = best.x;
      z = best.z;
    }
  }
  return out;
}

/** Best adjacent pair of tiles for two towers; path-placed towers must sit on the live route. */
function pickPair(game: HeadlessGame, a: TowerId, b: TowerId, avoid: Set<string>) {
  const lane = laneTiles(game);
  const route = routeTiles(game);
  const ok = (id: TowerId, x: number, z: number) =>
    game.grid.canPlaceTower(x, z, id) && (!TOWER_DEFS[id].placeOnPath || route.has(`${x},${z}`));
  let best: { ax: number; az: number; bx: number; bz: number; score: number } | null = null;
  for (const ta of game.grid.tiles) {
    if (avoid.has(`${ta.x},${ta.z}`) || !ok(a, ta.x, ta.z)) continue;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const bx = ta.x + dx;
        const bz = ta.z + dz;
        if (avoid.has(`${bx},${bz}`) || !ok(b, bx, bz)) continue;
        const score = coverage(lane, ta.x, ta.z, 4.6) + coverage(lane, bx, bz, 4.6);
        if (!best || score > best.score) best = { ax: ta.x, az: ta.z, bx, bz, score };
      }
    }
  }
  return best;
}

function maxed(game: HeadlessGame, id: TowerId, x: number, z: number): string {
  if (!game.place(id, x, z)) throw new Error(`cannot place ${id} at ${x},${z}`);
  const t = game.towers.towers[game.towers.towers.length - 1];
  game.upgrade(t.id);
  game.upgrade(t.id);
  return t.id;
}

function runBench(a: TowerId, b: TowerId, fuse: boolean, sector: number): BenchResult {
  const realRandom = Math.random;
  let seed = 12345;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  try {
    const game = new HeadlessGame(sector);
    for (const def of Object.values(TOWER_DEFS)) game.meta.unlockTower(def.id);
    game.credits = 1e7;

    // Fixed support battery: one T2 Napalm + one T2 Tesla at the next best spots
    const pair = pickPair(game, a, b, new Set())!;
    const taken = new Set([`${pair.ax},${pair.az}`, `${pair.bx},${pair.bz}`]);
    const lane = laneTiles(game);
    for (const id of ['napalm', 'tesla'] as TowerId[]) {
      const spot = game.grid.tiles
        .filter((t) => !taken.has(`${t.x},${t.z}`) && game.grid.canPlaceTower(t.x, t.z, id))
        .sort((p, q) => coverage(lane, q.x, q.z, 4.6) - coverage(lane, p.x, p.z, 4.6))[0];
      game.place(id, spot.x, spot.z);
      game.upgrade(game.towers.towers[game.towers.towers.length - 1].id);
      taken.add(`${spot.x},${spot.z}`);
    }

    const ida = maxed(game, a, pair.ax, pair.az);
    const idb = maxed(game, b, pair.bx, pair.bz);
    if (fuse && !game.fuse(ida, idb)) throw new Error(`fuse failed ${a}+${b}`);
    game.credits = 0;

    game.startNextWave();
    let lastWave = game.waveNumber;
    while (!game.waves.sectorComplete && game.time < 3000) {
      game.hp = 1e9; // core can't fall: we count what leaks
      game.step(DT);
      if (!game.waves.waveActive && game.waveNumber === lastWave) {
        game.startNextWave();
        lastWave = game.waveNumber;
      }
    }
    const leaked = game.waveLog.reduce((s, w) => s + w.hpLost, 0);
    const damage = game.towers.towers.reduce((s, t) => s + t.damageDealt, 0);
    const kills = game.towers.towers.reduce((s, t) => s + t.kills, 0);
    return { damage: Math.round(damage), leaked, kills };
  } finally {
    Math.random = realRandom;
  }
}

export function fusionReport(sector = 1): void {
  console.log(`Fusion bench on ${SECTORS[sector].name}: pair of T3 towers vs their fusion (+T2 napalm & tesla battery)\n`);
  console.log('recipe                    cost   leaked unfused -> fused     damage unfused -> fused');
  for (const r of FUSION_RECIPES) {
    const [a, b] = r.ingredients;
    const un = runBench(a, b, false, sector);
    const fu = runBench(a, b, true, sector);
    const verdict = fu.leaked < un.leaked ? 'BETTER' : fu.leaked > un.leaked ? 'worse' : 'same';
    console.log(
      `${`${a}+${b} -> ${r.result}`.padEnd(26)}${String(r.cost).padStart(4)}   ${String(un.leaked).padStart(6)} -> ${String(
        fu.leaked
      ).padEnd(6)} ${verdict.padEnd(7)}   ${String(un.damage).padStart(8)} -> ${fu.damage}`
    );
  }
}
