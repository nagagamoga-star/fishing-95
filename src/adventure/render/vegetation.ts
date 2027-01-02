/**
 * Phase 3 vegetation + shoreline detail.
 *
 * Habitat-driven procedural placement (elevation / depth / zone, seeded
 * so every load grows the same estuary) rendered as a handful of
 * InstancedMeshes per location. No new assets: geometry is generated,
 * textures are the bark/leaf maps the scene already loads.
 *
 * Techniques adapted from open-source research (see evidence README):
 * seeded species variation + LOD thinking from dgreenheck/ez-tree
 * (MIT), instanced wind-blown blades from RetherSzu/zephyr (MIT).
 * No code or assets copied; both are rejected as dependencies
 * (ez-tree grows temperate trees, not prop-root mangroves; zephyr is
 * a React Three Fiber showcase).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from '../sim/terrain';
import { clamp } from '../sim/math';
import type { LocationStyle } from '../sim/locations';
import type { Quality, QualityName } from './quality';
import { applySurface } from './materials';

export type HabitatKind =
  | 'pneumatophore' | 'reed' | 'grass' | 'duneGrass' | 'submerged'
  | 'shell' | 'crabHole' | 'tidalPool' | 'mudPatch' | 'driftwood'
  | 'rock' | 'shrub' | 'pandanus' | 'lily';

export interface VegetationProfile {
  /** Base instance counts at high quality; scaled by tier. */
  counts: Partial<Record<HabitatKind, number>>;
  /** Mangrove fringe strength: 1 full forest, 0 none. */
  mangrove: number;
}

const PROFILES: Record<LocationStyle, VegetationProfile> = {
  estuary: {
    mangrove: 1,
    counts: { pneumatophore: 320, reed: 220, grass: 160, submerged: 180, shell: 90, crabHole: 130, tidalPool: 14, mudPatch: 46, driftwood: 16, rock: 22, shrub: 26 },
  },
  rocks: {
    mangrove: 0,
    counts: { grass: 70, submerged: 60, shell: 70, tidalPool: 18, driftwood: 6, rock: 90, shrub: 34, pandanus: 7 },
  },
  jetty: {
    mangrove: 0,
    counts: { duneGrass: 120, grass: 60, shell: 50, driftwood: 5, rock: 26, shrub: 18, pandanus: 9 },
  },
  weir: {
    mangrove: 0,
    counts: { reed: 320, grass: 240, submerged: 260, lily: 70, driftwood: 14, rock: 30, shrub: 40, mudPatch: 18 },
  },
  beach: {
    mangrove: 0.18,
    counts: { pneumatophore: 90, duneGrass: 300, grass: 90, submerged: 80, shell: 150, crabHole: 90, tidalPool: 20, mudPatch: 22, driftwood: 18, rock: 18, shrub: 30, pandanus: 12 },
  },
  breakwater: {
    mangrove: 0.3,
    counts: { pneumatophore: 140, reed: 90, grass: 60, submerged: 90, shell: 40, crabHole: 50, tidalPool: 8, mudPatch: 26, driftwood: 8, rock: 80, shrub: 22 },
  },
};

export function vegetationProfile(style: LocationStyle): VegetationProfile {
  return PROFILES[style];
}

/** Tier scaling: phone-low keeps the habitat read at ~45% density and
 *  no wind shader work; cinematic grows a little denser. */
export function vegetationScale(name: QualityName): number {
  return name === 'low' ? 0.45 : name === 'medium' ? 0.75 : name === 'cinematic' ? 1.25 : 1;
}

export function windStrengthFor(name: QualityName, weather: string): number {
  if (name === 'low') return 0;
  const base = weather === 'storm' ? 1.6 : weather === 'rain' ? 1.15 : weather === 'cloud' ? 0.8 : 0.62;
  return base * (name === 'medium' ? 0.75 : 1);
}

/** Deterministic RNG so the estuary is the same place every visit. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Zone { x: [number, number]; z: [number, number]; y: [number, number] }

/**
 * Where each habitat belongs, by elevation/depth rather than scatter:
 * pneumatophores in the intertidal mud, reeds at the waterline,
 * shells/crab holes on the strandline, submerged blades in shallows.
 * y is ground height; water sits near y=0.
 */
