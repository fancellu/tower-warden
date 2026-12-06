import * as THREE from 'three';
import type { EnemyDef } from '../data/enemies';
import type { TowerDef } from '../data/towers';
import { createHardlightShieldMaterial } from './ShaderLibrary';

export function buildTowerMesh(def: TowerDef, tier: 0 | 1 | 2): THREE.Group {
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

export function buildEnemyMesh(def: EnemyDef): THREE.Group {
  const group = new THREE.Group();
  const s = def.scale;

  const mat = new THREE.MeshStandardMaterial({
    color: def.color,
    emissive: def.emissive,
    emissiveIntensity: def.isBoss ? 1.6 : 1.0,
    metalness: 0.45,
    roughness: 0.25,
    transparent: true,
    opacity: 1,
  });

  if (def.isBoss && def.domain !== 'air') {
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.48, 0), mat);
    body.position.y = s * 0.45;
    body.castShadow = true;
    group.add(body);

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(s * 0.55, 0.06, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#ffd166' })
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = s * 0.85;
    group.add(crown);
  } else if (def.domain === 'air') {
    // Sleek swept-wing aircraft silhouette (clear aerial unit)
    const fuselage = new THREE.Mesh(new THREE.ConeGeometry(s * 0.28, s * 1.15, 6), mat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    group.add(fuselage);

    const wings = new THREE.Mesh(new THREE.BoxGeometry(s * 1.75, 0.06, s * 0.48), mat);
    wings.position.z = -s * 0.1;
    wings.castShadow = true;
    group.add(wings);

    const thruster = new THREE.Mesh(
      new THREE.SphereGeometry(s * 0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#4cf6ff' })
    );
    thruster.position.z = -s * 0.52;
    group.add(thruster);

    if (def.isBoss) {
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(s * 0.65, 0.06, 8, 20),
        new THREE.MeshBasicMaterial({ color: '#ffd166' })
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = s * 0.45;
      group.add(crown);
    }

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
  } else if (def.id === 'monolith') {
    const block = new THREE.Mesh(new THREE.BoxGeometry(s * 0.72, s * 0.95, s * 0.72), mat);
    block.position.y = s * 0.42;
    group.add(block);
  } else {
    // Fluid cluster blob
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.52, 1), mat);
    blob.position.y = s * 0.35;
    group.add(blob);
  }

  // Mini HP bar above enemy
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75 * Math.max(0.7, s), 0.09),
    new THREE.MeshBasicMaterial({ color: '#0b0518', side: THREE.DoubleSide })
  );
  hpBg.position.y = def.isBoss ? s * 1.25 : s * 0.95;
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
