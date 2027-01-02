/**
 * Phase 7 fish anatomy + swimming/fight animation maths.
 *
 * Pure data/functions so species identity and motion invariants can be
 * unit-tested without a renderer. The scene applies these profiles to the
 * existing five GLB bodies (jack/barra/bream/flathead/minnow); no new
 * models, textures or dependencies are downloaded.
 *
 * Technique notes (research in the Phase 7 evidence README): a travelling
 * body wave whose amplitude grows toward the tail, head counter-sway,
 * turn C-bend, fin lag/flutter and CPU-integrated swim phase (so speed
 * changes never snap the wave). No third-party code is copied.
 */
import type { QualityName } from './quality';

export type FishModelKey = 'jack' | 'barra' | 'bream' | 'flathead' | 'minnow';

export interface SpeciesVisual {
  model: FishModelKey;
  /** Non-uniform root proportions: [width, depth/height, length]. */
  proportions: readonly [number, number, number];
  /** Overall display scale at the kind's typical size. */
  scale: number;
  bodyTint: number;
  finColor: number;
  finOpacity: number;
  gillColor: number;
  gillRimColor: number;
  irisColor: number;
  eyeScale: number;
  dorsalScaleY: number;
  analScaleY: number;
  pectoralScale: number;
  scaleRepeat: readonly [number, number];
  roughness: number;
  metalness: number;
  /** Fragment marking mode understood by the scene fish shader. */
  marking: number;
  /** Travelling-wave amplitude in model units at full effort. */
  swimAmp: number;
  /** Wave cycles along the body. */
  swimWaves: number;
  /** Tail-beat Hz at 1 m/s; integrated into phase by the scene. */
  beatHz: number;
  /** Gill-cover pulses per second at rest. */
  gillHz: number;
  /** Fight character 0..1. */
  headShake: number;
  roll: number;
  jump: number;
  /** How strongly the fish banks into turns. */
  bank: number;
}

const base = {
  finOpacity: .82, eyeScale: 1.25, dorsalScaleY: 1, analScaleY: 1,
  pectoralScale: 1, roughness: .3, metalness: .05, marking: 0,
  swimAmp: .045, swimWaves: .85, beatHz: 1.5, gillHz: 1.1,
  headShake: .45, roll: .35, jump: .25, bank: .55,
};

