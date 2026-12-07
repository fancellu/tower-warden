import * as THREE from 'three';
import type { EnemyDef } from '../data/enemies';
import type { TowerDef } from '../data/towers';
import { createHardlightShieldMaterial } from './ShaderLibrary';

// ---------------------------------------------------------------------------
// Evolved (fused) towers
//
// Same contract as base towers ('turretHead' turns to face targets, 'holoScaffold' shows
// while building) plus an idle animation in group.userData.animate(t), and a gold rune
// ring around the plinth that marks every evolution.
// ---------------------------------------------------------------------------

function buildEvolvedTowerMesh(def: TowerDef): THREE.Group {
  const group = new THREE.Group();
  const anims: Array<(t: number) => void> = [];
  const metal = new THREE.MeshStandardMaterial({ color: '#2a1f4f', metalness: 0.75, roughness: 0.22 });
  const neon = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.2 });
  const accent = new THREE.MeshStandardMaterial({ color: def.accentColor, emissive: def.accentColor, emissiveIntensity: 1.4 });
  const gold = new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffb347', emissiveIntensity: 1.6, metalness: 0.6, roughness: 0.25 });
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const onPath = def.placeOnPath;

  // Base: wide plinth (or a low emitter slab for lane-placed towers) with the evolved rune ring
  if (onPath) {
    add(group, new THREE.BoxGeometry(0.9, 0.08, 0.9), metal, 0, 0.04, 0);
    add(group, new THREE.TorusGeometry(0.42, 0.025, 6, 32), neon, 0, 0.09, 0).rotation.x = Math.PI / 2;
  } else {
    add(group, new THREE.CylinderGeometry(0.42, 0.5, 0.28, 8), metal, 0, 0.14, 0);
    add(group, new THREE.TorusGeometry(0.42, 0.03, 6, 8), neon, 0, 0.28, 0).rotation.x = Math.PI / 2;
  }
  const rune = new THREE.Group();
  rune.position.y = onPath ? 0.14 : 0.2;
  group.add(rune);
  add(rune, new THREE.TorusGeometry(0.56, 0.012, 4, 48), gold).rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const glyph = add(rune, new THREE.OctahedronGeometry(0.035, 0), gold, Math.cos(a) * 0.56, 0, Math.sin(a) * 0.56);
    glyph.scale.y = 1.8;
  }
  anims.push((t) => {
    rune.rotation.y = t * 0.6;
    rune.position.y = (onPath ? 0.14 : 0.2) + Math.sin(t * 1.7) * 0.02;
  });

  const turret = new THREE.Group();
  turret.name = 'turretHead';
  turret.position.y = onPath ? 0.1 : 0.3;
  group.add(turret);

  switch (def.id) {
    case 'cryoarc': {
      add(turret, new THREE.ConeGeometry(0.2, 1.1, 6), neon, 0, 0.6, 0);
      const coil = add(turret, new THREE.TorusGeometry(0.26, 0.04, 8, 20), accent, 0, 0.45, 0);
      coil.rotation.x = Math.PI / 2;
      add(turret, new THREE.TorusGeometry(0.19, 0.03, 8, 20), accent, 0, 0.7, 0).rotation.x = Math.PI / 2;
      const orbMat = new THREE.MeshStandardMaterial({ color: def.accentColor, emissive: def.accentColor, emissiveIntensity: 2 });
      const orb = add(turret, new THREE.SphereGeometry(0.1, 12, 10), orbMat, 0, 1.2, 0);
      const shards = new THREE.Group();
      shards.position.y = 0.55;
      turret.add(shards);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        add(shards, new THREE.OctahedronGeometry(0.09, 0), neon, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38).scale.y = 1.8;
      }
      anims.push((t) => {
        shards.rotation.y = t * 1.6;
        shards.position.y = 0.55 + Math.sin(t * 2.2) * 0.06;
        orbMat.emissiveIntensity = 1.4 + (Math.sin(t * 31) > 0.6 ? 1.6 : 0);
        orb.scale.setScalar(1 + Math.sin(t * 9) * 0.08);
      });
      break;
    }
    case 'thermocline': {
      const ice = new THREE.MeshStandardMaterial({ color: '#9ef9ff', emissive: '#4cf6ff', emissiveIntensity: 2 });
      const fire = new THREE.MeshStandardMaterial({ color: '#ff9f43', emissive: '#ff7b29', emissiveIntensity: 2.2 });
      add(turret, new THREE.SphereGeometry(0.3, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, 0.12, 0);
      const barrels: THREE.Mesh[] = [];
      for (const [side, mat] of [[-1, ice], [1, fire]] as const) {
        const b = add(turret, new THREE.CylinderGeometry(0.09, 0.12, 0.62, 10), metal, side * 0.13, 0.42, 0.08);
        b.rotation.x = 0.75;
        add(b, new THREE.TorusGeometry(0.1, 0.03, 6, 14), mat, 0, 0.3, 0).rotation.x = Math.PI / 2;
        add(turret, new THREE.SphereGeometry(0.09, 10, 8), mat, side * 0.2, 0.24, -0.12);
        barrels.push(b);
      }
      anims.push((t) => {
        barrels[0].position.z = 0.08 - Math.max(0, Math.sin(t * 3.0)) * 0.05;
        barrels[1].position.z = 0.08 - Math.max(0, Math.sin(t * 3.0 + Math.PI)) * 0.05;
      });
      break;
    }
    case 'railgun': {
      add(turret, new THREE.BoxGeometry(0.34, 0.22, 0.34), metal, 0, 0.2, -0.1);
      for (const side of [-1, 1]) {
        add(turret, new THREE.BoxGeometry(0.06, 0.08, 1.05), metal, side * 0.1, 0.36, 0.3);
        add(turret, new THREE.BoxGeometry(0.02, 0.02, 1.0), neon, side * 0.1, 0.41, 0.3);
      }
      const rings: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.MeshStandardMaterial({ color: def.accentColor, emissive: def.accentColor, emissiveIntensity: 1 });
        add(turret, new THREE.TorusGeometry(0.15, 0.022, 6, 16), m, 0, 0.36, 0.05 + i * 0.22);
        rings.push(m);
      }
      const coreMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: def.color, emissiveIntensity: 2.5 });
      add(turret, new THREE.SphereGeometry(0.11, 12, 10), coreMat, 0, 0.3, -0.22);
      anims.push((t) => {
        const charge = (t * 0.42) % 1;
        rings.forEach((m, i) => (m.emissiveIntensity = charge * 4 > i ? 3.2 : 0.6));
        coreMat.emissiveIntensity = 1.5 + charge * 3;
      });
      break;
    }
    case 'foundry': {
      const crucible = add(turret, new THREE.CylinderGeometry(0.34, 0.22, 0.42, 12, 1, true), metal, 0, 0.26, 0);
      (crucible.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      const moltenMat = new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: '#ff6a1f', emissiveIntensity: 2.6 });
      const molten = add(turret, new THREE.CircleGeometry(0.31, 16), moltenMat, 0, 0.42, 0);
      molten.rotation.x = -Math.PI / 2;
      const spout = add(turret, new THREE.CylinderGeometry(0.04, 0.07, 0.3, 8), metal, 0, 0.42, 0.36);
      spout.rotation.x = 1.1;
      add(turret, new THREE.TorusGeometry(0.34, 0.03, 6, 20), accent, 0, 0.47, 0).rotation.x = Math.PI / 2;
      const embers: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) embers.push(add(turret, new THREE.SphereGeometry(0.035, 6, 5), neon, 0, 0.5, 0));
      anims.push((t) => {
        moltenMat.emissiveIntensity = 2.2 + Math.sin(t * 5) * 0.6;
        embers.forEach((e, i) => {
          const p = (t * 0.5 + i / 4) % 1;
          const a = i * 1.7;
          e.position.set(Math.cos(a) * 0.15, 0.45 + p * 0.6, Math.sin(a) * 0.15);
          e.scale.setScalar(1 - p);
        });
      });
      break;
    }
    case 'botnet': {
      const hub = add(turret, new THREE.IcosahedronGeometry(0.2, 0), neon, 0, 0.55, 0);
      add(turret, new THREE.CylinderGeometry(0.05, 0.1, 0.4, 6), metal, 0, 0.2, 0);
      const ring = new THREE.Group();
      ring.position.y = 0.55;
      turret.add(ring);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const nx = Math.cos(a) * 0.42;
        const nz = Math.sin(a) * 0.42;
        add(ring, new THREE.IcosahedronGeometry(0.08, 0), accent, nx, 0, nz);
        const link = add(ring, new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4), neon, nx / 2, 0, nz / 2);
        link.rotation.z = Math.PI / 2;
        link.rotation.y = -a;
      }
      anims.push((t) => {
        ring.rotation.y = t * 1.3;
        ring.rotation.x = Math.sin(t * 0.7) * 0.3;
        hub.rotation.y = -t * 0.8;
        hub.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
      });
      break;
    }
    case 'mobius': {
      // A twisted infinity loop standing over the lane
      class MobiusCurve extends THREE.Curve<THREE.Vector3> {
        constructor() {
          super();
        }
        getPoint(u: number, target = new THREE.Vector3()): THREE.Vector3 {
          const a = u * Math.PI * 2;
          const d = 1 + Math.sin(a) * Math.sin(a);
          return target.set((0.42 * Math.cos(a)) / d, 0.5 + (0.42 * Math.sin(a) * Math.cos(a)) / d, 0.12 * Math.sin(a * 2));
        }
      }
      const loop = new THREE.Group();
      turret.add(loop);
      add(loop, new THREE.TubeGeometry(new MobiusCurve(), 96, 0.04, 8, true), neon);
      add(loop, new THREE.TubeGeometry(new MobiusCurve(), 96, 0.012, 4, true), accent).scale.setScalar(1.12);
      const portalMat = new THREE.MeshBasicMaterial({ color: def.accentColor, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
      for (const side of [-1, 1]) {
        add(loop, new THREE.CircleGeometry(0.16, 20), portalMat, side * 0.24, 0.5, 0);
      }
      anims.push((t) => {
        loop.rotation.y = t * 0.9;
        portalMat.opacity = 0.25 + Math.sin(t * 4) * 0.12;
      });
      break;
    }
    case 'chrono': {
      const glass = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 1.2, transparent: true, opacity: 0.7 });
      const top = add(turret, new THREE.ConeGeometry(0.2, 0.32, 12), glass, 0, 0.7, 0);
      top.rotation.x = Math.PI;
      add(turret, new THREE.ConeGeometry(0.2, 0.32, 12), glass, 0, 0.38, 0);
      const sand = add(turret, new THREE.SphereGeometry(0.05, 8, 6), gold, 0, 0.54, 0);
      const g1 = add(turret, new THREE.TorusGeometry(0.36, 0.018, 6, 32), accent, 0, 0.54, 0);
      const g2 = add(turret, new THREE.TorusGeometry(0.31, 0.018, 6, 32), neon, 0, 0.54, 0);
      // The time field's true radius, drawn on the ground (outside the turret so it doesn't aim)
      const field = new THREE.Group();
      field.position.y = 0.06;
      group.add(field);
      const r = def.tiers[2].range;
      const fieldMat = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      add(field, new THREE.RingGeometry(r - 0.04, r, 96), fieldMat).rotation.x = -Math.PI / 2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const tick = add(field, new THREE.PlaneGeometry(0.05, i % 3 === 0 ? 0.34 : 0.18), fieldMat, Math.cos(a) * (r - 0.2), 0, Math.sin(a) * (r - 0.2));
        tick.rotation.x = -Math.PI / 2;
        tick.rotation.z = -a + Math.PI / 2;
      }
      anims.push((t) => {
        g1.rotation.x = t * 1.1;
        g1.rotation.y = t * 0.5;
        g2.rotation.z = t * 0.9;
        g2.rotation.y = -t * 0.7;
        sand.position.y = 0.66 - ((t * 0.35) % 1) * 0.24;
        field.rotation.y = -t * 0.15;
        fieldMat.opacity = 0.35 + Math.sin(t * 2) * 0.12;
      });
      break;
    }
    case 'helios': {
      add(turret, new THREE.CylinderGeometry(0.06, 0.12, 0.6, 8), metal, 0, 0.3, 0);
      const dish = add(turret, new THREE.SphereGeometry(0.34, 18, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), gold, 0, 0.88, 0);
      (dish.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      const sunMat = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: def.color, emissiveIntensity: 3 });
      const sun = add(turret, new THREE.SphereGeometry(0.11, 14, 10), sunMat, 0, 1.05, 0);
      const rays = new THREE.Group();
      rays.position.y = 1.05;
      turret.add(rays);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const ray = add(rays, new THREE.ConeGeometry(0.025, 0.14, 4), accent, Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19);
        ray.rotation.z = -Math.PI / 2;
        ray.rotation.y = -a;
      }
      add(turret, new THREE.TorusGeometry(0.3, 0.02, 6, 24), neon, 0, 0.6, 0).rotation.x = Math.PI / 2;
      anims.push((t) => {
        rays.rotation.y = t * 0.8;
        sun.scale.setScalar(1 + Math.sin(t * 3) * 0.1);
        sunMat.emissiveIntensity = 2.6 + Math.sin(t * 3) * 0.6;
      });
      break;
    }
  }

  const scaffold = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 1.4, 0.96),
    new THREE.MeshBasicMaterial({ color: def.color, wireframe: true, transparent: true, opacity: 0 })
  );
  scaffold.name = 'holoScaffold';
  scaffold.position.y = 0.7;
  group.add(scaffold);

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== scaffold && (obj.material === metal || obj.material === gold)) {
      obj.castShadow = true;
    }
  });
  group.userData.animate = (t: number) => anims.forEach((a) => a(t));
  return group;
}

