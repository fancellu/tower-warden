import type { EnemyId } from './enemies';

export interface WaveGroup {
  enemyId: EnemyId;
  count: number;
  interval: number;
  delay: number;
}

export interface WaveDef {
  waveNumber: number;
  title: string;
  isBossWave: boolean;
  groups: WaveGroup[];
  shardReward: number;
}

export interface SectorPalette {
  gridLine: string;
  fogColor: string;
  sunTop: string;
  sunBottom: string;
  skyGlow: string;
}

export interface SectorDef {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  difficulty: number;
  startingCredits: number;
  startingHp: number;
  /** Multiplies every enemy's HP in this sector (on top of the per-wave scaling). Main difficulty knob. */
  enemyHpMult: number;
  clearShardBonus: number;
  palette: SectorPalette;
  /** 24 rows of 24 chars:
   * '.' = open build pad / empty
   * 'P' = reinforced lane path
   * 'W' = erodible wall (high)
   * 'R' = low erodible ridge (fluid can spill over)
   * 'S' = spawn portal
   * 'C' = player core beacon
   */
  layout: string[];
  waves: WaveDef[];
}

function buildWaves(sectorIndex: number): WaveDef[] {
  const scale = 1 + sectorIndex * 0.25;
  const bossOrder: EnemyId[] = ['shadeborn', 'emp_sovereign', 'tidal_overlord', 'prism_leviathan'];
  const waveCount = 10;
  const waves: WaveDef[] = [];

  for (let w = 1; w <= waveCount; w++) {
    const isBoss = w === 5 || w === 10;
    const groups: WaveGroup[] = [];

    if (w === 1) {
      groups.push({ enemyId: 'droplet', count: Math.round(10 * scale), interval: 0.75, delay: 0 });
    } else if (w === 2) {
      groups.push({ enemyId: 'droplet', count: Math.round(10 * scale), interval: 0.65, delay: 0 });
      groups.push({ enemyId: 'sludge', count: Math.round(4 * scale), interval: 1.2, delay: 2.5 });
    } else if (w === 3) {
      groups.push({ enemyId: 'skimmer', count: Math.round(8 * scale), interval: 0.6, delay: 0 });
      groups.push({ enemyId: 'drone', count: Math.round(5 * scale), interval: 0.9, delay: 2.0 });
    } else if (w === 4) {
      groups.push({ enemyId: 'sludge', count: Math.round(7 * scale), interval: 1.0, delay: 0 });
      groups.push({ enemyId: 'splitter', count: Math.round(5 * scale), interval: 1.1, delay: 2.0 });
      groups.push({ enemyId: 'manta', count: Math.round(4 * scale), interval: 1.2, delay: 4.0 });
    } else if (w === 5) {
      // The air boss is a finale only: at wave 5 anti-air is still thin, so it made a wall
      const pick = bossOrder[sectorIndex % bossOrder.length];
      const bossId: EnemyId = pick === 'prism_leviathan' ? 'tidal_overlord' : pick;
      groups.push({ enemyId: 'droplet', count: Math.round(12 * scale), interval: 0.55, delay: 0 });
      groups.push({ enemyId: bossId, count: 1, interval: 1.0, delay: 3.5 });
      groups.push({ enemyId: 'drone', count: Math.round(6 * scale), interval: 0.85, delay: 5.0 });
    } else if (w === 6) {
      groups.push({ enemyId: 'monolith', count: Math.round(5 * scale), interval: 1.35, delay: 0 });
      groups.push({ enemyId: 'skimmer', count: Math.round(10 * scale), interval: 0.5, delay: 2.0 });
    } else if (w === 7) {
      groups.push({ enemyId: 'sludge', count: Math.round(10 * scale), interval: 0.8, delay: 0 });
      groups.push({ enemyId: 'zephyr', count: Math.round(4 * scale), interval: 1.4, delay: 2.5 });
      groups.push({ enemyId: 'splitter', count: Math.round(6 * scale), interval: 0.95, delay: 3.5 });
    } else if (w === 8) {
      groups.push({ enemyId: 'monolith', count: Math.round(7 * scale), interval: 1.15, delay: 0 });
      groups.push({ enemyId: 'manta', count: Math.round(8 * scale), interval: 0.8, delay: 1.5 });
      groups.push({ enemyId: 'droplet', count: Math.round(16 * scale), interval: 0.4, delay: 4.0 });
    } else if (w === 9) {
      groups.push({ enemyId: 'sludge', count: Math.round(12 * scale), interval: 0.7, delay: 0 });
      groups.push({ enemyId: 'monolith', count: Math.round(7 * scale), interval: 1.0, delay: 1.5 });
      groups.push({ enemyId: 'zephyr', count: Math.round(6 * scale), interval: 1.1, delay: 3.0 });
    } else {
      const bossA = bossOrder[(sectorIndex + 1) % bossOrder.length];
      const bossB = bossOrder[(sectorIndex + 2) % bossOrder.length];
      groups.push({ enemyId: 'sludge', count: Math.round(10 * scale), interval: 0.75, delay: 0 });
      groups.push({ enemyId: bossA, count: 1, interval: 1.0, delay: 2.5 });
      groups.push({ enemyId: 'monolith', count: Math.round(6 * scale), interval: 1.1, delay: 5.0 });
      groups.push({ enemyId: bossB, count: 1, interval: 1.0, delay: 9.0 });
    }

    waves.push({
      waveNumber: w,
      title: isBoss ? `SIGNAL ANOMALY // WAVE ${w}` : `SURGE WAVE ${w}`,
      isBossWave: isBoss,
      groups,
      shardReward: isBoss ? 24 + sectorIndex * 6 : 8 + sectorIndex * 2,
    });
  }

  return waves;
}

