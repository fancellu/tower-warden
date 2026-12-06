export type DamageType =
  | 'fire'
  | 'cold'
  | 'slow'
  | 'electricity'
  | 'poison'
  | 'control'
  | 'support';

export type TargetPriority =
  | 'closest'
  | 'highest_hp'
  | 'lowest_hp'
  | 'densest'
  | 'cloak_air';

export type TowerId =
  | 'cryo'
  | 'resin'
  | 'napalm'
  | 'tesla'
  | 'malware'
  | 'hardlight'
  | 'warp'
  | 'aegis';

export interface TowerTierStats {
  cost: number;
  damage: number;
  range: number;
  fireRate: number; // shots per second (0 for passive barrier)
  aoeRadius?: number;
  chainCount?: number;
  slowFactor?: number; // 0..1 fraction removed from speed
  freezeDuration?: number;
  dotDps?: number;
  dotDuration?: number;
  shieldMaxHp?: number;
  warpMassLimit?: number;
  warpStepsBack?: number;
  rangeAuraBonus?: number;
}

export interface TowerDef {
  id: TowerId;
  name: string;
  hotkey: string;
  damageType: DamageType;
  color: string;
  accentColor: string;
  canHitGround: boolean;
  canHitAir: boolean;
  canDetectCloak: boolean;
  placeOnPath: boolean; // Hardlight barrier can be placed on path or build tiles
  unlockWave: number; // 1 = starter unlocked
  unlockShardCost: number; // optional early unlock via Neon Shards
  unlockHint: string;
  description: string;
  erosionNote: string;
  tiers: [TowerTierStats, TowerTierStats, TowerTierStats];
}

export const STARTER_TOWER_IDS: TowerId[] = ['cryo', 'napalm'];