const ZONES: Record<HabitatKind, Zone> = {
  pneumatophore: { x: [-46, 46], z: [-20, 13], y: [-0.42, 0.28] },
  reed: { x: [-42, 42], z: [-14, 15.5], y: [-0.28, 0.3] },
  grass: { x: [-34, 34], z: [13, 30], y: [0.32, 1.6] },
  duneGrass: { x: [-30, 30], z: [15, 27], y: [0.4, 1.7] },
  submerged: { x: [-36, 36], z: [-16, 13], y: [-1.05, -0.12] },
  shell: { x: [-28, 28], z: [10, 19], y: [0.04, 0.75] },
  crabHole: { x: [-34, 34], z: [-12, 16.5], y: [-0.05, 0.55] },
  tidalPool: { x: [-30, 30], z: [8, 17.5], y: [-0.05, 0.42] },
  mudPatch: { x: [-40, 40], z: [-16, 16], y: [-0.35, 0.4] },
  driftwood: { x: [-30, 30], z: [9, 18.5], y: [0.02, 0.8] },
  rock: { x: [-34, 34], z: [-6, 18], y: [-0.3, 0.9] },
  shrub: { x: [-34, 34], z: [14, 29], y: [0.4, 1.8] },
  pandanus: { x: [-28, 28], z: [14.5, 24], y: [0.45, 1.6] },
  lily: { x: [-30, 18], z: [-6, 11], y: [-1.1, -0.25] },
};

/** Style tweaks: beach/creek mangrove fringe lives on the creek side,
 *  weir reeds hug the bank, rock pools sit on the point. */
function zoneFor(kind: HabitatKind, style: LocationStyle): Zone {
  const z = ZONES[kind];
  if (kind === 'pneumatophore' && style === 'beach') return { ...z, x: [-30, -6] };
  if (kind === 'pneumatophore' && style === 'breakwater') return { ...z, x: [-24, 16], z: [-10, 10] };
  if (kind === 'reed' && style === 'weir') return { ...z, z: [6, 15.5] };
  if (kind === 'rock' && (style === 'rocks' || style === 'breakwater')) return { ...z, x: [-24, 6], z: [-4, 14] };
  if (kind === 'tidalPool' && style === 'rocks') return { ...z, x: [-22, 2], z: [4, 14] };
  return z;
}

export interface HabitatPoint { x: number; z: number; y: number; rot: number; scale: number; tint: number }

/**
 * Sample habitat points by rejection against ground height, with a
 * clumping pass: half the points cluster near earlier points, the way
 * reeds, pegs and shells actually gather. Pure and testable.
 */
export function sampleHabitat(kind: HabitatKind, style: LocationStyle, count: number, seed: number): HabitatPoint[] {
  const zone = zoneFor(kind, style);
  const rng = seededRng(seed);
  const out: HabitatPoint[] = [];
  let attempts = 0;
  while (out.length < count && attempts < count * 60 + 200) {
    attempts++;
    let x: number, z: number;
    if (out.length > 4 && rng() < 0.5) {
      const c = out[Math.floor(rng() * out.length)]!;
      const a = rng() * Math.PI * 2, r = Math.pow(rng(), 1.6) * 2.6;
      x = c.x + Math.cos(a) * r; z = c.z + Math.sin(a) * r * 0.7;
    } else {
      x = zone.x[0] + rng() * (zone.x[1] - zone.x[0]);
      z = zone.z[0] + rng() * (zone.z[1] - zone.z[0]);
    }
    if (x < zone.x[0] - 2 || x > zone.x[1] + 2 || z < zone.z[0] - 2 || z > zone.z[1] + 2) continue;
    const y = ground(x, z);
    if (y < zone.y[0] || y > zone.y[1]) continue;
    // Keep the playable spit, jetty approach and kayak launch clear of
    // anything bigger than a shell.
    if (kind !== 'shell' && kind !== 'crabHole' && x > -14.5 && x < 9 && z > 12.5 && z < 21 && style === 'estuary') continue;
    out.push({ x, z, y, rot: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.75, tint: rng() });
  }
  return out;
}