export function buildTowerMesh(def: TowerDef, tier: 0 | 1 | 2): THREE.Group {
  if (def.evolvedFrom) return buildEvolvedTowerMesh(def);
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#32265c',
    metalness: 0.65,
    roughness: 0.25,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: def.color,
    emissive: def.color,
    emissiveIntensity: 1.9 + tier * 0.45,
    metalness: 0.25,
    roughness: 0.18,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    emissive: def.accentColor,
    emissiveIntensity: 1.75,
  });

  // Pedestal base
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.44, 0.26, 6),
    baseMat
  );
  plinth.position.y = 0.13;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Neon trim ring
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 6, 6), neonMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.26;
  group.add(trim);

  // Turret rotating head
  const turret = new THREE.Group();
  turret.name = 'turretHead';
  turret.position.y = 0.32;

  const scaleBoost = 1 + tier * 0.14;

  if (def.id === 'cryo') {
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(0.22 * scaleBoost, 0.75 * scaleBoost, 6),
      neonMat
    );
    spire.position.y = 0.4;
    turret.add(spire);
    for (let i = 0; i <= tier; i++) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
      crystal.position.set(Math.cos(i * 2.1) * 0.24, 0.3 + i * 0.14, Math.sin(i * 2.1) * 0.24);
      turret.add(crystal);
    }
  } else if (def.id === 'resin') {
    const vat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.44, 10), baseMat);
    vat.position.y = 0.22;
    turret.add(vat);
    const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10), neonMat);
    fluid.position.y = 0.46;
    turret.add(fluid);
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.34 * scaleBoost), accentMat);
    nozzle.position.set(0, 0.42, 0.18);
    turret.add(nozzle);
  } else if (def.id === 'napalm') {
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.26 * scaleBoost, 0), neonMat);
    prism.position.y = 0.42;
    turret.add(prism);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.42, 8), baseMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.42, 0.2);
    turret.add(barrel);
  } else if (def.id === 'tesla') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.68 * scaleBoost, 8), baseMat);
    mast.position.y = 0.34;
    turret.add(mast);
    for (let i = 0; i <= tier; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22 - i * 0.03, 0.035, 8, 16), neonMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 0.42 + i * 0.14;
      turret.add(coil);
    }
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), accentMat);
    orb.position.y = 0.72 + tier * 0.1;
    turret.add(orb);
  } else if (def.id === 'malware') {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), baseMat);
    housing.position.y = 0.22;
    turret.add(housing);
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.48 * scaleBoost, 6), neonMat);
    needle.rotation.x = Math.PI / 2;
    needle.position.set(0, 0.32, 0.28);
    turret.add(needle);
  } else if (def.id === 'hardlight') {
    const shieldMat = createHardlightShieldMaterial(def.color);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.88, 0.16), shieldMat);
    shield.name = 'hardlightShield';
    shield.position.y = 0.48;
    turret.add(shield);
    const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 0.24), neonMat);
    emitter.position.y = 0.06;
    turret.add(emitter);
  } else if (def.id === 'warp') {
    const gate = new THREE.Mesh(new THREE.TorusGeometry(0.34 * scaleBoost, 0.055, 8, 24), neonMat);
    gate.position.y = 0.48;
    turret.add(gate);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.26 * scaleBoost, 20), accentMat);
    core.position.y = 0.48;
    (core.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    (core.material as THREE.MeshStandardMaterial).transparent = true;
    (core.material as THREE.MeshStandardMaterial).opacity = 0.45;
    turret.add(core);
  } else {
    // aegis
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.12, 0.22, 8), baseMat);
    dish.position.y = 0.35;
    turret.add(dish);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28 * scaleBoost, 0.03, 8, 24), neonMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.62;
    turret.add(halo);
    const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), accentMat);
    eye.position.y = 0.65;
    turret.add(eye);
  }

  // Tier pips on base
  for (let i = 0; i <= tier; i++) {
    const pip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), accentMat);
    pip.position.set(-0.14 + i * 0.14, 0.08, 0.42);
    group.add(pip);
  }

  group.add(turret);

  // Holographic wireframe build scaffold (shown during buildAnimTimer > 0)
  const scaffold = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 1.15, 0.86),
    new THREE.MeshBasicMaterial({
      color: def.color,
      wireframe: true,
      transparent: true,
      opacity: 0,
    })
  );
  scaffold.name = 'holoScaffold';
  scaffold.position.y = 0.58;
  group.add(scaffold);

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return group;
}

