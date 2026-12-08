import type { SectorDef, WaveDef } from '../data/sectors';
import {
  EVOLVED_TOWER_DEFS,
  fusionsFor,
  TARGET_PRIORITY_ORDER,
  TOWER_DEFS,
  type TowerId,
} from '../data/towers';
import { AudioEngine } from '../procedural/AudioEngine';
import type { EnemyInstance } from '../sim/EnemySystem';
import { GameSimulation, type SimStepHooks } from '../sim/GameSimulation';
import { MetaSystem } from '../sim/MetaSystem';
import type { PowerResult, ResonancePowerId } from '../sim/ResonanceSystem';
import {
  useGameStore,
  type FusionOptionSnapshot,
  type SectorRewards,
  type SelectedEnemySnapshot,
  type SelectedTileSnapshot,
  type SelectedTowerSnapshot,
} from '../store/gameStore';
import { InputController } from './InputController';
import { PowerEffects, type FxPoint } from './PowerEffects';
import { SceneManager } from './SceneManager';

/** Exchange rate when a cleared sector's credits (bank + tower resale) are salvaged into Shards. */
const SALVAGE_CREDITS_PER_SHARD = 40;
const RETRO_FX_KEY = 'tower-warden-fx-v1';
/** Alert when a shortcut-guarding wall/ridge falls to this integrity. */
const SHORTCUT_WARN_INTEGRITY = 0.4;

function loadRetroFxSetting(): boolean {
  const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('fx') : null;
  if (q === '0' || q === '1') return q === '1';
  try {
    return localStorage.getItem(RETRO_FX_KEY) !== '0';
  } catch {
    return true;
  }
}

export class GameEngine {
  public readonly sceneMgr: SceneManager;
  private readonly powerFx: PowerEffects;
  /** Throttles the sparks/smoke towers shed while overclocked or overheated. */
  private powerTickAccum = 0;
  public readonly audio = new AudioEngine();
  public readonly meta = new MetaSystem();

  private readonly input: InputController;
  private sim!: GameSimulation;
  private readonly stepHooks: SimStepHooks;

  private paused = false;
  /** True when a modal paused the game, so closing it resumes play. */
  private modalAutoPaused = false;
  private unsubscribeStore: (() => void) | null = null;
  /** End-of-sector reward breakdown, shown on the victory screen. */
  private sectorRewards: SectorRewards | null = null;
  private gameSpeed: 1 | 2 = 1;
  private retroFx = true;
  /** Shortcut tiles already warned about this sector (tile index). */
  private readonly shortcutWarned = new Set<number>();
  private selectedBuildTower: TowerId | null = null;
  private selectedTowerId: string | null = null;
  private selectedEnemyId: number | null = null;
  private selectedTilePos: { x: number; z: number } | null = null;
  private alertText: string | null = null;
  private alertTimer = 0;
  private coachTip: string | null = null;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  /** Game-clock time (stops when paused, runs 2x at 2X speed): drives enemy idle animation. */
  private simElapsedTime = 0;
  private uiSyncAccum = 0;
  private lastSyncedMetaVersion = -1;

  constructor(container: HTMLElement) {
    this.sceneMgr = new SceneManager(container);
    this.powerFx = new PowerEffects(this.sceneMgr);
    this.input = new InputController(this.sceneMgr, {
      onTogglePause: () => this.togglePause(),
      onToggleSpeed: () => this.toggleSpeed(),
      onSelectBuildTower: (id) => this.selectBuildTower(id),
      onGridTap: (x, z) => this.handleGridTap(x, z),
      onGridHover: (x, z) => this.handleGridHover(x, z),
      onUpgradeSelected: () => this.upgradeSelectedTower(),
      onSellSelected: () => this.sellSelectedTower(),
      onCyclePriority: () => this.cycleSelectedPriority(),
      onTriggerActiveSlot: (idx) => this.triggerActiveSlot(idx),
      onTriggerResonancePower: () => this.triggerDefaultResonancePower(),
      onUserGesture: () => this.audio.unlock(),
      isModalOpen: () => {
        const st = useGameStore.getState();
        return st.metaModalOpen || st.sectorModalOpen || st.guideModalOpen;
      },
    });

    this.stepHooks = this.createStepHooks();

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mute') === '1') {
      this.audio.setMuted(true);
    }
    this.retroFx = loadRetroFxSetting();
    this.sceneMgr.setRetroFx(this.retroFx);

