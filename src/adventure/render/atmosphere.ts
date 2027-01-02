/**
 * Phase 6 living atmosphere: clouds, mist, airborne particles, birds,
 * fiddler crabs, mudskippers and baitfish — all instanced/points, all
 * driven by the one sim/atmosphere wind field. No new assets.
 *
 * Research (evidence README): three.js InstancedMesh/Points (MIT,
 * already a dependency) adopted; GPU boids demos and R3F showcases
 * rejected (unlicensed/small, dependency + bundle cost, counts here
 * are tiny); classic Reynolds boids rules adapted in miniature for
 * the bait school (cohesion to a moving centre + orbit separation).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Atmosphere } from '../sim/atmosphere';
import type { LocationStyle } from '../sim/locations';
import { STRANGER } from '../sim/stranger';
import { ground } from '../sim/terrain';
import { clamp } from '../sim/math';
import type { Quality } from './quality';
import { seededRng } from './vegetation';

export interface LifeUpdate {
  time: number; dt: number; atmo: Atmosphere; tide: number;
  style: LocationStyle; night: number; rain: number;
  cloudColor: [number, number, number]; horizon: [number, number, number];
  playerX: number; playerZ: number;
  lure: { x: number; z: number } | null;
  /** 0..1 bait boil excitement from approach/nibble events. */
  boil: number;
  strangerPresent: boolean;
}

export interface LifeStats {
  particles: number; birds: number; crabs: number; mudskippers: number;
  baitfish: number; clouds: number; mist: number; drawCalls: number;
}

const PROFILE: Record<LocationStyle, { birds: number; crabs: number; skippers: number; bait: number; insects: number }> = {
  estuary: { birds: 1, crabs: 1, skippers: 1, bait: 1, insects: 1 },
  rocks: { birds: 0.9, crabs: 0.35, skippers: 0, bait: 1.1, insects: 0.35 },
  jetty: { birds: 1.05, crabs: 0.15, skippers: 0, bait: 1, insects: 0.4 },
  weir: { birds: 0.7, crabs: 0.1, skippers: 0.5, bait: 0.7, insects: 1.1 },
  beach: { birds: 0.95, crabs: 1.1, skippers: 0.35, bait: 0.9, insects: 0.5 },
  breakwater: { birds: 0.9, crabs: 0.7, skippers: 0.4, bait: 1.05, insects: 0.55 },
};

function softTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function merged(parts: [THREE.BufferGeometry, number, number, number, number, number, number][]): THREE.BufferGeometry {
  const geos = parts.map(([geo, x, y, z, sx, sy, sz]) => {
    geo.applyMatrix4(new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z));
    return geo;
  });
  return mergeGeometries(geos)!;
}

export class LifeSystem {
  readonly group = new THREE.Group();
  /** Particles/mist/insects stay out of the planar reflection pass;
   *  clouds, birds, bait and crabs reflect for real on medium+. */
  readonly hideInReflection: THREE.Object3D[] = [];
  stats: LifeStats = { particles: 0, birds: 0, crabs: 0, mudskippers: 0, baitfish: 0, clouds: 0, mist: 0, drawCalls: 0 };

  private readonly dummy = new THREE.Object3D();
  private readonly rng = seededRng(20270102);
  private clouds: THREE.InstancedMesh;
  private cloudMat: THREE.MeshBasicMaterial;
  private cloudSeeds: { x: number; y: number; z: number; s: number }[] = [];
  private mist: THREE.InstancedMesh;
  private mistMat: THREE.MeshBasicMaterial;
  private mistSeeds: { x: number; z: number; s: number; p: number }[] = [];
  private points: THREE.Points;
  private pointSeeds: { x: number; y: number; z: number; p: number; kind: number }[] = [];
  private drip: THREE.Points;
  private dripSeeds: { x: number; z: number; p: number }[] = [];
  private lantern: THREE.Points;
  private birdBody: THREE.InstancedMesh;
  private birdWings: THREE.InstancedMesh;
  private birdMat: THREE.MeshBasicMaterial;
  private birds: { a: number; r: number; h: number; sp: number; p: number; perch: [number, number, number]; flush: number; scale: number }[] = [];
  private crabs: THREE.InstancedMesh;
  private crabSeeds: { x: number; z: number; p: number; s: number }[] = [];
  private skippers: THREE.InstancedMesh;
  private skipSeeds: { x: number; z: number; p: number }[] = [];
  private bait: THREE.InstancedMesh;
  private baitSeeds: { school: number; a: number; r: number; p: number }[] = [];
  private dimples: THREE.InstancedMesh;
  private dimpleMat: THREE.MeshBasicMaterial;
  private schoolCentres = [{ x: -8, z: 2 }, { x: 6, z: -4 }, { x: -2, z: 8 }];
  private style: LocationStyle = 'estuary';

