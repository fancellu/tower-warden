import { ECONOMY } from '../../data/economy';
import { ENEMY_DEFS } from '../../data/enemies';
import { FUSION_RECIPES, TOWER_DEFS, type TowerId } from '../../data/towers';
import type { HeadlessGame } from '../HeadlessGame';
import type { TowerInstance } from '../TowerSystem';

/**
 * A scripted player for balance runs. It reads the map once (which pads see the most lane / air
 * route), then every think tick spends credits: fuse > fill a missing role > build or upgrade.
 *
 * Profiles span player skill: `expert` plays a tight greedy game, `casual` plays loosely
 * (sloppy placement, slow reactions, no fusion, no powers, hoards a little).
 */
export interface BotProfile {
  name: string;
  /** Pick the spot uniformly from the best N candidates (1 = always the best). */
  placementSloppiness: number;
  /** Seconds between decisions. */
  thinkInterval: number;
  /** Uses fusion recipes, and places towers next to fusion partners. */
  fuses: boolean;
  /** Fires Resonance powers. */
  usesPowers: boolean;
  /** Credits kept in reserve at all times. */
  reserve: number;
  /** Preference of building new towers over upgrading (towers wanted = base + perWave * wave). */
  towersBase: number;
  towersPerWave: number;
  /** Launch the next wave as soon as the last one clears (early-launch bonus) instead of waiting. */
  launchEarly: boolean;
  /** Buys only tier-1 towers until the tower cap, and upgrades only after that (the "spam every pad" strategy). */
  noUpgrades?: boolean;
  /**
   * Reacts to a failing shortcut ridge (TileState.shortcutGain) by building a tower on it, which stops
   * erosion there, once its integrity falls to this level. Undefined = never notices.
   */
  braceShortcutsAt?: number;
}

export const BOT_PROFILES: Record<string, BotProfile> = {
  expert: {
    name: 'expert',
    placementSloppiness: 1,
    thinkInterval: 0.25,
    fuses: true,
    usesPowers: true,
    reserve: 0,
    towersBase: 3,
    towersPerWave: 0.8,
    launchEarly: false,
    braceShortcutsAt: 0.75,
  },
  /** The expert minus fusion: the gap between the two is what fusion is worth. */
  nofuse: {
    name: 'nofuse',
    placementSloppiness: 1,
    thinkInterval: 0.25,
    fuses: false,
    usesPowers: true,
    reserve: 0,
    towersBase: 3,
    towersPerWave: 0.8,
    launchEarly: false,
    braceShortcutsAt: 0.75,
  },
  solid: {
    name: 'solid',
    placementSloppiness: 3,
    thinkInterval: 1.0,
    fuses: true,
    usesPowers: true,
    reserve: 0,
    towersBase: 3,
    towersPerWave: 1.0,
    launchEarly: false,
    braceShortcutsAt: 0.55,
  },
  casual: {
    name: 'casual',
    placementSloppiness: 8,
    thinkInterval: 3.0,
    fuses: false,
    usesPowers: false,
    reserve: 40,
    towersBase: 2,
    towersPerWave: 1.2,
    launchEarly: false,
    braceShortcutsAt: 0.3,
  },
  /** Fills the tower cap with tier-1 towers first, then upgrades. */
  spam: {
    name: 'spam',
    placementSloppiness: 1,
    thinkInterval: 0.5,
    fuses: false,
    usesPowers: false,
    reserve: 0,
    towersBase: 999,
    towersPerWave: 0,
    launchEarly: false,
    noUpgrades: true,
  },
};

interface Spot {
  x: number;
  z: number;
  ground: number;
  air: number;
}

/** Damage towers the bot builds, in rough order of preference. */
const ROSTER: TowerId[] = ['napalm', 'cryo', 'tesla', 'malware', 'resin', 'aegis', 'warp'];

export class BalanceBot {
  private thinkTimer = 0;
  private spots: Spot[] = [];
  private airPoints: Array<{ x: number; z: number }> = [];

  constructor(
    private readonly game: HeadlessGame,
    private readonly profile: BotProfile,
    private readonly rand: () => number
  ) {
    this.analyseMap();
  }

  private analyseMap(): void {
    const { grid } = this.game;
    const lane: Array<{ x: number; z: number }> = [];
    for (const t of grid.tiles) {
      if (t.kind === 'path' || t.kind === 'spawn') lane.push({ x: t.x, z: t.z });
    }
    // Air units fly straight from each spawn to the core
    for (const sp of grid.spawns) {
      const len = Math.hypot(grid.corePos.x - sp.x, grid.corePos.z - sp.z);
      for (let d = 0; d <= len; d += 0.5) {
        this.airPoints.push({
          x: sp.x + ((grid.corePos.x - sp.x) * d) / len,
          z: sp.z + ((grid.corePos.z - sp.z) * d) / len,
        });
      }
    }
    const R = 4.4;
    for (const t of grid.tiles) {
      if (t.kind !== 'empty' && t.kind !== 'wall' && t.kind !== 'ridge') continue;
      let ground = 0;
      for (const p of lane) if (Math.hypot(p.x - t.x, p.z - t.z) <= R) ground++;
      let air = 0;
      for (const p of this.airPoints) if (Math.hypot(p.x - t.x, p.z - t.z) <= R) air++;
      if (ground + air > 0) this.spots.push({ x: t.x, z: t.z, ground, air });
    }
  }