// ---------------------------------------------------------------------------
// Enemies
//
// Group layout (SceneManager relies on it):
//   children[0]  'enemyBody'  every visual part; fades as a whole when cloaked.
//                             userData.mainMat is the hull material that status
//                             effects (freeze/burn/poison) tint.
//   'bossCrown'  (bosses)     stays visible while cloaked so the boss can be tracked.
//   'airShadow' / 'airTether' (air units) repositioned each frame to the ground.
//   'hpBg' / 'hpFill'         billboarded HP bar.
// Idle animation lives in group.userData.animate, driven by animateEnemyMesh().
// The group origin sits ~0.1 above the tile surface for ground units (local y ≈ -0.08
// is the floor), and at flight altitude for air units.
// ---------------------------------------------------------------------------

type EnemyAnim = (t: number) => void;

interface EnemyKit {
  body: THREE.Group;
  s: number;
  /** Hull material: status effects tint its emissive. */
  mat: THREE.MeshStandardMaterial;
  /** Bright neon accents (bloom). */
  glow: THREE.MeshStandardMaterial;
  /** Dark gunmetal trim for contrast. */
  dark: THREE.MeshStandardMaterial;
  /** Near-white eyes / lenses. */
  eye: THREE.MeshBasicMaterial;
  anims: EnemyAnim[];
}

const FLOOR = -0.08;

function part(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function pivot(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function eyes(k: EnemyKit, parent: THREE.Object3D, r: number, spread: number, y: number, z: number): void {
  part(parent, new THREE.SphereGeometry(r, 8, 6), k.eye, spread, y, z);
  part(parent, new THREE.SphereGeometry(r, 8, 6), k.eye, -spread, y, z);
}

/** Data-Droplet: hopping liquid teardrop with a glowing data core and orbiting bit-ring. */
function buildDroplet(k: EnemyKit): number {
  const { body, s, mat, glow, anims } = k;
  const R = s * 0.5;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * R), Math.sin(a) * R));
  }
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    pts.push(new THREE.Vector2(R * Math.pow(1 - u, 1.6) + 0.0001, u * R * 1.8));
  }
  mat.opacity = 0.82;

  const hopper = pivot(body);
  const drop = part(hopper, new THREE.LatheGeometry(pts, 16), mat, 0, FLOOR + R, 0);
  drop.rotation.x = -0.45; // tip trails behind
  part(hopper, new THREE.SphereGeometry(R * 0.4, 10, 8), glow, 0, FLOOR + R, 0);
  eyes(k, hopper, R * 0.13, R * 0.34, FLOOR + R * 1.15, R * 0.82);

  const ringPivot = pivot(hopper, 0, FLOOR + R, 0);
  const ring = part(ringPivot, new THREE.TorusGeometry(R * 1.35, R * 0.05, 4, 24), glow);
  ring.rotation.x = Math.PI / 2 + 0.35;

  anims.push((t) => {
    const h = Math.abs(Math.sin(t * 8));
    hopper.position.y = h * s * 0.28;
    const squash = 1 - h;
    hopper.scale.set(1 + 0.12 * squash, 1 - 0.16 * squash, 1 + 0.12 * squash);
    ringPivot.rotation.y = t * 3.2;
  });
  return FLOOR + R * 2.9 + s * 0.28;
}