    this.loadSector(0);
    this.unsubscribeStore = useGameStore.subscribe((st, prev) => {
      const open = st.metaModalOpen || st.sectorModalOpen || st.guideModalOpen;
      const wasOpen = prev.metaModalOpen || prev.sectorModalOpen || prev.guideModalOpen;
      if (open !== wasOpen) this.handleModalChange(open);
    });
    window.addEventListener('resize', this.handleResize);
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private get sector(): SectorDef {
    return this.sim.sector;
  }
  private get grid() {
    return this.sim.grid;
  }
  private get enemies() {
    return this.sim.enemies;
  }
  private get towers() {
    return this.sim.towers;
  }
  private get resonance() {
    return this.sim.resonance;
  }
  private get waves() {
    return this.sim.waves;
  }

  private handleResize = (): void => {
    const parent = this.sceneMgr.renderer.domElement.parentElement;
    if (parent) {
      this.sceneMgr.resize(parent.clientWidth, parent.clientHeight);
    }
  };

  public loadSector(index: number): void {
    this.sim = new GameSimulation(index, this.meta);
    this.shortcutWarned.clear();
    this.paused = false;
    this.modalAutoPaused = false;
    this.sectorRewards = null;
    this.selectedBuildTower = null;
    this.selectedTowerId = null;
    this.selectedEnemyId = null;
    this.selectedTilePos = null;
    this.setAlert(`${this.sector.name} // Press Launch Wave or Space to plan`, 4.5);
    this.coachTip =
      'STEP 1: Pick Cryo [1] or Napalm [3] below, click any glowing grid pad near the cyan road, then hit LAUNCH WAVE 1.';

    this.sceneMgr.loadSector(this.sector, this.grid);
    this.syncHudImmediate();
  }