  constructor(private readonly quality: Quality) {
    const tier = quality.name;
    const n = (low: number, med: number, high: number, cine: number) =>
      tier === 'low' ? low : tier === 'medium' ? med : tier === 'cinematic' ? cine : high;
    const soft = softTexture();

    // --- Clouds: flattened instanced ellipsoids drifting on the wind.
    const cloudN = n(10, 16, 22, 28);
    this.cloudMat = new THREE.MeshBasicMaterial({
      alphaMap: soft, transparent: true, opacity: 0.32, depthWrite: false, fog: false,
    });
    this.clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), this.cloudMat, cloudN);
    this.clouds.frustumCulled = false;
    for (let i = 0; i < cloudN; i++) {
      this.cloudSeeds.push({
        x: (this.rng() - 0.5) * 200, y: 34 + this.rng() * 18,
        z: -55 - this.rng() * 80, s: 7 + this.rng() * 12,
      });
    }
    this.group.add(this.clouds);

    // --- Mist sheets over the channel (dawn/rain).
    const mistN = n(6, 10, 14, 18);
    this.mistMat = new THREE.MeshBasicMaterial({
      map: soft, transparent: true, opacity: 0, depthWrite: false,
    });
    const mistGeo = new THREE.PlaneGeometry(1, 1); mistGeo.rotateX(-Math.PI / 2);
    this.mist = new THREE.InstancedMesh(mistGeo, this.mistMat, mistN);
    this.mist.frustumCulled = false; this.mist.renderOrder = 3;
    for (let i = 0; i < mistN; i++) {
      this.mistSeeds.push({ x: (this.rng() - 0.5) * 80, z: -20 + this.rng() * 30, s: 14 + this.rng() * 20, p: this.rng() * 9 });
    }
    this.group.add(this.mist);
    this.hideInReflection.push(this.mist);

    // --- Airborne particles: pollen, insects, spray, drifting leaves.
    const pN = n(90, 190, 320, 460);
    const pPos = new Float32Array(pN * 3);
    const pCol = new Float32Array(pN * 3);
    const palette = [[0.95, 0.82, 0.45], [0.25, 0.32, 0.18], [0.9, 0.95, 0.97], [0.45, 0.58, 0.25]];
    for (let i = 0; i < pN; i++) {
      const kind = i % 4;
      this.pointSeeds.push({
        x: (this.rng() - 0.5) * 56, y: 0.3 + this.rng() * 3.4,
        z: -14 + this.rng() * 34, p: this.rng() * 20, kind,
      });
      const c = palette[kind]!;
      pCol.set(c, i * 3);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    this.points = new THREE.Points(pGeo, new THREE.PointsMaterial({
      size: 0.075, vertexColors: true, transparent: true, opacity: 0.8,
      depthWrite: false, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.hideInReflection.push(this.points);

    // --- Rain drip from the canopy edge.
    const dN = n(40, 90, 150, 200);
    const dPos = new Float32Array(dN * 3);
    for (let i = 0; i < dN; i++) {
      this.dripSeeds.push({ x: -30 + this.rng() * 62, z: 8 + this.rng() * 9, p: this.rng() });
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this.drip = new THREE.Points(dGeo, new THREE.PointsMaterial({
      color: 0xcfe4ec, size: 0.09, transparent: true, opacity: 0.75, depthWrite: false,
    }));
    this.drip.frustumCulled = false; this.drip.visible = false;
    this.group.add(this.drip);
    this.hideInReflection.push(this.drip);

    // --- Night insects around the stranger's lantern.
    const lN = 34;
    const lPos = new Float32Array(lN * 3);
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
    this.lantern = new THREE.Points(lGeo, new THREE.PointsMaterial({
      color: 0xffe2a8, size: 0.055, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    this.lantern.frustumCulled = false; this.lantern.visible = false;
    this.group.add(this.lantern);
    this.hideInReflection.push(this.lantern);

    // --- Birds: egret/ibis/tern/kite silhouettes, instanced body+wings.
    const bN = n(8, 13, 18, 24);
    this.birdMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const bodyGeo = merged([
      [new THREE.SphereGeometry(0.16, 7, 5), 0, 0, 0, 0.75, 0.62, 2.1],
      [new THREE.ConeGeometry(0.055, 0.34, 5).rotateX(Math.PI / 2), 0, 0.03, 0.42, 1, 1, 1],
      [new THREE.BoxGeometry(0.16, 0.02, 0.34), 0, 0.01, -0.42, 1, 1, 1],
    ]);
    this.birdBody = new THREE.InstancedMesh(bodyGeo, this.birdMat, bN);
    this.birdWings = new THREE.InstancedMesh(new THREE.BoxGeometry(0.88, 0.025, 0.24), this.birdMat, bN * 2);
    this.birdBody.frustumCulled = false; this.birdWings.frustumCulled = false;
    const birdColors = [0xf4f1e8, 0xe9e4d8, 0xb9c2c6, 0x6a4a30, 0x2c2c30];
    const perches: [number, number, number][] = [
      [-12, 2.6, 4], [-12, 2.6, 9], [-18, 3.4, -6], [16, 3.8, 8], [22, 4.4, -2],
      [-24, 4.2, 2], [18, 3.6, 2], [-16, 3.0, 10],
    ];
    for (let i = 0; i < bN; i++) {
      this.birds.push({
        a: this.rng() * Math.PI * 2, r: 20 + this.rng() * 34, h: 9 + this.rng() * 9,
        sp: 0.05 + this.rng() * 0.045, p: this.rng() * 20,
        perch: perches[i % perches.length]!, flush: 0, scale: 0.68 + this.rng() * 0.62,
      });
      const col = new THREE.Color(birdColors[i % birdColors.length]);
      this.birdBody.setColorAt(i, col);
      this.birdWings.setColorAt(i * 2, col);
      this.birdWings.setColorAt(i * 2 + 1, col);
    }
    this.group.add(this.birdBody, this.birdWings);

    // --- Fiddler crabs: body + one oversized claw, animated sidestep.
    const cN = n(14, 24, 36, 48);
    const crabGeo = merged([
      [new THREE.SphereGeometry(0.09, 7, 5), 0, 0.05, 0, 1.35, 0.55, 1],
      [new THREE.SphereGeometry(0.075, 6, 5), 0.16, 0.1, 0.08, 1, 1.25, 0.7],
      [new THREE.SphereGeometry(0.04, 5, 4), -0.13, 0.05, 0.07, 1, 0.8, 0.7],
    ]);
    this.crabs = new THREE.InstancedMesh(crabGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), cN);
    this.crabs.frustumCulled = false;
    for (let i = 0; i < cN; i++) {
      const x = -20 + this.rng() * 40, z = 11.5 + this.rng() * 5.5;
      this.crabSeeds.push({ x, z, p: this.rng() * 20, s: 0.8 + this.rng() * 0.7 });
      this.crabs.setColorAt(i, new THREE.Color().setHSL(0.05 + this.rng() * 0.05, 0.62, 0.3 + this.rng() * 0.16));
    }
    this.group.add(this.crabs);

    // --- Mudskippers hopping the waterline.
    const sN = n(6, 10, 16, 20);
    const skipGeo = merged([
      [new THREE.SphereGeometry(0.07, 7, 5), 0, 0.05, 0, 0.8, 0.75, 2.2],
      [new THREE.ConeGeometry(0.06, 0.18, 5).rotateX(-Math.PI / 2), 0, 0.05, -0.2, 1, 1, 1],
    ]);
    this.skippers = new THREE.InstancedMesh(skipGeo, new THREE.MeshStandardMaterial({ color: 0x5c6a4a, roughness: 0.55 }), sN);
    this.skippers.frustumCulled = false;
    for (let i = 0; i < sN; i++) {
      this.skipSeeds.push({ x: -16 + this.rng() * 32, z: 10.5 + this.rng() * 3.5, p: this.rng() * 20 });
    }
    this.group.add(this.skippers);

    // --- Baitfish schools + surface dimples.
    const fN = n(36, 64, 96, 128);
    const fishGeo = merged([
      [new THREE.SphereGeometry(0.055, 6, 4), 0, 0, 0, 0.55, 0.8, 2.6],
      [new THREE.ConeGeometry(0.05, 0.12, 4).rotateX(-Math.PI / 2), 0, 0, -0.17, 0.35, 1, 1],
    ]);
    this.bait = new THREE.InstancedMesh(fishGeo, new THREE.MeshStandardMaterial({
      roughness: 0.32, metalness: 0.55,
    }), fN);
    this.bait.frustumCulled = false;
    for (let i = 0; i < fN; i++) {
      this.baitSeeds.push({ school: i % 3, a: this.rng() * Math.PI * 2, r: 0.4 + this.rng() * 1.7, p: this.rng() * 20 });
      this.bait.setColorAt(i, new THREE.Color().setHSL(0.55, 0.28, 0.55 + this.rng() * 0.3));
    }
    this.group.add(this.bait);
    const dimN = n(18, 28, 40, 52);
    const dimGeo = new THREE.RingGeometry(0.14, 0.2, 14); dimGeo.rotateX(-Math.PI / 2);
    this.dimpleMat = new THREE.MeshBasicMaterial({
      color: 0xe8f4ee, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
    });
    this.dimples = new THREE.InstancedMesh(dimGeo, this.dimpleMat, dimN);
    this.dimples.frustumCulled = false; this.dimples.renderOrder = 2;
    this.group.add(this.dimples);
  }

  setStyle(style: LocationStyle): void { this.style = style; }

  update(u: LifeUpdate): void {
    const { atmo, time } = u;
    const prof = PROFILE[this.style];
    const d = this.dummy;
    let drawCalls = 0;

    // Clouds drift with the wind, wrap around the playfield.
    this.cloudMat.color.setRGB(
      u.cloudColor[0] * 0.55 + u.horizon[0] * 0.45,
      u.cloudColor[1] * 0.55 + u.horizon[1] * 0.45,
      u.cloudColor[2] * 0.55 + u.horizon[2] * 0.45,
    );
    this.cloudMat.opacity = (0.20 + u.rain * 0.26) * (1 - u.night * 0.5);
    this.cloudSeeds.forEach((c, i) => {
      c.x += atmo.windX * atmo.windSpeed * u.dt * 1.7;
      c.z += atmo.windZ * atmo.windSpeed * u.dt * 1.7;
      if (c.x > 105) c.x = -105; if (c.x < -105) c.x = 105;
      if (c.z > 35) c.z = -125; if (c.z < -130) c.z = 30;
      d.position.set(c.x, c.y, c.z);
      d.rotation.set(0, Math.atan2(atmo.windX, atmo.windZ), 0);
      d.scale.set(c.s * (1.35 + atmo.gust * 0.25), c.s * 0.30, c.s * 0.62);
      d.updateMatrix();
      this.clouds.setMatrixAt(i, d.matrix);
    });
    this.clouds.instanceMatrix.needsUpdate = true;
    drawCalls++;

    // Mist.
    this.mistMat.opacity = atmo.mist * 0.30 * (1 - u.night * 0.55);
    this.mist.visible = this.mistMat.opacity > 0.012;
    if (this.mist.visible) {
      this.mistMat.color.setRGB(...u.horizon);
      this.mistSeeds.forEach((m, i) => {
        const x = m.x + Math.sin(time * 0.05 + m.p) * 3 + atmo.windX * time * atmo.windSpeed * 0.22 % 24;
        d.position.set(x, u.tide + 0.42 + Math.sin(time * 0.23 + m.p) * 0.12, m.z);
        d.rotation.set(0, m.p, 0);
        d.scale.set(m.s, 1, m.s * 0.42);
        d.updateMatrix();
        this.mist.setMatrixAt(i, d.matrix);
      });
      this.mist.instanceMatrix.needsUpdate = true;
      drawCalls++;
    }

    // Airborne particles ride the wind field around the player.
    const pPos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const insectAmt = atmo.insects * prof.insects;
    this.pointSeeds.forEach((s, i) => {
      const drift = time * atmo.windSpeed * (0.55 + atmo.gust * 0.8);
      let x = s.x + atmo.windX * drift + Math.sin(time * 1.7 + s.p) * (s.kind === 1 ? 0.55 : 0.22);
      let z = s.z + atmo.windZ * drift + Math.cos(time * 1.3 + s.p) * 0.3;
      x = u.playerX + (((x - u.playerX + 30) % 60 + 60) % 60) - 30;
      z = u.playerZ + (((z - u.playerZ + 24) % 48 + 48) % 48) - 24;
      const y = s.y + Math.sin(time * (s.kind === 1 ? 3.1 : 0.9) + s.p) * (s.kind === 1 ? 0.34 : 0.18)
        + atmo.gust * 0.35;
      pPos.setXYZ(i, x, Math.max(0.15, y), z);
    });
    pPos.needsUpdate = true;
    (this.points.material as THREE.PointsMaterial).opacity =
      clamp(0.28 + insectAmt * 0.55 + atmo.gust * 0.25 - u.rain * 0.35, 0.08, 0.92);
    drawCalls++;

    // Canopy drip in/just after rain.
    this.drip.visible = u.rain > 0.04;
    if (this.drip.visible) {
      const dPos = this.drip.geometry.attributes.position as THREE.BufferAttribute;
      this.dripSeeds.forEach((s, i) => {
        const fall = (time * (0.55 + s.p * 0.4) + s.p * 7) % 1;
        dPos.setXYZ(i,
          s.x + atmo.windX * fall * atmo.windSpeed * 0.8,
          3.4 - fall * 3.2,
          s.z + atmo.windZ * fall * atmo.windSpeed * 0.8);
      });
      dPos.needsUpdate = true;
      drawCalls++;
    }

    // Lantern insects.
    this.lantern.visible = u.strangerPresent && u.night > 0.25;
    if (this.lantern.visible) {
      const lPos = this.lantern.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < lPos.count; i++) {
        const a = time * (1.6 + (i % 5) * 0.35) + i * 2.4;
        const r = 0.28 + 0.3 * Math.abs(Math.sin(time * 0.7 + i));
        lPos.setXYZ(i,
          STRANGER.x + Math.cos(a) * r,
          1.15 + Math.sin(time * 2.3 + i * 1.7) * 0.32,
          STRANGER.z - 0.7 + Math.sin(a) * r);
      }
      lPos.needsUpdate = true;
      drawCalls++;
    }

    // Birds: dawn/dusk flight lines, perched in rain/midday, flush close.
    const activeBirds = Math.min(this.birds.length, Math.max(2, Math.round(this.birds.length * prof.birds)));
    this.birdBody.count = activeBirds;
    this.birdWings.count = activeBirds * 2;
    const dim = 1 - u.night * 0.72;
    this.birdMat.color.setRGB(dim, dim, dim * 1.04);
    const flyCentreX = Math.sin(time * 0.016) * 34;
    const flyCentreZ = -26 + Math.cos(time * 0.011) * 12;
    for (let i = 0; i < activeBirds; i++) {
      const b = this.birds[i]!;
      const perchDist = Math.hypot(u.playerX - b.perch[0], u.playerZ - b.perch[2]);
      if (perchDist < 6.5 && atmo.birds > 0.25) b.flush = 7;
      b.flush = Math.max(0, b.flush - u.dt);
      const flying = b.flush > 0 || (i / Math.max(1, activeBirds)) < atmo.birds * 0.92;
      let x: number, y: number, z: number, yaw: number, flap: number;
      if (flying) {
        b.a += u.dt * b.sp * (0.8 + atmo.windSpeed * 0.45);
        const line = (i % 7 - 3) * 2.6;
        x = flyCentreX + Math.cos(b.a) * b.r + line * 0.6 + atmo.windX * atmo.gust * 2;
        z = flyCentreZ + Math.sin(b.a) * b.r * 0.55 + Math.abs(line) * 0.8;
        y = b.h + Math.sin(time * 0.9 + b.p) * 0.8 + atmo.gust * 0.7;
        yaw = Math.atan2(-Math.sin(b.a), Math.cos(b.a) * 0.55) + Math.PI / 2;
        flap = Math.sin(time * (6.5 + (i % 3)) + b.p) * (0.25 + atmo.birds * 0.5);
      } else {
        [x, y, z] = b.perch;
        y += Math.sin(time * 1.8 + b.p) * 0.02;
        yaw = b.p;
        flap = -0.92;
      }
      d.position.set(x, y, z);
      d.rotation.set(0, yaw, flying ? Math.sin(b.a) * 0.18 : 0);
      d.scale.setScalar(b.scale);
      d.updateMatrix();
      this.birdBody.setMatrixAt(i, d.matrix);
      for (let w = 0; w < 2; w++) {
        const side = w === 0 ? -1 : 1;
        const wingX = x + Math.cos(yaw) * side * 0.52 * b.scale;
        const wingZ = z - Math.sin(yaw) * side * 0.52 * b.scale;
        d.position.set(wingX, y + Math.sin(flap) * 0.34 * b.scale, wingZ);
        d.rotation.set(0, yaw, side * flap);
        d.scale.set(b.scale * (flying ? 1 : 0.34), 1, b.scale * (flying ? 1 : 0.7));
        d.updateMatrix();
        this.birdWings.setMatrixAt(i * 2 + w, d.matrix);
      }
    }
    this.birdBody.instanceMatrix.needsUpdate = true;
    this.birdWings.instanceMatrix.needsUpdate = true;
    drawCalls += 2;

    // Crabs work the mud at low tide; skippers hop the waterline.
    const crabActive = Math.min(this.crabSeeds.length, Math.round(this.crabSeeds.length * prof.crabs * clamp(0.75 - u.tide * 0.8, 0, 1)));
    this.crabs.count = crabActive;
    for (let i = 0; i < crabActive; i++) {
      const s = this.crabSeeds[i]!;
      const scuttle = Math.sin(time * 0.55 + s.p);
      const x = s.x + scuttle * 0.85;
      const z = s.z + Math.cos(time * 0.34 + s.p) * 0.3;
      d.position.set(x, ground(x, z) + 0.03 + Math.abs(Math.sin(time * 7 + s.p)) * 0.012, z);
      d.rotation.set(0, s.p + (scuttle > 0 ? 0.5 : -0.5), Math.sin(time * 2.2 + s.p) * 0.06);
      d.scale.setScalar(s.s);
      d.updateMatrix();
      this.crabs.setMatrixAt(i, d.matrix);
    }
    if (crabActive) { this.crabs.instanceMatrix.needsUpdate = true; drawCalls++; }

    const skipActive = Math.min(this.skipSeeds.length, Math.round(this.skipSeeds.length * prof.skippers * clamp(0.9 - Math.abs(u.tide) * 0.55, 0, 1)));
    this.skippers.count = skipActive;
    for (let i = 0; i < skipActive; i++) {
      const s = this.skipSeeds[i]!;
      const hop = Math.max(0, Math.sin(time * 1.15 + s.p)) ** 6;
      const x = s.x + Math.sin(time * 0.21 + s.p) * 1.3;
      const z = s.z + Math.cos(time * 0.17 + s.p) * 0.5;
      d.position.set(x, Math.max(ground(x, z), u.tide - 0.04) + 0.03 + hop * 0.22, z);
      d.rotation.set(-hop * 0.5, s.p + Math.sin(time * 0.21 + s.p), 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.skippers.setMatrixAt(i, d.matrix);
    }
    if (skipActive) { this.skippers.instanceMatrix.needsUpdate = true; drawCalls++; }

    // Bait schools wander the channel; a boil draws one school toward
    // (never onto) the lure — a cue, not a guarantee.
    const baitActive = Math.round(this.baitSeeds.length * clamp(prof.bait, 0, 1) * (0.35 + atmo.bait * 0.65));
    this.bait.count = baitActive;
    this.schoolCentres.forEach((c, i) => {
      const homeX = [-9, 7, -2][i]!, homeZ = [1, -6, 8][i]!;
      let tx = homeX + Math.sin(time * 0.07 + i * 2.2) * 6 + atmo.windX * atmo.windSpeed * 1.2;
      let tz = homeZ + Math.cos(time * 0.055 + i * 1.7) * 3.5;
      if (i === 0 && u.lure && u.boil > 0.03) {
        tx = tx + (u.lure.x - tx) * u.boil * 0.55;
        tz = tz + (u.lure.z - tz) * u.boil * 0.55;
      }
      c.x += (tx - c.x) * Math.min(1, u.dt * 0.5);
      c.z += (tz - c.z) * Math.min(1, u.dt * 0.5);
    });
    for (let i = 0; i < baitActive; i++) {
      const s = this.baitSeeds[i]!;
      const c = this.schoolCentres[s.school]!;
      const a = s.a + time * (0.55 + u.boil * 0.9);
      const r = s.r * (1 - u.boil * 0.35);
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r * 0.62;
      const jump = u.boil > 0.25 ? Math.max(0, Math.sin(time * 5 + s.p)) ** 8 * u.boil * 0.16 : 0;
      d.position.set(x, u.tide - 0.13 + Math.sin(time * 2.4 + s.p) * 0.035 + jump, z);
      d.rotation.set(0, -a + Math.PI / 2, Math.sin(time * 9 + s.p) * 0.35);
      d.scale.setScalar(0.85 + (i % 5) * 0.09);
      d.updateMatrix();
      this.bait.setMatrixAt(i, d.matrix);
    }
    if (baitActive) { this.bait.instanceMatrix.needsUpdate = true; drawCalls++; }

    const dimActive = Math.round(this.dimples.instanceMatrix.count
      ? (this.quality.name === 'low' ? 18 : this.quality.name === 'medium' ? 28 : this.quality.name === 'cinematic' ? 52 : 40)
      : 0);
    const dimShow = Math.round(dimActive * clamp(atmo.bait + u.boil * 0.7, 0, 1));
    this.dimples.count = dimShow;
    this.dimpleMat.opacity = 0.14 + atmo.bait * 0.2 + u.boil * 0.3;
    for (let i = 0; i < dimShow; i++) {
      const c = this.schoolCentres[i % 3]!;
      const a = i * 2.399 + time * 0.4;
      const r = 0.5 + (i % 7) * 0.34;
      const pulse = 0.7 + 0.55 * Math.abs(Math.sin(time * (1.1 + u.boil) + i * 1.3));
      d.position.set(c.x + Math.cos(a) * r, u.tide + 0.025, c.z + Math.sin(a) * r * 0.62);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(pulse * (1 + u.boil * 0.7));
      d.updateMatrix();
      this.dimples.setMatrixAt(i, d.matrix);
    }
    if (dimShow) { this.dimples.instanceMatrix.needsUpdate = true; drawCalls++; }

    this.stats = {
      particles: this.pointSeeds.length + (this.drip.visible ? this.dripSeeds.length : 0)
        + (this.lantern.visible ? 34 : 0),
      birds: activeBirds, crabs: crabActive, mudskippers: skipActive,
      baitfish: baitActive, clouds: this.cloudSeeds.length,
      mist: this.mist.visible ? this.mistSeeds.length : 0,
      drawCalls,
    };
  }
}