/** Viscous Sludge: wide oozing mound with boiling bubbles, beady eyes and a toxic puddle. */
function buildSludge(k: EnemyKit): number {
  const { body, s, mat, glow, anims } = k;
  const R = s * 0.6;

  const puddle = part(
    body,
    new THREE.CircleGeometry(R * 1.55, 24),
    new THREE.MeshBasicMaterial({ color: mat.emissive, transparent: true, opacity: 0.4, depthWrite: false })
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.y = FLOOR - 0.005;

  const ooze = pivot(body);
  const mound = part(ooze, new THREE.SphereGeometry(R, 20, 14), mat, 0, FLOOR + R * 0.05, 0);
  mound.scale.set(1.15, 0.66, 1.3);

  const bubbles: Array<[number, number, number, number, THREE.Material]> = [
    [0.3, 0.56, 0.05, 0.3, mat],
    [-0.36, 0.5, -0.25, 0.24, mat],
    [0.05, 0.62, -0.45, 0.2, glow],
    [-0.12, 0.7, 0.28, 0.16, mat],
    [0.45, 0.4, -0.5, 0.13, glow],
  ];
  bubbles.forEach(([bx, by, bz, br, bm], i) => {
    const b = part(ooze, new THREE.SphereGeometry(R * br, 10, 8), bm, R * bx, FLOOR + R * by, R * bz);
    anims.push((t) => b.scale.setScalar(0.7 + 0.4 * Math.abs(Math.sin(t * 2.2 + i * 1.9))));
  });
  eyes(k, ooze, R * 0.1, R * 0.28, FLOOR + R * 0.45, R * 1.12);

  anims.push((t) => {
    const w = Math.sin(t * 3.4);
    ooze.scale.set(1 + 0.07 * w, 1 - 0.09 * w, 1 + 0.05 * w);
    puddle.scale.setScalar(1 + 0.05 * Math.sin(t * 1.7));
  });
  return FLOOR + R * 1.0;
}

/** Surge Skimmer: low arrowhead hover-sled with fins, canopy and a flickering thrust trail. */
function buildSkimmer(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  // Pale yellow hull would bloom to white under the sun; deepen it so the shape and neon trim read
  mat.color.multiplyScalar(0.5);
  mat.emissiveIntensity = 0.15;
  const hover = pivot(body, 0, FLOOR + s * 0.3, 0);

  const hull = part(hover, new THREE.ConeGeometry(s * 0.68, s * 1.75, 3), mat);
  hull.rotation.x = Math.PI / 2; // tip forward, keel down
  hull.scale.set(1, 1, 0.42);
  part(hover, new THREE.SphereGeometry(s * 0.15, 12, 8), glow, 0, s * 0.11, s * 0.05).scale.set(0.8, 0.6, 1.5);

  for (const side of [1, -1]) {
    const fin = part(hover, new THREE.BoxGeometry(s * 0.05, s * 0.34, s * 0.42), dark, side * s * 0.3, s * 0.14, -s * 0.38);
    fin.rotation.z = -side * 0.55;
    part(fin, new THREE.BoxGeometry(s * 0.055, s * 0.05, s * 0.42), glow, 0, s * 0.17, 0);
  }

  part(hover, new THREE.SphereGeometry(s * 0.13, 10, 8), glow, 0, 0, -s * 0.72);
  const trailMat = new THREE.MeshBasicMaterial({ color: mat.emissive, transparent: true, opacity: 0.55, depthWrite: false });
  const trailPivot = pivot(hover, 0, 0, -s * 0.72);
  const trail = part(trailPivot, new THREE.ConeGeometry(s * 0.13, s * 0.9, 8, 1, true), trailMat, 0, 0, -s * 0.45);
  trail.rotation.x = -Math.PI / 2;

  const pad = part(body, new THREE.TorusGeometry(s * 0.42, s * 0.03, 4, 24), glow, 0, FLOOR + 0.02, 0);
  pad.rotation.x = Math.PI / 2;

  anims.push((t) => {
    hover.position.y = FLOOR + s * 0.3 + Math.sin(t * 7) * s * 0.05;
    hover.rotation.z = Math.sin(t * 2.6) * 0.16;
    trailPivot.scale.set(1, 1, 0.7 + 0.5 * Math.abs(Math.sin(t * 23)));
    pad.scale.setScalar(0.9 + 0.12 * Math.sin(t * 7));
  });
  return FLOOR + s * 0.75;
}

/** Armored Monolith: tapered obelisk with shoulder plates, a slit eye and a floating keystone. */
function buildMonolith(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  const H = s * 1.2;
  const rb = s * 0.42;
  const rt = s * 0.27;

  const obelisk = part(body, new THREE.CylinderGeometry(rt, rb, H, 4), mat, 0, FLOOR + H / 2, 0);
  obelisk.rotation.y = Math.PI / 4;
  const plinth = part(body, new THREE.CylinderGeometry(rb * 1.12, rb * 1.2, s * 0.12, 4), dark, 0, FLOOR + s * 0.06, 0);
  plinth.rotation.y = Math.PI / 4;

  // Slit eye on the front face (faces are tilted inward by the taper)
  const f = 0.68;
  const faceDist = (rb + (rt - rb) * f) * Math.SQRT1_2;
  const tilt = Math.atan(((rb - rt) * Math.SQRT1_2) / H);
  const slit = part(body, new THREE.BoxGeometry(s * 0.32, s * 0.07, s * 0.04), k.eye, 0, FLOOR + H * f, faceDist + s * 0.01);
  slit.rotation.x = -tilt;

  // Glowing seams down the corners
  const seamGeo = new THREE.BoxGeometry(s * 0.035, Math.hypot(H, rb - rt) * 0.9, s * 0.035);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * (Math.PI / 2);
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const r = (rb + rt) / 2;
    const seam = part(body, seamGeo, glow, dx * r, FLOOR + H / 2, dz * r);
    seam.quaternion.setFromUnitVectors(up, new THREE.Vector3(-dx * (rb - rt), H, -dz * (rb - rt)).normalize());
  }

  for (const side of [1, -1]) {
    const plate = part(body, new THREE.BoxGeometry(s * 0.14, s * 0.5, s * 0.55), dark, side * s * 0.33, FLOOR + H * 0.62, 0);
    plate.rotation.z = side * 0.14;
    part(plate, new THREE.BoxGeometry(s * 0.15, s * 0.05, s * 0.56), glow, 0, s * 0.18, 0);
  }

  const keystone = part(body, new THREE.OctahedronGeometry(s * 0.14, 0), glow, 0, FLOOR + H + s * 0.2, 0);
  keystone.scale.set(0.8, 1.4, 0.8);
  const rune = part(body, new THREE.TorusGeometry(s * 0.6, s * 0.018, 4, 6), glow, 0, FLOOR + s * 0.24, 0);
  rune.rotation.x = Math.PI / 2;

  anims.push((t) => {
    keystone.position.y = FLOOR + H + s * 0.2 + Math.sin(t * 2) * s * 0.06;
    keystone.rotation.y = t * 1.6;
    rune.rotation.z = t * 0.8;
  });
  return FLOOR + H + s * 0.4;
}

