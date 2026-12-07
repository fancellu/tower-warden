import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { SectorDef } from '../data/sectors';
import {
  animateEnemyMesh,
  buildCoreBeacon,
  buildEnemyMesh,
  buildSpawnPortal,
  buildTowerMesh,
} from '../procedural/MeshFactory';
import { boxWithWorldUV, buildCityscape, CITY_FLOOR_Y, type Cityscape } from '../procedural/CityscapeFactory';
import {
  createFluidPoolMaterial,
  HazeSunShader,
  RetroFilmShader,
} from '../procedural/ShaderLibrary';
import {
  createCrackedErosionTexture,
  createNeonGridTexture,
  createPathChevronTexture,
  createVaporwaveSkyTexture,
  createWetAsphaltRoughnessTexture,
} from '../procedural/TextureFactory';
import type { EnemyInstance } from '../sim/EnemySystem';
import { GRID_SIZE, type GridMap } from '../sim/GridMap';
import type { ResonanceZone } from '../sim/ResonanceSystem';
import type { TowerAttackVisual, TowerInstance } from '../sim/TowerSystem';

export interface ActiveVfx {
  obj: THREE.Object3D;
  life: number;
  maxLife: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Seconds before the effect appears (staggered boss explosions). */
  delay?: number;
  /** Downward acceleration for debris. */
  gravity?: number;
  /** Debris bounces off, then settles on, this height. */
  floorY?: number;
  /** Spin speed (rad/s); defaults to 8 for moving particles. */
  spin?: number;
  /** Uniform scale animated from -> to over the effect's life (ease-out). */
  scaleFrom?: number;
  scaleTo?: number;
  /** Opacity curve: 1 = linear fade, >1 = fast fade (flashes), 0 = hold then fade in the last 35%. */
  fadePow?: number;
  baseOpacity?: number;
  /** Custom per-frame animation, run after the built-in motion/scale/fade. p = progress 0..1. */
  update?: (fx: ActiveVfx, p: number, dt: number) => void;
}

/** A removed enemy mesh playing its exit: 'pop' when killed, 'sink' when it reached the core. */
interface DyingEnemyMesh {
  grp: THREE.Group;
  life: number;
  maxLife: number;
  mode: 'pop' | 'sink';
}

/** Above this many live VFX objects, death bursts shed debris so big AoE kills don't tank the frame rate. */
const VFX_BUDGET = 700;

/** Exponential fog: light on the board (~10%), heavy on the city below (60-90%) for depth. */
const FOG_DENSITY = 0.0105;
const RAIN_COUNT = 1400;
const RAIN_VX = 2.5;
const RAIN_VY = 17;
/** Streak length, in seconds of fall. */
const RAIN_STREAK = 0.05;
const SPLASH_COUNT = 70;
const SPLASH_LIFE = 0.32;