  /** Call every sim step. */
  public tick(dt: number): void {
    const g = this.game;
    if (g.outcome !== 'playing') return;
    this.thinkTimer -= dt;
    if (this.thinkTimer > 0) return;
    this.thinkTimer = this.profile.thinkInterval;

    if (this.profile.usesPowers) this.usePowers();
    for (let i = 0; i < 6 && this.spendOnce(); i++);

    const w = g.waves;
    if (!w.waveActive && !w.sectorComplete) {
      if (w.currentWaveIndex < 0 || this.profile.launchEarly) g.startNextWave();
    }
  }

  private usePowers(): void {
    const g = this.game;
    const live = g.enemies.enemies.filter((e) => !e.dead && !e.reachedCore);
    if (live.length === 0) return;
    const bossAlive = live.some((e) => e.def.isBoss);
    if (live.length >= 6 || bossAlive) {
      if (g.resonance.powerCooldown <= 0) g.power();
      for (let i = 0; i < g.meta.state.equippedActive.length; i++) g.triggerActive(i);
    }
  }

  private unlocked(): TowerId[] {
    return ROSTER.filter((id) => this.game.meta.isTowerUnlocked(id));
  }

  private budget(): number {
    return this.game.credits - this.profile.reserve;
  }

  /** One purchase; returns true if it bought something. */
  private spendOnce(): boolean {
    const g = this.game;
    if (this.profile.fuses && this.tryFuse()) return true;

    const towers = g.towers.towers;
    // A shortcut ridge about to breach comes first: build on it (occupied tiles can't erode), saving up if needed
    const brace = this.profile.braceShortcutsAt;
    if (brace !== undefined && towers.length < ECONOMY.maxTowers) {
      const failing = g.grid.tiles.find(
        (t) => t.shortcutGain > 0 && (t.kind === 'ridge' || t.kind === 'wall') && !t.towerInstanceId && t.integrity <= brace
      );
      if (failing) {
        const id = this.nextBuildType(g.waveNumber) ?? 'cryo';
        return g.place(id, failing.x, failing.z);
      }
    }
    const nextWave = g.waveNumber + (g.waves.waveActive ? 0 : 1);

    // Roles: anti-air before the first air wave, cloak sight before the first boss
    const hasAA = towers.some((t) => t.def.canHitAir && t.def.damageType !== 'support');
    if (nextWave >= 3 && !hasAA) return this.build(g.meta.isTowerUnlocked('tesla') ? 'tesla' : 'cryo', 'air');
    const hasSight = towers.some((t) => t.def.canDetectCloak);
    if (nextWave >= 5 && !hasSight && g.meta.isTowerUnlocked('aegis')) return this.build('aegis', 'air');

    const wanted = Math.floor(this.profile.towersBase + this.profile.towersPerWave * Math.max(0, nextWave - 1));
    const fusionPair = new Set(this.profile.fuses ? this.fusionCandidates(towers).map((t) => t.id) : []);
    const upgradeCost = (t: TowerInstance) => t.def.tiers[t.tier + 1].cost - (fusionPair.has(t.id) ? 1 : 0);
    const upgradable = towers.filter((t) => t.tier < 2 && !t.def.evolvedFrom).sort((a, b) => upgradeCost(a) - upgradeCost(b));

    // Spam builds tier-1 towers until the cap, then has to upgrade like everyone else
    if (this.profile.noUpgrades && towers.length < ECONOMY.maxTowers) {
      const id = this.nextBuildType(nextWave);
      return id ? this.build(id, this.isAirTower(id) && this.airShare(nextWave) > 0.3 ? 'air' : 'auto') : false;
    }
    const capped = towers.length >= ECONOMY.maxTowers;
    if (!capped && (towers.length < wanted || upgradable.length === 0)) {
      const id = this.nextBuildType(nextWave);
      if (id && this.build(id, this.isAirTower(id) && this.airShare(nextWave) > 0.3 ? 'air' : 'auto')) return true;
      if (upgradable.length === 0) return false;
    }
    // Upgrade the cheapest (fusion partners count as a bit cheaper); otherwise save up for it
    const t = upgradable[0];
    if (!t) return false;
    if (t.def.tiers[t.tier + 1].cost <= this.budget()) return g.upgrade(t.id);
    return false;
  }

  private isAirTower(id: TowerId): boolean {
    const d = TOWER_DEFS[id];
    return d.canHitAir && d.damageType !== 'support';
  }