/** Binary Splitter: a cell mid-division, two halves joined by a pulsing seam, tagged 1 and 0. */
function buildSplitter(k: EnemyKit): number {
  const { body, s, mat, glow, anims } = k;
  const R = s * 0.36;
  const d = s * 0.2;
  const cy = FLOOR + R;

  const halves: THREE.Group[] = [];
  for (const side of [1, -1]) {
    const h = pivot(body, side * d, cy, 0);
    part(h, new THREE.SphereGeometry(R, 16, 12), mat);
    part(h, new THREE.SphereGeometry(R * 0.14, 8, 6), k.eye, side * R * 0.25, R * 0.25, R * 0.86);
    if (side === 1) {
      part(h, new THREE.BoxGeometry(s * 0.06, s * 0.24, s * 0.06), glow, 0, R + s * 0.16, 0); // "1"
    } else {
      part(h, new THREE.TorusGeometry(s * 0.085, s * 0.026, 6, 16), glow, 0, R + s * 0.16, 0); // "0"
    }
    halves.push(h);
  }
  const seamR = Math.sqrt(R * R - d * d);
  const seam = part(body, new THREE.TorusGeometry(seamR, s * 0.035, 6, 28), glow, 0, cy, 0);
  seam.rotation.y = Math.PI / 2;

  anims.push((t) => {
    const p = 0.5 + 0.5 * Math.sin(t * 3);
    halves[0].position.x = d + p * s * 0.05;
    halves[1].position.x = -d - p * s * 0.05;
    halves[0].rotation.z = -p * 0.12;
    halves[1].rotation.z = p * 0.12;
    seam.scale.setScalar(0.9 + 0.2 * p);
  });
  return FLOOR + R * 2 + s * 0.3;
}

/** Neon Drone: quad-rotor with an armored core and spinning rotor blades. */
function buildDrone(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  const core = part(body, new THREE.OctahedronGeometry(s * 0.3, 0), mat);
  core.scale.set(1, 0.62, 1.15);
  part(body, new THREE.SphereGeometry(s * 0.09, 10, 8), k.eye, 0, -s * 0.02, s * 0.3);

  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const arm = part(body, new THREE.BoxGeometry(s * 1.4, s * 0.05, s * 0.08), dark);
    arm.rotation.y = a;
  }
  const blades: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * (Math.PI / 2);
    const x = Math.cos(a) * s * 0.5;
    const z = Math.sin(a) * s * 0.5;
    const ring = part(body, new THREE.TorusGeometry(s * 0.21, s * 0.022, 4, 20), glow, x, s * 0.04, z);
    ring.rotation.x = Math.PI / 2;
    part(body, new THREE.CylinderGeometry(s * 0.04, s * 0.04, s * 0.08, 6), dark, x, s * 0.02, z);
    blades.push(part(body, new THREE.BoxGeometry(s * 0.38, s * 0.012, s * 0.05), mat, x, s * 0.06, z));
  }
  body.rotation.x = 0.14; // nose down into its flight path

  anims.push((t) => {
    blades.forEach((b, i) => (b.rotation.y = t * (i % 2 ? -26 : 26)));
    body.rotation.z = Math.sin(t * 2.1) * 0.08;
  });
  return s * 0.45;
}

/** Holo-Manta: flapping ray with neon-edged holographic wings, horns and a whip tail. */
function buildManta(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  mat.side = THREE.DoubleSide;
  const torso = part(body, new THREE.SphereGeometry(s * 0.5, 16, 10), mat);
  torso.scale.set(0.5, 0.24, 1.0);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, s * 0.38);
  wingShape.quadraticCurveTo(s * 0.55, s * 0.22, s * 1.0, -s * 0.08);
  wingShape.quadraticCurveTo(s * 0.55, -s * 0.12, 0, -s * 0.42);
  wingShape.lineTo(0, s * 0.38);
  const wingGeo = new THREE.ShapeGeometry(wingShape, 8);
  const edgeMat = new THREE.LineBasicMaterial({ color: glow.emissive });
  const edgeGeo = new THREE.EdgesGeometry(wingGeo);

  const wings: THREE.Group[] = [];
  for (const side of [1, -1]) {
    const p = pivot(body, side * s * 0.14, 0, 0);
    const w = part(p, wingGeo, mat);
    w.rotation.x = Math.PI / 2;
    w.scale.x = side;
    w.add(new THREE.LineSegments(edgeGeo, edgeMat));
    wings.push(p);

    const horn = part(body, new THREE.ConeGeometry(s * 0.05, s * 0.26, 5), dark, side * s * 0.13, 0, s * 0.52);
    horn.rotation.x = Math.PI / 2;
    horn.rotation.z = side * 0.25;
  }
  eyes(k, body, s * 0.05, s * 0.15, s * 0.07, s * 0.4);

  const tailPivot = pivot(body, 0, 0, -s * 0.45);
  const tail = part(tailPivot, new THREE.ConeGeometry(s * 0.05, s * 0.95, 5), dark, 0, 0, -s * 0.47);
  tail.rotation.x = -Math.PI / 2;
  part(tailPivot, new THREE.SphereGeometry(s * 0.06, 8, 6), glow, 0, 0, -s * 0.95);

  anims.push((t) => {
    const f = Math.sin(t * 3);
    wings[0].rotation.z = f * 0.4;
    wings[1].rotation.z = -f * 0.4;
    torso.position.y = -f * s * 0.03;
    tailPivot.rotation.y = Math.sin(t * 2.2) * 0.35;
  });
  return s * 0.4;
}

