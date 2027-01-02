import type { Phase } from '../sim/game';

export type BoneOffset = readonly [number, number, number];

export interface FisherPose {
  /** Seconds into the cast clip when it should be scrubbed, or null to let it play. */
  castClipTime: number | null;
  /** Playback speed for the reel clip. */
  reelTimeScale: number;
  /** Rod pitch passed to EstuaryScene.poseRod. Lower values raise the tip back. */
  rodPitch: number;
  /** Reel-handle angle in radians, or null when the handle should rest. */
  reelAngle: number | null;
  offsets: Partial<Record<'spine' | 'chest' | 'upper.L' | 'fore.L' | 'hand.L' | 'upper.R' | 'fore.R' | 'hand.R', BoneOffset>>;
}

export interface FisherPoseInput {
  phase: Phase;
  reel: boolean;
  time: number;
  chargeT: number;
  flyT: number;
  castDuration: number;
  twitching: boolean;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};
const easeOut = (n: number) => 1 - Math.pow(1 - clamp01(n), 3);

/**
 * Kayak grip spread. The authored paddle clip brings both hands together at
 * the chest (about 0.13 m apart), so the shaft reads as held at one point.
 * These bounded offsets open the elbows and straighten the forearms a little;
 * the paddle follows the hands, so grip contact is preserved. `phase` is
 * 0..1 through the looping kayak clip.
 */
export function kayakStrokeOffsets(phase: number): FisherPose['offsets'] {
  const swing = Math.sin(phase * Math.PI * 2);
  return {
    spine: [0, 0.07 * swing, 0],
    chest: [0, 0.05 * swing, 0],
    'upper.L': [-0.12 * swing, 0, 0.38],
    'upper.R': [0.12 * swing, 0, -0.38],
    'fore.L': [0.18, 0, 0.14],
    'fore.R': [0.18, 0, -0.14],
  };
}

/**
 * Pose intent for the two actions that used to read as idle.
 *
 * The authored cast clip contains the whole throw. Looping it while the
 * player holds Cast therefore spends much of the charge in the release and
 * return-to-idle frames. Scrubbing only the load portion while charging, and
 * the release portion while the lure flies, keeps the silhouette honest.
 * Reel keeps its clip, but gets a faster cycle plus torso, arm, rod and
 * handle motion large enough to read from the side.
 */
export function fisherPoseFor(input: FisherPoseInput): FisherPose {
  const duration = Math.max(0.1, input.castDuration || 1);

  if (input.phase === 'charging') {
    const load = smooth(input.chargeT / 0.38);
    const tremor = Math.sin(input.time * 17) * 0.012 * load;
    return {
      // The authored cast reaches its extreme load at ~25%; holding just
      // before that keeps both hands on the rod while still reading loaded.
      castClipTime: duration * (0.04 + 0.13 * load),
      reelTimeScale: 1,
      rodPitch: 0.58 - 0.55 * load + tremor,
      reelAngle: null,
      offsets: {
        spine: [-0.07 * load, 0.08 * load, 0],
        chest: [-0.04 * load, 0.05 * load, 0],
        'upper.L': [-0.08 * load, 0, 0],
        'fore.L': [0.08 * load, 0, 0],
        'upper.R': [-0.12 * load, 0, 0],
        'fore.R': [0.07 * load, 0, 0],
      },
    };
  }

  if (input.phase === 'flying') {
    const release = easeOut(input.flyT / 0.55);
    return {
      castClipTime: duration * (0.17 + 0.51 * release),
      reelTimeScale: 1,
      rodPitch: 0.03 + 1.05 * release,
      reelAngle: null,
      offsets: {
        spine: [-0.07 + 0.16 * release, 0.08 - 0.12 * release, 0],
        chest: [-0.04 + 0.09 * release, 0.05 - 0.07 * release, 0],
        'upper.L': [-0.08 + 0.14 * release, 0, 0],
        'fore.L': [0.08 - 0.14 * release, 0, 0],
        'upper.R': [-0.12 + 0.22 * release, 0, 0],
        'fore.R': [0.07 - 0.12 * release, 0, 0],
      },
    };
  }

  if (input.phase === 'fight' || (input.phase === 'present' && input.reel)) {
    const angle = input.time * Math.PI * 3.4;
    const fight = input.phase === 'fight';
    return {
      castClipTime: null,
      reelTimeScale: 1.7,
      rodPitch: (fight ? 0.82 : 0.9) + Math.sin(angle) * 0.06,
      reelAngle: angle,
      offsets: {
        spine: [0.012 + Math.sin(angle) * 0.01, -0.09, 0],
        chest: [0.01 + Math.cos(angle) * 0.008, -0.06, 0],
        // Right arm braces the rod higher than idle; left arm makes the
        // circular winding motion around the reel handle.
        'upper.R': [-0.22, 0, 0],
        'fore.R': [-0.1, 0, 0],
        'upper.L': [-0.12 + Math.cos(angle) * 0.1, 0, 0],
        'fore.L': [Math.sin(angle) * 0.3, 0, Math.cos(angle) * 0.06],
        'hand.L': [Math.cos(angle) * 0.32, 0, Math.sin(angle) * 0.09],
      },
    };
  }

  return {
    castClipTime: null,
    reelTimeScale: 1,
    rodPitch: input.twitching ? 0.68 : 0.58,
    reelAngle: null,
    offsets: {},
  };
}
