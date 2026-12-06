import type { DamageType } from './towers';

export type EnemyId =
  | 'droplet'
  | 'sludge'
  | 'skimmer'
  | 'monolith'
  | 'splitter'
  | 'drone'
  | 'manta'
  | 'zephyr'
  | 'shadeborn'
  | 'emp_sovereign'
  | 'tidal_overlord'
  | 'prism_leviathan';

export type BossAbilityKind = 'cloak' | 'emp_disable' | 'tidal_surge' | 'prism_summon';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  domain: 'ground' | 'air';
  isBoss: boolean;
  hp: number;
  armor: number;
  speed: number; // tiles per second
  mass: number; // affects Warp Gate limit & fluid pooling
  fluidDeposit: number; // fluid depth deposited per second
  erosionPower: number; // multiplier for eroding walls
  rewardCredits: number;
  coreDamage: number;
  scale: number;
  color: string;
  emissive: string;
  splitInto?: { enemyId: EnemyId; count: number };
  bossAbility?: BossAbilityKind;
  weakness?: DamageType;
  resist?: DamageType;
}

export const ENEMY_DEFS: Record<EnemyId, EnemyDef> = {
  droplet: {
    id: 'droplet',
    name: 'Data-Droplet',
    domain: 'ground',
    isBoss: false,
    hp: 46,
    armor: 0,
    speed: 2.1,
    mass: 0.6,
    fluidDeposit: 0.35,
    erosionPower: 0.7,
    rewardCredits: 8,
    coreDamage: 1,
    scale: 0.34,
    color: '#00f0ff',
    emissive: '#00b4d8',
  },
  sludge: {
    id: 'sludge',
    name: 'Viscous Sludge',
    domain: 'ground',
    isBoss: false,
    hp: 135,
    armor: 3,
    speed: 1.15,
    mass: 1.8,
    fluidDeposit: 1.1,
    erosionPower: 1.9,
    rewardCredits: 16,
    coreDamage: 2,
    scale: 0.56,
    color: '#ff2a85',
    emissive: '#b5179e',
    weakness: 'fire',
  },
  skimmer: {
    id: 'skimmer',
    name: 'Surge Skimmer',
    domain: 'ground',
    isBoss: false,
    hp: 68,
    armor: 1,
    speed: 3.1,
    mass: 0.9,
    fluidDeposit: 0.25,
    erosionPower: 0.6,
    rewardCredits: 12,
    coreDamage: 1,
    scale: 0.4,
    color: '#ffd166',
    emissive: '#ff8800',
    weakness: 'cold',
  },
  monolith: {
    id: 'monolith',
    name: 'Armored Monolith',
    domain: 'ground',
    isBoss: false,
    hp: 340,
    armor: 12,
    speed: 0.92,
    mass: 3.4,
    fluidDeposit: 0.7,
    erosionPower: 1.5,
    rewardCredits: 28,
    coreDamage: 3,
    scale: 0.74,
    color: '#7209b7',
    emissive: '#9d4edd',
    weakness: 'poison',
  },
  splitter: {
    id: 'splitter',
    name: 'Binary Splitter',
    domain: 'ground',
    isBoss: false,
    hp: 155,
    armor: 2,
    speed: 1.45,
    mass: 1.5,
    fluidDeposit: 0.65,
    erosionPower: 1.1,
    rewardCredits: 18,
    coreDamage: 2,
    scale: 0.54,
    color: '#34ffd2',
    emissive: '#00c49a',
    splitInto: { enemyId: 'droplet', count: 2 },
  },
  drone: {
    id: 'drone',
    name: 'Neon Drone',
    domain: 'air',
    isBoss: false,
    hp: 64,
    armor: 0,
    speed: 2.45,
    mass: 0.7,
    fluidDeposit: 0,
    erosionPower: 0,
    rewardCredits: 12,
    coreDamage: 1,
    scale: 0.4,
    color: '#00ffd5',
    emissive: '#00f0ff',
    weakness: 'electricity',
  },
  manta: {
    id: 'manta',
    name: 'Holo-Manta',
    domain: 'air',
    isBoss: false,
    hp: 145,
    armor: 4,
    speed: 1.85,
    mass: 1.4,
    fluidDeposit: 0,
    erosionPower: 0,
    rewardCredits: 22,
    coreDamage: 2,
    scale: 0.58,
    color: '#ff4ecd',
    emissive: '#ff2a85',
  },
  zephyr: {
    id: 'zephyr',
    name: 'Shielded Zephyr',
    domain: 'air',
    isBoss: false,
    hp: 310,
    armor: 9,
    speed: 1.25,
    mass: 2.8,
    fluidDeposit: 0,
    erosionPower: 0,
    rewardCredits: 34,
    coreDamage: 3,
    scale: 0.72,
    color: '#e0b3ff',
    emissive: '#a855f7',
  },
  shadeborn: {
    id: 'shadeborn',
    name: 'ShadeBorn',
    domain: 'ground',
    isBoss: true,
    hp: 1850,
    armor: 8,
    speed: 1.1,
    mass: 6.5,
    fluidDeposit: 1.2,
    erosionPower: 2.0,
    rewardCredits: 150,
    coreDamage: 8,
    scale: 1.08,
    color: '#2d124d',
    emissive: '#ff006e',
    bossAbility: 'cloak',
  },
  emp_sovereign: {
    id: 'emp_sovereign',
    name: 'EMP Sovereign',
    domain: 'ground',
    isBoss: true,
    hp: 2450,
    armor: 14,
    speed: 0.9,
    mass: 8.0,
    fluidDeposit: 1.0,
    erosionPower: 1.8,
    rewardCredits: 190,
    coreDamage: 10,
    scale: 1.18,
    color: '#3a0ca3',
    emissive: '#00f0ff',
    bossAbility: 'emp_disable',
  },
  tidal_overlord: {
    id: 'tidal_overlord',
    name: 'Tidal Overlord',
    domain: 'ground',
    isBoss: true,
    hp: 2950,
    armor: 12,
    speed: 0.96,
    mass: 9.0,
    fluidDeposit: 2.6,
    erosionPower: 3.4,
    rewardCredits: 220,
    coreDamage: 10,
    scale: 1.25,
    color: '#ff007f',
    emissive: '#ff7b29',
    bossAbility: 'tidal_surge',
  },
  prism_leviathan: {
    id: 'prism_leviathan',
    name: 'Prism Leviathan',
    domain: 'air',
    isBoss: true,
    hp: 3400,
    armor: 10,
    speed: 1.02,
    mass: 9.5,
    fluidDeposit: 0,
    erosionPower: 0,
    rewardCredits: 260,
    coreDamage: 12,
    scale: 1.32,
    color: '#ffd166',
    emissive: '#ff2a85',
    bossAbility: 'prism_summon',
  },
};