/** Vertex-shader wind: displacement grows with height, phase comes
 *  from the instance position so neighbours do not sway in lockstep. */
export const WIND_DIR = { value: new THREE.Vector2(0.6, 0.8) };

export function applyWind(mat: THREE.MeshStandardMaterial, time: { value: number }, strength: { value: number }, height = 1): void {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uWindTime = time;
    shader.uniforms.uWindStrength = strength;
    shader.uniforms.uWindDir = WIND_DIR;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime; uniform float uWindStrength; uniform vec2 uWindDir;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float hgt = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.0);
          vec2 phasePos = vec2(0.0);
          #ifdef USE_INSTANCING
            phasePos = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          #endif
          float ph = phasePos.x * 0.35 + phasePos.y * 0.23;
          float gust = 0.65 + 0.35 * sin(uWindTime * 0.45 + phasePos.x * 0.08);
          float sway = sin(uWindTime * 1.6 + ph + position.y * 1.4) * 0.055
                     + sin(uWindTime * 3.1 + ph * 1.7) * 0.018;
          transformed.xz += uWindDir * sway * hgt * hgt * uWindStrength * gust;
        }`);
  };
  mat.customProgramCacheKey = () => `wind-${height}`;
}

/** Waterline staining for bark/roots: dark wet band + algae line,
 *  driven by world height so it meets the Phase 2 water correctly. */
export function applyWaterline(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wlWorld = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wlWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vWorldY = wlWorld.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wet = smoothstep(0.34, 0.02, vWorldY);
        float algae = smoothstep(0.52, 0.3, vWorldY) * smoothstep(0.02, 0.16, vWorldY);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.4, 0.34), wet * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.28, 0.14), algae * 0.45);`);
  };
  mat.customProgramCacheKey = () => 'waterline';
}

function paint(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number]): THREE.BufferGeometry {
  const pos = geo.attributes.position!;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

const BARK: [number, number, number] = [0.42, 0.31, 0.21];
const BARK_DARK: [number, number, number] = [0.23, 0.17, 0.12];

/** Tapered tube along a quadratic curve — prop roots, aerial roots,
 *  driftwood limbs. Vertex colour darkens toward the wet base. */
function taperedTube(a: THREE.Vector3, ctrl: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, segs = 5, radial = 4): THREE.BufferGeometry {
  const curve = new THREE.QuadraticBezierCurve3(a, ctrl, b);
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const side = new THREE.Vector3().crossVectors(tan, up);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0); else side.normalize();
    const nrm = new THREE.Vector3().crossVectors(side, tan).normalize();
    const r = r0 + (r1 - r0) * t;
    const wet = clamp(1 - p.y / 0.55, 0, 1);
    const c: [number, number, number] = [
      BARK[0] + (BARK_DARK[0] - BARK[0]) * wet,
      BARK[1] + (BARK_DARK[1] - BARK[1]) * wet,
      BARK[2] + (BARK_DARK[2] - BARK[2]) * wet,
    ];
    for (let k = 0; k <= radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const dir = side.clone().multiplyScalar(Math.cos(ang)).add(nrm.clone().multiplyScalar(Math.sin(ang)));
      pos.push(p.x + dir.x * r, p.y + dir.y * r, p.z + dir.z * r);
      norm.push(dir.x, dir.y, dir.z);
      uv.push(k / radial, t * 2);
      col.push(c[0], c[1], c[2]);
    }
  }
  for (let s = 0; s < segs; s++) for (let k = 0; k < radial; k++) {
    const i0 = s * (radial + 1) + k, i1 = i0 + radial + 1;
    idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/** One mangrove root system: arching prop roots, a few aerial drops,
 *  trunk flare. Instanced at every tree with varied scale/rotation. */
function rootClusterGeometry(seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const arches = 7;
  for (let i = 0; i < arches; i++) {
    const a = (i / arches) * Math.PI * 2 + rng() * 0.5;
    const reach = 0.85 + rng() * 0.65;
    const top = 0.95 + rng() * 0.55;
    parts.push(taperedTube(
      new THREE.Vector3(Math.cos(a) * 0.14, top, Math.sin(a) * 0.14),
      new THREE.Vector3(Math.cos(a) * reach * 0.72, top * 0.72, Math.sin(a) * reach * 0.72),
      new THREE.Vector3(Math.cos(a) * reach, -0.34, Math.sin(a) * reach),
      0.045, 0.026,
    ));
    // Secondary brace root splitting off the arch.
    if (i % 2 === 0) {
      const a2 = a + 0.45 + rng() * 0.3;
      parts.push(taperedTube(
        new THREE.Vector3(Math.cos(a) * reach * 0.55, top * 0.52, Math.sin(a) * reach * 0.55),
        new THREE.Vector3(Math.cos(a2) * reach * 0.85, top * 0.3, Math.sin(a2) * reach * 0.85),
        new THREE.Vector3(Math.cos(a2) * reach * 1.05, -0.34, Math.sin(a2) * reach * 1.05),
        0.028, 0.018,
      ));
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2, r = 0.5 + rng() * 0.7;
    parts.push(taperedTube(
      new THREE.Vector3(Math.cos(a) * r * 0.6, 1.5 + rng() * 0.5, Math.sin(a) * r * 0.6),
      new THREE.Vector3(Math.cos(a) * r, 0.8, Math.sin(a) * r),
      new THREE.Vector3(Math.cos(a) * r * 1.08, -0.34, Math.sin(a) * r * 1.08),
      0.02, 0.014,
    ));
  }
  const flare = new THREE.CylinderGeometry(0.17, 0.34, 0.85, 7);
  flare.translate(0, 0.55, 0);
  paint(flare, (_x, y) => {
    const wet = clamp(1 - y / 0.7, 0, 1);
    return [BARK[0] + (BARK_DARK[0] - BARK[0]) * wet, BARK[1] + (BARK_DARK[1] - BARK[1]) * wet, BARK[2] + (BARK_DARK[2] - BARK[2]) * wet];
  });
  parts.push(flare);
  return mergeGeometries(parts)!;
}

function spikeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.008, 0.03, 0.34, 4);
  geo.translate(0, 0.16, 0);
  return paint(geo, (_x, y) => {
    const t = clamp(y / 0.37, 0, 1);
    return [0.2 + t * 0.16, 0.16 + t * 0.12, 0.12 + t * 0.08];
  });
}