export const SPECIES_VISUALS: Record<string, SpeciesVisual> = {
  // Deep, steep-foreheaded, red/copper with a dark band through the eye
  // and over the gill cover: a mangrove jack, not a generic red fish.
  'Mangrove Jack': {
    ...base, model: 'jack', proportions: [.92, 1.22, .94], scale: 1.28,
    bodyTint: 0xd98a68, finColor: 0x9e3f27, finOpacity: .74,
    gillColor: 0x4a2118, gillRimColor: 0x2e140f, irisColor: 0xd9a441,
    eyeScale: 1.7, dorsalScaleY: .82, analScaleY: .88, pectoralScale: 1.3,
    scaleRepeat: [10, 5], roughness: .36, metalness: .02, marking: 1,
    swimAmp: .05, swimWaves: .8, beatHz: 1.65, gillHz: 1.25,
    headShake: .9, roll: .55, jump: .2, bank: .7,
  },
  // Long silver predator, big scales, forked tail, famous head-shaking jump.
  Barramundi: {
    ...base, model: 'barra', proportions: [.9, 1.02, 1.18], scale: 1.22,
    bodyTint: 0xe8eef0, finColor: 0x7e939e, finOpacity: .78,
    gillColor: 0x93a7ae, gillRimColor: 0x5d7078, irisColor: 0x3a2c18,
    eyeScale: 1.35, dorsalScaleY: .92, pectoralScale: 1.1,
    scaleRepeat: [6, 3], roughness: .24, metalness: .1, marking: 2,
    swimAmp: .055, swimWaves: .75, beatHz: 1.35, gillHz: 1,
    headShake: 1, roll: .7, jump: 1, bank: .6,
  },
  // Deep-bodied, small mouth, faint vertical bars, yellowish fins.
  Bream: {
    ...base, model: 'bream', proportions: [.82, 1.28, .92], scale: 1.18,
    bodyTint: 0xe3ddc2, finColor: 0xb8a86a, finOpacity: .8,
    gillColor: 0xa79c78, gillRimColor: 0x6e6448, irisColor: 0x2c2414,
    eyeScale: 1.3, dorsalScaleY: 1.05, analScaleY: .95, pectoralScale: 1.15,
    scaleRepeat: [8, 4], roughness: .32, metalness: .06, marking: 3,
    swimAmp: .042, swimWaves: .9, beatHz: 1.7, gillHz: 1.35,
    headShake: .55, roll: .8, jump: .05, bank: .85,
  },
  // Flattened ambush fish: wide head, low profile, mottled sand colours,
  // eyes up. Swims in short bursts, then settles.
  Flathead: {
    ...base, model: 'flathead', proportions: [1.3, .58, 1.12], scale: 1.18,
    bodyTint: 0xc7a878, finColor: 0x8a6f45, finOpacity: .86,
    gillColor: 0x7d6240, gillRimColor: 0x4e3c26, irisColor: 0x201708,
    eyeScale: 1.45, dorsalScaleY: .62, analScaleY: .6, pectoralScale: 1.35,
    scaleRepeat: [7, 3], roughness: .48, metalness: .01, marking: 4,
    swimAmp: .06, swimWaves: 1.05, beatHz: 1.15, gillHz: .8,
    headShake: .7, roll: .25, jump: 0, bank: .35,
  },
  Minnow: {
    ...base, model: 'minnow', proportions: [.78, .9, 1], scale: 1.55,
    bodyTint: 0xd6e4ea, finColor: 0xaec6d2, finOpacity: .72,
    gillColor: 0x9db4be, gillRimColor: 0x647984, irisColor: 0x141c20,
    eyeScale: 1.5, scaleRepeat: [9, 4], roughness: .26, metalness: .1, marking: 5,
    swimAmp: .04, swimWaves: 1.1, beatHz: 2.6, gillHz: 2,
    headShake: .2, roll: .4, jump: .3, bank: .9,
  },
  // Trevally/queenfish share the barra body but must not read as barra:
  // trevally deeper and darker with steep forehead; queenfish longer,
  // greener, spotted, leaps and shakes.
  Trevally: {
    ...base, model: 'barra', proportions: [.86, 1.24, .98], scale: 1.08,
    bodyTint: 0xaebfca, finColor: 0x546e7c, finOpacity: .8,
    gillColor: 0x6d8592, gillRimColor: 0x3d505c, irisColor: 0x1c2428,
    eyeScale: 1.3, dorsalScaleY: 1.08, analScaleY: 1.02, pectoralScale: 1.2,
    scaleRepeat: [8, 4], roughness: .28, metalness: .09, marking: 6,
    swimAmp: .048, swimWaves: .72, beatHz: 1.55, gillHz: 1.15,
    headShake: .65, roll: .5, jump: .35, bank: .75,
  },
  Queenfish: {
    ...base, model: 'barra', proportions: [.76, .94, 1.28], scale: 1.04,
    bodyTint: 0xdce8dc, finColor: 0x7d9a8a, finOpacity: .76,
    gillColor: 0x93aa98, gillRimColor: 0x5b7262, irisColor: 0x24301e,
    eyeScale: 1.3, dorsalScaleY: .85, analScaleY: .9, pectoralScale: 1.05,
    scaleRepeat: [7, 3], roughness: .25, metalness: .1, marking: 7,
    swimAmp: .052, swimWaves: .78, beatHz: 1.7, gillHz: 1.2,
    headShake: .95, roll: .65, jump: .9, bank: .7,
  },
  // Slender sand-flat feeder with a pale stripe; shares the minnow body
  // stretched long and low.
  Whiting: {
    ...base, model: 'minnow', proportions: [.72, .82, 1.3], scale: 1.5,
    bodyTint: 0xf0e2bc, finColor: 0xcbb887, finOpacity: .78,
    gillColor: 0xc4b184, gillRimColor: 0x8a7a52, irisColor: 0x2a2010,
    eyeScale: 1.35, scaleRepeat: [10, 4], roughness: .3, metalness: .06, marking: 8,
    swimAmp: .038, swimWaves: 1.05, beatHz: 2.1, gillHz: 1.6,
    headShake: .3, roll: .45, jump: .1, bank: .8,
  },
};

