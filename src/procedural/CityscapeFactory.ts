import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createHologramMaterial,
  createHorizonGridMaterial,
  createLightBeamMaterial,
  createSmogMaterial,
} from './ShaderLibrary';
import {
  createFacadeTextures,
  createVerticalSignAtlas,
  HoloAdTexture,
  seededRandom,
  SIGN_ATLAS_COLUMNS,
  type FacadeStyle,
} from './TextureFactory';

/**
 * The megacity the diorama floats over (see "Art direction" in CLAUDE.md).
 *
 * The isometric camera always looks down 22-48 degrees, so it never sees sky: what frames the board is
 * the city *below* it. The board is the roof of an arcology; around it, brutalist blocks with lit windows
 * drop into a canyon, with ziggurat megastructures, rooftop holo-adverts, vertical kanji signs, searchlights,
 * flying traffic, smog layers, a hologram bust, and a neon perspective grid as the streets far below.
 *
 * All coordinates are relative to the board centre (the group is placed there). Static geometry is merged
 * per material, so the whole backdrop is a few dozen draw calls.
 */

/** Height of the city floor (the neon grid), relative to the board top at y = 0. */
export const CITY_FLOOR_Y = -46;

/** One facade texture tile covers this many world units (u, v). */
const FACADE_TILE_U = 4;
const FACADE_TILE_V = 8;

/** Box geometry whose UVs are in world units / tile size, so facade textures keep a constant scale. */
export function boxWithWorldUV(w: number, h: number, d: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / FACADE_TILE_U, (uv.getY(i) * dims[f][1]) / FACADE_TILE_V);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

const FACADE_STYLES: FacadeStyle[] = ['warm', 'cool', 'neon'];
const TRIM_COLORS = ['#4cf6ff', '#ff4ecd', '#ffb347'];

/** Shared brutalist facade materials (also used for the arcology under the board). */
export function createFacadeMaterials(): THREE.MeshStandardMaterial[] {
  return FACADE_STYLES.map((style, i) => {
    const { map, emissive } = createFacadeTextures(style, 101 + i * 37);
    return new THREE.MeshStandardMaterial({
      map,
      emissiveMap: emissive,
      emissive: '#ffffff',
      emissiveIntensity: 0.95,
      color: '#8f86a6',
      roughness: 0.82,
      metalness: 0.2,
    });
  });
}

interface Car {
  radius: number;
  y: number;
  speed: number;
  phase: number;
  dir: 1 | -1;
  wobble: number;
  ellipse: number;
}

interface Searchlight {
  mesh: THREE.Mesh;
  /** Direction (radians) pointing away from the board: beams lean outward so they never cross it. */
  outward: number;
  tilt: number;
  speed: number;
  phase: number;
}

export interface Cityscape {
  group: THREE.Group;
  facadeMaterials: THREE.MeshStandardMaterial[];
  update(time: number, dt: number): void;
  dispose(): void;
}