/** Shielded Zephyr: armored gunship with engine pods inside a slowly turning hex shield bubble. */
function buildZephyr(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  const hull = part(body, new THREE.CapsuleGeometry(s * 0.2, s * 0.55, 4, 10), mat);
  hull.rotation.x = Math.PI / 2;
  part(body, new THREE.SphereGeometry(s * 0.11, 10, 8), glow, 0, s * 0.13, s * 0.22).scale.set(0.9, 0.6, 1.4);
  part(body, new THREE.BoxGeometry(s * 0.95, s * 0.05, s * 0.26), dark, 0, 0, -s * 0.05);
  part(body, new THREE.BoxGeometry(s * 0.06, s * 0.26, s * 0.24), dark, 0, s * 0.2, -s * 0.3);

  for (const side of [1, -1]) {
    const pod = part(body, new THREE.CylinderGeometry(s * 0.1, s * 0.13, s * 0.46, 10), dark, side * s * 0.47, 0, -s * 0.05);
    pod.rotation.x = Math.PI / 2;
    const exhaust = part(body, new THREE.CircleGeometry(s * 0.1, 12), glow, side * s * 0.47, 0, -s * 0.29);
    exhaust.rotation.y = Math.PI;
    part(body, new THREE.TorusGeometry(s * 0.12, s * 0.02, 4, 16), glow, side * s * 0.47, 0, s * 0.18);
  }

  const shieldGeo = new THREE.IcosahedronGeometry(s * 0.72, 1);
  const shield = pivot(body);
  part(
    shield,
    shieldGeo,
    new THREE.MeshStandardMaterial({
      color: mat.color,
      emissive: glow.emissive,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    })
  );
  part(
    shield,
    shieldGeo,
    new THREE.MeshBasicMaterial({ color: glow.emissive, wireframe: true, transparent: true, opacity: 0.5 })
  );

  anims.push((t) => {
    shield.rotation.y = t * 0.5;
    shield.rotation.x = t * 0.23;
    shield.scale.setScalar(1 + 0.03 * Math.sin(t * 3.5));
    body.rotation.z = Math.sin(t * 1.3) * 0.06;
  });
  return s * 0.75;
}

/** ShadeBorn: hooded wraith with clawed arms and a ring of orbiting shadow shards. */
function buildShadeborn(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  mat.side = THREE.DoubleSide;
  mat.emissive.set('#3c0a5e');
  mat.emissiveIntensity = 0.5;
  mat.metalness = 0.2;
  mat.roughness = 0.7;
  const float = pivot(body);

  const robe = part(float, new THREE.ConeGeometry(s * 0.44, s * 1.05, 7, 1, true), mat, 0, FLOOR + s * 0.58, 0);
  robe.rotation.y = 0.2;
  const hood = part(float, new THREE.SphereGeometry(s * 0.23, 14, 10), mat, 0, FLOOR + s * 1.08, -s * 0.02);
  hood.scale.set(1, 1.1, 1.1);
  const face = part(float, new THREE.SphereGeometry(s * 0.17, 12, 8), new THREE.MeshBasicMaterial({ color: '#05010c' }), 0, FLOOR + s * 1.06, s * 0.13);
  face.scale.set(1, 1.05, 0.55);
  part(float, new THREE.SphereGeometry(s * 0.035, 8, 6), glow, s * 0.065, FLOOR + s * 1.08, s * 0.22);
  part(float, new THREE.SphereGeometry(s * 0.035, 8, 6), glow, -s * 0.065, FLOOR + s * 1.08, s * 0.22);

  for (const side of [1, -1]) {
    const arm = pivot(float, side * s * 0.26, FLOOR + s * 0.86, s * 0.06);
    const limb = part(arm, new THREE.ConeGeometry(s * 0.07, s * 0.55, 5), mat, 0, -s * 0.2, s * 0.08);
    limb.rotation.x = Math.PI - 0.5;
    for (let c = -1; c <= 1; c++) {
      const claw = part(arm, new THREE.ConeGeometry(s * 0.018, s * 0.2, 4), glow, c * s * 0.04, -s * 0.44, s * 0.24);
      claw.rotation.x = Math.PI - 0.9;
    }
    arm.rotation.z = side * 0.35;
  }

  const orbit = pivot(float, 0, FLOOR + s * 0.55, 0);
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sh = part(orbit, new THREE.OctahedronGeometry(s * 0.08, 0), i % 2 ? glow : dark, Math.cos(a) * s * 0.7, 0, Math.sin(a) * s * 0.7);
    sh.scale.set(0.45, 1.8, 0.45);
    shards.push(sh);
  }

  anims.push((t) => {
    float.position.y = Math.sin(t * 1.8) * s * 0.07;
    orbit.rotation.y = t * 1.3;
    shards.forEach((sh, i) => (sh.position.y = Math.sin(t * 2.4 + i) * s * 0.12));
  });
  return FLOOR + s * 1.35;
}

/** EMP Sovereign: tripod-mounted reactor core inside gyroscopic coils, crowned by tesla antennae. */
function buildEmpSovereign(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  const coreY = FLOOR + s * 0.7;

  for (let i = 0; i < 3; i++) {
    const legPivot = pivot(body, 0, coreY, 0);
    legPivot.rotation.y = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const leg = part(legPivot, new THREE.CylinderGeometry(s * 0.04, s * 0.07, s * 0.85, 6), dark, s * 0.28, -s * 0.38, 0);
    leg.rotation.z = 0.55;
    part(legPivot, new THREE.SphereGeometry(s * 0.07, 8, 6), glow, s * 0.5, -s * 0.74, 0);
  }

  const core = part(body, new THREE.SphereGeometry(s * 0.3, 20, 16), mat, 0, coreY, 0);
  part(core, new THREE.TorusGeometry(s * 0.12, s * 0.03, 6, 16), dark, 0, 0, s * 0.27);
  part(core, new THREE.SphereGeometry(s * 0.09, 10, 8), k.eye, 0, 0, s * 0.27);

  const tilts: Array<[number, number]> = [
    [Math.PI / 2, 0],
    [Math.PI / 2 + 1.0, 0.6],
    [Math.PI / 2 - 1.0, -0.6],
  ];
  const gyros: THREE.Group[] = [];
  tilts.forEach(([rx, rz]) => {
    const g = pivot(body, 0, coreY, 0);
    const ring = part(g, new THREE.TorusGeometry(s * 0.5, s * 0.018, 6, 40), glow);
    ring.rotation.set(rx, 0, rz);
    part(ring, new THREE.SphereGeometry(s * 0.045, 8, 6), k.eye, s * 0.5, 0, 0);
    gyros.push(g);
  });

  const tips: THREE.Mesh[] = [];
  for (const side of [1, -1]) {
    const ant = part(body, new THREE.CylinderGeometry(s * 0.018, s * 0.035, s * 0.5, 6), dark, side * s * 0.14, coreY + s * 0.45, 0);
    ant.rotation.z = -side * 0.28;
    tips.push(part(body, new THREE.SphereGeometry(s * 0.06, 10, 8), glow, side * s * 0.21, coreY + s * 0.69, 0));
  }

  anims.push((t) => {
    gyros.forEach((g, i) => (g.rotation.y = t * (1.4 + i * 0.6) * (i % 2 ? -1 : 1)));
    const p = 0.75 + 0.45 * Math.abs(Math.sin(t * 6));
    tips.forEach((tip) => tip.scale.setScalar(p));
    core.position.y = coreY + Math.sin(t * 2) * s * 0.03;
  });
  return coreY + s * 0.78;
}

