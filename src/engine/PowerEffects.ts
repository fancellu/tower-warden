import * as THREE from 'three';
import type { TowerAttackVisual } from '../sim/TowerSystem';
import type { ActiveVfx, SceneManager } from './SceneManager';

/** A world-space point an effect aims at (enemy chest height, tower top, tile top). */
export interface FxPoint {
  x: number;
  y: number;
  z: number;
}

const GROUND_Y = 0.3;
/** Cap per-target sub-effects so a power fired into a 60-enemy wave stays cheap. */
const MAX_TARGETS = 32;
const MAX_TILES = 90;

const easeOutCubic = (p: number) => 1 - (1 - p) * (1 - p) * (1 - p);

/** Soft radial falloff used for camera-facing glows (flashes, steam, corona). */
function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Big, readable visuals for Resonance powers and active meta modules. Each one marks
 * *where* it landed (reticles, beams, edge rings at the true radius) and *what* it did
 * (bolts to every stunned/hit enemy, columns on every repaired tile, surges on towers).
 * Everything runs through SceneManager's transient-VFX list on real time (like death bursts),
 * so an effect still plays out if the player pauses right after firing.
 */
export class PowerEffects {
  private readonly scene: SceneManager;
  private readonly beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  private readonly segGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  private readonly ringGeo = new THREE.RingGeometry(0.88, 1, 64);
  private readonly thinRingGeo = new THREE.RingGeometry(0.965, 1, 72);
  private readonly discGeo = new THREE.CircleGeometry(1, 48);
  private readonly sphereGeo = new THREE.SphereGeometry(1, 20, 14);
  private readonly sparkGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly tickGeo = new THREE.PlaneGeometry(1, 1);
  private readonly glowGeo = new THREE.PlaneGeometry(1, 1);
  private readonly glowTex = createGlowTexture();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(scene: SceneManager) {
    this.scene = scene;
    for (const g of [
      this.beamGeo,
      this.segGeo,
      this.ringGeo,
      this.thinRingGeo,
      this.discGeo,
      this.sphereGeo,
      this.sparkGeo,
      this.tickGeo,
      this.glowGeo,
    ]) {
      scene.registerSharedGeometry(g);
    }
  }

  public dispose(): void {
    this.glowTex.dispose();
  }

  // ---------------------------------------------------------------- powers

  /**
   * Orbital strike (Solar Flare, Solar Lance): a targeting reticle locks on, a sky-high beam
   * slams down and narrows, the impact throws a shockwave to the true radius, and the zone
   * stays scorched (edge ring + glow) while the burn ticks.
   */
  public orbitalStrike(
    x: number,
    z: number,
    radius: number,
    colors: { outer: string; core: string; scorch: string },
    power = 1
  ): void {
    this.reticle(x, z, radius, colors.outer, 1.2);

    // Beam: wide outer glow + white-hot core, both thinning out
    this.column(x, z, 1.5 * power, 44, colors.outer, 0.85, { k: 2.2, opacity: 0.8, narrowTo: 0.12, fadePow: 1.3 });
    this.column(x, z, 0.5 * power, 44, colors.core, 0.6, { k: 4, narrowTo: 0.04, fadePow: 1.2 });

    // Impact
    this.flash(x, 0.7, z, 0.4, radius * 0.85, colors.core, 0.32, { k: 3.2 });
    this.flash(x, 0.7, z, 0.4, radius * 1.1, colors.outer, 0.5, { k: 2, opacity: 0.6 });
    this.ring(x, GROUND_Y + 0.02, z, 0.3, radius * 1.15, colors.outer, 0.6, { k: 2.6 });
    this.ring(x, GROUND_Y + 0.03, z, 0.3, radius * 0.75, colors.core, 0.45, { k: 3, delay: 0.08 });

    // Scorched zone: shows exactly what was hit while the burn ticks
    this.disc(x, z, radius, colors.scorch, 2.8, { opacity: 0.32, k: 1.4, fadePow: 1 });
    this.ring(x, GROUND_Y + 0.04, z, radius, radius, colors.outer, 2.8, { thin: true, k: 2.4, fadePow: 0 });

    // Embers drifting up out of the zone, plus debris kicked outward
    for (let i = 0; i < 44 * power; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      this.spark(x + Math.cos(a) * r, GROUND_Y + 0.1, z + Math.sin(a) * r, i % 3 === 0 ? colors.core : colors.scorch, {
        vx: (Math.random() - 0.5) * 0.6,
        vy: 1.2 + Math.random() * 2.6,
        vz: (Math.random() - 0.5) * 0.6,
        gravity: -0.4,
        size: 0.05 + Math.random() * 0.06,
        life: 1.0 + Math.random() * 1.4,
        delay: Math.random() * 0.5,
      });
    }
    this.burst(x, 0.5, z, 20, [colors.outer, colors.core], { speed: 5.5, up: 4, life: 0.9, size: 0.09 });

    // Player-fired strikes flash the screen; the Helios Array's frequent mini-strikes stay local
    const major = power >= 0.8;
    this.scene.addShake(major ? 0.5 * power : 0.08);
    if (major) this.scene.flashScreen(colors.outer, 0.28 * power);
    this.scene.kickBloom(major ? 0.6 * power : 0.15);
  }

