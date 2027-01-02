/**
 * Phase 4 materials: shared procedural PBR detail + wetness.
 *
 * No downloaded texture sets. Each surface family gets two small
 * generated maps (tangent-space normal + packed AO/roughness) shared by
 * every material of that family, so believable micro-surface costs a
 * few hundred KB of GPU memory and zero download. Existing photo maps
 * (sand/mud/bark/leaf) stay as the albedo layer; this module adds the
 * detail normal, roughness variation, AO, wetness-by-tide/rain,
 * algae/salt banding, leaf undersides and distance detail fading.
 *
 * Research notes (licences checked, see evidence README): three.js
 * MeshStandardMaterial (MIT, already a dependency) is the PBR core;
 * Poly Haven / ambientCG CC0 sets were rejected as downloads (a single
 * 1K set outweighs the whole phone-low texture budget); Material Maker
 * (MIT) and FastNoiseLite (MIT) informed the periodic value-noise +
 * Sobel height-to-normal approach, reimplemented here in ~80 lines so
 * the maps tile seamlessly at any tier size.
 */
import * as THREE from 'three';
import type { QualityName } from './quality';

export type SurfaceKind =
  | 'sand' | 'mud' | 'bark' | 'leaf' | 'rock' | 'fabric' | 'skin'
  | 'plastic' | 'timber' | 'metal' | 'carbon' | 'cork' | 'shell' | 'rubber';

export interface SurfaceProfile {
  /** Procedural family whose generated maps this surface shares. */
  family: 'granular' | 'streak' | 'weave' | 'smooth' | 'vein';
  roughness: number;
  metalness: number;
  normalScale: number;
  /** Detail texture repeats across the surface UV space. */
  repeat: number;
  /** How strongly tide/rain wetness darkens + smooths this surface. */
  wettable: number;
  /** Algae band strength near the waterline (intertidal surfaces). */
  algae: number;
  /** Salt/dust crust strength on dry upper surfaces. */
  salt: number;
  envMapIntensity: number;
}

export const SURFACES: Record<SurfaceKind, SurfaceProfile> = {
  sand:    { family: 'granular', roughness: 0.94, metalness: 0,    normalScale: 0.55, repeat: 26, wettable: 1.0,  algae: 0.25, salt: 0.5,  envMapIntensity: 0.35 },
  mud:     { family: 'granular', roughness: 0.82, metalness: 0,    normalScale: 0.7,  repeat: 18, wettable: 1.0,  algae: 0.7,  salt: 0.15, envMapIntensity: 0.45 },
  bark:    { family: 'streak',   roughness: 0.9,  metalness: 0,    normalScale: 0.9,  repeat: 6,  wettable: 0.85, algae: 0.8,  salt: 0.2,  envMapIntensity: 0.3 },
  leaf:    { family: 'vein',     roughness: 0.58, metalness: 0,    normalScale: 0.3, repeat: 3,  wettable: 0.55, algae: 0,    salt: 0.1,  envMapIntensity: 0.5 },
  rock:    { family: 'granular', roughness: 0.88, metalness: 0.02, normalScale: 1.0,  repeat: 8,  wettable: 0.9,  algae: 0.75, salt: 0.45, envMapIntensity: 0.4 },
  fabric:  { family: 'weave',    roughness: 0.92, metalness: 0,    normalScale: 0.5,  repeat: 14, wettable: 0.7,  algae: 0,    salt: 0.25, envMapIntensity: 0.3 },
  skin:    { family: 'smooth',   roughness: 0.52, metalness: 0,    normalScale: 0.22, repeat: 10, wettable: 0.35, algae: 0,    salt: 0,    envMapIntensity: 0.65 },
  plastic: { family: 'smooth',   roughness: 0.38, metalness: 0.02, normalScale: 0.3,  repeat: 9,  wettable: 0.8,  algae: 0.3,  salt: 0.55, envMapIntensity: 0.8 },
  timber:  { family: 'streak',   roughness: 0.86, metalness: 0,    normalScale: 0.75, repeat: 5,  wettable: 0.85, algae: 0.65, salt: 0.4,  envMapIntensity: 0.35 },
  metal:   { family: 'smooth',   roughness: 0.3,  metalness: 0.9,  normalScale: 0.18, repeat: 12, wettable: 0.5,  algae: 0.2,  salt: 0.35, envMapIntensity: 1.1 },
  carbon:  { family: 'weave',    roughness: 0.34, metalness: 0.25, normalScale: 0.35, repeat: 20, wettable: 0.6,  algae: 0,    salt: 0.2,  envMapIntensity: 0.95 },
  cork:    { family: 'granular', roughness: 0.95, metalness: 0,    normalScale: 0.8,  repeat: 16, wettable: 0.75, algae: 0,    salt: 0.1,  envMapIntensity: 0.25 },
  shell:   { family: 'smooth',   roughness: 0.42, metalness: 0.05, normalScale: 0.4,  repeat: 7,  wettable: 0.85, algae: 0.35, salt: 0.3,  envMapIntensity: 0.85 },
  rubber:  { family: 'granular', roughness: 0.9,  metalness: 0,    normalScale: 0.5,  repeat: 18, wettable: 0.65, algae: 0,    salt: 0.3,  envMapIntensity: 0.3 },
};