/** Tidal Overlord: a towering waterspout with a glaring face, spiral currents and a whirlpool at its base. */
function buildTidalOverlord(k: EnemyKit): number {
  const { body, s, mat, glow, anims } = k;
  mat.side = THREE.DoubleSide;
  const H = s * 1.15;
  const radiusAt = (u: number) => s * (0.2 + 0.38 * Math.pow(u, 1.5));

  const spout = pivot(body);
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    profile.push(new THREE.Vector2(radiusAt(u), FLOOR + u * H));
  }
  part(spout, new THREE.LatheGeometry(profile, 24), mat);
  const lip = part(spout, new THREE.TorusGeometry(radiusAt(1), s * 0.045, 8, 32), glow, 0, FLOOR + H, 0);
  lip.rotation.x = Math.PI / 2;
  const pool = part(spout, new THREE.CircleGeometry(radiusAt(1) * 0.95, 24), glow, 0, FLOOR + H * 0.9, 0);
  pool.rotation.x = -Math.PI / 2;

  // Two spiral currents wrapping the funnel
  for (const phase of [0, Math.PI]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const th = phase + u * Math.PI * 3;
      const r = radiusAt(u) + s * 0.025;
      pts.push(new THREE.Vector3(Math.cos(th) * r, FLOOR + u * H, Math.sin(th) * r));
    }
    part(spout, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, s * 0.03, 5, false), glow);
  }

  // Face doesn't spin with the water
  const faceY = FLOOR + H * 0.62;
  const faceR = radiusAt(0.62);
  part(body, new THREE.SphereGeometry(s * 0.06, 8, 6), k.eye, s * 0.13, faceY, faceR * 0.93);
  part(body, new THREE.SphereGeometry(s * 0.06, 8, 6), k.eye, -s * 0.13, faceY, faceR * 0.93);
  const brow = part(body, new THREE.BoxGeometry(s * 0.42, s * 0.04, s * 0.06), k.dark, 0, faceY + s * 0.09, faceR * 0.97);
  brow.rotation.x = -0.25;

  const whirl = pivot(body, 0, FLOOR + 0.02, 0);
  for (let i = 0; i < 3; i++) {
    const arc = part(whirl, new THREE.TorusGeometry(s * (0.5 + i * 0.12), s * 0.026, 4, 20, Math.PI * 0.9), glow);
    arc.rotation.x = Math.PI / 2;
    arc.rotation.z = (i / 3) * Math.PI * 2;
  }

  const spray: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    spray.push(part(body, new THREE.SphereGeometry(s * 0.045, 6, 5), glow, Math.cos(a) * s * 0.7, 0, Math.sin(a) * s * 0.7));
  }

  anims.push((t) => {
    spout.rotation.y = t * 2.4;
    whirl.rotation.y = -t * 2.2;
    spout.scale.set(1 + 0.04 * Math.sin(t * 3), 1, 1 + 0.04 * Math.sin(t * 3));
    spray.forEach((p, i) => (p.position.y = FLOOR + Math.abs(Math.sin(t * 3 + i * 1.3)) * s * 0.6));
  });
  return FLOOR + H + s * 0.05;
}

/** Prism Leviathan: a sky-serpent of triangular prism segments with crystal fins and orbiting shards. */
function buildPrismLeviathan(k: EnemyKit): number {
  const { body, s, mat, glow, dark, anims } = k;
  const spine = pivot(body, 0, 0, s * 0.4);

  const head = part(spine, new THREE.OctahedronGeometry(s * 0.26, 0), mat, 0, 0, s * 0.18);
  head.scale.set(0.85, 0.6, 1.5);
  eyes(k, spine, s * 0.045, s * 0.12, s * 0.07, s * 0.36);
  for (const side of [1, -1]) {
    const horn = part(spine, new THREE.ConeGeometry(s * 0.035, s * 0.32, 4), glow, side * s * 0.12, s * 0.12, s * 0.02);
    horn.rotation.x = -Math.PI / 2 - 0.5;
  }

  const segments: THREE.Group[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const taper = 1 - i * 0.13;
    const r = s * 0.2 * taper;
    const seg = pivot(spine, 0, 0, -s * (0.12 + i * 0.27));
    const prism = part(seg, new THREE.CylinderGeometry(r, r * 0.85, s * 0.24, 3), mat);
    prism.rotation.x = Math.PI / 2;
    part(seg, new THREE.TorusGeometry(r * 0.95, s * 0.012, 3, 3), dark, 0, 0, s * 0.12).rotation.z = Math.PI / 2;
    const fin = part(seg, new THREE.TetrahedronGeometry(r * 0.75, 0), glow, 0, r * 0.75, 0);
    fin.scale.set(0.35, 1.4, 1);
    segments.push(seg);
  }

  const halo = pivot(body);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const shard = part(halo, new THREE.OctahedronGeometry(s * 0.08, 0), glow, Math.cos(a) * s * 0.75, s * 0.1, Math.sin(a) * s * 0.75);
    shard.scale.set(0.6, 1.5, 0.6);
  }

  anims.push((t) => {
    segments.forEach((seg, i) => {
      const w = t * 2.6 - i * 0.75;
      seg.position.x = Math.sin(w) * s * 0.11 * (0.4 + i * 0.25);
      seg.position.y = Math.cos(w * 0.7) * s * 0.04 * i;
      seg.rotation.y = Math.cos(w) * 0.3;
    });
    halo.rotation.y = t * 1.1;
  });
  return s * 0.5;
}

const ENEMY_BUILDERS: Record<EnemyDef['id'], (k: EnemyKit) => number> = {
  droplet: buildDroplet,
  sludge: buildSludge,
  skimmer: buildSkimmer,
  monolith: buildMonolith,
  splitter: buildSplitter,
  drone: buildDrone,
  manta: buildManta,
  zephyr: buildZephyr,
  shadeborn: buildShadeborn,
  emp_sovereign: buildEmpSovereign,
  tidal_overlord: buildTidalOverlord,
  prism_leviathan: buildPrismLeviathan,
};

function buildBossCrown(s: number, y: number): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'bossCrown';
  crown.position.y = y;
  const gold = new THREE.MeshStandardMaterial({
    color: '#ffd166',
    emissive: '#ffb703',
    emissiveIntensity: 1.6,
    metalness: 0.6,
    roughness: 0.25,
  });
  const band = part(crown, new THREE.TorusGeometry(s * 0.22, s * 0.025, 6, 20), gold);
  band.rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    part(crown, new THREE.ConeGeometry(s * 0.04, s * 0.14, 4), gold, Math.cos(a) * s * 0.22, s * 0.07, Math.sin(a) * s * 0.22);
  }
  return crown;
}