  /** Solar Lance adds crackling arcs across its zone (it deals electricity as well as fire). */
  public lanceArcs(x: number, z: number, radius: number, color: string): void {
    const c = new THREE.Vector3(x, 0.6, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const end = new THREE.Vector3(x + Math.cos(a) * radius, GROUND_Y + 0.1, z + Math.sin(a) * radius);
      this.bolt(c, end, color, 0.3, { delay: 0.05 + Math.random() * 0.25, jitter: 0.5 });
    }
  }

  /**
   * Blackout Surge: the zone implodes into a dark-pink core, then detonates: lightning forks to
   * every enemy hit, and steam boils off each tile whose pooled fluid was vaporized.
   */
  public blackoutSurge(x: number, z: number, radius: number, hits: FxPoint[], vaporized: Array<{ x: number; z: number }>): void {
    const det = 0.22;

    // Implosion: sphere and ring collapse inward
    this.flash(x, 0.9, z, radius, 0.2, '#ff2a85', det, { k: 1.4, opacity: 0.35, fadePow: 0 });
    this.ring(x, GROUND_Y + 0.02, z, radius * 1.25, 0.2, '#ff4ecd', det, { k: 2.4, fadePow: 0 });
    this.reticle(x, z, radius, '#ff2a85', det + 0.9);

    // Detonation
    this.flash(x, 0.9, z, 0.3, radius * 0.7, '#ffffff', 0.18, { k: 3, delay: det });
    this.flash(x, 0.9, z, 0.3, radius * 1.05, '#ff2a85', 0.45, { k: 2.2, opacity: 0.6, delay: det });
    this.ring(x, GROUND_Y + 0.02, z, 0.2, radius * 1.15, '#ff2a85', 0.55, { k: 2.6, delay: det });
    this.ring(x, GROUND_Y + 0.03, z, 0.2, radius, '#a855f7', 0.7, { thin: true, k: 3, delay: det + 0.06 });
    this.disc(x, z, radius, '#7209b7', 1.6, { opacity: 0.3, k: 1.2, delay: det });

    const center = new THREE.Vector3(x, 1.0, z);
    for (const h of hits.slice(0, MAX_TARGETS)) {
      const end = new THREE.Vector3(h.x, h.y, h.z);
      this.bolt(center, end, '#ff4ecd', 0.32, { delay: det, jitter: 0.45, width: 0.05 });
      this.bolt(center, end, '#c4b5fd', 0.22, { delay: det + 0.14, jitter: 0.6, width: 0.03 });
      this.flash(h.x, h.y, h.z, 0.2, 0.9, '#ff4ecd', 0.25, { k: 2.6, delay: det });
    }

    // Steam off every vaporized pool
    const step = Math.max(1, Math.ceil(vaporized.length / 36));
    for (let i = 0; i < vaporized.length; i += step) {
      const t = vaporized[i];
      for (let j = 0; j < 2; j++) this.steam(t.x + (Math.random() - 0.5) * 0.5, t.z + (Math.random() - 0.5) * 0.5, det + Math.random() * 0.4);
    }

    this.burst(x, 0.8, z, 18, ['#ff2a85', '#a855f7', '#ffffff'], { speed: 6, up: 3, life: 0.8, size: 0.08, delay: det });
    this.scene.addShake(0.45);
    this.scene.flashScreen('#ff2a85', 0.32);
    this.scene.kickBloom(0.6);
  }

  /**
   * EMP / Eclipse stun wave: a ring sweeps outward from `origin` across the whole map and every
   * enemy crackles with arcs as the wave reaches it (and again while the stun holds).
   */
  public stunWave(origin: { x: number; z: number }, targets: FxPoint[], color: string, stunDuration: number): void {
    const maxR = 28;
    const life = 1.3;
    this.waveFront(origin, maxR, life, color, GROUND_Y + 0.05);
    this.flash(origin.x, 1.0, origin.z, 0.5, 2.6, color, 0.4, { k: 2.6 });
    this.burst(origin.x, 1.0, origin.z, 16, [color, '#ffffff'], { speed: 7, up: 3, life: 0.7, size: 0.08 });

    const many = targets.length > 20;
    for (const t of targets.slice(0, MAX_TARGETS)) {
      const d = Math.hypot(t.x - origin.x, t.z - origin.z);
      const arrival = this.waveArrival(d, maxR, life);
      this.crackle(t, color, arrival);
      this.flash(t.x, t.y, t.z, 0.15, 0.7, color, 0.22, { k: 2.4, delay: arrival });
      if (!many) {
        // Keep sparking while stunned so it's obvious they're locked down
        for (let k = 0.8; k < stunDuration - 0.2; k += 0.8) this.crackle(t, color, arrival + k);
      }
    }
  }

