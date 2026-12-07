import { create } from 'zustand';
import type { AnyTowerId, EvolvedTowerId, TargetPriority, TowerId } from '../data/towers';
import type { MetaSaveState } from '../sim/MetaSystem';
import type { ResonanceZone } from '../sim/ResonanceSystem';

export interface FusionOptionSnapshot {
  result: EvolvedTowerId;
  partner: TowerId;
  cost: number;
  /** An adjacent max-tier partner ready to fuse with, if any. */
  partnerTowerId: string | null;
  status: 'ready' | 'needs_tier' | 'needs_partner';
}

export interface SelectedTowerSnapshot {
  id: string;
  towerId: AnyTowerId;
  evolved: boolean;
  fusions: FusionOptionSnapshot[];
  name: string;
  tier: 0 | 1 | 2;
  x: number;
  z: number;
  priority: TargetPriority;
  range: number;
  damage: number;
  upgradeCost: number | null;
  sellRefund: number;
  disabledTimer: number;
  kills: number;
  damageDealt: number;
  shieldHp?: number;
  shieldMaxHp?: number;
}

export interface SelectedEnemySnapshot {
  id: number;
  name: string;
  domain: 'ground' | 'air';
  isBoss: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  mass: number;
  fluidDeposit: number;
  erosionPower: number;
  weakness?: string;
  resist?: string;
  bossAbility?: string;
  color: string;
  statuses: string[];
}

export interface SelectedTileSnapshot {
  x: number;
  z: number;
  kind: string;
  label: string;
  integrity: number; // 0..1
  fluidDepth: number; // 0..3
  resinCoat: number; // 0..1
  barrierHp: number;
  barrierMaxHp: number;
  hint: string;
}

export interface SectorRewards {
  clearBonus: number;
  /** Unspent credits plus tower resale value at the moment the sector was cleared. */
  salvageCredits: number;
  salvageShards: number;
}

export interface HudSnapshot {
  sectorIndex: number;
  sectorName: string;
  waveNumber: number;
  totalWaves: number;
  waveTitle: string;
  waveActive: boolean;
  intermissionTimer: number;
  credits: number;
  hp: number;
  maxHp: number;
  paused: boolean;
  gameSpeed: 1 | 2;
  resonance: number;
  resonanceZone: ResonanceZone;
  resonanceCooldown: number;
  overclockTimer: number;
  activeCooldowns: number[];
  selectedBuildTower: TowerId | null;
  /** Towers standing: each one raises the next build price (see data/economy.ts). */
  towersOwned: number;
  selectedTower: SelectedTowerSnapshot | null;
  selectedEnemy: SelectedEnemySnapshot | null;
  selectedTile: SelectedTileSnapshot | null;
  alertText: string | null;
  coachTip: string | null;
  bossActiveName: string | null;
  sectorOutcome: 'playing' | 'victory' | 'defeat';
  sectorRewards: SectorRewards | null;
  muted: boolean;
  retroFx: boolean;
  meta: MetaSaveState;
}

const GUIDE_SEEN_KEY = 'tower-warden-seen-guide-v1';

function hasSeenGuide(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

interface GameUiStore extends HudSnapshot {
  metaModalOpen: boolean;
  sectorModalOpen: boolean;
  guideModalOpen: boolean;
  setMetaModalOpen: (open: boolean) => void;
  setSectorModalOpen: (open: boolean) => void;
  setGuideModalOpen: (open: boolean) => void;
  pushSnapshot: (snap: Partial<HudSnapshot>) => void;
}

export const useGameStore = create<GameUiStore>((set) => ({
  sectorIndex: 0,
  sectorName: '01 // NEON PROMENADE',
  waveNumber: 0,
  totalWaves: 10,
  waveTitle: 'READY FOR DEPLOYMENT',
  waveActive: false,
  intermissionTimer: 0,
  credits: 300,
  hp: 25,
  maxHp: 25,
  paused: false,
  gameSpeed: 1,
  resonance: 55,
  resonanceZone: 'neutral',
  resonanceCooldown: 0,
  overclockTimer: 0,
  activeCooldowns: [0, 0, 0, 0],
  selectedBuildTower: null,
  towersOwned: 0,
  selectedTower: null,
  selectedEnemy: null,
  selectedTile: null,
  alertText: null,
  coachTip: null,
  bossActiveName: null,
  sectorOutcome: 'playing',
  sectorRewards: null,
  muted: false,
  retroFx: true,
  meta: {
    shards: 40,
    activeSlotsUnlocked: 1,
    passiveSlotsUnlocked: 1,
    ownedModuleIds: [],
    equippedActive: [null],
    equippedPassive: [null],
    clearedSectors: [],
    unlockedTowers: ['cryo', 'napalm'],
  },
  metaModalOpen: false,
  sectorModalOpen: false,
  guideModalOpen: !hasSeenGuide(),
  setMetaModalOpen: (open) => set({ metaModalOpen: open }),
  setSectorModalOpen: (open) => set({ sectorModalOpen: open }),
  setGuideModalOpen: (open) => {
    if (!open) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(GUIDE_SEEN_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    }
    set({ guideModalOpen: open });
  },
  pushSnapshot: (snap) => set((state) => ({ ...state, ...snap })),
}));