export function buildEnemyMesh(def: EnemyDef): THREE.Group {
  const group = new THREE.Group();
  const s = def.scale;

  const body = new THREE.Group();
  body.name = 'enemyBody';
  group.add(body); // must stay children[0]

  const kit: EnemyKit = {
    body,
    s,
    mat: new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.emissive,
      emissiveIntensity: def.isBoss ? 0.55 : 0.4,
      metalness: 0.5,
      roughness: 0.3,
    }),
    glow: new THREE.MeshStandardMaterial({
      color: def.emissive,
      emissive: def.emissive,
      emissiveIntensity: def.isBoss ? 1.5 : 1.9,
      roughness: 0.2,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: '#1d1238',
      emissive: def.emissive,
      emissiveIntensity: 0.1,
      metalness: 0.8,
      roughness: 0.3,
    }),
    eye: new THREE.MeshBasicMaterial({ color: '#fff6dc' }),
    anims: [],
  };

  const topY = ENEMY_BUILDERS[def.id](kit);
  body.userData.mainMat = kit.mat;
  // Builders may restyle the hull; SceneManager restores these after a status tint ends.
  body.userData.baseEmissive = kit.mat.emissive.clone();
  body.userData.baseEmissiveIntensity = kit.mat.emissiveIntensity;

  // Every body material can fade for cloaking; remember the authored opacity to fade from.
  body.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      const m = obj.material as THREE.Material;
      if (m.userData.baseOpacity === undefined) {
        m.userData.baseOpacity = m.opacity;
        m.transparent = true;
      }
      // Only the bulk casts shadows; small glowing details would just add shadow-pass draw calls
      if (obj instanceof THREE.Mesh) obj.castShadow = m === kit.mat || m === kit.dark;
    }
  });

  const anims = kit.anims;
  group.userData.animate = (t: number) => {
    for (const a of anims) a(t);
  };
  group.userData.animate(0);

  if (def.isBoss) group.add(buildBossCrown(s, topY + s * 0.12));

  if (def.domain === 'air') {
    // Ground shadow disc + altitude tether so height above terrain is unmistakable
    const airShadow = new THREE.Group();
    airShadow.name = 'airShadow';
    airShadow.position.y = -2.07;

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(s * 0.58, 16),
      new THREE.MeshBasicMaterial({
        color: '#05020d',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    airShadow.add(shadowDisc);

    const shadowRing = new THREE.Mesh(
      new THREE.RingGeometry(s * 0.56, s * 0.68, 20),
      new THREE.MeshBasicMaterial({
        color: '#4cf6ff',
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    shadowRing.rotation.x = -Math.PI / 2;
    shadowRing.position.y = 0.01;
    airShadow.add(shadowRing);
    group.add(airShadow);

    const airTether = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1, 4),
      new THREE.MeshBasicMaterial({
        color: '#4cf6ff',
        transparent: true,
        opacity: 0.4,
      })
    );
    airTether.name = 'airTether';
    airTether.position.y = -1.035;
    airTether.scale.y = 2.07;
    group.add(airTether);
  }

  // Mini HP bar above enemy
  const barY = topY + (def.isBoss ? s * 0.42 : 0.16);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75 * Math.max(0.7, s), 0.09),
    new THREE.MeshBasicMaterial({ color: '#0b0518', side: THREE.DoubleSide })
  );
  hpBg.position.y = barY;
  hpBg.name = 'hpBg';
  group.add(hpBg);

  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.71 * Math.max(0.7, s), 0.06),
    new THREE.MeshBasicMaterial({ color: def.isBoss ? '#ffd166' : '#00f0ff', side: THREE.DoubleSide })
  );
  hpFill.position.copy(hpBg.position);
  hpFill.position.z += 0.005;
  hpFill.name = 'hpFill';
  group.add(hpFill);

  return group;
}

/** Advances an enemy mesh's idle animation (bob, flap, spin). `t` should be offset per enemy so a swarm doesn't move in lockstep. */
export function animateEnemyMesh(group: THREE.Group, t: number): void {
  const fn = group.userData.animate as ((t: number) => void) | undefined;
  if (fn) fn(t);
}

export function buildCoreBeacon(): THREE.Group {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.82, 0.35, 8),
    new THREE.MeshStandardMaterial({ color: '#1b1136', metalness: 0.8, roughness: 0.25 })
  );
  base.position.y = 0.175;
  group.add(base);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 2.2,
    })
  );
  crystal.name = 'coreCrystal';
  crystal.position.y = 1.05;
  group.add(crystal);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.04, 8, 24),
    new THREE.MeshStandardMaterial({
      color: '#ff2a85',
      emissive: '#ff2a85',
      emissiveIntensity: 1.8,
    })
  );
  ring.name = 'coreRing';
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.05;
  group.add(ring);

  return group;
}

export function buildSpawnPortal(): THREE.Group {
  const group = new THREE.Group();
  const archMat = new THREE.MeshStandardMaterial({
    color: '#3a1b54',
    metalness: 0.7,
    roughness: 0.25,
  });
  const gateMat = new THREE.MeshStandardMaterial({
    color: '#ff2a85',
    emissive: '#ff2a85',
    emissiveIntensity: 2.3,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 0.16, 8), archMat);
  base.position.y = 0.08;
  group.add(base);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 8, 20), gateMat);
  ring.position.y = 0.55;
  ring.name = 'spawnRing';
  group.add(ring);

  const core = new THREE.Mesh(
    new THREE.CircleGeometry(0.31, 16),
    new THREE.MeshBasicMaterial({
      color: '#ff8cc2',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
  );
  core.position.y = 0.55;
  group.add(core);

  return group;
}

export function buildSkylineBackdrop(): THREE.Group {
  const group = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#231445',
    emissive: '#14082b',
    emissiveIntensity: 0.5,
    roughness: 0.55,
    metalness: 0.55,
  });
  const winMatA = new THREE.MeshBasicMaterial({ color: '#4cf6ff' });
  const winMatB = new THREE.MeshBasicMaterial({ color: '#ff4ecd' });
  const winMatC = new THREE.MeshBasicMaterial({ color: '#ffd166' });

  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const dist = 27 + (i % 4) * 5.5;
    const w = 2.4 + (i % 3) * 1.4;
    const h = 11 + ((i * 7) % 18);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMat);
    mesh.position.set(Math.cos(angle) * dist, h * 0.5 - 12, Math.sin(angle) * dist);
    group.add(mesh);

    // Blade Runner vertical neon strip + crown beacon
    const mat = i % 3 === 0 ? winMatA : i % 3 === 1 ? winMatB : winMatC;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, h * 0.68, 0.22), mat);
    strip.position.set(mesh.position.x * 0.94, mesh.position.y + 1, mesh.position.z * 0.94);
    group.add(strip);
  }

  return group;
}