  /** Eclipse Annihilator: a black sun with a burning corona rises over the map and lances every enemy. */
  public eclipse(origin: { x: number; z: number }, targets: FxPoint[], stunDuration: number): void {
    const sun = new THREE.Vector3(origin.x, 5, origin.z);
    const life = 2.0;

    const group = new THREE.Group();
    group.position.copy(sun);
    const disk = new THREE.Mesh(this.sphereGeo, new THREE.MeshBasicMaterial({ color: '#050008', transparent: true }));
    const corona = new THREE.Mesh(this.glowGeo, this.softGlow('#ff2a85', 3, 0.9));
    corona.scale.setScalar(4.2);
    corona.renderOrder = -1;
    const halo = new THREE.Mesh(this.ringGeo, this.glow('#ffd166', 2.4, 0.9));
    halo.scale.setScalar(1.7);
    const halo2 = new THREE.Mesh(this.thinRingGeo, this.glow('#ff4ecd', 3, 0.9));
    halo2.scale.setScalar(2.3);
    group.add(disk, corona, halo, halo2);
    const mats = [disk, corona, halo, halo2].map((m) => m.material as THREE.MeshBasicMaterial);
    const baseOp = mats.map((m) => m.opacity);
    this.scene.addVfx({
      obj: group,
      life,
      maxLife: life,
      update: (_fx, p, dt) => {
        const grow = Math.min(1, p / 0.15);
        group.scale.setScalar(1.3 * easeOutCubic(grow) * (1 + Math.sin(p * 40) * 0.02));
        corona.quaternion.copy(this.scene.camera.quaternion);
        halo.rotation.x += dt * 1.3;
        halo.rotation.y += dt * 0.7;
        halo2.rotation.y -= dt * 1.1;
        halo2.rotation.z += dt * 0.5;
        const fade = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
        mats.forEach((m, i) => (m.opacity = baseOp[i] * fade));
      },
    });

    // Lances from the sun into every enemy
    targets.slice(0, MAX_TARGETS).forEach((t, i) => {
      const delay = 0.18 + i * 0.025;
      const end = new THREE.Vector3(t.x, t.y, t.z);
      this.beamBetween(sun, end, 0.09, '#ff4ecd', 0.4, delay);
      this.beamBetween(sun, end, 0.035, '#ffffff', 0.3, delay);
      this.flash(t.x, t.y, t.z, 0.2, 1.0, '#ff8b38', 0.3, { k: 2.8, delay });
      this.ring(t.x, GROUND_Y + 0.03, t.z, 0.2, 1.2, '#ff2a85', 0.4, { k: 2.4, delay });
    });

    this.stunWave(origin, targets, '#ff2a85', stunDuration);
    this.scene.addShake(0.8);
    this.scene.flashScreen('#ff2a85', 0.35);
    this.scene.kickBloom(0.7);
  }

  /**
   * Terrain repair (Hardlight Restoration, Terrain Patch, Geo-Architect): a restoration wave
   * rolls out from the core and every repaired tile throws up a column of light as it passes.
   */
  public restorationWave(origin: { x: number; z: number }, tiles: FxPoint[], color: string, accent: string, towers: FxPoint[] = []): void {
    const maxR = 28;
    const life = 1.8;
    this.waveFront(origin, maxR, life, color, GROUND_Y + 0.6);
    this.column(origin.x, origin.z, 0.45, 12, color, 0.8, { k: 1.6, opacity: 0.55, narrowTo: 0.04, fadePow: 1.4 });
    this.flash(origin.x, 1.2, origin.z, 0.4, 2.2, color, 0.4, { k: 1.8, opacity: 0.7 });

    const step = Math.max(1, Math.ceil(tiles.length / MAX_TILES));
    for (let i = 0; i < tiles.length; i += step) {
      const t = tiles[i];
      const delay = this.waveArrival(Math.hypot(t.x - origin.x, t.z - origin.z), maxR, life);
      this.column(t.x, t.z, 0.34, 1.8, i % 2 ? color : accent, 0.75, { k: 2.2, opacity: 0.7, narrowTo: 0.02, y0: t.y, delay, fadePow: 1.2 });
      this.flash(t.x, t.y + 0.05, t.z, 0.1, 0.55, '#ffffff', 0.25, { k: 2, delay });
      for (let j = 0; j < 2; j++) {
        this.spark(t.x + (Math.random() - 0.5) * 0.7, t.y + 0.1, t.z + (Math.random() - 0.5) * 0.7, j ? accent : color, {
          vx: 0,
          vy: 1 + Math.random() * 1.6,
          vz: 0,
          size: 0.05,
          life: 0.8 + Math.random() * 0.5,
          delay: delay + Math.random() * 0.2,
        });
      }
    }

    for (const tw of towers.slice(0, MAX_TARGETS)) {
      const delay = this.waveArrival(Math.hypot(tw.x - origin.x, tw.z - origin.z), maxR, life);
      this.towerRing(tw, '#ffffff', delay);
    }

    this.scene.flashScreen(color, 0.14);
    this.scene.kickBloom(0.3);
  }

