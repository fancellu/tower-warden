export type ModuleKind = 'active' | 'passive';

export interface MetaModuleDef {
  id: string;
  name: string;
  kind: ModuleKind;
  tier: 'base' | 'evolved';
  costShards: number;
  cooldown?: number; // seconds for active modules
  color: string;
  description: string;
  recipe?: [string, string];
  effectKey: string;
}

/** Eclipse Annihilator's strike radius (its EMP stun still covers the whole map). */
export const ECLIPSE_RADIUS = 5;
/** Credits Hyper Reactor mints per activation (was 75: a gold printer on a 24s cooldown). */
export const REACTOR_CREDITS = 25;

export const META_MODULES: Record<string, MetaModuleDef> = {
  // Base Passives
  cryo_core: {
    id: 'cryo_core',
    name: 'Cryo Core',
    kind: 'passive',
    tier: 'base',
    costShards: 25,
    color: '#00f0ff',
    description: '+25% Cold damage & +0.6s freeze duration.',
    effectKey: 'cryo_boost',
  },
  tesla_capacitor: {
    id: 'tesla_capacitor',
    name: 'Tesla Capacitor',
    kind: 'passive',
    tier: 'base',
    costShards: 30,
    color: '#a855f7',
    description: '+20% Electricity damage & +1 chain bounce.',
    effectKey: 'tesla_boost',
  },
  resin_mastery: {
    id: 'resin_mastery',
    name: 'Resin Mastery',
    kind: 'passive',
    tier: 'base',
    costShards: 25,
    color: '#ff2a85',
    description: 'Synth-Resin slow +15% stronger & erosion reduction +15%.',
    effectKey: 'resin_boost',
  },
  hardlight_aegis: {
    id: 'hardlight_aegis',
    name: 'Hardlight Aegis',
    kind: 'passive',
    tier: 'base',
    costShards: 30,
    color: '#00ffd5',
    description: '+40% Hardlight shield HP & 3x passive shield regen.',
    effectKey: 'hardlight_boost',
  },
  shard_miner: {
    id: 'shard_miner',
    name: 'Shard Miner',
    kind: 'passive',
    tier: 'base',
    costShards: 35,
    color: '#ffd166',
    description: '+20% starting credits & +25% Neon Shards earned.',
    effectKey: 'economy_boost',
  },
  napalm_catalyst: {
    id: 'napalm_catalyst',
    name: 'Napalm Catalyst',
    kind: 'passive',
    tier: 'base',
    costShards: 30,
    color: '#ff7b29',
    description: '+25% Fire & Poison DoT damage.',
    effectKey: 'dot_boost',
  },

  // Base Actives
  emergency_emp: {
    id: 'emergency_emp',
    name: 'Emergency EMP',
    kind: 'active',
    tier: 'base',
    costShards: 28,
    cooldown: 24,
    color: '#a855f7',
    description: 'Stuns all enemies in sector for 2.8s & strips cloaks.',
    effectKey: 'active_emp',
  },
  solar_lance: {
    id: 'solar_lance',
    name: 'Solar Lance',
    kind: 'active',
    tier: 'base',
    costShards: 32,
    cooldown: 20,
    color: '#ffd166',
    description: 'Orbital laser strike dealing 420 Fire+Elec AoE to densest cluster.',
    effectKey: 'active_lance',
  },
  terrain_patch: {
    id: 'terrain_patch',
    name: 'Terrain Patch',
    kind: 'active',
    tier: 'base',
    costShards: 26,
    cooldown: 26,
    color: '#34ffd2',
    description: 'Restores 55% integrity to damaged walls & evaporates fluid.',
    effectKey: 'active_repair',
  },
  overclock_pulse: {
    id: 'overclock_pulse',
    name: 'Overclock Pulse',
    kind: 'active',
    tier: 'base',
    costShards: 34,
    cooldown: 28,
    color: '#ff2a85',
    description: '+55% tower attack speed & cleanses EMP disables for 7s.',
    effectKey: 'active_overclock',
  },

  // Evolved Merged Modules
  superconductor_grid: {
    id: 'superconductor_grid',
    name: 'Superconductor Grid',
    kind: 'passive',
    tier: 'evolved',
    costShards: 55,
    color: '#66f7ff',
    recipe: ['cryo_core', 'tesla_capacitor'],
    description: 'EVOLVED: Chilled/frozen enemies take +45% Electricity dmg & +2 chain bounces.',
    effectKey: 'evolved_superconductor',
  },
  geo_architect: {
    id: 'geo_architect',
    name: 'Geo-Architect',
    kind: 'active',
    tier: 'evolved',
    costShards: 55,
    cooldown: 22,
    color: '#00ffd5',
    recipe: ['terrain_patch', 'resin_mastery'],
    description: 'EVOLVED: Repairs terrain 80%, reinforces walls, and slows all ground units 4s.',
    effectKey: 'evolved_geo',
  },
  eclipse_annihilator: {
    id: 'eclipse_annihilator',
    name: 'Eclipse Annihilator',
    kind: 'active',
    tier: 'evolved',
    costShards: 62,
    cooldown: 22,
    color: '#ff4ecd',
    recipe: ['emergency_emp', 'solar_lance'],
    description: 'EVOLVED: Map-wide EMP (stun 2.8s, reveals cloaks), then an eclipse strike on the densest cluster: 720 damage & 3.5s stun in a wide radius.',
    effectKey: 'evolved_eclipse',
  },
  synth_bastion: {
    id: 'synth_bastion',
    name: 'Synth Bastion',
    kind: 'passive',
    tier: 'evolved',
    costShards: 55,
    color: '#ff8cc2',
    recipe: ['hardlight_aegis', 'resin_mastery'],
    description: 'EVOLVED: +70% shield HP, 4x regen, shields reflect damage, & +30% wall erosion resistance.',
    effectKey: 'evolved_bastion',
  },
  hyper_reactor: {
    id: 'hyper_reactor',
    name: 'Hyper Reactor',
    kind: 'active',
    tier: 'evolved',
    costShards: 60,
    cooldown: 24,
    color: '#ffaa2b',
    recipe: ['overclock_pulse', 'shard_miner'],
    description: 'EVOLVED: +65% tower fire rate for 8s, cleanses EMP, and mints +25 credits.',
    effectKey: 'evolved_reactor',
  },
  thermobaric_virus: {
    id: 'thermobaric_virus',
    name: 'Thermobaric Virus',
    kind: 'passive',
    tier: 'evolved',
    costShards: 58,
    color: '#ff5e5b',
    recipe: ['napalm_catalyst', 'cryo_core'],
    description: 'EVOLVED: Thermal shock! Burning frozen enemies triggers +120 AoE shatter burst.',
    effectKey: 'evolved_thermobaric',
  },
};

export const BASE_MODULES = Object.values(META_MODULES).filter((m) => m.tier === 'base');
export const EVOLVED_MODULES = Object.values(META_MODULES).filter((m) => m.tier === 'evolved');

export function findMergeResult(idA: string, idB: string): MetaModuleDef | null {
  for (const mod of EVOLVED_MODULES) {
    if (!mod.recipe) continue;
    const [r1, r2] = mod.recipe;
    if ((r1 === idA && r2 === idB) || (r1 === idB && r2 === idA)) {
      return mod;
    }
  }
  return null;
}

export const SLOT_UNLOCK_COSTS: Record<number, number> = {
  2: 40,
  3: 85,
  4: 150,
};