/** Crossed leaf cards — canopy infill that breaks up the GLB silhouette. */
function leafClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.5, 1.05, 1, 1);
    p.rotateY((i / 3) * Math.PI);
    p.rotateX(0.35);
    paint(p, (_x, y) => {
      const t = clamp(y + 0.55, 0, 1);
      return [0.72 + t * 0.38, 0.85 + t * 0.3, 0.62 + t * 0.3];
    });
    parts.push(p);
  }
  return mergeGeometries(parts)!;
}

/** Tapered blade tuft: reeds, grass, dune spinifex, submerged weed. */
function bladeTuftGeometry(blades: number, height: number, spread: number, seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let v = 0;
  for (let i = 0; i < blades; i++) {
    const a = rng() * Math.PI * 2;
    const bx = Math.cos(a) * spread * rng(), bz = Math.sin(a) * spread * rng();
    const lean = 0.12 + rng() * 0.3;
    const lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    const h = height * (0.7 + rng() * 0.6);
    const w = 0.02 + rng() * 0.014;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const dry = rng();
    const base: [number, number, number] = [0.2 + dry * 0.14, 0.3 + dry * 0.1, 0.13];
    const tip: [number, number, number] = [0.34 + dry * 0.3, 0.44 + dry * 0.18, 0.2 + dry * 0.1];
    // Two-segment blade so it bends instead of spearing straight up.
    const rows: [number, number, number, number][] = [
      [bx, 0, bz, 1], [bx + lx * h * 0.3, h * 0.55, bz + lz * h * 0.3, 0.62], [bx + lx * h, h, bz + lz * h, 0.08],
    ];
    rows.forEach(([x, y, z, ws], r) => {
      const t = r / 2;
      const c: [number, number, number] = [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t, base[2] + (tip[2] - base[2]) * t];
      pos.push(x - px * ws, y, z - pz * ws, x + px * ws, y, z + pz * ws);
      norm.push(0, 0.4, 1, 0, 0.4, 1);
      uv.push(0, t, 1, t);
      col.push(...c, ...c);
    });
    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2, v + 2, v + 3, v + 4, v + 3, v + 5, v + 4);
    v += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

function shellGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.055, 6, 4);
  geo.scale(1.35, 0.38, 1);
  return paint(geo, (x) => {
    const band = 0.85 + 0.3 * Math.sin(x * 90);
    return [band, band * 0.92, band * 0.8];
  });
}