export const SECTORS: SectorDef[] = [
  {
    id: 'neon-promenade',
    index: 0,
    name: '01 // NEON PROMENADE',
    subtitle: 'Sunken cyber-canal flanked by soft synth-concrete ridges.',
    difficulty: 1,
    startingCredits: 300,
    startingHp: 25,
    enemyHpMult: 1.6,
    clearShardBonus: 45,
    palette: {
      gridLine: '#00f0ff',
      fogColor: '#0e0622',
      sunTop: '#ffbe0b',
      sunBottom: '#ff006e',
      skyGlow: '#560bad',
    },
    layout: [
      '........................',
      '........................',
      '..SPPPPPPPPPPPP.........',
      '..............P.........',
      '.....WWWWWWWW.P.........',
      '.....W......W.P.........',
      '.....R......R.P.........',
      '.....R......R.P.........',
      '.....PPPPPPPPPP.........',
      '.....P..................',
      '.....P........RRRR......',
      '....RP..RRRRRRR..R......',
      '....RP..R........R......',
      '....RPPPPPP..PPPPP......',
      '....R.....P..P..........',
      '....WWWWWWPWWP..........',
      '..........P..P..........',
      '......PPPPP..PPPP.......',
      '......P.........P.......',
      '......P....WWWWWP.......',
      '......PPPPPPPPPPP.C.....',
      '................PPP.....',
      '........................',
      '........................',
    ],
    waves: buildWaves(0),
  },
  {
    id: 'rain-aqueduct',
    index: 1,
    name: '02 // RAIN AQUEDUCT',
    subtitle: 'Dual overflow channels that reward Hardlight barriers & Warp control.',
    difficulty: 2,
    startingCredits: 330,
    startingHp: 25,
    enemyHpMult: 1.4,
    clearShardBonus: 65,
    palette: {
      gridLine: '#34ffd2',
      fogColor: '#061124',
      sunTop: '#00f5d4',
      sunBottom: '#ff2a85',
      skyGlow: '#3a0ca3',
    },
    layout: [
      '........................',
      '..S.....................',
      '..PPPPPPPPP.............',
      '..........P..RRRR.......',
      '..WWWWWW..P..R..R.......',
      '..W....W..PPPPPPPPPP....',
      '..R....R...........P....',
      '..R....RRRRRR......P....',
      '..PPPPPP....R......P....',
      '.......P....WWWWWW.P....',
      '.......P...........P....',
      '..SPPPPPPPPPPPP....P....',
      '..P...........P....P....',
      '..P..P.RRRRRR.P....P....',
      '.....P.R....R.P....P....',
      '.....P.R....R.PPPPPP....',
      '.....P.WWWWWW.P.........',
      '.....P........P.........',
      '.....PPPPPPPPPP.........',
      '..............P.........',
      '..............PPPPPP..C.',
      '...................PPPP.',
      '........................',
      '........................',
    ],
    waves: buildWaves(1),
  },
  {
    id: 'sunset-spire',
    index: 2,
    name: '03 // SUNSET SPIRE',
    subtitle: 'High-pressure central plaza prone to rapid cross-channel erosion.',
    difficulty: 3,
    startingCredits: 360,
    startingHp: 22,
    enemyHpMult: 1.5,
    clearShardBonus: 85,
    palette: {
      gridLine: '#ff7b29',
      fogColor: '#18071c',
      sunTop: '#ffd166',
      sunBottom: '#ff2a85',
      skyGlow: '#9d0208',
    },
    layout: [
      '........................',
      '...........S............',
      '...........P............',
      '......PPPPPPPPP.........',
      '......P.......P.........',
      '..RRRRP.WWWWW.PRRRR.....',
      '..R...P.W...W.P...R.....',
      '..R...P.R...R.P...R.....',
      '..R...PPP...PPP...R.....',
      '..R.....P...P.....R.....',
      '..PPPPPPP...PPPPPPP.....',
      '.......P.....P..........',
      '....RRRP.....PRRR.......',
      '....R..P.....P..R.......',
      '....PPPPPPPPPPPPP.......',
      '.........P.P............',
      '....WWWWWP.PWWWWW.......',
      '.........P.P............',
      '.........PPP............',
      '..........P.............',
      '..........PPPPPPP...C...',
      '................PPPPP...',
      '........................',
      '........................',
    ],
    waves: buildWaves(2),
  },
  {
    id: 'chrome-undercity',
    index: 3,
    name: '04 // CHROME UNDERCITY',
    subtitle: 'Blade Runner industrial labyrinth with flanking air corridors.',
    difficulty: 4,
    startingCredits: 400,
    startingHp: 20,
    enemyHpMult: 1.1,
    clearShardBonus: 110,
    palette: {
      gridLine: '#a855f7',
      fogColor: '#070714',
      sunTop: '#ff9e00',
      sunBottom: '#7209b7',
      skyGlow: '#240046',
    },
    layout: [
      '........................',
      '..S.............S.......',
      '..PPPP..........PPPP....',
      '.....P.RRRRRRRR....P....',
      '.....P.R......R....P....',
      '..WWWP.R.WWWW.R.WWWP....',
      '..W..P...W..W...PPPP....',
      '..W..PPPPW..WPPPP..W....',
      '..R.....PP..PP.....R....',
      '..RRRRRRP....PRRRRRR....',
      '........P....P..........',
      '........PPPPPP..........',
      '.........P..P...........',
      '..WWWWWW.P..P.WWWWWW....',
      '..W....W.P..P.W....W....',
      '..R....PPP..PPP....R....',
      '..R......P..P......R....',
      '..PPPPPPPP..PPPPPPPP....',
      '.........P..P...........',
      '.........PPPP...........',
      '............PPPPPPP..C..',
      '..................PPPP..',
      '........................',
      '........................',
    ],
    waves: buildWaves(3),
  },
  {
    id: 'eclipse-citadel',
    index: 4,
    name: '05 // ECLIPSE CITADEL',
    subtitle: 'Three-front fluid assault under permanent synth-storm.',
    difficulty: 5,
    startingCredits: 450,
    startingHp: 20,
    enemyHpMult: 1.15,
    clearShardBonus: 150,
    palette: {
      gridLine: '#ff2a85',
      fogColor: '#0d0312',
      sunTop: '#ff006e',
      sunBottom: '#3a0ca3',
      skyGlow: '#590d22',
    },
    layout: [
      '........................',
      '..S........S........S...',
      '..PPP......P......PPP...',
      '....P.RRRR.P.RRRR.P.....',
      '....P.R..R.P.R..R.P.....',
      '....PPPPPPPPPPPPPPP.....',
      '......P.......P.........',
      '..WWWWP.RRRRR.PWWWW.....',
      '..W...P.R...R.P...W.....',
      '..R...PPP...PPP...R.....',
      '..R.....P...P.....R.....',
      '..PPPPPPP...PPPPPPP.....',
      '........P...P...........',
      '....RRRRP...PRRRR.......',
      '....R...P...P...R.......',
      '....WWWWPPPPPPWWW.......',
      '..........P.............',
      '......PPPPPPPPP.........',
      '......P.......P.........',
      '......PPPP.PPPP.........',
      '.........P.P.....C......',
      '.........PPPPPPPPP......',
      '........................',
      '........................',
    ],
    waves: buildWaves(4),
  },
];
