import { TOWER_LIST } from '../../data/towers';
import { HeadlessGame } from '../HeadlessGame';
import { createInitialMetaState, type MetaSaveState } from '../MetaSystem';
import { BalanceBot, type BotProfile } from './BalanceBot';

/** Save states the bot can play with: a new player, or someone further into the meta game. */
export type MetaPreset = 'fresh' | 'unlocked' | 'veteran' | 'eclipse' | 'eclipse_only' | 'reactor_only';

export function metaPreset(preset: MetaPreset): MetaSaveState {
  const m = createInitialMetaState();
  if (preset === 'fresh') return m;
  m.unlockedTowers = TOWER_LIST.map((d) => d.id);
  if (preset === 'veteran') {
    m.passiveSlotsUnlocked = 2;
    m.equippedPassive = ['thermobaric_virus', 'superconductor_grid'];
    m.activeSlotsUnlocked = 2;
    m.equippedActive = ['emergency_emp', 'overclock_pulse'];
  }
  if (preset === 'eclipse_only' || preset === 'reactor_only') {
    m.passiveSlotsUnlocked = 2;
    m.equippedPassive = ['thermobaric_virus', 'superconductor_grid'];
    m.equippedActive = [preset === 'eclipse_only' ? 'eclipse_annihilator' : 'hyper_reactor'];
  }
  if (preset === 'eclipse') {
    m.passiveSlotsUnlocked = 2;
    m.equippedPassive = ['thermobaric_virus', 'superconductor_grid'];
    m.activeSlotsUnlocked = 2;
    m.equippedActive = ['eclipse_annihilator', 'hyper_reactor'];
  }
  return m;
}

/** Plays one sector to the end with a bot. Seeded, so the same arguments give the same game. */
const DT = 1 / 30;
const MAX_TIME = 60 * 30;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RunResult {
  sector: number;
  profile: string;
  seed: number;
  hpScale: number;
  outcome: 'victory' | 'defeat' | 'timeout';
  hpLeft: number;
  maxHp: number;
  reachedWave: number;
  worstWave: { wave: number; hpLost: number };
  towers: string[];
  creditsBanked: number;
  time: number;
  breaches: number;
  erosionDone: number;
  /** Tiles left damaged (integrity < 1, not breached) at the end. */
  tilesDamaged: number;
  /** Shortest spawn -> core route length, at the start and at the end (breaches can shorten it). */
  routeStart: number;
  routeEnd: number;
  /** Shortest route seen at any moment (ridges flooded past 1.2 fluid are walkable while flooded). */
  routeMin: number;
  breachMap: string[];
  /** Wave in which the first shortcut-guarding tile breached (0 = never). */
  shortcutWave: number;
}

export function runOnce(
  sector: number,
  profile: BotProfile,
  seed: number,
  hpScale = 1,
  meta: MetaPreset = 'fresh',
  erosionScale = 1
): RunResult {
  const realRandom = Math.random;
  const rand = mulberry32(seed * 7919 + sector * 104729);
  Math.random = rand; // the sim uses Math.random for jitter: make runs reproducible
  try {
    const game = new HeadlessGame(sector, { enemyHpScale: hpScale, meta: metaPreset(meta), erosionScale });
    const route = () => Math.min(...game.grid.spawns.map((sp) => game.flow.getDistance(game.grid, sp.x, sp.z)));
    const routeStart = route();
    const bot = new BalanceBot(game, profile, mulberry32(seed + 17));
    let routeMin = routeStart;
    let lastRouteCheck = 0;
    while (game.outcome === 'playing' && game.time < MAX_TIME) {
      bot.tick(DT);
      game.step(DT);
      if (game.time - lastRouteCheck >= 0.5) {
        lastRouteCheck = game.time;
        routeMin = Math.min(routeMin, route());
      }
    }
    const worst = game.waveLog.reduce((w, l) => (l.hpLost > w.hpLost ? { wave: l.wave, hpLost: l.hpLost } : w), {
      wave: 0,
      hpLost: 0,
    });
    return {
      sector,
      profile: profile.name,
      seed,
      hpScale,
      outcome: game.outcome === 'playing' ? 'timeout' : game.outcome,
      hpLeft: game.hp,
      maxHp: game.sector.startingHp,
      reachedWave: game.waveNumber,
      worstWave: worst,
      towers: game.towers.towers.map((t) => (t.def.evolvedFrom ? t.def.id.toUpperCase() : `${t.def.id}${t.tier + 1}`)),
      creditsBanked: game.credits,
      time: game.time,
      breaches: game.breaches.length,
      erosionDone: game.erosionDone,
      tilesDamaged: game.grid.tiles.filter((t) => (t.kind === 'wall' || t.kind === 'ridge') && t.integrity < 0.999).length,
      routeStart,
      routeEnd: route(),
      routeMin,
      shortcutWave: game.breaches.find((b) => (game.grid.get(b.x, b.z)?.shortcutGain ?? 0) > 0)?.wave ?? 0,
      breachMap: game.breaches.map((b) => `${b.x},${b.z}@w${b.wave}`),
    };
  } finally {
    Math.random = realRandom;
  }
}