  /** Fraction of the coming wave's HP that flies. */
  private airShare(waveNumber: number): number {
    const wave = this.game.sector.waves[waveNumber - 1];
    if (!wave) return 0;
    let air = 0;
    let all = 0;
    for (const grp of wave.groups) {
      const d = ENEMY_DEFS[grp.enemyId];
      const hp = d.hp * grp.count;
      all += hp;
      if (d.domain === 'air') air += hp;
    }
    return all > 0 ? air / all : 0;
  }

  private nextBuildType(nextWave: number): TowerId | null {
    const ids = this.unlocked();
    if (ids.length === 0) return null;
    const counts = new Map<TowerId, number>();
    let airValue = 0;
    let allValue = 0;
    for (const t of this.game.towers.towers) {
      const ids2 = (t.def.evolvedFrom ?? [t.def.id]) as TowerId[];
      for (const id of ids2) counts.set(id, (counts.get(id) ?? 0) + 1);
      allValue += t.totalSpent;
      if (t.def.canHitAir && t.def.damageType !== 'support') airValue += t.totalSpent;
    }
    // Weighted rotation: favour damage towers, cap support; lean anti-air when air is coming
    const needAir = Math.max(this.airShare(nextWave), this.airShare(nextWave + 1)) > (allValue > 0 ? airValue / allValue : 0);
    const weight: Partial<Record<TowerId, number>> = { napalm: 3, cryo: 2, tesla: 2.5, malware: 2, resin: 1, aegis: 0.6, warp: 0.6 };
    let best: TowerId | null = null;
    let bestScore = -Infinity;
    for (const id of ids) {
      let score = (weight[id] ?? 1) / (1 + (counts.get(id) ?? 0)) + this.rand() * 0.3;
      if (needAir && this.isAirTower(id)) score *= 2.5;
      if (score > bestScore) {
        bestScore = score;
        best = id;
      }
    }
    return best;
  }

  private build(id: TowerId, focus: 'ground' | 'air' | 'auto' = 'auto'): boolean {
    const g = this.game;
    const def = TOWER_DEFS[id];
    if (g.towers.buildCost(id) > this.budget()) return false;
    const partners = this.profile.fuses ? this.partnersOf(id) : new Set<TowerId>();
    const scored = this.spots
      .filter((s) => g.grid.canPlaceTower(s.x, s.z, id))
      .map((s) => {
        let score = focus === 'air' ? s.air * 2 + s.ground * 0.3 : (def.canHitGround ? s.ground : 0) + (def.canHitAir ? s.air * 0.4 : 0);
        if (partners.size > 0) {
          const nextTo = g.towers.towers.some(
            (t) => partners.has(t.def.id as TowerId) && Math.max(Math.abs(t.x - s.x), Math.abs(t.z - s.z)) === 1 && !this.hasFusionMate(t)
          );
          if (nextTo) score += 1.5; // tie-breaker only: coverage comes first
        }
        return { s, score };
      })
      .sort((a, b) => b.score - a.score);
    if (scored.length === 0) return false;
    const n = Math.min(scored.length, this.profile.placementSloppiness);
    const pick = scored[Math.floor(this.rand() * n)].s;
    return g.place(id, pick.x, pick.z);
  }

  private partnersOf(id: TowerId): Set<TowerId> {
    const out = new Set<TowerId>();
    for (const r of FUSION_RECIPES) {
      if (r.ingredients[0] === id) out.add(r.ingredients[1]);
      if (r.ingredients[1] === id) out.add(r.ingredients[0]);
    }
    return out;
  }

  private hasFusionMate(t: TowerInstance): boolean {
    return this.game.towers.neighbours(t).some((n) => this.isRecipePair(t, n));
  }

  private isRecipePair(a: TowerInstance, b: TowerInstance): boolean {
    return FUSION_RECIPES.some(
      (r) =>
        (r.ingredients[0] === a.def.id && r.ingredients[1] === b.def.id) ||
        (r.ingredients[1] === a.def.id && r.ingredients[0] === b.def.id)
    );
  }

  /** Towers that already sit next to a recipe partner. */
  private fusionCandidates(towers: TowerInstance[]): TowerInstance[] {
    return towers.filter((t) => this.game.towers.neighbours(t).some((n) => !n.def.evolvedFrom && this.isRecipePair(t, n)));
  }

  private tryFuse(): boolean {
    const g = this.game;
    // Fuse once the defence is broad enough, and only in the calm between waves
    if (g.waves.waveActive || g.towers.towers.length < 8 || g.waveNumber < 5) return false;
    for (const a of g.towers.towers) {
      for (const b of g.towers.neighbours(a)) {
        const r = g.towers.fusionRecipe(a, b);
        if (r && r.cost <= this.budget()) return g.fuse(a.id, b.id);
      }
    }
    return false;
  }
}