  /** Slows from Geo-Architect: an amber resin splash under each grounded enemy. */
  public resinSnare(targets: FxPoint[]): void {
    for (const t of targets.slice(0, MAX_TARGETS)) {
      this.ring(t.x, GROUND_Y + 0.03, t.z, 0.2, 1.0, '#ffb347', 0.8, { k: 2, delay: 0.3 + Math.random() * 0.3 });
    }
  }

  /** Overclock surge: a ring climbs every tower and sparks erupt from its top. */
  public towerSurge(towers: FxPoint[], color: string, accent: string): void {
    for (const tw of towers.slice(0, MAX_TARGETS * 2)) {
      const delay = Math.random() * 0.15;
      this.ring(tw.x, tw.y + 0.03, tw.z, 0.2, 1.4, color, 0.5, { k: 2.6, delay });
      this.towerRing(tw, color, delay);
      this.towerRing(tw, accent, delay + 0.12);
      this.column(tw.x, tw.z, 0.42, 2.4, color, 0.6, { k: 2.2, opacity: 0.7, narrowTo: 0.03, y0: tw.y, delay: delay + 0.1, fadePow: 1.3 });
      this.flash(tw.x, tw.y + 1.3, tw.z, 0.2, 0.9, accent, 0.35, { k: 3, delay: delay + 0.35 });
      this.burst(tw.x, tw.y + 1.3, tw.z, 8, [color, accent, '#ffffff'], { speed: 2.4, up: 3.4, life: 0.7, size: 0.07, delay: delay + 0.35 });
    }
    this.scene.flashScreen(color, 0.2);
    this.scene.kickBloom(0.45);
  }

  /** While overclocked, towers keep shedding sparks so the buff stays visible. */
  public overclockTick(towers: FxPoint[], color: string): void {
    if (this.scene.vfxCount > 600) return;
    for (const tw of towers) {
      if (Math.random() < 0.5) continue;
      this.spark(tw.x + (Math.random() - 0.5) * 0.5, tw.y + 0.9, tw.z + (Math.random() - 0.5) * 0.5, color, {
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.4 + Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 0.8,
        size: 0.045,
        life: 0.5,
      });
    }
  }

