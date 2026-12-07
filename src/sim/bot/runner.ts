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
}

export function runOnce(
  sector: number,
  profile: BotProfile,
  seed: number,
  hpScale = 1,
  meta: MetaPreset = 'fresh'
): RunResult {
  const realRandom = Math.random;
  const rand = mulberry32(seed * 7919 + sector * 104729);
  Math.random = rand; // the sim uses Math.random for jitter: make runs reproducible
  try {
    const game = new HeadlessGame(sector, { enemyHpScale: hpScale, meta: metaPreset(meta) });
    const bot = new BalanceBot(game, profile, mulberry32(seed + 17));
    while (game.outcome === 'playing' && game.time < MAX_TIME) {
      bot.tick(DT);
      game.step(DT);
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
    };
  } finally {
    Math.random = realRandom;
  }
}