function crabHoleGeometry(): THREE.BufferGeometry {
  const disc = new THREE.CircleGeometry(0.075, 9);
  disc.rotateX(-Math.PI / 2); disc.translate(0, 0.012, 0);
  paint(disc, () => [0.13, 0.1, 0.07]);
  const rim = new THREE.TorusGeometry(0.085, 0.028, 5, 10);
  rim.rotateX(Math.PI / 2); rim.scale(1, 1, 0.45); rim.translate(0, 0.015, 0);
  paint(rim, () => [0.48, 0.39, 0.28]);
  return mergeGeometries([disc, rim])!;
}

function irregularDisc(radius: number, seed: number, jitter = 0.35): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const geo = new THREE.CircleGeometry(radius, 11);
  const pos = geo.attributes.position!;
  for (let i = 1; i < pos.count; i++) {
    const s = 1 - jitter / 2 + rng() * jitter;
    pos.setXY(i, pos.getX(i) * s, pos.getY(i) * s);
  }
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function driftwoodGeometry(seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const main = taperedTube(
    new THREE.Vector3(-0.95, 0.1, 0), new THREE.Vector3(-0.1, 0.22 + rng() * 0.12, 0.16), new THREE.Vector3(0.95, 0.09, -0.05),
    0.085, 0.045, 8, 6,
  );
  // Sun-bleached grey over the bark browns.
  paint(main, (_x, y) => [0.55 + y * 0.4, 0.5 + y * 0.34, 0.44 + y * 0.26]);
  parts.push(main);
  for (let i = 0; i < 3; i++) {
    const x0 = -0.5 + i * 0.45;
    const branch = taperedTube(
      new THREE.Vector3(x0, 0.16, 0.05), new THREE.Vector3(x0 + 0.25, 0.34, 0.3), new THREE.Vector3(x0 + 0.55, 0.2, 0.52),
      0.035, 0.016, 5, 5,
    );
    paint(branch, () => [0.58, 0.53, 0.46]);
    parts.push(branch);
  }
  return mergeGeometries(parts)!;
}

function rockGeometry(seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const geo = new THREE.DodecahedronGeometry(0.42, 0);
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.78 + rng() * 0.45;
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.72, pos.getZ(i) * s);
  }
  geo.computeVertexNormals();
  return paint(geo, (_x, y) => {
    const wet = clamp(0.5 - y, 0, 1);
    const algae = clamp(1 - Math.abs(y - 0.02) * 4, 0, 1);
    return [
      0.46 - wet * 0.2 - algae * 0.12,
      0.43 - wet * 0.18 - algae * 0.02,
      0.39 - wet * 0.15 - algae * 0.14,
    ];
  });
}

function shrubGeometry(seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const blob = new THREE.IcosahedronGeometry(0.42 + rng() * 0.25, 0);
    const pos = blob.attributes.position!;
    for (let k = 0; k < pos.count; k++) {
      const s = 0.82 + rng() * 0.36;
      pos.setXYZ(k, pos.getX(k) * s, pos.getY(k) * s * 0.68, pos.getZ(k) * s);
    }
    blob.translate((rng() - 0.5) * 0.7, 0.34 + rng() * 0.25, (rng() - 0.5) * 0.7);
    blob.computeVertexNormals();
    paint(blob, (_x, y) => {
      const t = clamp(y, 0, 1);
      return [0.3 + t * 0.22, 0.42 + t * 0.26, 0.24 + t * 0.14];
    });
    parts.push(blob);
  }
  return mergeGeometries(parts)!;
}

/** Pandanus: ringed trunk + radiating strap leaves, one vertex-coloured
 *  geometry so it instances in a single draw. */