export class SceneManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly filmPass: ShaderPass;
  private readonly sunPass: ShaderPass;
  private readonly cityscape: Cityscape;

  private readonly worldRoot = new THREE.Group();
  private tileMeshes: THREE.Mesh[] = [];
  private fluidMeshes: THREE.Mesh[] = [];
  private wallDamageBars = new Map<number, { group: THREE.Group; fill: THREE.Mesh }>();
  private spawnPortals: THREE.Group[] = [];
  private spawnLights: THREE.PointLight[] = [];
  private towerMeshes = new Map<string, { group: THREE.Group; tier: number }>();
  private enemyMeshes = new Map<number, THREE.Group>();
  private activeVfx: ActiveVfx[] = [];
  private coreBeacon: THREE.Group;
  private coreLight: THREE.PointLight;
  private fluidMat: THREE.ShaderMaterial;
  private rain: THREE.LineSegments;
  private splashes: THREE.InstancedMesh;
  private splashLife: Float32Array;
  private readonly splashDummy = new THREE.Object3D();
  /** The sector's own sun-top colour (Resonance zones tint it while active). */
  private readonly sunTop = new THREE.Color('#ffd166');
  private hoverIndicator: THREE.Mesh;
  private rangeRing: THREE.Mesh;
  private gridTex: THREE.CanvasTexture | null = null;
  private pathTex: THREE.CanvasTexture | null = null;
  private crackedTex: THREE.CanvasTexture | null = null;
  private roughTex: THREE.CanvasTexture | null = null;
  private skyTex: THREE.CanvasTexture | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private readonly sharedTileGeo = new THREE.BoxGeometry(0.96, 1, 0.96);
  private readonly sharedFluidGeo = new THREE.PlaneGeometry(0.95, 0.95);
  private readonly sharedRingGeo = new THREE.RingGeometry(0.18, 1.0, 28);
  private readonly sharedBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
  private readonly sharedFlashGeo = new THREE.SphereGeometry(0.22, 8, 8);
  private readonly sharedSparkGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly sharedDamageBgGeo = new THREE.PlaneGeometry(0.76, 0.1);
  private readonly sharedDamageFillGeo = new THREE.PlaneGeometry(0.72, 0.07);
  private readonly sharedSplatGeo = new THREE.CircleGeometry(1, 18);
  private readonly sharedShockGeo = new THREE.RingGeometry(0.82, 1.0, 36);
  private readonly sharedGeos = new Set<THREE.BufferGeometry>([
    this.sharedTileGeo,
    this.sharedFluidGeo,
    this.sharedRingGeo,
    this.sharedBeamGeo,
    this.sharedFlashGeo,
    this.sharedSparkGeo,
    this.sharedDamageBgGeo,
    this.sharedDamageFillGeo,
    this.sharedSplatGeo,
    this.sharedShockGeo,
  ]);
  private dyingEnemies: DyingEnemyMesh[] = [];
  /** Enemy ids killed since the last syncEnemies: their meshes pop instead of sinking into the core. */
  private killedEnemyIds = new Set<number>();
  /** Camera shake "trauma" (0..1); offset scales with its square and decays over time. */
  private shakeTrauma = 0;
  /** Full-screen additive flash overlay for big power activations. */
  private readonly screenFlash: HTMLDivElement;
  private screenFlashLevel = 0;
  /** Extra bloom strength that decays back to the zone's base level. */
  private bloomKick = 0;

  // Isometric camera rig
  public camTarget = new THREE.Vector3(GRID_SIZE / 2 - 0.5, 0, GRID_SIZE / 2 - 0.5);
  public camDistance = 30;
  public camYaw = Math.PI / 4; // 45 deg isometric
  private readonly camPitch = Math.atan(1 / Math.SQRT2); // ~35.26 deg true isometric

  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.25);

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.screenFlash = document.createElement('div');
    Object.assign(this.screenFlash.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      mixBlendMode: 'screen',
      opacity: '0',
    });
    container.appendChild(this.screenFlash);

    this.scene = new THREE.Scene();
    this.skyTex = createVaporwaveSkyTexture('#1a0b3b', '#4d1b7d', '#ff6b9d');
    this.scene.background = this.skyTex;
    this.scene.fog = new THREE.FogExp2('#24124a', FOG_DENSITY);

    // Procedural PMREM environment map for Blade Runner wet-asphalt & chrome neon reflections (r187 compatible)
    this.setupVaporwaveEnvironment();

    // Narrow-FOV isometric perspective camera
    this.camera = new THREE.PerspectiveCamera(
      26,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.5,
      200
    );
    this.updateCameraTransform();

    // Post-processing pipeline (r187 compatible) with selective Vaporwave bloom (only emissives bloom)
    this.composer = new EffectComposer(this.renderer);
    // Depth textures on both ping-pong targets, so the haze sun can tell near geometry from far smog
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      rt.depthTexture = new THREE.DepthTexture(container.clientWidth, container.clientHeight);
    }
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.sunPass = new ShaderPass(HazeSunShader);
    this.sunPass.uniforms.uFogDensity.value = FOG_DENSITY;
    this.sunPass.uniforms.cameraNear.value = this.camera.near;
    this.sunPass.uniforms.cameraFar.value = this.camera.far;
    this.sunPass.uniforms.uAspect.value = container.clientWidth / Math.max(1, container.clientHeight);
    this.composer.addPass(this.sunPass);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.42,
      0.42,
      0.82
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    // Film/VHS grade after OutputPass, so it works on display-referred colour
    this.filmPass = new ShaderPass(RetroFilmShader);
    this.filmPass.uniforms.uResolution.value.set(container.clientWidth, container.clientHeight);
    this.composer.addPass(this.filmPass);

    // Balanced Vaporwave × Blade Runner Lighting Rig (off mirror reflection vector)
    const hemi = new THREE.HemisphereLight('#d6a8ff', '#2b1b59', 1.35);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight('#ffd4a8', 1.65);
    sunLight.position.set(-24, 28, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 75;
    sunLight.shadow.camera.left = -20;
    sunLight.shadow.camera.right = 20;
    sunLight.shadow.camera.top = 20;
    sunLight.shadow.camera.bottom = -20;
    sunLight.shadow.bias = -0.0008;
    sunLight.target.position.set(GRID_SIZE / 2 - 0.5, 0, GRID_SIZE / 2 - 0.5);
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight('#4cf6ff', 1.0);
    rimLight.position.set(20, 14, -18);
    this.scene.add(rimLight);

    // The megacity the board floats over (the camera looks down, so the city below is the backdrop)
    this.cityscape = buildCityscape();
    this.cityscape.group.position.set(GRID_SIZE / 2 - 0.5, 0, GRID_SIZE / 2 - 0.5);
    this.scene.add(this.cityscape.group);

    // Rain streaks over the board, and splashes where they land
    this.rain = this.createRain();
    this.scene.add(this.rain);
    this.splashLife = new Float32Array(SPLASH_COUNT);
    this.splashes = this.createSplashes();
    this.scene.add(this.splashes);

    // Diorama slab: the board is the roof of an arcology that drops down into the city
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(GRID_SIZE + 0.9, 1.4, GRID_SIZE + 0.9),
      new THREE.MeshStandardMaterial({ color: '#1b1138', metalness: 0.65, roughness: 0.3 })
    );
    slab.position.set(GRID_SIZE / 2 - 0.5, -0.75, GRID_SIZE / 2 - 0.5);
    slab.receiveShadow = true;
    this.scene.add(slab);

    const arcoH = -1.45 - CITY_FLOOR_Y;
    const arcology = new THREE.Mesh(
      boxWithWorldUV(GRID_SIZE - 0.2, arcoH, GRID_SIZE - 0.2),
      this.cityscape.facadeMaterials[1]
    );
    arcology.position.set(GRID_SIZE / 2 - 0.5, -1.45 - arcoH / 2, GRID_SIZE / 2 - 0.5);
    this.scene.add(arcology);
    for (const [y, color] of [
      [-3.2, '#ff4ecd'],
      [-9.5, '#4cf6ff'],
    ] as const) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(GRID_SIZE + 0.05, 0.16, GRID_SIZE + 0.05),
        new THREE.MeshBasicMaterial({ color })
      );
      band.position.set(GRID_SIZE / 2 - 0.5, y, GRID_SIZE / 2 - 0.5);
      this.scene.add(band);
    }

    const slabTrim = new THREE.Mesh(
      new THREE.BoxGeometry(GRID_SIZE + 1.05, 0.1, GRID_SIZE + 1.05),
      new THREE.MeshBasicMaterial({ color: '#1fb8d4' })
    );
    slabTrim.position.set(GRID_SIZE / 2 - 0.5, -0.02, GRID_SIZE / 2 - 0.5);
    this.scene.add(slabTrim);

    this.fluidMat = createFluidPoolMaterial();
    this.coreBeacon = buildCoreBeacon();
    this.scene.add(this.coreBeacon);

    this.coreLight = new THREE.PointLight('#00f0ff', 8, 14, 1.6);
    this.scene.add(this.coreLight);

    // Hover & range indicators
    this.hoverIndicator = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.18, 0.98),
      new THREE.MeshBasicMaterial({
        color: '#00f0ff',
        transparent: true,
        opacity: 0.58,
      })
    );
    this.hoverIndicator.visible = false;
    this.scene.add(this.hoverIndicator);

    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: '#4cf6ff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.position.y = 0.32;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);

    this.scene.add(this.worldRoot);
  }

  private setupVaporwaveEnvironment(): void {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color('#1c0f38');

      // Neon signage ring at 15-45 degrees elevation: what the wet ground mirrors at the camera's angle
      const neon = ['#4cf6ff', '#ff4ecd', '#ffb347', '#b46bff', '#34ffd2', '#ff2a85'];
      for (let i = 0; i < 14; i++) {
        const az = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
        const el = 0.25 + (i % 4) * 0.16;
        const strip = new THREE.Mesh(
          new THREE.PlaneGeometry(i % 2 ? 1.2 : 5, i % 2 ? 6 : 0.8),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(neon[i % neon.length]).multiplyScalar(2.2), side: THREE.DoubleSide })
        );
        strip.position.set(Math.cos(az) * Math.cos(el) * 20, Math.sin(el) * 20, Math.sin(az) * Math.cos(el) * 20);
        strip.lookAt(0, 0, 0);
        envScene.add(strip);
      }

      const panelCyan = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 10),
        new THREE.MeshBasicMaterial({ color: '#284b63', side: THREE.DoubleSide })
      );
      panelCyan.position.set(12, 8, 12);
      panelCyan.lookAt(0, 0, 0);
      envScene.add(panelCyan);

      const panelPink = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 12),
        new THREE.MeshBasicMaterial({ color: '#59245e', side: THREE.DoubleSide })
      );
      panelPink.position.set(-12, 6, -12);
      panelPink.lookAt(0, 0, 0);
      envScene.add(panelPink);

      const panelGold = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 8),
        new THREE.MeshBasicMaterial({ color: '#664c24', side: THREE.DoubleSide })
      );
      panelGold.position.set(0, 14, -10);
      panelGold.lookAt(0, 0, 0);
      envScene.add(panelGold);

      this.envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.55;
      envScene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      pmrem.dispose();
    } catch {
      // Fallback safely if PMREM is unavailable
    }
  }

  /** Rain as additive line streaks: bright at the falling head, fading to nothing at the tail. */
  private createRain(): THREE.LineSegments {
    const pos = new Float32Array(RAIN_COUNT * 6);
    const col = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = Math.random() * 44 - 10;
      const y = Math.random() * 26;
      const z = Math.random() * 44 - 10;
      pos.set([x, y, z, x - RAIN_VX * RAIN_STREAK, y - RAIN_VY * RAIN_STREAK, z], i * 6);
      const b = 0.22 + Math.random() * 0.38;
      col.set([0.5 * b, 0.95 * b, 1.0 * b, 0, 0, 0], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    return lines;
  }

  private createSplashes(): THREE.InstancedMesh {
    const geo = new THREE.RingGeometry(0.7, 1, 18);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, SPLASH_COUNT);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SPLASH_COUNT * 3), 3);
    mesh.frustumCulled = false;
    const d = this.splashDummy;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashLife[i] = Math.random() * SPLASH_LIFE;
      d.position.set(Math.random() * (GRID_SIZE - 1), 0.27, Math.random() * (GRID_SIZE - 1));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    }
    return mesh;
  }

  /** Turns the film/VHS grade on or off (it is the only full-screen post effect besides bloom). */
  public setRetroFx(on: boolean): void {
    this.filmPass.enabled = on;
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
        if (child.geometry && !this.sharedGeos.has(child.geometry)) {
          child.geometry.dispose();
        }
        const mat = child.material;
        if (Array.isArray(mat)) {
          for (const m of mat) {
            if (m !== this.fluidMat) m.dispose();
          }
        } else if (mat && mat !== this.fluidMat) {
          mat.dispose();
        }
      }
    });
  }

  public loadSector(sector: SectorDef, grid: GridMap): void {
    for (const m of this.tileMeshes) {
      this.worldRoot.remove(m);
      this.disposeObject(m);
    }
    for (const f of this.fluidMeshes) {
      this.worldRoot.remove(f);
    }
    for (const p of this.spawnPortals) {
      this.worldRoot.remove(p);
      this.disposeObject(p);
    }
    for (const bar of this.wallDamageBars.values()) {
      this.worldRoot.remove(bar.group);
      this.disposeObject(bar.group);
    }
    this.wallDamageBars.clear();
    for (const l of this.spawnLights) {
      this.worldRoot.remove(l);
      l.dispose();
    }
    for (const entry of this.towerMeshes.values()) {
      this.worldRoot.remove(entry.group);
      this.disposeObject(entry.group);
    }
    for (const grp of this.enemyMeshes.values()) {
      this.worldRoot.remove(grp);
      this.disposeObject(grp);
    }
    for (const d of this.dyingEnemies) {
      this.worldRoot.remove(d.grp);
      this.disposeObject(d.grp);
    }
    this.dyingEnemies = [];
    this.killedEnemyIds.clear();
    this.shakeTrauma = 0;
    this.bloomKick = 0;
    this.screenFlashLevel = 0;
    this.screenFlash.style.opacity = '0';
    for (const fx of this.activeVfx) {
      this.worldRoot.remove(fx.obj);
      this.disposeObject(fx.obj);
    }
    this.activeVfx = [];
    this.tileMeshes = [];
    this.fluidMeshes = [];
    this.spawnPortals = [];
    this.spawnLights = [];
    this.towerMeshes.clear();
    this.enemyMeshes.clear();

    this.gridTex?.dispose();
    this.pathTex?.dispose();
    this.crackedTex?.dispose();
    this.roughTex?.dispose();
    this.skyTex?.dispose();

    // Bright Vaporwave atmosphere per sector
    this.skyTex = createVaporwaveSkyTexture(
      '#1a0b3b',
      sector.palette.skyGlow,
      sector.palette.sunBottom
    );
    this.scene.background = this.skyTex;
    this.scene.fog = new THREE.FogExp2(sector.palette.fogColor, FOG_DENSITY);
    this.sunTop.set(sector.palette.sunTop);
    this.sunPass.uniforms.uBottomColor.value.set(sector.palette.sunBottom);

    this.gridTex = createNeonGridTexture(sector.palette.gridLine, '#dcd2ff');
    this.pathTex = createPathChevronTexture('#4cf6ff');
    this.crackedTex = createCrackedErosionTexture();
    this.roughTex = createWetAsphaltRoughnessTexture();

    for (const t of grid.tiles) {
      const isRoad = t.kind === 'path' || t.kind === 'spawn' || t.kind === 'core';
      const mat = new THREE.MeshStandardMaterial({
        map: isRoad ? this.pathTex : this.gridTex,
        roughnessMap: this.roughTex,
        color: '#47357a',
        roughness: 0.62,
        metalness: 0.16,
        emissive: '#1d1440',
        emissiveIntensity: 0.22,
      });
      const mesh = new THREE.Mesh(this.sharedTileGeo, mat);
      mesh.position.set(t.x, t.elevation * 0.5, t.z);
      mesh.scale.y = t.elevation;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.worldRoot.add(mesh);
      this.tileMeshes.push(mesh);

      const fMesh = new THREE.Mesh(this.sharedFluidGeo, this.fluidMat);
      fMesh.rotation.x = -Math.PI / 2;
      fMesh.position.set(t.x, 0.1, t.z);
      fMesh.visible = false;
      this.worldRoot.add(fMesh);
      this.fluidMeshes.push(fMesh);
    }

    // Spawn Portals & Lights
    for (const sp of grid.spawns) {
      const portal = buildSpawnPortal();
      portal.position.set(sp.x, 0.1, sp.z);
      this.worldRoot.add(portal);
      this.spawnPortals.push(portal);

      const spLight = new THREE.PointLight('#ff2a85', 6, 10, 1.6);
      spLight.position.set(sp.x, 1.6, sp.z);
      this.worldRoot.add(spLight);
      this.spawnLights.push(spLight);
    }

    this.coreBeacon.position.set(grid.corePos.x, 0.2, grid.corePos.z);
    this.coreLight.position.set(grid.corePos.x, 2.2, grid.corePos.z);
    this.syncTiles(grid, sector);
  }

  public syncTiles(grid: GridMap, _sector: SectorDef): void {
    for (let i = 0; i < grid.tiles.length; i++) {
      const t = grid.tiles[i];
      const mesh = this.tileMeshes[i];
      const fMesh = this.fluidMeshes[i];
      if (!mesh || !fMesh) continue;

      const mat = mesh.material as THREE.MeshStandardMaterial;
      const h = Math.max(0.05, t.elevation);
      mesh.scale.y = h;
      mesh.position.y = h * 0.5;

      // Wet asphalt lanes are glossier than the deck plates, so they mirror the neon
      const wet = t.kind === 'path' || t.kind === 'breached' || t.kind === 'spawn' || t.kind === 'core';
      mat.roughness = wet ? 0.38 : 0.58;
      mat.envMapIntensity = wet ? 1.7 : 1.0;
      if (t.kind === 'path') {
        mat.map = this.pathTex;
        mat.color.set('#241e4d');
        mat.emissive.set('#233275');
        mat.emissiveIntensity = 0.38;
      } else if (t.kind === 'breached') {
        mat.map = this.pathTex;
        mat.color.set('#5e0f40');
        mat.emissive.set('#ff2a85');
        mat.emissiveIntensity = 1.2;
      } else if ((t.kind === 'ridge' || t.kind === 'wall') && t.shortcutGain > 0) {
        // Shortcut ridge: amber hazard glow, brightening as it weakens, so the weak point reads at a glance
        const damaged = t.integrity < 0.995;
        mat.map = damaged ? this.crackedTex : this.gridTex;
        mat.color.set('#c98a3a');
        mat.emissive.set(t.frozenTimer > 0 ? '#7ef9ff' : t.resinCoat > 0.2 ? '#ff2a85' : '#ff9a1f');
        mat.emissiveIntensity = 0.55 + (1 - t.integrity) * 1.8;
      } else if (t.kind === 'wall') {
        const damaged = t.integrity < 0.995;
        mat.map = damaged ? this.crackedTex : this.gridTex;
        mat.color.set('#624ba8');
        mat.emissive.set(damaged ? '#ff2a85' : '#261754');
        mat.emissiveIntensity = 0.2 + (1 - t.integrity) * 1.4;
      } else if (t.kind === 'ridge') {
        const damaged = t.integrity < 0.995;
        mat.map = damaged ? this.crackedTex : this.gridTex;
        mat.color.set('#a8467d');
        mat.emissive.set(damaged ? '#ff7b29' : t.resinCoat > 0.2 ? '#ff2a85' : '#3a1638');
        mat.emissiveIntensity = 0.28 + (1 - t.integrity) * 1.3 + (t.resinCoat > 0.2 ? 0.35 : 0);
      } else if (t.kind === 'spawn') {
        mat.map = this.pathTex;
        mat.color.set('#751349');
        mat.emissive.set('#ff2a85');
        mat.emissiveIntensity = 1.1;
      } else if (t.kind === 'core') {
        mat.map = this.pathTex;
        mat.color.set('#135875');
        mat.emissive.set('#00f0ff');
        mat.emissiveIntensity = 1.1;
      } else {
        // Build pads: luminous twilight lavender-indigo
        mat.map = this.gridTex;
        mat.color.set('#4c3985');
        mat.emissive.set('#211547');
        mat.emissiveIntensity = 0.22;
      }

      // Digital fluid pool overlay
      if (t.fluidDepth > 0.12) {
        fMesh.visible = true;
        fMesh.position.y = h + Math.min(0.26, t.fluidDepth * 0.09);
        const s = Math.min(1.0, 0.5 + t.fluidDepth * 0.3);
        fMesh.scale.set(s, s, 1);
      } else {
        fMesh.visible = false;
      }

      // Floating integrity bar for damaged walls / ridges
      const showDamageBar =
        (t.kind === 'wall' || t.kind === 'ridge') && t.integrity < 0.995 && t.integrity > 0;
      let bar = this.wallDamageBars.get(i);
      if (showDamageBar) {
        if (!bar) {
          const group = new THREE.Group();
          const bg = new THREE.Mesh(
            this.sharedDamageBgGeo,
            new THREE.MeshBasicMaterial({ color: '#0b0518', side: THREE.DoubleSide })
          );
          const fill = new THREE.Mesh(
            this.sharedDamageFillGeo,
            new THREE.MeshBasicMaterial({ color: '#ff7b29', side: THREE.DoubleSide })
          );
          fill.position.z = 0.005;
          group.add(bg, fill);
          this.worldRoot.add(group);
          bar = { group, fill };
          this.wallDamageBars.set(i, bar);
        }
        bar.group.position.set(t.x, h + 0.36, t.z);
        bar.fill.scale.x = Math.max(0.03, t.integrity);
        (bar.fill.material as THREE.MeshBasicMaterial).color.set(
          t.integrity < 0.45 ? '#ff2a85' : '#ffaa2b'
        );
      } else if (bar) {
        this.worldRoot.remove(bar.group);
        this.disposeObject(bar.group);
        this.wallDamageBars.delete(i);
      }
    }
    grid.dirtyVisuals = false;
  }

  public syncTowers(towers: TowerInstance[], grid: GridMap, time: number): void {
    const aliveIds = new Set<string>();
    for (const tw of towers) {
      aliveIds.add(tw.id);
      let entry = this.towerMeshes.get(tw.id);
      if (!entry || entry.tier !== tw.tier) {
        if (entry) {
          this.worldRoot.remove(entry.group);
          this.disposeObject(entry.group);
        }
        const grp = buildTowerMesh(tw.def, tw.tier);
        const tile = grid.get(tw.x, tw.z);
        const baseY = tw.def.placeOnPath ? 0.08 : (tile?.elevation ?? 0.25);
        grp.position.set(tw.x, baseY, tw.z);
        this.worldRoot.add(grp);
        entry = { group: grp, tier: tw.tier };
        this.towerMeshes.set(tw.id, entry);
      }

      const turret = entry.group.getObjectByName('turretHead');
      if (turret && tw.def.id !== 'hardlight' && tw.def.id !== 'mobius' && tw.def.id !== 'chrono') {
        turret.rotation.y = tw.turretAngle;
      }
      // Evolved towers idle-animate (EMP-disabled ones freeze)
      const animate = entry.group.userData.animate as ((t: number) => void) | undefined;
      if (animate && tw.disabledTimer <= 0) animate(time + tw.x * 0.31 + tw.z * 0.17);

      const shield = entry.group.getObjectByName('hardlightShield') as THREE.Mesh | undefined;
      if (shield) {
        const tile = grid.get(tw.x, tw.z);
        const hpRatio = tile && tile.barrierMaxHp > 0 ? tile.barrierHp / tile.barrierMaxHp : 0;
        shield.visible = hpRatio > 0.01;
        const smat = shield.material as THREE.ShaderMaterial;
        smat.uniforms.uTime.value = time;
        smat.uniforms.uIntegrity.value = hpRatio;
      }

      const scaffold = entry.group.getObjectByName('holoScaffold') as THREE.Mesh | undefined;
      if (scaffold) {
        const smat = scaffold.material as THREE.MeshBasicMaterial;
        if (tw.buildAnimTimer > 0) {
          scaffold.visible = true;
          smat.opacity = Math.min(0.85, tw.buildAnimTimer);
          scaffold.rotation.y += 0.08;
        } else {
          scaffold.visible = false;
        }
      }

      entry.group.scale.y = tw.disabledTimer > 0 ? 0.88 + Math.sin(time * 24) * 0.04 : 1;
    }

    for (const [id, entry] of this.towerMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.worldRoot.remove(entry.group);
        this.disposeObject(entry.group);
        this.towerMeshes.delete(id);
      }
    }
  }

  public syncEnemies(enemies: EnemyInstance[], time: number): void {
    const aliveIds = new Set<number>();
    for (const e of enemies) {
      aliveIds.add(e.id);
      let grp = this.enemyMeshes.get(e.id);
      if (!grp) {
        grp = buildEnemyMesh(e.def);
        this.worldRoot.add(grp);
        this.enemyMeshes.set(e.id, grp);
      }

      const bob = e.def.domain === 'air' ? Math.sin(time * 4 + e.id) * 0.14 : 0;
      const worldY = e.y + bob;
      grp.position.set(e.x, worldY, e.z);
      if (e.vx !== 0 || e.vz !== 0) {
        grp.rotation.y = Math.atan2(e.vx, e.vz);
      }

      if (e.def.domain === 'air') {
        const dropHeight = Math.max(0.2, worldY - 0.28);
        const airShadow = grp.getObjectByName('airShadow');
        const airTether = grp.getObjectByName('airTether');
        if (airShadow) airShadow.position.y = -dropHeight;
        if (airTether) {
          airTether.position.y = -dropHeight * 0.5;
          airTether.scale.y = dropHeight;
        }
      }

      // Frozen enemies hold their pose; everyone else idles out of phase with their neighbours
      if (e.freezeTimer <= 0) animateEnemyMesh(grp, time + e.id * 0.37);

      const body = grp.children[0];
      const mainMat = body.userData.mainMat as THREE.MeshStandardMaterial | undefined;
      if (mainMat) {
        const statusTint = e.freezeTimer > 0 ? '#4cf6ff' : e.burnTimer > 0 ? '#ff8b38' : e.poisonTimer > 0 ? '#34ffd2' : null;
        if (statusTint) {
          mainMat.emissive.set(statusTint);
          mainMat.emissiveIntensity = 1.1;
        } else {
          mainMat.emissive.copy(body.userData.baseEmissive as THREE.Color);
          mainMat.emissiveIntensity = body.userData.baseEmissiveIntensity as number;
        }
      }

      const fade = e.cloaked && e.revealedTimer <= 0 ? 0.22 : 1.0;
      if (grp.userData.fade !== fade) {
        grp.userData.fade = fade;
        body.traverse((obj) => {
          const m = (obj as THREE.Mesh).material as THREE.Material | undefined;
          if (m && m.userData.baseOpacity !== undefined) m.opacity = m.userData.baseOpacity * fade;
        });
      }

      const hpBg = grp.getObjectByName('hpBg');
      const hpFill = grp.getObjectByName('hpFill') as THREE.Mesh | undefined;
      if (hpBg && hpFill) {
        // Bars are children of the heading-rotated group: undo its yaw so they face the camera
        this.tmpQuat.copy(grp.quaternion).invert().multiply(this.camera.quaternion);
        hpBg.quaternion.copy(this.tmpQuat);
        hpFill.quaternion.copy(this.tmpQuat);
        const pct = Math.max(0.02, e.hp / e.maxHp);
        hpFill.scale.x = pct;
      }
    }

    for (const [id, grp] of this.enemyMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.enemyMeshes.delete(id);
        const killed = this.killedEnemyIds.has(id);
        const mainMat = grp.children[0]?.userData.mainMat as THREE.MeshStandardMaterial | undefined;
        if (killed && mainMat) {
          // Flash white-hot for the pop
          mainMat.emissive.set('#ffffff');
          mainMat.emissiveIntensity = 2.2;
        }
        for (const name of ['hpBg', 'hpFill', 'airTether', 'airShadow']) {
          const o = grp.getObjectByName(name);
          if (o) o.visible = false;
        }
        const life = killed ? 0.09 : 0.22;
        this.dyingEnemies.push({ grp, life, maxLife: life, mode: killed ? 'pop' : 'sink' });
      }
    }
    this.killedEnemyIds.clear();
  }

  /** Adds camera shake; trauma is capped at 1. */
  public addShake(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  /** Tints the whole screen with a radial flash that fades over ~0.4s. */
  public flashScreen(color: string, strength: number): void {
    this.screenFlash.style.background = `radial-gradient(ellipse at center, ${color} 0%, ${color}88 45%, transparent 100%)`;
    this.screenFlashLevel = Math.min(1, Math.max(this.screenFlashLevel, strength));
  }

  /** Temporarily boosts bloom so a power's light floods the scene. */
  public kickBloom(amount: number): void {
    this.bloomKick = Math.min(1.5, this.bloomKick + amount);
  }

  /** Adds a transient effect; it's parented to the world unless it already has a parent. */
  public addVfx(fx: ActiveVfx): void {
    if (!fx.obj.parent) this.worldRoot.add(fx.obj);
    if (fx.delay !== undefined && fx.delay > 0) fx.obj.visible = false;
    this.activeVfx.push(fx);
  }

  public get vfxCount(): number {
    return this.activeVfx.length;
  }

  /** Geometry owned elsewhere and reused across effects: never disposed with a single effect. */
  public registerSharedGeometry(geo: THREE.BufferGeometry): void {
    this.sharedGeos.add(geo);
  }

  /**
   * Explosion for a killed enemy: white-hot flash, shockwave, tumbling debris that bounces
   * and settles, and a glowing splat for ground units. Frozen/burning/poisoned enemies burst
   * into ice/embers/toxic shards. Bosses chain secondary blasts and shake the camera.
   */
  public spawnEnemyDeath(e: EnemyInstance): void {
    this.killedEnemyIds.add(e.id);
    const def = e.def;
    const s = def.scale;
    const boss = def.isBoss;
    const air = def.domain === 'air';
    const crowded = this.activeVfx.length > VFX_BUDGET;
    const y = e.y + s * 0.35;

    const palette =
      e.freezeTimer > 0
        ? ['#c8f8ff', '#4cf6ff', '#ffffff']
        : e.burnTimer > 0
          ? ['#ffd166', '#ff8b38', '#ff2a85']
          : e.poisonTimer > 0
            ? ['#34ffd2', '#9dff5c', def.color]
            : [def.color, def.emissive, '#ffffff'];
    const hot = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);
    const additive = (color: THREE.Color, opacity = 1) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

    const blast = (x: number, by: number, z: number, size: number, delay: number) => {
      const flash = new THREE.Mesh(this.sharedFlashGeo, additive(hot(palette[1], 2.6)));
      flash.position.set(x, by, z);
      this.worldRoot.add(flash);
      const fl = boss ? 0.34 : 0.17;
      this.activeVfx.push({ obj: flash, life: fl, maxLife: fl, delay, scaleFrom: size * 1.5, scaleTo: size * (boss ? 4 : 6), fadePow: 2 });

      const core = new THREE.Mesh(this.sharedFlashGeo, additive(hot('#ffffff', 3)));
      core.position.set(x, by, z);
      this.worldRoot.add(core);
      this.activeVfx.push({ obj: core, life: 0.12, maxLife: 0.12, delay, scaleFrom: size * 2.5, scaleTo: size * 3.5, fadePow: 2 });

      const shock = new THREE.Mesh(this.sharedShockGeo, additive(hot(palette[1], 2), 0.9));
      shock.material.side = THREE.DoubleSide;
      shock.rotation.x = -Math.PI / 2;
      shock.position.set(x, air ? by : 0.27, z);
      this.worldRoot.add(shock);
      const sl = boss ? 0.6 : 0.36;
      this.activeVfx.push({ obj: shock, life: sl, maxLife: sl, delay, scaleFrom: size * 0.6, scaleTo: size * (boss ? 2.6 : 3.2), fadePow: 1.5 });
    };

    blast(e.x, y, e.z, s, 0);
    if (boss) {
      for (let i = 1; i <= 4; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = s * (0.3 + Math.random() * 0.5);
        blast(e.x + Math.cos(a) * r, y + Math.random() * s * 0.6, e.z + Math.sin(a) * r, s * 0.6, i * 0.13);
      }
      blast(e.x, y, e.z, s * 1.1, 0.62);
    }

    // Debris: half solid hull chunks, half glowing shards
    const count = crowded ? 3 : boss ? 34 : Math.round(8 + s * 12);
    const hullMat = (c: string) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.4, transparent: true });
    for (let i = 0; i < count; i++) {
      const glowing = i % 2 === 1;
      const col = palette[i % palette.length];
      const chunk = new THREE.Mesh(this.sharedSparkGeo, glowing ? additive(hot(col, 2.2)) : hullMat(col));
      const size = (glowing ? 0.075 : 0.11) * (0.6 + Math.random() * 0.8) * (0.6 + s);
      chunk.scale.set(size, size * (0.6 + Math.random()), size);
      chunk.position.set(e.x + (Math.random() - 0.5) * s * 0.4, y, e.z + (Math.random() - 0.5) * s * 0.4);
      chunk.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.worldRoot.add(chunk);
      const a = Math.random() * Math.PI * 2;
      const speed = (1.4 + Math.random() * 2.6) * (0.7 + s * 0.6);
      const life = (boss ? 1.3 : 0.75) + Math.random() * 0.45;
      this.activeVfx.push({
        obj: chunk,
        life,
        maxLife: life,
        delay: boss ? Math.random() * 0.6 : 0,
        vx: Math.cos(a) * speed,
        vy: 2 + Math.random() * 3.2,
        vz: Math.sin(a) * speed,
        gravity: 11,
        floorY: 0.29,
        spin: (Math.random() - 0.5) * 22,
        fadePow: 0,
      });
    }

    // Glowing splat where a ground unit burst
    if (!air && !crowded) {
      const splat = new THREE.Mesh(this.sharedSplatGeo, additive(hot(palette[1], 1.2), 0.55));
      splat.rotation.x = -Math.PI / 2;
      splat.position.set(e.x, 0.265, e.z);
      this.worldRoot.add(splat);
      const life = boss ? 2.4 : 1.4;
      this.activeVfx.push({ obj: splat, life, maxLife: life, scaleFrom: s * 0.4, scaleTo: s * (boss ? 2.2 : 1.3), fadePow: 1, baseOpacity: 0.55 });
    }

    if (boss) this.addShake(0.85);
    else if (s >= 0.7) this.addShake(0.12);
  }

  /**
   * Renders attack VFX as glowing 3D cylinders & impact flash spheres so UnrealBloomPass lights them up.
   */
  public spawnAttackVisuals(visuals: TowerAttackVisual[]): void {
    const up = new THREE.Vector3(0, 1, 0);
    for (const v of visuals) {
      if (v.kind === 'aoe_ring') {
        const pt = v.points[v.points.length - 1];
        const ring = new THREE.Mesh(
          this.sharedRingGeo,
          new THREE.MeshBasicMaterial({
            color: v.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          })
        );
        const r = v.radius ?? 1.5;
        ring.scale.set(r, r, 1);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pt.x, 0.26, pt.z);
        this.worldRoot.add(ring);
        this.activeVfx.push({ obj: ring, life: 0.3, maxLife: 0.3 });
      }

      if (v.points.length >= 2) {
        const hdrColor = new THREE.Color(v.color).multiplyScalar(1.8);
        for (let i = 0; i < v.points.length - 1; i++) {
          const a = new THREE.Vector3(v.points[i].x, v.points[i].y, v.points[i].z);
          const b = new THREE.Vector3(v.points[i + 1].x, v.points[i + 1].y, v.points[i + 1].z);
          const dir = new THREE.Vector3().subVectors(b, a);
          const len = dir.length();
          if (len < 0.05) continue;

          const radius = v.kind === 'chain' ? 0.045 : 0.06;
          const beam = new THREE.Mesh(
            this.sharedBeamGeo,
            new THREE.MeshBasicMaterial({
              color: hdrColor,
              transparent: true,
              opacity: 0.95,
            })
          );
          beam.scale.set(radius, len, radius);
          beam.position.copy(a).addScaledVector(dir, 0.5);
          beam.quaternion.setFromUnitVectors(up, dir.normalize());
          this.worldRoot.add(beam);
          this.activeVfx.push({ obj: beam, life: 0.18, maxLife: 0.18 });
        }

        const end = v.points[v.points.length - 1];
        const flash = new THREE.Mesh(
          this.sharedFlashGeo,
          new THREE.MeshBasicMaterial({
            color: hdrColor,
            transparent: true,
            opacity: 0.9,
          })
        );
        flash.position.set(end.x, end.y, end.z);
        this.worldRoot.add(flash);
        this.activeVfx.push({ obj: flash, life: 0.2, maxLife: 0.2 });
      }
    }
  }

  public spawnErosionSparks(x: number, z: number, breach = false): void {
    const count = breach ? 14 : 3;
    const colors = ['#ff2a85', '#ffd166', '#4cf6ff'];
    for (let i = 0; i < count; i++) {
      const col = new THREE.Color(colors[i % colors.length]).multiplyScalar(1.9);
      const size = breach ? 0.14 : 0.095;
      const spark = new THREE.Mesh(
        this.sharedSparkGeo,
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.95,
        })
      );
      spark.scale.setScalar(size);
      spark.position.set(
        x + (Math.random() - 0.5) * 0.65,
        0.55 + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.65
      );
      this.worldRoot.add(spark);
      const life = breach ? 0.7 : 0.45;
      this.activeVfx.push({
        obj: spark,
        life,
        maxLife: life,
        vx: (Math.random() - 0.5) * (breach ? 2.4 : 0.9),
        vy: (breach ? 2.6 : 1.5) + Math.random() * 0.9,
        vz: (Math.random() - 0.5) * (breach ? 2.4 : 0.9),
      });
    }
  }

  public updateEffects(dt: number, time: number, zone: ResonanceZone): void {
    this.fluidMat.uniforms.uTime.value = time;

    // Bloom & atmosphere shift per Resonance Zone
    if (zone === 'dark') {
      this.bloomPass.strength = 0.5;
      this.sunPass.uniforms.uTopColor.value.set('#ff2a85');
    } else if (zone === 'light') {
      this.bloomPass.strength = 0.52;
      this.sunPass.uniforms.uTopColor.value.set('#ffe270');
    } else {
      this.bloomPass.strength = 0.42;
      this.sunPass.uniforms.uTopColor.value.copy(this.sunTop);
    }
    if (this.bloomKick > 0) {
      this.bloomKick = Math.max(0, this.bloomKick - dt * 1.6);
      this.bloomPass.strength += this.bloomKick;
    }
    if (this.screenFlashLevel > 0) {
      this.screenFlashLevel = Math.max(0, this.screenFlashLevel - dt * 2.4);
      this.screenFlash.style.opacity = this.screenFlashLevel.toFixed(3);
    }

    const crystal = this.coreBeacon.getObjectByName('coreCrystal');
    const ring = this.coreBeacon.getObjectByName('coreRing');
    if (crystal) {
      crystal.rotation.y = time * 1.4;
      crystal.position.y = 1.05 + Math.sin(time * 2.4) * 0.08;
    }
    if (ring) {
      ring.rotation.z = time * 1.1;
    }

    for (const sp of this.spawnPortals) {
      const sr = sp.getObjectByName('spawnRing');
      if (sr) sr.rotation.z = -time * 1.5;
    }

    for (const bar of this.wallDamageBars.values()) {
      bar.group.quaternion.copy(this.camera.quaternion);
    }

    this.cityscape.update(time, dt);
    this.sunPass.uniforms.uTime.value = time;
    this.filmPass.uniforms.uTime.value = time;
    this.filmPass.uniforms.uGlitch.value = Math.min(1, this.shakeTrauma * this.shakeTrauma * 1.4 + this.bloomKick * 0.25);

    // Rain streaks
    const posAttr = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
    const rp = posAttr.array as Float32Array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 6;
      let x = rp[o] - dt * RAIN_VX;
      let y = rp[o + 1] - dt * RAIN_VY;
      let z = rp[o + 2];
      if (y < 0.25) {
        y = 26;
        x = Math.random() * 44 - 10;
        z = Math.random() * 44 - 10;
      }
      rp[o] = x;
      rp[o + 1] = y;
      rp[o + 2] = z;
      rp[o + 3] = x + RAIN_VX * RAIN_STREAK;
      rp[o + 4] = y + RAIN_VY * RAIN_STREAK;
      rp[o + 5] = z;
    }
    posAttr.needsUpdate = true;

    // Splashes: rings that spread and fade at random spots on the board
    const sd = this.splashDummy;
    const sc = this.splashes.instanceColor!;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashLife[i] += dt;
      if (this.splashLife[i] > SPLASH_LIFE) {
        this.splashLife[i] = 0;
        sd.position.set(Math.random() * (GRID_SIZE - 1), 0.27, Math.random() * (GRID_SIZE - 1));
      } else {
        this.splashes.getMatrixAt(i, sd.matrix);
        sd.position.setFromMatrixPosition(sd.matrix);
      }
      const p = this.splashLife[i] / SPLASH_LIFE;
      sd.scale.setScalar(0.03 + p * 0.17);
      sd.updateMatrix();
      this.splashes.setMatrixAt(i, sd.matrix);
      const k = (1 - p) * 0.32;
      sc.setXYZ(i, 0.55 * k, 0.9 * k, 1.0 * k);
    }
    this.splashes.instanceMatrix.needsUpdate = true;
    sc.needsUpdate = true;

    // Killed enemies pop (swell + flash), core arrivals sink away
    const stillDying: DyingEnemyMesh[] = [];
    for (const d of this.dyingEnemies) {
      d.life -= dt;
      if (d.life <= 0) {
        this.worldRoot.remove(d.grp);
        this.disposeObject(d.grp);
        continue;
      }
      const p = 1 - d.life / d.maxLife;
      if (d.mode === 'pop') {
        d.grp.scale.setScalar(1 + 0.45 * p);
      } else {
        d.grp.scale.setScalar(Math.max(0.01, 1 - p));
        d.grp.position.y += dt * 1.5;
      }
      stillDying.push(d);
    }
    this.dyingEnemies = stillDying;

    // Camera shake
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.8);
      this.updateCameraTransform();
      const amp = this.shakeTrauma * this.shakeTrauma * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp;
      this.camera.position.z += (Math.random() - 0.5) * amp;
    }

    // Transient VFX
    const alive: ActiveVfx[] = [];
    for (const fx of this.activeVfx) {
      if (fx.delay !== undefined && fx.delay > 0) {
        fx.delay -= dt;
        fx.obj.visible = fx.delay <= 0;
        alive.push(fx);
        continue;
      }
      fx.life -= dt;
      if (fx.life <= 0) {
        this.worldRoot.remove(fx.obj);
        this.disposeObject(fx.obj);
      } else {
        const ratio = fx.life / fx.maxLife;
        if (fx.vx !== undefined && fx.vy !== undefined && fx.vz !== undefined) {
          if (fx.gravity) fx.vy -= fx.gravity * dt;
          fx.obj.position.x += fx.vx * dt;
          fx.obj.position.y += fx.vy * dt;
          fx.obj.position.z += fx.vz * dt;
          if (fx.floorY !== undefined && fx.obj.position.y < fx.floorY) {
            fx.obj.position.y = fx.floorY;
            fx.vy = Math.abs(fx.vy) > 1.2 ? -fx.vy * 0.38 : 0;
            fx.vx *= 0.55;
            fx.vz *= 0.55;
            if (fx.spin) fx.spin *= 0.5;
          }
          const spin = fx.spin ?? 8;
          fx.obj.rotation.y += dt * spin;
          if (fx.spin !== undefined) fx.obj.rotation.x += dt * spin * 0.7;
        }
        if (fx.scaleFrom !== undefined && fx.scaleTo !== undefined) {
          const p = 1 - ratio;
          const eased = 1 - (1 - p) * (1 - p) * (1 - p);
          fx.obj.scale.setScalar(fx.scaleFrom + (fx.scaleTo - fx.scaleFrom) * eased);
        }
        if (fx.obj instanceof THREE.Mesh) {
          const pow = fx.fadePow ?? 1;
          const fade = pow === 0 ? Math.min(1, ratio / 0.35) : Math.pow(ratio, pow);
          (fx.obj.material as THREE.Material).opacity = (fx.baseOpacity ?? 1) * fade;
        }
        fx.update?.(fx, 1 - ratio, dt);
        alive.push(fx);
      }
    }
    this.activeVfx = alive;
  }

  public setHoverTile(x: number | null, z: number | null, valid: boolean, range?: number): void {
    if (x === null || z === null) {
      this.hoverIndicator.visible = false;
      if (!range) this.rangeRing.visible = false;
      return;
    }
    this.hoverIndicator.visible = true;
    this.hoverIndicator.position.set(x, 0.35, z);
    (this.hoverIndicator.material as THREE.MeshBasicMaterial).color.set(
      valid ? '#4cf6ff' : '#ff2a85'
    );
    if (range && range > 0) {
      this.rangeRing.visible = true;
      this.rangeRing.position.set(x, 0.32, z);
      this.rangeRing.scale.set(range, range, 1);
    } else {
      this.rangeRing.visible = false;
    }
  }

  public showSelectedRange(x: number | null, z: number | null, range: number): void {
    if (x === null || z === null) {
      this.rangeRing.visible = false;
      return;
    }
    this.rangeRing.visible = true;
    this.rangeRing.position.set(x, 0.32, z);
    this.rangeRing.scale.set(range, range, 1);
  }

  public screenToGrid(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const gx = Math.round(hit.x);
    const gz = Math.round(hit.z);
    if (gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE) return null;
    return { x: gx, z: gz };
  }

  public updateCameraTransform(): void {
    const horiz = Math.cos(this.camPitch) * this.camDistance;
    const vert = Math.sin(this.camPitch) * this.camDistance;
    this.camera.position.set(
      this.camTarget.x + Math.cos(this.camYaw) * horiz,
      this.camTarget.y + vert,
      this.camTarget.z + Math.sin(this.camYaw) * horiz
    );
    this.camera.lookAt(this.camTarget);
  }

  public panByScreenDelta(dx: number, dy: number): void {
    const scale = this.camDistance * 0.0014;
    const forwardX = -Math.cos(this.camYaw);
    const forwardZ = -Math.sin(this.camYaw);
    const rightX = -Math.sin(this.camYaw);
    const rightZ = Math.cos(this.camYaw);

    this.camTarget.x += (rightX * -dx + forwardX * -dy) * scale;
    this.camTarget.z += (rightZ * -dx + forwardZ * -dy) * scale;
    this.camTarget.x = Math.max(0, Math.min(GRID_SIZE - 1, this.camTarget.x));
    this.camTarget.z = Math.max(0, Math.min(GRID_SIZE - 1, this.camTarget.z));
    this.updateCameraTransform();
  }

  public zoomBy(delta: number): void {
    this.camDistance = Math.max(14, Math.min(46, this.camDistance + delta));
    this.updateCameraTransform();
  }

  public rotateYaw(deltaRadians: number): void {
    this.camYaw += deltaRadians;
    this.updateCameraTransform();
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    this.filmPass.uniforms.uResolution.value.set(width, height);
    this.sunPass.uniforms.uAspect.value = width / Math.max(1, height);
  }

  public render(): void {
    // RenderPass draws into the composer's read buffer, so its depth texture holds this frame's depth
    this.sunPass.uniforms.tDepth.value = this.composer.readBuffer.depthTexture;
    this.composer.render();
  }

  public dispose(): void {
    this.screenFlash.remove();
    this.disposeObject(this.scene);
    for (const geo of this.sharedGeos) {
      geo.dispose();
    }
    this.gridTex?.dispose();
    this.pathTex?.dispose();
    this.crackedTex?.dispose();
    this.roughTex?.dispose();
    this.skyTex?.dispose();
    this.fluidMat.dispose();
    this.cityscape.dispose();
    this.envRT?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