/** Generated detail-map edge length per tier. Phone-low halves it. */
export function detailTextureSize(name: QualityName): number {
  return name === 'low' ? 128 : name === 'medium' ? 192 : 256;
}

/** GPU bytes for the shared detail set (5 families x normal+ORM, RGBA + mips). */
export function detailTextureBytes(name: QualityName): number {
  const s = detailTextureSize(name);
  return Math.round(5 * 2 * s * s * 4 * (4 / 3));
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth01 = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/**
 * Wetness 0..1 for a world height: saturated at/below the tide line,
 * drying through the splash band above it, plus rain wetting
 * everything it can reach. Mirrors the shader so tests can pin it.
 */
export function wetnessAt(worldY: number, waterY: number, rain: number): number {
  const tide = 1 - smooth01((worldY - waterY) / 0.55);
  return clamp01(Math.max(tide, clamp01(rain) * 0.75));
}

/** Algae band: strongest just above the waterline, gone when dry/high. */
export function algaeAt(worldY: number, waterY: number): number {
  const d = worldY - waterY;
  return smooth01((d + 0.12) / 0.18) * (1 - smooth01((d - 0.18) / 0.4));
}

/** Shared wetness uniforms, updated once per frame by the scene. */
export const WETNESS = {
  uWetWaterY: { value: 0 },
  uWetRain: { value: 0 },
};

/* ---- periodic value noise -> tileable height fields ---- */

function lattice(seed: number, period: number): Float32Array {
  const g = new Float32Array(period * period);
  let a = seed >>> 0;
  for (let i = 0; i < g.length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    g[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return g;
}

function sampleNoise(g: Float32Array, period: number, x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const at = (i: number, j: number) => g[(((j % period) + period) % period) * period + (((i % period) + period) % period)]!;
  return at(xi, yi) * (1 - u) * (1 - v) + at(xi + 1, yi) * u * (1 - v)
    + at(xi, yi + 1) * (1 - u) * v + at(xi + 1, yi + 1) * u * v;
}

function fbmPeriodic(seed: number, x: number, y: number, octaves: number): number {
  let sum = 0, amp = 0.5, period = 4;
  for (let o = 0; o < octaves; o++) {
    sum += amp * sampleNoise(lattice(seed + o * 101, period), period, x * period, y * period);
    amp *= 0.5; period *= 2;
  }
  return sum; // ~0..1
}

/** Height field per family, u/v in 0..1, tileable by construction. */
function heightAt(family: SurfaceProfile['family'], u: number, v: number): number {
  switch (family) {
    case 'granular': {
      const grain = fbmPeriodic(11, u, v, 5);
      const pits = Math.pow(fbmPeriodic(47, u, v, 4), 2.2);
      return grain * 0.65 + pits * 0.35;
    }
    case 'streak': {
      // Long vertical fibres/fissures: stretch noise along v.
      const fibre = fbmPeriodic(23, u * 6, v * 0.55, 4);
      const crack = Math.pow(1 - Math.abs(fbmPeriodic(31, u * 3, v * 0.4, 3) - 0.5) * 2, 3);
      return fibre * 0.7 + crack * 0.3;
    }
    case 'weave': {
      const warp = Math.sin(u * Math.PI * 2 * 24) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 2 * 24) * 0.5 + 0.5;
      const checker = (Math.floor(u * 24) + Math.floor(v * 24)) % 2 ? warp : weft;
      return checker * 0.75 + fbmPeriodic(53, u, v, 3) * 0.25;
    }
    case 'vein': {
      const midrib = Math.pow(1 - Math.abs(u - 0.5) * 2, 6);
      const veins = Math.pow(Math.abs(Math.sin((v * 14 + Math.abs(u - 0.5) * 3) * Math.PI)), 8);
      return 0.35 + midrib * 0.4 + veins * 0.15 + fbmPeriodic(67, u, v, 3) * 0.1;
    }
    case 'smooth':
    default:
      return 0.5 + (fbmPeriodic(71, u, v, 4) - 0.5) * 0.55
        + (fbmPeriodic(83, u * 3, v * 3, 3) - 0.5) * 0.18; // scuffs/pores
  }
}

interface DetailMaps { normal: THREE.DataTexture; orm: THREE.DataTexture }
const detailCache = new Map<string, DetailMaps>();

function detailMaps(family: SurfaceProfile['family'], size: number): DetailMaps {
  const key = `${family}-${size}`;
  const hit = detailCache.get(key);
  if (hit) return hit;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    heights[y * size + x] = heightAt(family, x / size, y / size);
  }
  const normalData = new Uint8Array(size * size * 4);
  const ormData = new Uint8Array(size * size * 4);
  const strength = family === 'smooth' ? 1.1 : 2.2;
  const hAt = (x: number, y: number) => heights[(((y % size) + size) % size) * size + (((x % size) + size) % size)]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    // Sobel height -> tangent-space normal (OpenGL +Y convention).
    const dx = (hAt(x + 1, y - 1) + 2 * hAt(x + 1, y) + hAt(x + 1, y + 1)
      - hAt(x - 1, y - 1) - 2 * hAt(x - 1, y) - hAt(x - 1, y + 1)) * strength;
    const dy = (hAt(x - 1, y + 1) + 2 * hAt(x, y + 1) + hAt(x + 1, y + 1)
      - hAt(x - 1, y - 1) - 2 * hAt(x, y - 1) - hAt(x + 1, y - 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    normalData[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
    normalData[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
    normalData[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
    normalData[i + 3] = 255;
    const h = heights[y * size + x]!;
    // ORM packing: R = AO (crevices darker), G = roughness variation,
    // B = height (kept for shore displacement experiments / debugging).
    ormData[i] = Math.round(clamp01(0.55 + h * 0.5) * 255);
    ormData[i + 1] = Math.round(clamp01(1.08 - h * 0.45) * 255);
    ormData[i + 2] = Math.round(clamp01(h) * 255);
    ormData[i + 3] = 255;
  }
  const make = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const maps = { normal: make(normalData), orm: make(ormData) };
  detailCache.set(key, maps);
  return maps;
}

export interface SurfaceOptions {
  /** Keep the material's existing roughness/metalness (photo-mapped GLB parts). */
  keepRoughness?: boolean;
  repeat?: number;
  normalScale?: number;
  /** Skip the wetness/algae/salt shader (e.g. underwater fish). */
  dry?: boolean;
}

/**
 * Dress a standard material as a Phase 4 surface: shared procedural
 * detail normal + AO/roughness variation, wetness by tide/rain,
 * algae/salt banding, leaf undersides, distance detail fade.
 * Composes with any existing onBeforeCompile (wind, waterline).
 */
export function applySurface(
  mat: THREE.MeshStandardMaterial,
  kind: SurfaceKind,
  quality: QualityName,
  opts: SurfaceOptions = {},
): THREE.MeshStandardMaterial {
  // Idempotent: shared/cloned materials can reach here twice (fisher
  // tint + Mara/stranger redress, scattered rock clones); injecting
  // the shader chunk twice is a compile error.
  if (mat.userData.surfKind) return mat;
  mat.userData.surfKind = kind;
  const p = SURFACES[kind];
  const maps = detailMaps(p.family, detailTextureSize(quality));
  const repeat = opts.repeat ?? p.repeat;
  const cloneTex = (t: THREE.DataTexture) => {
    const c = t.clone();
    c.repeat.set(repeat, repeat);
    c.needsUpdate = true;
    return c;
  };
  // Only add detail maps where the material has none of its own, so
  // photo normal maps (sand/mud/bark) remain the primary relief.
  if (!mat.normalMap) {
    mat.normalMap = cloneTex(maps.normal);
    const ns = opts.normalScale ?? p.normalScale;
    mat.normalScale = new THREE.Vector2(ns, ns);
  }
  if (!mat.roughnessMap) mat.roughnessMap = cloneTex(maps.orm);
  if (!mat.aoMap) { mat.aoMap = cloneTex(maps.orm); mat.aoMapIntensity = 0.55; }
  if (!opts.keepRoughness) { mat.roughness = p.roughness; mat.metalness = p.metalness; }
  mat.envMapIntensity = Math.max(mat.envMapIntensity || 0, p.envMapIntensity);

  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  const wet = opts.dry ? 0 : p.wettable;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uWetWaterY = WETNESS.uWetWaterY;
    shader.uniforms.uWetRain = WETNESS.uWetRain;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 surfWorld = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          surfWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vSurfWorld = surfWorld.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSurfWorld;
        uniform float uWetWaterY; uniform float uWetRain;
        float surfWet() {
          float tide = 1.0 - smoothstep(0.0, 0.55, vSurfWorld.y - uWetWaterY);
          return clamp(max(tide, uWetRain * 0.75) * ${wet.toFixed(2)}, 0.0, 1.0);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float w = surfWet();
          // Wet surfaces darken and saturate; algae greens the tide band;
          // salt/dust pales dry upper faces. Broken by world-space noise
          // so bands never read as painted stripes.
          vec2 bnCell = floor(vSurfWorld.xz * 1.7);
          vec2 bnFrac = fract(vSurfWorld.xz * 1.7);
          vec2 bnSmooth = bnFrac * bnFrac * (3.0 - 2.0 * bnFrac);
          float bnHash = fract(sin(dot(bnCell, vec2(12.9898, 78.233))) * 43758.5453);
          float bnHashX = fract(sin(dot(bnCell + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
          float bnHashY = fract(sin(dot(bnCell + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
          float bnHashXY = fract(sin(dot(bnCell + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
          float bandNoise = mix(mix(bnHash, bnHashX, bnSmooth.x), mix(bnHashY, bnHashXY, bnSmooth.x), bnSmooth.y);
          diffuseColor.rgb *= mix(1.0, 0.52, w * (0.82 + bandNoise * 0.18));
          float dY = vSurfWorld.y - uWetWaterY;
          float algae = smoothstep(-0.12, 0.06, dY) * (1.0 - smoothstep(0.18, 0.58, dY));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.24, 0.11), algae * ${p.algae.toFixed(2)} * (0.55 + bandNoise * 0.45));
          float salt = smoothstep(0.55, 1.15, dY) * (1.0 - uWetRain);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.80, 0.74), salt * ${p.salt.toFixed(2)} * smoothstep(0.45, 0.9, bandNoise) * 0.22);
          ${kind === 'leaf' ? `
          // Pale matte underside vs glossy dark top (mangrove leaf).
          if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.55, 0.36), 0.3);` : ''}
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(roughnessFactor, roughnessFactor * 0.32, surfWet()), 0.05, 1.0);
        ${kind === 'leaf' ? 'if (!gl_FrontFacing) roughnessFactor = clamp(roughnessFactor + 0.28, 0.0, 1.0);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Detail normals fade with distance: no shimmer far away, and
        // phone tiers pay the perturbation only where it can be seen.
        {
          float surfDist = length(vViewPosition);
          float detailFade = 1.0 - smoothstep(${quality === 'low' ? '9.0, 22.0' : '16.0, 42.0'}, surfDist);
          normal = normalize(mix(normal, nonPerturbedNormal, (1.0 - detailFade) * 0.85));
        }`);
  };
  mat.customProgramCacheKey = () => `surf-${kind}-${quality}-${prevKey}`;
  mat.needsUpdate = true;
  return mat;
}

/** Classify a GLB/prop material by name into a surface kind. */
export function surfaceKindForName(name: string): SurfaceKind | null {
  const n = name.toLowerCase();
  if (n.includes('skin')) return 'skin';
  if (n.includes('shirt') || n.includes('short') || n.includes('vest') || n.includes('hat') || n.includes('bag') || n.includes('hair') || n.includes('coat')) return 'fabric';
  if (n.includes('shoe')) return 'rubber';
  if (n.includes('leaf')) return 'leaf';
  if (n.includes('bark') || n.includes('root') || n.includes('trunk') || n.includes('stem') || n.includes('peg')) return 'bark';
  if (n.includes('pile') || n.includes('wood') || n.includes('plank') || n.includes('timber') || n.includes('drift')) return 'timber';
  if (n.includes('rail') || n.includes('metal') || n.includes('guide') || n.includes('spool') || n.includes('reel') || n.includes('seat')) return 'metal';
  if (n.includes('blank')) return 'carbon';
  if (n.includes('grip')) return 'cork';
  if (n.includes('stone') || n.includes('rock') || n.includes('concrete')) return 'rock';
  if (n.includes('hull') || n.includes('deck') || n === 'wet' || n.includes('paddle') || n.includes('bucket')) return 'plastic';
  if (n.includes('shell')) return 'shell';
  if (n.includes('sand')) return 'sand';
  if (n.includes('mud')) return 'mud';
  return null;
}

/** Dress every standard material under a root by name classification. */
export function dressObject(root: THREE.Object3D, quality: QualityName, fallback?: SurfaceKind): void {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || done.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      done.add(m);
      const kind = surfaceKindForName(m.name) ?? fallback;
      if (kind) applySurface(m as THREE.MeshStandardMaterial, kind, quality, { keepRoughness: true });
    }
  });
}