export function speciesVisual(name: string): SpeciesVisual {
  return SPECIES_VISUALS[name] ?? SPECIES_VISUALS.Minnow!;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Tail-beat frequency from effort: idle finning, cruise, burst/fight. */
export function tailBeatHz(visual: SpeciesVisual, speed: number, effort = 0): number {
  return visual.beatHz * clamp(.42 + speed * .5 + effort * .85, .35, 2.6);
}

/**
 * Integrate swim phase. Computing phase as time*rate snaps the body wave
 * whenever speed changes; integrating keeps the wave continuous through
 * approach, nibble, bite and fight effort changes.
 */
export function advanceSwimPhase(phase: number, visual: SpeciesVisual, speed: number, effort: number, dt: number): number {
  return phase + tailBeatHz(visual, speed, effort) * Math.PI * 2 * Math.max(0, dt);
}

/** Roll into a turn, bounded so fish never barrel-roll in normal swimming. */
export function bankAngle(visual: SpeciesVisual, turnRate: number, speed: number): number {
  return clamp(-turnRate * .38 * visual.bank * clamp(speed, .25, 1.6), -.62, .62);
}

export interface FightPose {
  /** Lateral offset from the line axis, metres. */
  side: number;
  /** Height above the resting swim depth, metres (jump arc). */
  lift: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** 0..1 surface disturbance strength for foam/ripples. */
  disturbance: number;
  /** 0..1 extra swim effort for tail beat/gill rate. */
  effort: number;
}

/**
 * Fight presentation from the existing fight model only: tension ratio,
 * stamina, distance and the jumping flag drive runs to the side, head
 * shakes, rolls, jumps and the tired near-landing surge. It never feeds
 * back into tension, stamina or landing odds.
 */
export function fightPose(
  visual: SpeciesVisual,
  input: { time: number; tensionRatio: number; stamina: number; dist: number; jumping: boolean; side: number },
): FightPose {
  const load = clamp(input.tensionRatio, 0, 1);
  const fresh = clamp(input.stamina, 0, 1);
  const near = clamp(1 - input.dist / 6, 0, 1);
  const runWave = Math.sin(input.time * (1.1 + load * 1.3));
  const shake = Math.sin(input.time * 13.5) * visual.headShake * (.25 + load * .75);
  const jumpArc = input.jumping ? Math.abs(Math.sin(input.time * 3.4)) * visual.jump : 0;
  // A tired fish close in makes one last sideways surge rather than
  // sliding meekly to the net.
  const surge = near * (1 - fresh) * Math.max(0, Math.sin(input.time * 1.7 + 1.2)) * .8;
  return {
    side: input.side * (runWave * (0.5 + load * 1.5) * fresh + surge),
    lift: jumpArc * .85 + near * .12,
    yaw: shake * .38 + runWave * .22 * fresh,
    pitch: -jumpArc * .55 + Math.sin(input.time * 2.2) * .06 * load,
    roll: clamp(Math.sin(input.time * 2.6) * visual.roll * (.3 + load * .7) + shake * .12, -.9, .9),
    disturbance: clamp(.25 + load * .55 + jumpArc * .5 + surge * .3, 0, 1),
    effort: clamp(.35 + load * .65 + jumpArc * .3, 0, 1),
  };
}

export interface FishLod {
  /** Head-detail visibility distance, metres. */
  detailDist: number;
  /** Whole-fish visibility distance, metres. */
  visibleDist: number;
  /** Far-fish transform update interval in frames. */
  farInterval: number;
  /** Shader wave amplitude multiplier. */
  ampScale: number;
}

/** Tiered animation LOD: phone-low keeps the wave, sheds detail churn. */
export function fishLod(quality: QualityName): FishLod {
  switch (quality) {
    case 'low': return { detailDist: 9, visibleDist: 34, farInterval: 3, ampScale: .8 };
    case 'medium': return { detailDist: 12, visibleDist: 40, farInterval: 2, ampScale: .92 };
    case 'cinematic': return { detailDist: 18, visibleDist: 48, farInterval: 1, ampScale: 1.05 };
    default: return { detailDist: 14, visibleDist: 42, farInterval: 1, ampScale: 1 };
  }
}