export const TOWER_DEFS: Record<TowerId, TowerDef> = {
  cryo: {
    id: 'cryo',
    name: 'Cryo Spire',
    hotkey: '1',
    damageType: 'cold',
    color: '#00f0ff',
    accentColor: '#9ef9ff',
    canHitGround: true,
    canHitAir: true,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 1,
    unlockShardCost: 0,
    unlockHint: 'Starter Tower',
    description: 'Chills targets and freezes pooled fluid solid. Frozen units shatter on death for AoE damage.',
    erosionNote: 'Halts fluid erosion in frozen pools.',
    tiers: [
      { cost: 70, damage: 18, range: 3.8, fireRate: 1.1, aoeRadius: 1.3, slowFactor: 0.38, freezeDuration: 1.4 },
      { cost: 110, damage: 32, range: 4.3, fireRate: 1.3, aoeRadius: 1.6, slowFactor: 0.48, freezeDuration: 1.9 },
      { cost: 175, damage: 56, range: 4.9, fireRate: 1.5, aoeRadius: 2.0, slowFactor: 0.6, freezeDuration: 2.5 },
    ],
  },
  resin: {
    id: 'resin',
    name: 'Synth-Resin Vat',
    hotkey: '2',
    damageType: 'slow',
    color: '#ff2a85',
    accentColor: '#ff8cc2',
    canHitGround: true,
    canHitAir: false,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 3,
    unlockShardCost: 15,
    unlockHint: 'Unlocks Wave 3',
    description: 'Sprays viscous synth-resin to clump enemies tightly for AoE towers.',
    erosionNote: 'Coats nearby walls, cutting erosion by 65%.',
    tiers: [
      { cost: 60, damage: 8, range: 3.4, fireRate: 1.0, aoeRadius: 1.7, slowFactor: 0.48 },
      { cost: 95, damage: 16, range: 3.9, fireRate: 1.25, aoeRadius: 2.1, slowFactor: 0.6 },
      { cost: 150, damage: 28, range: 4.5, fireRate: 1.5, aoeRadius: 2.5, slowFactor: 0.72 },
    ],
  },
  napalm: {
    id: 'napalm',
    name: 'Napalm Prism',
    hotkey: '3',
    damageType: 'fire',
    color: '#ff7b29',
    accentColor: '#ffd166',
    canHitGround: true,
    canHitAir: false,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 1,
    unlockShardCost: 0,
    unlockHint: 'Starter Tower',
    description: 'Fires plasma-napalm shells that ignite clusters and strip armor.',
    erosionNote: 'Evaporates pooled fluid on impact.',
    tiers: [
      { cost: 90, damage: 34, range: 4.1, fireRate: 0.75, aoeRadius: 1.85, dotDps: 14, dotDuration: 3.5 },
      { cost: 140, damage: 60, range: 4.5, fireRate: 0.9, aoeRadius: 2.25, dotDps: 24, dotDuration: 4.0 },
      { cost: 220, damage: 105, range: 5.0, fireRate: 1.05, aoeRadius: 2.7, dotDps: 42, dotDuration: 4.5 },
    ],
  },
  tesla: {
    id: 'tesla',
    name: 'Tesla Coil',
    hotkey: '4',
    damageType: 'electricity',
    color: '#a855f7',
    accentColor: '#e0b3ff',
    canHitGround: true,
    canHitAir: true,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 2,
    unlockShardCost: 15,
    unlockHint: 'Unlocks Wave 2',
    description: 'High-voltage arcs bounce across enemies. Hits both Ground and Air.',
    erosionNote: 'Gains +2 chain bounces across deep pooled fluid.',
    tiers: [
      { cost: 95, damage: 26, range: 4.2, fireRate: 1.35, chainCount: 3 },
      { cost: 150, damage: 46, range: 4.7, fireRate: 1.55, chainCount: 5 },
      { cost: 240, damage: 82, range: 5.3, fireRate: 1.8, chainCount: 7 },
    ],
  },
  malware: {
    id: 'malware',
    name: 'Malware Injector',
    hotkey: '5',
    damageType: 'poison',
    color: '#34ffd2',
    accentColor: '#b7ffec',
    canHitGround: true,
    canHitAir: true,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 6,
    unlockShardCost: 25,
    unlockHint: 'Unlocks Wave 6',
    description: 'Injects stacking corrosive poison that eats armor and spreads on death.',
    erosionNote: 'Weakens high-mass Sludges before they breach walls.',
    tiers: [
      { cost: 80, damage: 14, range: 4.0, fireRate: 1.5, dotDps: 18, dotDuration: 5.0 },
      { cost: 125, damage: 24, range: 4.5, fireRate: 1.8, dotDps: 32, dotDuration: 5.5 },
      { cost: 195, damage: 40, range: 5.1, fireRate: 2.1, dotDps: 55, dotDuration: 6.0 },
    ],
  },
  hardlight: {
    id: 'hardlight',
    name: 'Hardlight Pylon',
    hotkey: '6',
    damageType: 'control',
    color: '#00ffd5',
    accentColor: '#ffffff',
    canHitGround: false,
    canHitAir: false,
    canDetectCloak: false,
    placeOnPath: true,
    unlockWave: 4,
    unlockShardCost: 20,
    unlockHint: 'Unlocks Wave 4',
    description: 'Projects a transparent hex shield barrier directly on lanes to block fluid & reroute swarms.',
    erosionNote: 'Absorbs fluid pressure and slowly regenerates shield HP.',
    tiers: [
      { cost: 50, damage: 0, range: 1.2, fireRate: 0, shieldMaxHp: 260 },
      { cost: 85, damage: 0, range: 1.4, fireRate: 0, shieldMaxHp: 520 },
      { cost: 135, damage: 0, range: 1.6, fireRate: 0, shieldMaxHp: 950 },
    ],
  },
  warp: {
    id: 'warp',
    name: 'Warp Gate',
    hotkey: '7',
    damageType: 'control',
    color: '#ff4ecd',
    accentColor: '#66f7ff',
    canHitGround: true,
    canHitAir: false,
    canDetectCloak: false,
    placeOnPath: false,
    unlockWave: 7,
    unlockShardCost: 30,
    unlockHint: 'Unlocks Wave 7',
    description: 'Teleports enemies backward along the flow field into kill-boxes or safer lanes.',
    erosionNote: 'Drains pooled fluid pressure by displacing heavy units.',
    tiers: [
      { cost: 115, damage: 12, range: 3.3, fireRate: 0.4, warpMassLimit: 2.5, warpStepsBack: 5 },
      { cost: 175, damage: 22, range: 3.8, fireRate: 0.55, warpMassLimit: 4.5, warpStepsBack: 7 },
      { cost: 265, damage: 38, range: 4.3, fireRate: 0.7, warpMassLimit: 8.0, warpStepsBack: 10 },
    ],
  },
  aegis: {
    id: 'aegis',
    name: 'Aegis Beacon',
    hotkey: '8',
    damageType: 'support',
    color: '#ffd166',
    accentColor: '#00f0ff',
    canHitGround: true,
    canHitAir: true,
    canDetectCloak: true,
    placeOnPath: false,
    unlockWave: 5,
    unlockShardCost: 25,
    unlockHint: 'Unlocks Wave 5',
    description: 'Detects cloaked bosses (ShadeBorn), boosts nearby tower range, and fires anti-air pulses.',
    erosionNote: 'Stabilizes nearby towers against EMP disable.',
    tiers: [
      { cost: 85, damage: 22, range: 4.8, fireRate: 1.4, rangeAuraBonus: 0.14 },
      { cost: 135, damage: 38, range: 5.5, fireRate: 1.7, rangeAuraBonus: 0.22 },
      { cost: 210, damage: 64, range: 6.2, fireRate: 2.0, rangeAuraBonus: 0.3 },
    ],
  },
};

export const TOWER_LIST: TowerDef[] = Object.values(TOWER_DEFS);

export const TARGET_PRIORITY_LABELS: Record<TargetPriority, string> = {
  closest: 'Closest to Core',
  highest_hp: 'Highest HP',
  lowest_hp: 'Lowest HP',
  densest: 'Densest Cluster',
  cloak_air: 'Cloaked / Air',
};

export const TARGET_PRIORITY_ORDER: TargetPriority[] = [
  'closest',
  'highest_hp',
  'lowest_hp',
  'densest',
  'cloak_air',
];