export function buildCityscape(): Cityscape {
  const group = new THREE.Group();
  group.name = 'cityscape';
  const rand = seededRandom(1984);
  const disposables: { dispose(): void }[] = [];

  const facadeMats = createFacadeMaterials();
  const roofMat = new THREE.MeshStandardMaterial({ color: '#191325', roughness: 0.35, metalness: 0.6 });
  const trimMats = TRIM_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff2a3a' });

  const facadeGeos: THREE.BufferGeometry[][] = FACADE_STYLES.map(() => []);
  const roofGeos: THREE.BufferGeometry[] = [];
  const trimGeos: THREE.BufferGeometry[][] = TRIM_COLORS.map(() => []);
  const beaconGeos: THREE.BufferGeometry[] = [];
  const signGeos: THREE.BufferGeometry[] = [];

  const addBlock = (x: number, z: number, w: number, d: number, y0: number, y1: number, style: number) => {
    const h = y1 - y0;
    const g = boxWithWorldUV(w, h, d);
    g.translate(x, y0 + h / 2, z);
    facadeGeos[style].push(g);
    // A separate roof slab hides the box's windowed top face
    const roof = new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08);
    roof.translate(x, y1 + 0.06, z);
    roofGeos.push(roof);
  };

  const addTrim = (x: number, z: number, w: number, d: number, y: number, color: number, t = 0.14) => {
    const parts = [
      [x, z - d / 2, w, t],
      [x, z + d / 2, w, t],
      [x - w / 2, z, t, d],
      [x + w / 2, z, t, d],
    ];
    for (const [px, pz, pw, pd] of parts) {
      const g = new THREE.BoxGeometry(pw, t, pd);
      g.translate(px, y, pz);
      trimGeos[color].push(g);
    }
  };

  /** A vertical kanji sign on the facade of a block, on the side facing the board centre. */
  const addSign = (x: number, z: number, w: number, d: number, yTop: number) => {
    const plane = new THREE.PlaneGeometry(1.0, 4.2);
    const col = Math.floor(rand() * SIGN_ATLAS_COLUMNS);
    const uv = plane.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (col + uv.getX(i)) / SIGN_ATLAS_COLUMNS);
    // Which face looks most toward the centre?
    let rotY: number;
    let px = x;
    let pz = z;
    if (Math.abs(x) > Math.abs(z)) {
      rotY = x > 0 ? -Math.PI / 2 : Math.PI / 2;
      px = x - Math.sign(x) * (w / 2 + 0.35);
      pz = z + (rand() - 0.5) * d * 0.6;
    } else {
      rotY = z > 0 ? Math.PI : 0;
      pz = z - Math.sign(z) * (d / 2 + 0.35);
      px = x + (rand() - 0.5) * w * 0.6;
    }
    plane.rotateY(rotY);
    plane.translate(px, yTop - 2.1, pz);
    signGeos.push(plane);
  };

  // The hologram bust hovers over an open plaza beside the arcology
  const bustHome = new THREE.Vector3(-27, -11, -4);
  const PLAZA_RADIUS = 7.5;

  // ------------------------------------------------------------------ city blocks
  const tops: { x: number; z: number; w: number; d: number; top: number; cheb: number }[] = [];
  for (let gx = -88; gx <= 88; gx += 8) {
    for (let gz = -88; gz <= 88; gz += 8) {
      const x = gx + (rand() - 0.5) * 3;
      const z = gz + (rand() - 0.5) * 3;
      const cheb = Math.max(Math.abs(x), Math.abs(z));
      if (cheb < 17.5 || Math.hypot(x, z) > 100 || rand() < 0.28) continue;
      if (Math.hypot(x - bustHome.x, z - bustHome.z) < PLAZA_RADIUS) continue;
      const w = 3.2 + rand() * 3.2;
      const d = 3.2 + rand() * 3.2;
      // A canyon: low near the arcology so the camera sees down into the city, rising further out
      let top = -17 + (cheb - 17.5) * 0.26 + (rand() - 0.4) * 10;
      if (cheb < 26) top = Math.min(top, -8);
      top = Math.min(top, 2);
      const style = Math.floor(rand() * 3);
      addBlock(x, z, w, d, CITY_FLOOR_Y, top, style);

      // Brutalist setbacks
      let cw = w;
      let cd = d;
      let y = top;
      const tiers = rand() < 0.55 ? 1 + Math.floor(rand() * 2) : 0;
      for (let t = 0; t < tiers; t++) {
        cw *= 0.6 + rand() * 0.2;
        cd *= 0.6 + rand() * 0.2;
        const h = 1.5 + rand() * 3.5;
        addBlock(x, z, cw, cd, y, y + h, style);
        y += h;
      }
      if (rand() < 0.5) addTrim(x, z, cw, cd, y + 0.16, Math.floor(rand() * 3));
      // Rooftop clutter: AC units, antenna mast with aviation beacon
      for (let i = 0, n = Math.floor(rand() * 3); i < n; i++) {
        const s = 0.4 + rand() * 0.6;
        const g = new THREE.BoxGeometry(s, s * 0.6, s);
        g.translate(x + (rand() - 0.5) * cw * 0.6, y + 0.12 + s * 0.3, z + (rand() - 0.5) * cd * 0.6);
        roofGeos.push(g);
      }
      if (rand() < 0.35) {
        const mh = 1.5 + rand() * 4;
        const mast = new THREE.BoxGeometry(0.12, mh, 0.12);
        mast.translate(x, y + mh / 2, z);
        roofGeos.push(mast);
        const b = new THREE.BoxGeometry(0.3, 0.3, 0.3);
        b.translate(x, y + mh + 0.15, z);
        beaconGeos.push(b);
      }
      tops.push({ x, z, w: cw, d: cd, top: y, cheb });
      if (cheb > 19 && cheb < 64 && rand() < 0.4) addSign(x, z, w, d, top - 0.6 - rand() * 5);
    }
  }

  // ------------------------------------------------------------------ ziggurat megastructures
  const ziggurat = (cx: number, cz: number, base: number, tiers: number, topY: number) => {
    const tierH = (topY - CITY_FLOOR_Y) / tiers;
    for (let i = 0; i < tiers; i++) {
      const s = base * (1 - (i / tiers) * 0.78);
      const y0 = CITY_FLOOR_Y + i * tierH;
      addBlock(cx, cz, s, s, y0, y0 + tierH, 0);
      addTrim(cx, cz, s + 0.1, s + 0.1, y0 + tierH + 0.1, 2, 0.22);
    }
    // Twin flare pylons on the crown
    const crown = base * 0.22;
    for (const off of [-crown * 0.35, crown * 0.35]) {
      const p = new THREE.BoxGeometry(0.6, 5, 0.6);
      p.translate(cx + off, topY + 2.5, cz);
      trimGeos[2].push(p);
    }
    return { x: cx, z: cz, top: topY + 5 };
  };
  const zigA = ziggurat(-8, -52, 26, 7, 2);
  const zigB = ziggurat(50, 30, 22, 6, -3);

  // ------------------------------------------------------------------ merge static geometry
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    disposables.push(merged);
  };
  facadeGeos.forEach((geos, i) => addMerged(geos, facadeMats[i]));
  addMerged(roofGeos, roofMat);
  trimGeos.forEach((geos, i) => addMerged(geos, trimMats[i]));
  addMerged(beaconGeos, beaconMat);
  const signTex = createVerticalSignAtlas();
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
  addMerged(signGeos, signMat);
  disposables.push(signTex, signMat, roofMat, beaconMat, ...trimMats, ...facadeMats);
  for (const m of facadeMats) disposables.push(m.map!, m.emissiveMap!);

  // ------------------------------------------------------------------ city floor + smog
  const gridMat = createHorizonGridMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), gridMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = CITY_FLOOR_Y;
  group.add(floor);
  disposables.push(floor.geometry, gridMat);

  const smogMats = [
    createSmogMaterial('#ff4ecd', 0.2, 0.03),
    createSmogMaterial('#ff9a5c', 0.16, 0.045),
    createSmogMaterial('#7b5cff', 0.22, 0.025),
  ];
  const smogYs = [-11, -22, -34];
  smogMats.forEach((mat, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = smogYs[i];
    m.renderOrder = 2;
    group.add(m);
    disposables.push(m.geometry, mat);
  });

  // ------------------------------------------------------------------ rooftop holo-adverts
  const ads = [0, 1, 2, 3].map((v) => new HoloAdTexture(v));
  const adMats = ads.map(
    (a) =>
      new THREE.MeshBasicMaterial({
        map: a.texture,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
  );
  disposables.push(...ads, ...adMats);
  const adGeo = new THREE.PlaneGeometry(8, 4);
  disposables.push(adGeo);
  const adCandidates = tops.filter((t) => t.cheb > 24 && t.cheb < 60).sort((a, b) => b.top - a.top);
  const adMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < Math.min(10, adCandidates.length); i++) {
    const t = adCandidates[i * 2] ?? adCandidates[i];
    const mesh = new THREE.Mesh(adGeo, adMats[i % adMats.length]);
    mesh.position.set(t.x, t.top + 3.0, t.z);
    // Face the board, tilted back toward the overhead camera
    mesh.lookAt(0, t.top + Math.hypot(t.x, t.z) * 0.8, 0);
    const scale = 0.9 + rand() * 0.6;
    mesh.scale.setScalar(scale);
    mesh.renderOrder = 3;
    group.add(mesh);
    adMeshes.push(mesh);
    // Support struts
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3, 0.15), roofMat);
    strut.position.set(t.x, t.top + 1.5, t.z);
    group.add(strut);
    disposables.push(strut.geometry);
  }

  // ------------------------------------------------------------------ searchlights
  const beamGeo = new THREE.CylinderGeometry(5, 0.35, 70, 20, 1, true);
  beamGeo.translate(0, 35, 0);
  // Cylinder uv.y runs bottom (0) -> top (1); the shader fades with uv.y, base must be uv.y = 0
  disposables.push(beamGeo);
  const beamMats = [createLightBeamMaterial('#bfe9ff', 0.32), createLightBeamMaterial('#ff9ad5', 0.28), createLightBeamMaterial('#ffd9a0', 0.3)];
  disposables.push(...beamMats);
  const searchlights: Searchlight[] = [];
  const lightSpots: [number, number][] = [
    [-30, -44],
    [42, -30],
    [-50, 22],
    [28, 52],
    [-22, 60],
    [60, -6],
  ];
  lightSpots.forEach(([x, z], i) => {
    const mesh = new THREE.Mesh(beamGeo, beamMats[i % beamMats.length]);
    mesh.position.set(x, CITY_FLOOR_Y + 1, z);
    mesh.renderOrder = 4;
    group.add(mesh);
    searchlights.push({ mesh, outward: Math.atan2(z, x), tilt: 0.3 + rand() * 0.25, speed: (0.12 + rand() * 0.12) * (i % 2 ? 1 : -1), phase: rand() * 6.28 });
  });
  // Ziggurat crown beams (static, pointing up)
  for (const z of [zigA, zigB]) {
    const mesh = new THREE.Mesh(beamGeo, beamMats[2]);
    mesh.position.set(z.x, z.top, z.z);
    mesh.scale.set(0.5, 0.8, 0.5);
    mesh.renderOrder = 4;
    group.add(mesh);
  }

  // ------------------------------------------------------------------ flying traffic
  const CAR_COUNT = 34;
  const carBody = new THREE.BoxGeometry(0.55, 0.16, 0.24);
  const head = new THREE.BoxGeometry(0.05, 0.06, 0.2);
  head.translate(0.29, 0, 0);
  const tail = new THREE.BoxGeometry(0.05, 0.06, 0.2);
  tail.translate(-0.29, 0, 0);
  const colorize = (g: THREE.BufferGeometry, c: [number, number, number]) => {
    const n = g.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const carGeo = mergeGeometries([
    colorize(carBody, [0.09, 0.06, 0.16]),
    colorize(head, [3, 3, 2.6]),
    colorize(tail, [3, 0.2, 0.25]),
  ])!;
  carBody.dispose();
  head.dispose();
  tail.dispose();
  const carMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const cars = new THREE.InstancedMesh(carGeo, carMat, CAR_COUNT);
  cars.frustumCulled = false;
  group.add(cars);
  // Light trails: additive streaks, bright at the car, fading behind it
  const trailGeo = new THREE.PlaneGeometry(2.6, 0.08);
  trailGeo.rotateX(-Math.PI / 2);
  trailGeo.translate(-1.6, 0, 0);
  const tpos = trailGeo.getAttribute('position') as THREE.BufferAttribute;
  const tcol = new Float32Array(tpos.count * 3);
  for (let i = 0; i < tpos.count; i++) {
    const k = THREE.MathUtils.clamp((tpos.getX(i) + 2.9) / 2.6, 0, 1);
    tcol.set([k * 1.6, k * 0.15, k * 0.3], i * 3);
  }
  trailGeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  const trailMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const trails = new THREE.InstancedMesh(trailGeo, trailMat, CAR_COUNT);
  trails.frustumCulled = false;
  group.add(trails);
  disposables.push(carGeo, carMat, trailGeo, trailMat, cars, trails);
  const carList: Car[] = [];
  for (let i = 0; i < CAR_COUNT; i++) {
    const lane = i % 5;
    carList.push({
      radius: 21 + lane * 6 + rand() * 2,
      y: -5 - lane * 3.2 - rand() * 2,
      speed: 5 + rand() * 6,
      phase: rand() * Math.PI * 2,
      dir: lane % 2 ? 1 : -1,
      wobble: rand() * 6.28,
      ellipse: 0.8 + rand() * 0.35,
    });
  }

  // ------------------------------------------------------------------ hologram bust
  const bustMat = createHologramMaterial();
  const bust = new THREE.Mesh(buildBustGeometry(), bustMat);
  bust.position.copy(bustHome);
  bust.scale.setScalar(2.3);
  bust.renderOrder = 5;
  group.add(bust);
  const projector = new THREE.Mesh(beamGeo, createLightBeamMaterial('#7ef9ff', 0.4));
  projector.position.set(bustHome.x, CITY_FLOOR_Y + 6, bustHome.z);
  projector.scale.set(0.6, (bustHome.y - 7 - (CITY_FLOOR_Y + 6)) / 70, 0.6);
  projector.renderOrder = 4;
  group.add(projector);
  disposables.push(bust.geometry, bustMat, projector.material as THREE.Material);

  const dummy = new THREE.Object3D();
  const animatedMats = [gridMat, ...smogMats, ...beamMats, bustMat, projector.material as THREE.ShaderMaterial];

  return {
    group,
    facadeMaterials: facadeMats,
    update(time: number) {
      for (const m of animatedMats) m.uniforms.uTime.value = time;
      for (const a of ads) a.update(time);

      for (const s of searchlights) {
        const az = s.outward + Math.sin(s.phase + time * s.speed) * 0.9;
        const tilt = s.tilt + Math.sin(time * 0.3 + s.phase) * 0.08;
        // Tilting +y toward (cos az, sin az): rotate about the horizontal axis perpendicular to it
        s.mesh.rotation.set(Math.sin(az) * tilt, 0, -Math.cos(az) * tilt);
      }

      for (let i = 0; i < carList.length; i++) {
        const c = carList[i];
        const th = c.phase + (time * c.speed * c.dir) / c.radius;
        const x = Math.cos(th) * c.radius;
        const z = Math.sin(th) * c.radius * c.ellipse;
        const y = c.y + Math.sin(time * 0.7 + c.wobble) * 0.4;
        // Heading = tangent of the ellipse
        const tx = -Math.sin(th) * c.dir;
        const tz = Math.cos(th) * c.ellipse * c.dir;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, Math.atan2(-tz, tx), 0);
        dummy.updateMatrix();
        cars.setMatrixAt(i, dummy.matrix);
        trails.setMatrixAt(i, dummy.matrix);
      }
      cars.instanceMatrix.needsUpdate = true;
      trails.instanceMatrix.needsUpdate = true;

      bust.rotation.y = time * 0.25;
      bust.position.y = bustHome.y + Math.sin(time * 0.6) * 0.4;

      // Neon buzz: the odd sign stutters
      signMat.color.setScalar(Math.sin(time * 23) * Math.sin(time * 3.1) > 0.92 ? 0.45 : 1);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * A stylised classical bust (head with brow, nose and curls, neck, shoulders, plinth), unit scale,
 * head centred near y = 0. Built from displaced primitives and merged; meant for the hologram material.
 */
function buildBustGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const head = new THREE.SphereGeometry(1, 40, 32);
  const p = head.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const front = Math.max(z, 0);
    // Jaw narrows toward the chin, chin pushes forward
    if (y < -0.2) {
      const k = (-0.2 - y) * 0.5;
      x *= 1 - k;
      z = z * (1 - k * 0.6) + front * k * 0.5;
    }
    // Nose ridge and tip
    const nose = Math.exp(-((x / 0.12) ** 2) - ((y + 0.08) / 0.24) ** 2) * front ** 4;
    z += nose * 0.26;
    // Brow ridge and eye sockets
    z += 0.07 * Math.exp(-(((y - 0.2) / 0.07) ** 2)) * front ** 3 * (1 - Math.abs(x));
    z -= 0.09 * Math.exp(-(((Math.abs(x) - 0.32) / 0.12) ** 2) - ((y - 0.08) / 0.09) ** 2) * (z > 0 ? 1 : 0);
    // Flatter back of the skull
    if (z < 0) z *= 0.92;
    p.setXYZ(i, x * 0.8, y * 1.05, z * 0.95);
  }
  head.computeVertexNormals();
  parts.push(head);

  // Curls over the crown and back of the head
  const rand = seededRandom(7);
  for (let i = 0; i < 46; i++) {
    const th = rand() * Math.PI * 2;
    const ph = rand() * 1.15;
    let dx = Math.sin(ph) * Math.cos(th);
    const dy = Math.cos(ph);
    let dz = Math.sin(ph) * Math.sin(th);
    if (dz > 0.45 && dy < 0.75) dz = -dz; // keep the face clear
    dx *= 0.8;
    const r = 0.16 + rand() * 0.08;
    const curl = new THREE.SphereGeometry(r, 8, 6);
    curl.translate(dx * 0.98, dy * 1.05 + 0.04, dz * 0.92);
    parts.push(curl);
  }

  const neck = new THREE.CylinderGeometry(0.36, 0.44, 0.9, 20, 1, true);
  neck.translate(0, -1.2, -0.05);
  parts.push(neck);

  const chest = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  chest.scale(1.75, 0.95, 0.9);
  chest.translate(0, -2.45, 0);
  parts.push(chest);

  const plinthTop = new THREE.CylinderGeometry(0.55, 0.7, 0.35, 24);
  plinthTop.translate(0, -2.65, 0);
  parts.push(plinthTop);
  const plinth = new THREE.BoxGeometry(1.5, 0.5, 1.5);
  plinth.translate(0, -3.05, 0);
  parts.push(plinth);

  // mergeGeometries needs matching attributes: drop uv everywhere, index everything
  for (const g of parts) g.deleteAttribute('uv');
  const merged = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  return merged;
}