function pandanusGeometry(seed: number): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const trunk = new THREE.CylinderGeometry(0.09, 0.15, 2.3, 7);
  trunk.translate(0, 1.15, 0);
  paint(trunk, (_x, y) => {
    const ring = 0.85 + 0.3 * Math.sin(y * 22);
    return [0.48 * ring, 0.4 * ring, 0.3 * ring];
  });
  const parts: THREE.BufferGeometry[] = [trunk];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng();
    parts.push(taperedTube(
      new THREE.Vector3(0, 0.75, 0),
      new THREE.Vector3(Math.cos(a) * 0.4, 0.35, Math.sin(a) * 0.4),
      new THREE.Vector3(Math.cos(a) * 0.62, -0.1, Math.sin(a) * 0.62),
      0.035, 0.02, 5, 5,
    ));
  }
  const crown = bladeTuftGeometry(26, 1.5, 0.34, seed + 7);
  crown.translate(0, 2.25, 0);
  parts.push(crown);
  return mergeGeometries(parts)!;
}

function lilyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(0.24, 12, 0.35, Math.PI * 1.82);
  geo.rotateX(-Math.PI / 2);
  return paint(geo, (x, _y, z) => {
    const r = clamp(Math.hypot(x, z) / 0.24, 0, 1);
    return [0.16 + r * 0.2, 0.34 + r * 0.24, 0.16 + r * 0.1];
  });
}

export interface MangroveTransform { x: number; z: number; y: number; scale: number; rot: number; fringe: boolean; sparseVisible: boolean }

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

function instanced(
  geo: THREE.BufferGeometry, mat: THREE.Material, points: HabitatPoint[],
  opts: { yOff?: number; scaleY?: number; cast?: boolean; receive?: boolean; tint?: (p: HabitatPoint) => THREE.Color; flatY?: boolean } = {},
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, points.length));
  points.forEach((p, i) => {
    dummy.position.set(p.x, p.y + (opts.yOff ?? 0), p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.scale, p.scale * (opts.scaleY ?? 1), p.scale * (opts.flatY ? 0.72 + p.tint * 0.5 : 1));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (opts.tint) mesh.setColorAt(i, opts.tint(p));
  });
  mesh.count = points.length;
  mesh.castShadow = !!opts.cast;
  mesh.receiveShadow = opts.receive !== false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/** Procedural leaf-cluster alpha texture: dozens of small elliptical
 *  mangrove leaves with pale undersides, generated once, no download. */
function leafClusterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rng = seededRng(4242);
  for (let i = 0; i < 150; i++) {
    const x = 18 + rng() * 220, y = 18 + rng() * 220;
    const len = 20 + rng() * 26, wid = len * (0.32 + rng() * 0.14);
    const ang = rng() * Math.PI * 2;
    const pale = rng() < 0.22;
    g.save(); g.translate(x, y); g.rotate(ang);
    const grad = g.createLinearGradient(0, -len / 2, 0, len / 2);
    if (pale) { grad.addColorStop(0, '#9db98a'); grad.addColorStop(1, '#6f8f5e'); }
    else { grad.addColorStop(0, '#4d8a34'); grad.addColorStop(0.55, '#2f6b26'); grad.addColorStop(1, '#1f5220'); }
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -len / 2);
    g.quadraticCurveTo(wid, -len * 0.12, 0, len / 2);
    g.quadraticCurveTo(-wid, -len * 0.12, 0, -len / 2);
    g.fill();
    g.strokeStyle = 'rgba(220,240,190,0.5)'; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(0, -len / 2); g.lineTo(0, len / 2); g.stroke();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class VegetationSystem {
  readonly group = new THREE.Group();
  private readonly byLocation = new Map<string, THREE.Group>();
  private readonly mangroveAll = new THREE.Group();
  private readonly mangroveFringe = new THREE.Group();
  readonly windTime = { value: 0 };
  readonly windStrength = { value: 0 };
  /** Instance totals per location, for evidence/metrics. */
  readonly counts: Record<string, number> = {};

  constructor(
    private readonly quality: Quality,
    mangroves: MangroveTransform[],
    barkTex: THREE.Texture | null,
    leafTex: THREE.Texture | null,
  ) {
    const scale = vegetationScale(quality.name);
    const shadows = quality.shadows;

    const rootMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: barkTex ?? undefined, roughness: 0.92 });
    applyWaterline(rootMat);
    applySurface(rootMat, 'bark', quality.name, { keepRoughness: true });
    const leafMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: leafClusterTexture(), roughness: 0.66, side: THREE.DoubleSide,
      alphaTest: 0.32, emissive: 0x2e5c1e, emissiveIntensity: 0.16,
    });
    void leafTex; // single-leaf map would read as one giant leaf on a card
    applyWind(leafMat, this.windTime, this.windStrength, 1.1);
    applySurface(leafMat, 'leaf', quality.name, { keepRoughness: true });
    this.leafMat = leafMat;

    // Mangrove augmentation: prop-root systems + canopy infill at every
    // GLB tree. Two groups so sparse-fringe locations never show roots
    // for hidden trees.
    const rootGeo = rootClusterGeometry(101);
    const rootGeo2 = rootClusterGeometry(202);
    const canopyGeo = leafClusterGeometry();
    const buildAugment = (trees: MangroveTransform[], target: THREE.Group) => {
      const roots: HabitatPoint[] = trees.map((t, i) => ({ x: t.x, z: t.z, y: t.y - 0.05, rot: t.rot + i * 1.3, scale: t.scale * 0.88, tint: (i % 7) / 7 }));
      target.add(instanced(rootGeo, rootMat, roots.filter((_, i) => i % 2 === 0), { cast: shadows }));
      target.add(instanced(rootGeo2, rootMat, roots.filter((_, i) => i % 2 === 1), { cast: shadows }));
      const canopy: HabitatPoint[] = [];
      const rng = seededRng(303);
      const perTree = quality.name === 'low' ? 2 : quality.name === 'medium' ? 4 : 5;
      for (const t of trees) {
        for (let i = 0; i < perTree; i++) {
          const a = rng() * Math.PI * 2, r = (0.7 + rng() * 1.5) * t.scale;
          canopy.push({
            x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r,
            y: t.y + (2.3 + rng() * 1.7) * t.scale,
            rot: rng() * Math.PI * 2, scale: (0.85 + rng() * 0.9) * t.scale, tint: rng(),
          });
        }
      }
      target.add(instanced(canopyGeo, leafMat, canopy, {
        tint: (p) => tmpColor.setHSL(0.29 + p.tint * 0.05, 0.38, 0.34 + p.tint * 0.2).clone(),
      }));
    };
    buildAugment(mangroves, this.mangroveAll);
    buildAugment(mangroves.filter((t) => t.sparseVisible), this.mangroveFringe);
    this.group.add(this.mangroveAll, this.mangroveFringe);

    // Shared habitat materials/geometries.
    const bladeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    applyWind(bladeMat, this.windTime, this.windStrength, 0.8);
    const submergedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    applyWind(submergedMat, this.windTime, this.windStrength, 0.7);
    const spikeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    applyWaterline(spikeMat);
    const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const holeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const poolMat = new THREE.MeshStandardMaterial({ color: 0x4d7d84, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.86 });
    const mudMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.98, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const driftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, flatShading: true });
    applyWaterline(rockMat);
    const shrubMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const pandanusMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
    applyWind(pandanusMat, this.windTime, this.windStrength, 3.4);
    const lilyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
    // Phase 4 surfaces over the instanced habitat materials (shared,
    // so detail/wetness cost no extra draw calls).
    applySurface(bladeMat, 'leaf', quality.name, { keepRoughness: true });
    applySurface(submergedMat, 'leaf', quality.name, { keepRoughness: true, dry: true });
    applySurface(spikeMat, 'bark', quality.name, { keepRoughness: true });
    applySurface(shellMat, 'shell', quality.name, { keepRoughness: true });
    applySurface(holeMat, 'mud', quality.name, { keepRoughness: true });
    applySurface(mudMat, 'mud', quality.name, { keepRoughness: true });
    applySurface(driftMat, 'timber', quality.name, { keepRoughness: true });
    applySurface(rockMat, 'rock', quality.name, { keepRoughness: true });
    applySurface(shrubMat, 'leaf', quality.name, { keepRoughness: true });
    applySurface(pandanusMat, 'leaf', quality.name, { keepRoughness: true });
    applySurface(lilyMat, 'leaf', quality.name, { keepRoughness: true });

    const geos: Record<HabitatKind, THREE.BufferGeometry> = {
      pneumatophore: spikeGeometry(),
      reed: bladeTuftGeometry(7, 0.85, 0.16, 11),
      grass: bladeTuftGeometry(9, 0.42, 0.2, 22),
      duneGrass: bladeTuftGeometry(10, 0.38, 0.24, 33),
      submerged: bladeTuftGeometry(6, 0.62, 0.18, 44),
      shell: shellGeometry(),
      crabHole: crabHoleGeometry(),
      tidalPool: irregularDisc(0.85, 55, 0.5),
      mudPatch: irregularDisc(1.15, 66, 0.55),
      driftwood: driftwoodGeometry(77),
      rock: rockGeometry(88),
      shrub: shrubGeometry(99),
      pandanus: pandanusGeometry(111),
      lily: lilyGeometry(),
    };
    const mats: Record<HabitatKind, THREE.Material> = {
      pneumatophore: spikeMat, reed: bladeMat, grass: bladeMat, duneGrass: bladeMat,
      submerged: submergedMat, shell: shellMat, crabHole: holeMat, tidalPool: poolMat,
      mudPatch: mudMat, driftwood: driftMat, rock: rockMat, shrub: shrubMat,
      pandanus: pandanusMat, lily: lilyMat,
    };

    const locations: [string, LocationStyle][] = [
      ['saltwake', 'estuary'], ['kissing-point', 'rocks'], ['strand-jetty', 'jetty'],
      ['ross-weirs', 'weir'], ['balgal', 'beach'], ['bushland', 'beach'], ['ross-creek-wall', 'breakwater'],
    ];
    locations.forEach(([id, style], li) => {
      const grp = new THREE.Group();
      grp.visible = false;
      const profile = vegetationProfile(style);
      let total = 0;
      (Object.keys(profile.counts) as HabitatKind[]).forEach((kind, ki) => {
        const base = profile.counts[kind] ?? 0;
        const count = Math.round(base * scale);
        if (!count) return;
        const points = sampleHabitat(kind, style, count, 1000 + li * 131 + ki * 17);
        total += points.length;
        const opts: Parameters<typeof instanced>[3] = {};
        if (kind === 'tidalPool') { opts.yOff = 0.035; opts.flatY = true; }
        if (kind === 'mudPatch') { opts.yOff = 0.025; opts.flatY = true; }
        if (kind === 'lily') opts.yOff = 0.62; // float on the pool surface above the bed
        if (kind === 'submerged') opts.yOff = 0.02;
        if (kind === 'driftwood' || kind === 'rock' || kind === 'pandanus' || kind === 'shrub') opts.cast = shadows;
        if (kind === 'shell') opts.tint = (p) => tmpColor.setHSL(0.09 + p.tint * 0.06, 0.32, 0.72 + p.tint * 0.2).clone();
        if (kind === 'reed' || kind === 'grass' || kind === 'duneGrass')
          opts.tint = (p) => tmpColor.setHSL(0.24 + p.tint * 0.07, 0.38, 0.58 + p.tint * 0.24).clone();
        if (kind === 'submerged') opts.tint = (p) => tmpColor.setHSL(0.36, 0.45, 0.55 + p.tint * 0.3).clone();
        grp.add(instanced(geos[kind], mats[kind], points, opts));
      });
      this.counts[id] = total;
      this.byLocation.set(id, grp);
      this.group.add(grp);
    });
  }

  private leafMat: THREE.MeshStandardMaterial;

  /** Show one location's habitat; mangrove augmentation follows the
   *  same keep-fraction the GLB trees use. */
  setLocation(id: string, mangroveKeep: number): void {
    for (const [key, grp] of this.byLocation) grp.visible = key === id;
    this.mangroveAll.visible = mangroveKeep >= 1;
    this.mangroveFringe.visible = mangroveKeep > 0 && mangroveKeep < 1;
  }

  update(time: number, weather: string, canopyGlow: number): void {
    this.windTime.value = time;
    this.windStrength.value = windStrengthFor(this.quality.name, weather);
    this.leafMat.emissiveIntensity = canopyGlow;
  }
}