  public togglePause(): void {
    this.paused = !this.paused;
    this.modalAutoPaused = false;
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  /** Modals freeze the battle while open, then restore whatever pause state the player had. */
  private handleModalChange(open: boolean): void {
    if (open) {
      if (!this.paused) {
        this.paused = true;
        this.modalAutoPaused = true;
      }
    } else if (this.modalAutoPaused) {
      this.paused = false;
      this.modalAutoPaused = false;
    }
    this.syncHudImmediate();
  }

  public toggleSpeed(): void {
    this.gameSpeed = this.gameSpeed === 1 ? 2 : 1;
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  /** Film/VHS post effect (grain, scanlines, aberration). Persisted; `?fx=0` / `?fx=1` overrides. */
  public toggleRetroFx(): void {
    this.retroFx = !this.retroFx;
    this.sceneMgr.setRetroFx(this.retroFx);
    try {
      localStorage.setItem(RETRO_FX_KEY, this.retroFx ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.syncHudImmediate();
  }

  public selectBuildTower(id: TowerId | null): void {
    if (id && !this.meta.isTowerUnlocked(id)) {
      const def = TOWER_DEFS[id];
      this.setAlert(`${def.name} locked — ${def.unlockHint} (or unlock early in META)`, 2.8);
      this.syncHudImmediate();
      return;
    }
    this.selectedBuildTower = this.selectedBuildTower === id ? null : id;
    if (this.selectedBuildTower) {
      this.selectedTowerId = null;
      this.selectedEnemyId = null;
      this.selectedTilePos = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      if (this.waves.currentWaveIndex < 0) {
        this.coachTip = `Now click a glowing purple grid pad near the cyan lane to place ${TOWER_DEFS[this.selectedBuildTower].name}.`;
      }
    }
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public startNextWave(): void {
    if (this.sim.outcome !== 'playing') return;
    this.audio.unlock();
    const res = this.sim.startWave((wave, newlyUnlocked) => {
      // Launching a wave is a commitment to play: never leave it frozen behind a pause.
      this.paused = false;
      this.modalAutoPaused = false;
      this.onWaveStartedFeedback(wave, newlyUnlocked);
    });
    if (!res.started) return;
  }

  /** Audio, alerts and coach tips for a wave that just began (launched by hand or by the countdown). */
  private onWaveStartedFeedback(wave: WaveDef, newlyUnlocked: string[]): void {
    if (newlyUnlocked.length > 0) {
      this.audio.playBuild();
      this.setAlert(`NEW TOWER UNLOCKED: ${newlyUnlocked.join(', ')}!`, 4.5);
    } else if (wave.isBossWave) {
      this.audio.playBossHorn();
      this.setAlert(`WARNING: ${wave.title} INBOUND`, 5.0);
    } else {
      this.setAlert(`${wave.title} DEPLOYED`, 3.0);
    }

    if (wave.waveNumber === 1) {
      this.coachTip =
        'TIP: Ground enemies leave glowing digital fluid that pools & erodes pink ridges. Press [SPACE] anytime to pause & plan.';
    } else if (wave.waveNumber === 2) {
      this.coachTip =
        'TESLA COIL UNLOCKED! It arcs +2 extra targets through pooled fluid and hits Air Drones coming in Wave 3.';
    } else if (wave.waveNumber === 3) {
      this.coachTip =
        'AIR INBOUND! Drones & Holo-Mantas fly over walls (note their ground shadow & altitude tether) — counter with Cryo [1] or Tesla [4]. Synth-Resin [2] unlocked to protect ridges!';
    } else if (wave.waveNumber === 5) {
      this.coachTip =
        'BOSS WAVE! Build an Aegis Beacon to reveal cloaked bosses and shield towers from EMP disables.';
    } else {
      this.coachTip = null;
    }

    this.syncHudImmediate();
  }

  private handleGridHover(x: number | null, z: number | null): void {
    if (x === null || z === null || !this.selectedBuildTower) {
      this.sceneMgr.setHoverTile(null, null, false);
      return;
    }
    const valid = this.grid.canPlaceTower(x, z, this.selectedBuildTower);
    const range = TOWER_DEFS[this.selectedBuildTower].tiers[0].range;
    this.sceneMgr.setHoverTile(x, z, valid, range);
  }

  private handleGridTap(x: number, z: number): void {
    if (this.sim.outcome !== 'playing') return;

    if (this.selectedBuildTower) {
      const res = this.sim.placeTower(this.selectedBuildTower, x, z);
      if (res.tower) {
        this.audio.playBuild();
        this.selectedTowerId = res.tower.id;
        this.selectedEnemyId = null;
        this.selectedTilePos = null;
        this.sceneMgr.showSelectedRange(x, z, this.towers.getEffectiveRange(res.tower));
        this.syncHudImmediate();
      } else {
        this.setAlert(res.reason ?? 'Cannot place here', 2.2);
      }
      return;
    }

    // 1. Check if player clicked an enemy (ground or air) near (x, z)
    let closestEnemy: EnemyInstance | null = null;
    let closestDist = 0.95;
    for (const e of this.enemies.enemies) {
      if (e.dead || e.reachedCore) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d <= closestDist) {
        closestDist = d;
        closestEnemy = e;
      }
    }
    if (closestEnemy) {
      this.selectedEnemyId = closestEnemy.id;
      this.selectedTowerId = null;
      this.selectedTilePos = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      this.syncHudImmediate();
      return;
    }

    // 2. Otherwise check existing tower on tile
    const tile = this.grid.get(x, z);
    if (tile?.towerInstanceId) {
      this.selectedTowerId = tile.towerInstanceId;
      this.selectedEnemyId = null;
      this.selectedTilePos = null;
      const tw = this.towers.towers.find((t) => t.id === tile.towerInstanceId);
      if (tw) {
        this.sceneMgr.showSelectedRange(tw.x, tw.z, this.towers.getEffectiveRange(tw));
      }
      this.syncHudImmediate();
      return;
    }

    // 3. Otherwise inspect clicked road / wall / ridge / build pad tile
    this.selectedTowerId = null;
    this.selectedEnemyId = null;
    this.selectedTilePos = tile ? { x: tile.x, z: tile.z } : null;
    this.sceneMgr.showSelectedRange(null, null, 0);
    this.syncHudImmediate();
  }

  public upgradeSelectedTower(): void {
    if (!this.selectedTowerId) return;
    const res = this.sim.upgradeTower(this.selectedTowerId);
    if (res.upgraded) {
      this.audio.playBuild();
      const tw = res.tower;
      if (tw) this.sceneMgr.showSelectedRange(tw.x, tw.z, this.towers.getEffectiveRange(tw));
      if (tw && tw.tier === 2) {
        const partners = fusionsFor(tw.def.id).map((f) => TOWER_DEFS[f.partner].name.split(' ')[0]);
        if (partners.length > 0) {
          this.setAlert(`MAX TIER — place a T3 ${partners.join(' / ')} next to it to FUSE an evolution`, 4.5);
        }
      }
      this.syncHudImmediate();
    } else {
      this.setAlert('Max tier reached or insufficient Credits', 2.0);
    }
  }

  public sellSelectedTower(): void {
    if (!this.selectedTowerId) return;
    const refund = this.sim.sellTower(this.selectedTowerId);
    if (refund > 0) {
      this.selectedTowerId = null;
      this.sceneMgr.showSelectedRange(null, null, 0);
      this.audio.playUiClick();
      this.syncHudImmediate();
    }
  }

  /** Fuses the selected tower with an adjacent max-tier partner into their evolution. */
  public fuseSelectedTower(partnerTowerId: string): void {
    if (this.sim.outcome !== 'playing' || !this.selectedTowerId) return;
    const a = this.towers.towers.find((t) => t.id === this.selectedTowerId);
    const b = this.towers.towers.find((t) => t.id === partnerTowerId);
    if (!a || !b) return;
    const pos = (t: { x: number; z: number }) => ({
      x: t.x,
      y: this.grid.get(t.x, t.z)?.elevation ?? 0.25,
      z: t.z,
    });
    const aPos = pos(a);
    const bPos = pos(b);

    const res = this.sim.fuseTowers(a.id, b.id);
    if (!res.tower) {
      this.setAlert(res.reason ?? 'Fusion failed', 2.4);
      this.syncHudImmediate();
      return;
    }

    const tw = res.tower;
    const def = EVOLVED_TOWER_DEFS[tw.def.id as keyof typeof EVOLVED_TOWER_DEFS];
    this.selectedTowerId = tw.id;
    this.sceneMgr.showSelectedRange(tw.x, tw.z, this.towers.getEffectiveRange(tw));
    const host = tw.x === aPos.x && tw.z === aPos.z ? aPos : bPos;
    const donor = host === aPos ? bPos : aPos;
    this.powerFx.fusion(donor, host, a.def.color, b.def.color, def.color);
    this.audio.playPower('fusion');
    this.setAlert(`FUSION COMPLETE // ${def.name.toUpperCase()}`, 4.0);
    this.syncHudImmediate();
  }

  public cycleSelectedPriority(): void {
    if (!this.selectedTowerId) return;
    const tw = this.towers.towers.find((t) => t.id === this.selectedTowerId);
    if (!tw) return;
    const idx = TARGET_PRIORITY_ORDER.indexOf(tw.priority);
    tw.priority = TARGET_PRIORITY_ORDER[(idx + 1) % TARGET_PRIORITY_ORDER.length];
    this.audio.playUiClick();
    this.syncHudImmediate();
  }

  public triggerResonancePower(powerId?: ResonancePowerId): void {
    if (this.sim.outcome !== 'playing') return;
    const zone = this.resonance.getZone();
    const previewChosen: ResonancePowerId =
      powerId ?? (zone === 'dark' ? 'blackout_surge' : 'solar_flare');
    const damaged = previewChosen === 'hardlight_restoration' ? this.damagedTerrainPoints() : [];
    const { chosen, result } = this.sim.activateResonancePower(powerId);
    this.setAlert(result.message, 3.0);
    if (result.ok) this.playResonancePowerFx(chosen, result, damaged);
    this.syncHudImmediate();
  }

  private playResonancePowerFx(power: ResonancePowerId, res: PowerResult, damaged: FxPoint[]): void {
    const t = res.target;
    switch (power) {
      case 'solar_flare':
        if (t) {
          this.powerFx.orbitalStrike(
            t.x,
            t.z,
            t.radius,
            { outer: '#ffd166', core: '#ffffff', scorch: '#ff8b38' },
            1.1
          );
        }
        this.audio.playPower('orbital');
        break;
      case 'blackout_surge':
        if (t) {
          this.powerFx.blackoutSurge(
            t.x,
            t.z,
            t.radius,
            this.enemyPointsWithin(t.x, t.z, t.radius),
            res.vaporized ?? []
          );
        }
        this.audio.playPower('surge');
        break;
      case 'corrupted_overclock':
        this.powerFx.towerSurge(this.towerPoints(), '#a855f7', '#ff2a85');
        this.audio.playPower('overclock');
        break;
      case 'hardlight_restoration':
        this.powerFx.restorationWave(this.grid.corePos, damaged, '#4cf6ff', '#34ffd2', this.towerPoints());
        this.audio.playPower('restore');
        break;
    }
  }

  private enemyPoint(e: EnemyInstance): FxPoint {
    return { x: e.x, y: e.y + e.def.scale * 0.4, z: e.z };
  }

  private enemyPointsWithin(x: number, z: number, radius: number): FxPoint[] {
    return this.enemies.enemies
      .filter((e) => Math.hypot(e.x - x, e.z - z) <= radius)
      .map((e) => this.enemyPoint(e));
  }

  /** Tower bases (barriers excluded: powers don't buff them). */
  private towerPoints(): FxPoint[] {
    return this.towers.towers
      .filter((t) => t.def.id !== 'hardlight')
      .map((t) => ({ x: t.x, y: this.grid.get(t.x, t.z)?.elevation ?? 0.25, z: t.z }));
  }

  /** Walls/ridges that a repair would touch (eroded or breached), at their current top. */
  private damagedTerrainPoints(): FxPoint[] {
    return this.grid.tiles
      .filter((t) => (t.baseKind === 'wall' || t.baseKind === 'ridge') && (t.kind === 'breached' || t.integrity < 1))
      .map((t) => ({ x: t.x, y: Math.max(0.3, t.elevation), z: t.z }));
  }

  private triggerDefaultResonancePower(): void {
    this.triggerResonancePower();
  }

  public triggerActiveSlot(slotIndex: number): void {
    if (this.sim.outcome !== 'playing') return;
    const damagedBefore = this.damagedTerrainPoints();
    const res = this.sim.triggerActiveSlot(slotIndex);
    if (!res.ok) {
      if (res.reason) this.setAlert(res.reason, 1.8);
      return;
    }

    const mod = res.mod!;
    if (mod.effectKey === 'evolved_eclipse') {
      const c = res.strikeCenter ?? this.grid.corePos;
      const struckPts = (res.struckEnemies ?? []).map((e) => this.enemyPoint(e));
      this.powerFx.eclipse(c, struckPts, 3.5);
      this.audio.playPower('eclipse');
    } else if (mod.effectKey === 'active_emp') {
      const targets = (res.targets ?? []).map((e) => this.enemyPoint(e));
      this.powerFx.stunWave(this.grid.corePos, targets, '#4cf6ff', 2.8);
      this.sceneMgr.addShake(0.35);
      this.sceneMgr.flashScreen('#4cf6ff', 0.3);
      this.sceneMgr.kickBloom(0.55);
      this.audio.playPower('emp');
    } else if (mod.effectKey === 'active_lance') {
      const c = res.strikeCenter ?? this.grid.corePos;
      this.powerFx.orbitalStrike(c.x, c.z, 3.6, { outer: '#ffd166', core: '#4cf6ff', scorch: '#ff8b38' }, 0.85);
      this.powerFx.lanceArcs(c.x, c.z, 3.6, '#4cf6ff');
      this.audio.playPower('orbital');
    } else if (mod.effectKey === 'evolved_geo') {
      this.powerFx.restorationWave(this.grid.corePos, res.coatedTiles ?? [], '#34ffd2', '#ffb347');
      this.powerFx.resinSnare((res.slowedEnemies ?? []).map((e) => this.enemyPoint(e)));
      this.audio.playPower('restore');
    } else if (mod.effectKey === 'active_repair') {
      this.powerFx.restorationWave(this.grid.corePos, damagedBefore, '#34ffd2', '#9dff5c');
      this.audio.playPower('restore');
    } else if (mod.effectKey === 'active_overclock' || mod.effectKey === 'evolved_reactor') {
      this.powerFx.towerSurge(this.towerPoints(), '#ffd166', '#4cf6ff');
      if (mod.effectKey === 'evolved_reactor') {
        this.powerFx.creditFountain(this.grid.corePos.x, this.grid.corePos.z);
      }
      this.audio.playPower('overclock');
    }

    this.setAlert(`${mod.name.toUpperCase()} ACTIVATED`, 2.6);
    this.syncHudImmediate();
  }

  private setAlert(msg: string, duration = 3.0): void {
    this.alertText = msg;
    this.alertTimer = duration;
  }

  private createStepHooks(): SimStepHooks {
    return {
      onWaveStarted: (wave, newlyUnlocked) => this.onWaveStartedFeedback(wave, newlyUnlocked),
      onWaveCleared: (clearedWave, victory) => {
        const { shardRewardMult } = this.meta.computeModifiers();
        const shards = Math.round(clearedWave.shardReward * shardRewardMult);
        this.meta.addShards(shards);
        this.setAlert(`WAVE ${clearedWave.waveNumber} CLEARED (+${shards} Shards)`, 3.2);
        if (victory) {
          const clearBonus = Math.round(this.sector.clearShardBonus * shardRewardMult);
          // Credits don't carry between sectors: salvage the bank plus tower resale value into Shards.
          const towerResale = this.towers.towers.reduce((sum, t) => sum + Math.round(t.totalSpent * 0.75), 0);
          const salvageCredits = this.sim.credits + towerResale;
          const salvageShards = Math.round((salvageCredits / SALVAGE_CREDITS_PER_SHARD) * shardRewardMult);
          this.meta.addShards(clearBonus + salvageShards);
          this.meta.markSectorCleared(this.sector.id);
          this.sectorRewards = { clearBonus, salvageCredits, salvageShards };
          this.setAlert(`SECTOR CLEARED! +${clearBonus + salvageShards} Shards`, 6.0);
        }
      },
      onAfterFluidStep: (breached) => {
        if (breached || this.grid.recentBreaches.length > 0) {
          let shortcut = 0;
          for (const b of this.grid.recentBreaches) {
            this.sceneMgr.spawnErosionSparks(b.x, b.z, true);
            shortcut = Math.max(shortcut, this.grid.get(b.x, b.z)?.shortcutGain ?? 0);
          }
          this.audio.playBreach();
          if (shortcut > 0) {
            this.setAlert(`SHORTCUT BREACHED! Swarm rerouting through the gap (${shortcut} tiles shorter)`, 4);
            this.sceneMgr.addShake(0.35);
          } else {
            this.setAlert('Terrain breached: fluid cut a notch in the wall', 2);
          }
        }

        // Warn once when a ridge that guards a shortcut is close to failing
        for (const er of this.grid.recentErosions) {
          const t = this.grid.get(er.x, er.z);
          if (!t || t.shortcutGain <= 0 || er.integrity > SHORTCUT_WARN_INTEGRITY) continue;
          const key = this.grid.idx(er.x, er.z);
          if (this.shortcutWarned.has(key)) continue;
          this.shortcutWarned.add(key);
          this.setAlert(
            `RIDGE FAILING (${Math.round(er.integrity * 100)}%): a breach opens a ${t.shortcutGain}-tile shortcut. Resin, Cryo, Restore, or build on it!`,
            4.5
          );
          this.audio.playBreach();
        }

        if (this.grid.recentErosions.length > 0) {
          // Spawn neon erosion sparkles on active eroding walls/ridges (capped per frame)
          const step = Math.max(1, Math.floor(this.grid.recentErosions.length / 4));
          for (let i = 0; i < this.grid.recentErosions.length; i += step) {
            const er = this.grid.recentErosions[i];
            if (Math.random() < 0.35) {
              this.sceneMgr.spawnErosionSparks(er.x, er.z, false);
            }
          }
        }
      },
      onShatter: (sx, sz) => {
        this.sceneMgr.spawnAttackVisuals([
          {
            kind: 'aoe_ring',
            color: '#4cf6ff',
            damageType: 'cold',
            points: [{ x: sx, y: 0.35, z: sz }],
            radius: 1.8,
          },
        ]);
      },
      onAfterTowerStep: () => {
        if (this.towers.recentVisuals.length > 0) {
          // Evolved-tower visuals are drawn by PowerEffects; the rest by SceneManager
          const basic = this.towers.recentVisuals.filter((v) => !this.powerFx.towerVisual(v));
          if (basic.length > 0) this.sceneMgr.spawnAttackVisuals(basic);
          const first = this.towers.recentVisuals[0];
          if (first.kind === 'rail' || first.kind === 'orbital') this.audio.playPower('orbital_small');
          else if (first.kind === 'timestop') this.audio.playPower('timestop');
          else this.audio.playAttack(first.damageType);
        }
      },
      onCoreHit: (_coreDmg, defeated) => {
        this.sceneMgr.addShake(0.22);
        if (defeated) {
          this.setAlert('CORE BREACHED // SECTOR LOST', 6.0);
        }
      },
      onEnemyKilled: (killed) => {
        this.sceneMgr.spawnEnemyDeath(killed);
        this.audio.playEnemyDeath(killed.def.isBoss, killed.def.scale);
      },
      onAfterEnemyStep: () => {
        if (this.enemies.recentBossEvents.length > 0) {
          const ev = this.enemies.recentBossEvents[0];
          this.setAlert(`${ev.bossName.toUpperCase()}: ${ev.kind.replace('_', ' ').toUpperCase()}`, 2.8);
        }
      },
    };
  }

  private loop = (now: number): void => {
    const rawDt = Math.min(0.05, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    this.elapsedTime += rawDt;

    if (this.alertTimer > 0) {
      this.alertTimer -= rawDt;
      if (this.alertTimer <= 0) this.alertText = null;
    }

    const simDt = this.paused || this.sim.outcome !== 'playing' ? 0 : rawDt * this.gameSpeed;

    if (simDt > 0) {
      this.simElapsedTime += simDt;
      this.stepSimulation(simDt);
    }

    // Visual sync & post-processed render
    if (this.grid.dirtyVisuals) {
      this.sceneMgr.syncTiles(this.grid, this.sector);
    }
    this.sceneMgr.syncTowers(this.towers.towers, this.grid, this.elapsedTime);
    this.sceneMgr.syncEnemies(this.enemies.enemies, this.simElapsedTime);
    this.sceneMgr.updateEffects(rawDt, this.elapsedTime, this.resonance.getZone());
    this.sceneMgr.render();

    this.uiSyncAccum += rawDt;
    if (this.uiSyncAccum >= 0.1) {
      this.uiSyncAccum = 0;
      this.syncHudImmediate();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepSimulation(dt: number): void {
    // Lingering buff/debuff tells: overclocked towers spark, overheated ones smoke
    this.powerTickAccum += dt;
    if (this.powerTickAccum >= 0.2) {
      this.powerTickAccum = 0;
      if (this.resonance.overclockTimer > 0) {
        this.powerFx.overclockTick(this.towerPoints(), '#a855f7');
      } else if (this.sim.activeOverclockTimer > 0) {
        this.powerFx.overclockTick(this.towerPoints(), '#ffd166');
      } else if (this.resonance.overheatPenaltyTimer > 0) {
        this.powerFx.overheatTick(this.towerPoints());
      }
    }

    this.sim.step(dt, this.stepHooks);

    const bossAlive = this.enemies.enemies.some((e) => e.def.isBoss && !e.dead);
    this.audio.setMood(this.resonance.getZone(), bossAlive);
  }

  public syncHudImmediate(): void {
    let selectedTower: SelectedTowerSnapshot | null = null;
    if (this.selectedTowerId) {
      const tw = this.towers.towers.find((t) => t.id === this.selectedTowerId);
      if (tw) {
        const stats = this.towers.getStats(tw);
        const tile = this.grid.get(tw.x, tw.z);
        const neighbours = this.towers.neighbours(tw);
        const fusions: FusionOptionSnapshot[] = fusionsFor(tw.def.id).map(({ recipe, partner }) => {
          const mate = neighbours.find((n) => n.def.id === partner && n.tier === 2);
          return {
            result: recipe.result,
            partner,
            cost: recipe.cost,
            partnerTowerId: mate?.id ?? null,
            status: tw.tier < 2 ? 'needs_tier' : mate ? 'ready' : 'needs_partner',
          };
        });
        selectedTower = {
          id: tw.id,
          towerId: tw.def.id,
          evolved: Boolean(tw.def.evolvedFrom),
          fusions,
          name: tw.def.name,
          tier: tw.tier,
          x: tw.x,
          z: tw.z,
          priority: tw.priority,
          range: this.towers.getEffectiveRange(tw),
          damage: stats.damage,
          upgradeCost: tw.tier < 2 ? tw.def.tiers[tw.tier + 1].cost : null,
          sellRefund: Math.round(tw.totalSpent * 0.75),
          disabledTimer: tw.disabledTimer,
          kills: tw.kills,
          damageDealt: Math.round(tw.damageDealt),
          shieldHp: tile?.barrierActive ? Math.round(tile.barrierHp) : undefined,
          shieldMaxHp: tile?.barrierActive ? tile.barrierMaxHp : undefined,
        };
      }
    }

    let selectedEnemy: SelectedEnemySnapshot | null = null;
    if (this.selectedEnemyId !== null) {
      const en = this.enemies.enemies.find(
        (e) => e.id === this.selectedEnemyId && !e.dead && !e.reachedCore
      );
      if (en) {
        const statuses: string[] = [];
        if (en.freezeTimer > 0) statuses.push(`FROZEN (${en.freezeTimer.toFixed(1)}s)`);
        if (en.slowTimer > 0) statuses.push(`SLOWED ${Math.round(en.slowAmount * 100)}%`);
        if (en.burnTimer > 0) statuses.push('BURNING');
        if (en.poisonTimer > 0) statuses.push(`POISON x${en.poisonStacks}`);
        if (en.stunTimer > 0) statuses.push('STUNNED');
        if (en.cloaked && en.revealedTimer <= 0) statuses.push('CLOAKED');
        if (en.speedBoostTimer > 0) statuses.push('SURGE BOOST');
        selectedEnemy = {
          id: en.id,
          name: en.def.name,
          domain: en.def.domain,
          isBoss: en.def.isBoss,
          hp: Math.round(en.hp),
          maxHp: en.maxHp,
          armor: Math.round(en.currentArmor * 10) / 10,
          speed: en.def.speed,
          mass: en.def.mass,
          fluidDeposit: en.def.fluidDeposit,
          erosionPower: en.def.erosionPower,
          weakness: en.def.weakness,
          resist: en.dynamicResist ?? en.def.resist,
          bossAbility: en.def.bossAbility,
          color: en.def.color,
          statuses,
        };
      } else {
        this.selectedEnemyId = null;
      }
    }

    let selectedTile: SelectedTileSnapshot | null = null;
    if (this.selectedTilePos) {
      const t = this.grid.get(this.selectedTilePos.x, this.selectedTilePos.z);
      if (t) {
        const labels: Record<string, string> = {
          path: 'Synth-Road Channel',
          breached: 'BREACHED CHANNEL',
          wall: 'Synth-Concrete Wall',
          ridge: 'Erodible Ridge',
          spawn: 'Enemy Spawn Portal',
          core: 'Core Nexus Beacon',
          empty: 'Build Pad',
          tower: 'Occupied Tower Pad',
        };
        const hints: Record<string, string> = {
          path: 'Ground enemies flow along this road and deposit digital fluid. You can place Hardlight Pylons directly on roads.',
          breached: 'Fluid eroded through a wall here! Enemies now shortcut through this channel. Repair via Light Restore or Terrain Patch.',
          wall: 'High wall blocking ground flow. Heavy pooled fluid will crack & breach this wall if left unchecked.',
          ridge: 'Low ridge — high fluid pressure can spill over it or erode it into a new path. Coat with Synth-Resin to protect.',
          spawn: 'Enemy fluid swarms emerge here.',
          core: 'Defend this beacon! Enemies reaching it drain Core HP.',
          empty: 'Open tactical pad — select a tower below to build here.',
          tower: 'Tower mounted on this pad.',
        };
        selectedTile = {
          x: t.x,
          z: t.z,
          kind: t.kind,
          label: labels[t.kind] ?? t.kind,
          integrity: t.integrity,
          fluidDepth: t.fluidDepth,
          resinCoat: t.resinCoat,
          barrierHp: Math.round(t.barrierHp),
          barrierMaxHp: t.barrierMaxHp,
          hint:
            t.shortcutGain > 0 && (t.kind === 'wall' || t.kind === 'ridge')
              ? `SHORTCUT RIDGE: if this breaches, the swarm's route gets ${t.shortcutGain} tiles shorter. Protect it with Synth-Resin, Cryo freezes, the Restore power, or build a tower on it (occupied tiles can't erode).`
              : hints[t.kind] ?? '',
        };
      }
    }

    const boss = this.enemies.enemies.find((e) => e.def.isBoss && !e.dead);
    const curWave = this.waves.getCurrentWave(this.sector);

    const metaChanged = this.meta.version !== this.lastSyncedMetaVersion;
    if (metaChanged) {
      this.lastSyncedMetaVersion = this.meta.version;
    }

    useGameStore.getState().pushSnapshot({
      sectorIndex: this.sector.index,
      sectorName: this.sector.name,
      waveNumber: Math.max(0, this.waves.currentWaveIndex + 1),
      totalWaves: this.sector.waves.length,
      waveTitle: curWave?.title ?? 'PRE-WAVE DEPLOYMENT',
      waveActive: this.waves.waveActive,
      intermissionTimer: this.waves.intermissionTimer,
      credits: this.sim.credits,
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      paused: this.paused,
      gameSpeed: this.gameSpeed,
      resonance: Math.round(this.resonance.value),
      resonanceZone: this.resonance.getZone(),
      resonanceCooldown: this.resonance.powerCooldown,
      overclockTimer: this.resonance.overclockTimer,
      activeCooldowns: [...this.sim.activeCooldowns],
      selectedBuildTower: this.selectedBuildTower,
      towersOwned: this.towers.towers.length,
      selectedTower,
      selectedEnemy,
      selectedTile,
      alertText: this.alertText,
      coachTip: this.coachTip,
      bossActiveName: boss ? `${boss.def.name} (${Math.round(boss.hp)}/${boss.maxHp})` : null,
      sectorOutcome: this.sim.outcome,
      sectorRewards: this.sectorRewards,
      muted: this.audio.isMuted(),
      retroFx: this.retroFx,
      ...(metaChanged ? { meta: structuredClone(this.meta.state) } : {}),
    });
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.unsubscribeStore?.();
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.audio.dispose();
    this.powerFx.dispose();
    this.sceneMgr.dispose();
  }
}