  /** After Corrupted Overclock, overheated towers vent smoke while their fire rate is penalised. */
  public overheatTick(towers: FxPoint[]): void {
    if (this.scene.vfxCount > 600) return;
    for (const tw of towers) {
      if (Math.random() < 0.6) continue;
      const puff = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({ color: '#3a3346', transparent: true, opacity: 0.45, depthWrite: false })
      );
      puff.position.set(tw.x + (Math.random() - 0.5) * 0.3, tw.y + 1.0, tw.z + (Math.random() - 0.5) * 0.3);
      this.scene.addVfx({
        obj: puff,
        life: 1.1,
        maxLife: 1.1,
        vx: 0.15,
        vy: 0.7,
        vz: 0.05,
        spin: 0,
        scaleFrom: 0.1,
        scaleTo: 0.38,
        fadePow: 1,
        baseOpacity: 0.45,
      });
    }
  }

  /** Hyper Reactor's credit payout: a fountain of gold from the core. */
  public creditFountain(x: number, z: number): void {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 1.8;
      this.spark(x, 1.4, z, i % 2 ? '#ffd166' : '#fff3c4', {
        vx: Math.cos(a) * s,
        vy: 4 + Math.random() * 2.5,
        vz: Math.sin(a) * s,
        gravity: 9,
        floorY: GROUND_Y + 0.05,
        size: 0.08,
        life: 1.3,
        spin: 10,
      });
    }
  }

  // ---------------------------------------------------------------- fusion & evolved towers

  /**
   * Tower fusion: the donor tower streams its energy into the host, both flare, then the
   * evolution ignites with a column of light and a shockwave.
   */
  public fusion(donor: FxPoint, host: FxPoint, donorColor: string, hostColor: string, resultColor: string): void {
    const a = new THREE.Vector3(donor.x, donor.y + 0.8, donor.z);
    const b = new THREE.Vector3(host.x, host.y + 0.8, host.z);
    this.towerRing(donor, donorColor, 0);
    this.towerRing(host, hostColor, 0);
    this.beamBetween(a, b, 0.12, donorColor, 0.55, 0.05);
    this.beamBetween(a, b, 0.05, '#ffffff', 0.45, 0.1);
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const p = a.clone().lerp(b, t);
      this.spark(p.x, p.y + Math.sin(Math.PI * t) * 0.5, p.z, i % 2 ? donorColor : hostColor, {
        vx: 0,
        vy: 0.6,
        vz: 0,
        size: 0.07,
        life: 0.4,
        delay: t * 0.45,
      });
    }
    this.flash(donor.x, donor.y + 0.8, donor.z, 0.2, 0.8, donorColor, 0.4, { k: 2.6 });

    const ignite = 0.5;
    this.flash(host.x, host.y + 0.9, host.z, 0.3, 1.8, '#ffffff', 0.3, { k: 3, delay: ignite });
    this.flash(host.x, host.y + 0.9, host.z, 0.3, 2.6, resultColor, 0.6, { k: 2.4, delay: ignite });
    this.column(host.x, host.z, 0.7, 9, resultColor, 0.9, { k: 2.4, opacity: 0.8, narrowTo: 0.04, y0: host.y, delay: ignite });
    this.ring(host.x, host.y + 0.05, host.z, 0.3, 3.0, resultColor, 0.7, { k: 2.6, delay: ignite });
    this.ring(host.x, host.y + 0.06, host.z, 0.3, 2.0, '#ffffff', 0.5, { thin: true, k: 3, delay: ignite + 0.05 });
    this.burst(host.x, host.y + 1.0, host.z, 26, [resultColor, donorColor, hostColor, '#ffffff'], {
      speed: 4,
      up: 4,
      life: 1.0,
      size: 0.08,
      delay: ignite,
    });
    this.scene.addShake(0.3);
    this.scene.flashScreen(resultColor, 0.2);
    this.scene.kickBloom(0.5);
  }

  /** Draws an evolved tower's attack visual; returns false for kinds SceneManager handles. */
  public towerVisual(v: TowerAttackVisual): boolean {
    const p = v.points;
    const accent = v.accent ?? '#ffffff';
    switch (v.kind) {
      case 'rail': {
        const a = new THREE.Vector3(p[0].x, p[0].y, p[0].z);
        const b = new THREE.Vector3(p[1].x, p[1].y, p[1].z);
        this.beamBetween(a, b, 0.24, v.color, 0.4, 0);
        this.beamBetween(a, b, 0.08, '#ffffff', 0.25, 0);
        this.flash(a.x, a.y, a.z, 0.2, 1.0, accent, 0.25, { k: 3 });
        for (let i = 0; i < 10; i++) {
          const q = a.clone().lerp(b, Math.random());
          this.spark(q.x, q.y, q.z, i % 2 ? v.color : accent, {
            vx: (Math.random() - 0.5) * 2,
            vy: 1 + Math.random() * 2,
            vz: (Math.random() - 0.5) * 2,
            gravity: 8,
            floorY: GROUND_Y,
            size: 0.06,
            life: 0.6,
          });
        }
        this.scene.addShake(0.12);
        return true;
      }
      case 'hazard': {
        const life = v.duration ?? 3;
        const r = v.radius ?? 0.6;
        const centers: FxPoint[] = [];
        if (p.length >= 2) {
          const len = Math.hypot(p[1].x - p[0].x, p[1].z - p[0].z);
          const n = Math.max(1, Math.ceil(len / 0.5));
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            centers.push({ x: p[0].x + (p[1].x - p[0].x) * t, y: GROUND_Y, z: p[0].z + (p[1].z - p[0].z) * t });
          }
        } else {
          centers.push(p[0]);
        }
        for (const c of centers) {
          this.disc(c.x, c.z, r, v.color, life, { opacity: p.length >= 2 ? 0.35 : 0.5, k: 1.6, fadePow: 0 });
        }
        if (p.length < 2) this.ring(p[0].x, GROUND_Y + 0.03, p[0].z, r, r, accent, life, { thin: true, k: 2.2, fadePow: 0 });
        // Embers/bubbles keep rising for the hazard's whole life
        const embers = Math.min(24, Math.round(life * (p.length >= 2 ? 6 : 4)));
        for (let i = 0; i < embers; i++) {
          const c = centers[Math.floor(Math.random() * centers.length)];
          this.spark(c.x + (Math.random() - 0.5) * r, GROUND_Y + 0.05, c.z + (Math.random() - 0.5) * r, i % 2 ? v.color : accent, {
            vx: 0,
            vy: 0.8 + Math.random() * 1.2,
            vz: 0,
            size: 0.05,
            life: 0.7,
            delay: Math.random() * (life - 0.6),
          });
        }
        return true;
      }
      case 'orbital': {
        const [from, at] = p;
        this.column(from.x, from.z, 0.18, 10, v.color, 0.35, { k: 3, y0: from.y, narrowTo: 0.02 });
        this.orbitalStrike(at.x, at.z, v.radius ?? 2.2, { outer: v.color, core: '#ffffff', scorch: accent }, 0.5);
        return true;
      }
      case 'infect': {
        const a = new THREE.Vector3(p[0].x, p[0].y, p[0].z);
        const b = new THREE.Vector3(p[1].x, p[1].y, p[1].z);
        this.bolt(a, b, v.color, 0.28, { jitter: 0.35, width: 0.03 });
        this.flash(b.x, b.y, b.z, 0.15, 0.6, v.color, 0.3, { k: 2.4 });
        return true;
      }
      case 'timestop': {
        const c = p[0];
        const r = v.radius ?? 4;
        this.ring(c.x, GROUND_Y + 0.05, c.z, r * 1.4, r, v.color, 0.35, { k: 2.6, fadePow: 0 });
        this.ring(c.x, GROUND_Y + 0.06, c.z, r, r, accent, 1.6, { thin: true, k: 3, fadePow: 0 });
        this.disc(c.x, c.z, r, v.color, 1.6, { opacity: 0.18, k: 1.4, fadePow: 0 });
        for (const e of p.slice(1)) {
          this.ring(e.x, e.y, e.z, 0.7, 0.45, accent, 1.6, { thin: true, k: 3, fadePow: 0 });
          this.flash(e.x, e.y, e.z, 0.3, 0.5, v.color, 1.6, { k: 1.8, opacity: 0.6, fadePow: 0 });
        }
        this.scene.kickBloom(0.25);
        return true;
      }
      case 'fracture': {
        for (const e of p) {
          this.flash(e.x, e.y, e.z, 0.2, 0.8, '#ffffff', 0.18, { k: 3 });
          this.burst(e.x, e.y, e.z, 7, [v.color, accent, '#ffffff'], { speed: 3, up: 2.5, life: 0.5, size: 0.06 });
        }
        return true;
      }
      case 'conduct': {
        for (const t of v.secondary ?? []) {
          this.disc(t.x, t.z, 0.5, '#c8f8ff', 0.5, { opacity: 0.5, k: 1.6 });
        }
        const base = new THREE.Vector3(p[0].x, p[0].y, p[0].z);
        for (const e of p.slice(1)) {
          const ground = new THREE.Vector3(e.x, GROUND_Y + 0.1, e.z);
          this.bolt(base, ground, v.color, 0.25, { jitter: 0.25, width: 0.03 });
          this.bolt(ground, new THREE.Vector3(e.x, e.y, e.z), accent, 0.2, { jitter: 0.15, width: 0.03 });
        }
        return true;
      }
      case 'mobius': {
        const [from, to] = p;
        this.flash(from.x, from.y, from.z, 0.2, 0.9, v.color, 0.3, { k: 2.8 });
        this.ring(from.x, GROUND_Y + 0.04, from.z, 0.2, 0.9, v.color, 0.35, { k: 2.6 });
        // Arcing trail of light shows where it was flung
        for (let i = 0; i < 12; i++) {
          const t = i / 11;
          this.spark(
            from.x + (to.x - from.x) * t,
            from.y + (to.y - from.y) * t + Math.sin(Math.PI * t) * 2.2,
            from.z + (to.z - from.z) * t,
            i % 2 ? v.color : accent,
            { vx: 0, vy: 0, vz: 0, size: 0.07, life: 0.35, delay: t * 0.25 }
          );
        }
        this.flash(to.x, to.y, to.z, 0.2, 0.9, accent, 0.3, { k: 2.8, delay: 0.25 });
        this.ring(to.x, GROUND_Y + 0.04, to.z, 0.2, 0.9, accent, 0.35, { k: 2.6, delay: 0.25 });
        return true;
      }
      default:
        return false;
    }
  }

  // ---------------------------------------------------------------- primitives

  private glow(color: THREE.ColorRepresentation, k = 2, opacity = 1): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(k),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  /** Additive, soft-edged, camera-facing material for glow planes. */
  private softGlow(color: THREE.ColorRepresentation, k = 2.5, opacity = 1): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: new THREE.Color(color).multiplyScalar(k),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
  }

  /**
   * Map-wide wave: a crisp leading edge plus a faint trailing band. Thin geometry so the
   * edge stays a line even at full-map radius instead of ballooning into a thick slab.
   */
  private waveFront(origin: { x: number; z: number }, maxR: number, life: number, color: string, y: number): void {
    this.ring(origin.x, y, origin.z, 0.5, maxR, '#ffffff', life, { thin: true, k: 3, fadePow: 1.1 });
    this.ring(origin.x, y - 0.01, origin.z, 0.5, maxR * 0.985, color, life, { thin: true, k: 3, fadePow: 1.1 });
    this.ring(origin.x, y - 0.02, origin.z, 0.5, maxR * 0.95, color, life, { k: 1.6, opacity: 0.22, fadePow: 1.1 });
  }

  /** Time for an ease-out ring of `life` seconds growing to `maxR` to reach distance d. */
  private waveArrival(d: number, maxR: number, life: number): number {
    const frac = Math.min(0.999, d / maxR);
    return (1 - Math.cbrt(1 - frac)) * life;
  }

  private ring(
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    color: string,
    life: number,
    o: { delay?: number; k?: number; opacity?: number; thin?: boolean; fadePow?: number } = {}
  ): void {
    const m = new THREE.Mesh(o.thin ? this.thinRingGeo : this.ringGeo, this.glow(color, o.k ?? 2, o.opacity ?? 1));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.setScalar(r0);
    this.scene.addVfx({ obj: m, life, maxLife: life, delay: o.delay, scaleFrom: r0, scaleTo: r1, fadePow: o.fadePow ?? 1.4, baseOpacity: o.opacity ?? 1 });
  }

  private disc(
    x: number,
    z: number,
    r: number,
    color: string,
    life: number,
    o: { delay?: number; k?: number; opacity?: number; fadePow?: number } = {}
  ): void {
    const m = new THREE.Mesh(this.discGeo, this.glow(color, o.k ?? 1.2, o.opacity ?? 0.3));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, GROUND_Y + 0.01, z);
    this.scene.addVfx({ obj: m, life, maxLife: life, delay: o.delay, scaleFrom: r * 0.35, scaleTo: r, fadePow: o.fadePow ?? 1, baseOpacity: o.opacity ?? 0.3 });
  }

  private flash(
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    color: string,
    life: number,
    o: { delay?: number; k?: number; opacity?: number; fadePow?: number } = {}
  ): void {
    // Soft billboard: the texture fades out well before the quad edge, so size it ~2.6x radius
    const m = new THREE.Mesh(this.glowGeo, this.softGlow(color, o.k ?? 2.5, o.opacity ?? 1));
    m.position.set(x, y, z);
    m.scale.setScalar(r0 * 2.6);
    m.quaternion.copy(this.scene.camera.quaternion);
    this.scene.addVfx({
      obj: m,
      life,
      maxLife: life,
      delay: o.delay,
      scaleFrom: r0 * 2.6,
      scaleTo: r1 * 2.6,
      fadePow: o.fadePow ?? 2,
      baseOpacity: o.opacity ?? 1,
      update: () => m.quaternion.copy(this.scene.camera.quaternion),
    });
  }

  /** Vertical light column standing on y0; its radius eases from `radius` to `narrowTo`. */
  private column(
    x: number,
    z: number,
    radius: number,
    height: number,
    color: string,
    life: number,
    o: { delay?: number; k?: number; opacity?: number; narrowTo?: number; y0?: number; fadePow?: number } = {}
  ): void {
    const m = new THREE.Mesh(this.beamGeo, this.glow(color, o.k ?? 2.5, o.opacity ?? 1));
    m.scale.set(radius, height, radius);
    m.position.set(x, (o.y0 ?? GROUND_Y) + height / 2, z);
    const narrowTo = o.narrowTo ?? radius;
    this.scene.addVfx({
      obj: m,
      life,
      maxLife: life,
      delay: o.delay,
      fadePow: o.fadePow ?? 1,
      baseOpacity: o.opacity ?? 1,
      update: (_fx, p) => {
        const r = radius + (narrowTo - radius) * easeOutCubic(p);
        m.scale.x = r;
        m.scale.z = r;
      },
    });
  }

  /** Straight glowing beam between two points (Eclipse lances). */
  private beamBetween(a: THREE.Vector3, b: THREE.Vector3, width: number, color: string, life: number, delay: number): void {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const m = new THREE.Mesh(this.segGeo, this.glow(color, 3));
    m.scale.set(width, len, width);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(this.up, dir.normalize());
    this.scene.addVfx({
      obj: m,
      life,
      maxLife: life,
      delay,
      fadePow: 1.5,
      update: (_fx, p) => {
        const w = width * (1 - p * 0.8);
        m.scale.x = w;
        m.scale.z = w;
      },
    });
  }

  /** Jagged, flickering lightning between two points. */
  private bolt(
    a: THREE.Vector3,
    b: THREE.Vector3,
    color: string,
    life: number,
    o: { delay?: number; jitter?: number; width?: number } = {}
  ): void {
    const segs = 7;
    const jitter = o.jitter ?? 0.4;
    const width = o.width ?? 0.04;
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const side = new THREE.Vector3().crossVectors(dir, this.up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const pts: THREE.Vector3[] = [a.clone()];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = (Math.random() - 0.5) * 2 * jitter * Math.sin(Math.PI * t) * Math.min(1, len / 3);
      pts.push(
        a.clone().lerp(b, t).addScaledVector(side, off).add(new THREE.Vector3(0, (Math.random() - 0.5) * jitter * 0.6, 0))
      );
    }
    pts.push(b.clone());

    const mat = this.glow(color, 3.2);
    const group = new THREE.Group();
    for (let i = 0; i < pts.length - 1; i++) {
      const d = new THREE.Vector3().subVectors(pts[i + 1], pts[i]);
      const l = d.length();
      if (l < 0.01) continue;
      const seg = new THREE.Mesh(this.segGeo, mat);
      seg.scale.set(width, l, width);
      seg.position.copy(pts[i]).addScaledVector(d, 0.5);
      seg.quaternion.setFromUnitVectors(this.up, d.normalize());
      group.add(seg);
    }
    this.scene.addVfx({
      obj: group,
      life,
      maxLife: life,
      delay: o.delay,
      update: (_fx, p) => {
        mat.opacity = (1 - p) * (Math.random() < 0.25 ? 0.3 : 1);
      },
    });
  }

  /** Three short arcs around a target: the "stunned / zapped" tell. */
  private crackle(t: FxPoint, color: string, delay: number): void {
    const c = new THREE.Vector3(t.x, t.y, t.z);
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const end = new THREE.Vector3(t.x + Math.cos(a) * 0.85, t.y + (Math.random() - 0.3) * 0.8, t.z + Math.sin(a) * 0.85);
      this.bolt(c, end, i % 2 ? '#ffffff' : color, 0.26, { delay: delay + i * 0.04, jitter: 0.3, width: 0.035 });
    }
  }

  /** A ring that climbs a tower from base to top. */
  private towerRing(tw: FxPoint, color: string, delay: number): void {
    const m = new THREE.Mesh(this.ringGeo, this.glow(color, 3));
    m.rotation.x = -Math.PI / 2;
    m.position.set(tw.x, tw.y, tw.z);
    m.scale.setScalar(0.6);
    this.scene.addVfx({
      obj: m,
      life: 0.55,
      maxLife: 0.55,
      delay,
      fadePow: 1.2,
      update: (_fx, p) => {
        m.position.y = tw.y + easeOutCubic(p) * 1.5;
        m.scale.setScalar(0.6 - p * 0.25);
      },
    });
  }

  /** Targeting reticle: ring + four ticks that spin and tighten onto the true radius. */
  private reticle(x: number, z: number, radius: number, color: string, life: number): void {
    const group = new THREE.Group();
    group.position.set(x, GROUND_Y + 0.05, z);
    const mat = this.glow(color, 2.6);
    const ring = new THREE.Mesh(this.thinRingGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(this.tickGeo, mat);
      tick.rotation.x = -Math.PI / 2;
      const a = (i / 4) * Math.PI * 2;
      tick.position.set(Math.cos(a) * 1.06, 0, Math.sin(a) * 1.06);
      tick.rotation.z = -a;
      tick.scale.set(0.16, 0.035, 1);
      group.add(tick);
    }
    this.scene.addVfx({
      obj: group,
      life,
      maxLife: life,
      update: (_fx, p, dt) => {
        const lock = Math.min(1, p / 0.2);
        group.scale.setScalar(radius * (1.5 - 0.5 * easeOutCubic(lock)));
        group.rotation.y += dt * (lock < 1 ? 6 : 1.2);
        mat.opacity = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
      },
    });
  }

  private spark(
    x: number,
    y: number,
    z: number,
    color: string,
    o: {
      vx: number;
      vy: number;
      vz: number;
      size: number;
      life: number;
      gravity?: number;
      floorY?: number;
      delay?: number;
      spin?: number;
    }
  ): void {
    const m = new THREE.Mesh(this.sparkGeo, this.glow(color, 2.4));
    m.position.set(x, y, z);
    m.scale.setScalar(o.size);
    const fx: ActiveVfx = {
      obj: m,
      life: o.life,
      maxLife: o.life,
      vx: o.vx,
      vy: o.vy,
      vz: o.vz,
      gravity: o.gravity,
      floorY: o.floorY,
      delay: o.delay,
      spin: o.spin,
      fadePow: 0,
    };
    this.scene.addVfx(fx);
  }

  private burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: string[],
    o: { speed: number; up: number; life: number; size: number; delay?: number }
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = o.speed * (0.4 + Math.random() * 0.6);
      this.spark(x, y, z, colors[i % colors.length], {
        vx: Math.cos(a) * s,
        vy: o.up * (0.5 + Math.random()),
        vz: Math.sin(a) * s,
        gravity: 9,
        floorY: GROUND_Y,
        size: o.size * (0.6 + Math.random() * 0.8),
        life: o.life * (0.7 + Math.random() * 0.6),
        delay: o.delay,
        spin: (Math.random() - 0.5) * 16,
      });
    }
  }

  private steam(x: number, z: number, delay: number): void {
    const m = new THREE.Mesh(this.glowGeo, this.softGlow('#bfefff', 1.1, 0.35));
    m.position.set(x, GROUND_Y + 0.1, z);
    m.scale.setScalar(0.3);
    m.quaternion.copy(this.scene.camera.quaternion);
    this.scene.addVfx({
      obj: m,
      life: 1.4,
      maxLife: 1.4,
      delay,
      vx: (Math.random() - 0.5) * 0.3,
      vy: 0.9 + Math.random() * 0.6,
      vz: (Math.random() - 0.5) * 0.3,
      spin: 0,
      scaleFrom: 0.3,
      scaleTo: 1.4,
      fadePow: 1.3,
      baseOpacity: 0.35,
      update: () => m.quaternion.copy(this.scene.camera.quaternion),
    });
  }
}
