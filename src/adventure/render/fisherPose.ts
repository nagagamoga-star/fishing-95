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
  /** Integrated crank angle from the scene (variable speed, not wall time). */
  reelAngle?: number;
  /** 0..1 line load: fight tension ratio, or light retrieve load. */
  load?: number;
  /** 0..1 nibble/bite rod-tip pulse. */
  nibblePulse?: number;
  /** Non-fishing presentation state. Defaults to idle breathing. */
  activity?: 'idle' | 'walk' | 'talk' | 'twitch' | 'landed' | 'kayak';
  /** 0..1 hook-set snap during the bite window. */
  strikePulse?: number;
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

  const winding = input.reel && (input.phase === 'present' || input.phase === 'fight');
  if (winding || input.phase === 'fight' || input.phase === 'present' || input.phase === 'bite') {
    const fight = input.phase === 'fight';
    const load = clamp01(input.load ?? (fight ? .55 : input.phase === 'bite' ? .7 : .22));
    const pulse = clamp01(input.nibblePulse ?? 0);
    const angle = input.reelAngle ?? input.time * Math.PI * 2.2;
    // Human cranking is not a metronome: the hand circles, the elbow lags
    // the hand, the shoulder lags the elbow, and the torso only sways a
    // little against the braced rod arm. Under load the circle tightens
    // and the rod tip loads/bounces instead of the whole body oscillating.
    // Anatomy reference (reference only, no assets imported): Naga's
    // nagagamoga-star/first-aid-quick-guide @847ec81, models/README.md +
    // models/anatomy.parts.json + tools/build_anatomy.py. Its atlas is a
    // simplified BodyParts3D 4.0 cut (CC BY 4.0, Database Center for Life
    // Science): skin/ribcage/sternum groups informed torso proportions and
    // counter-rotation; that cut has no upper-limb bones, so elbow-hinge,
    // forearm pronation/supination and neutral-wrist constraints are
    // general anatomical observations, not copied data. Animation only —
    // no medical technique, First Aid repo untouched.
    const circle = winding ? 1 - load * .28 : 0;
    const hand = angle;
    const elbow = angle - .55;
    const shoulder = angle - 1.0;
    const sway = winding ? Math.sin(angle - 1.35) : 0;
    return {
      castClipTime: null,
      // The authored clip already winds; 1.7x read robotic. Scene-integrated
      // handle speed carries the pace, clip stays near natural speed.
      reelTimeScale: winding ? .92 + (1 - load) * .38 : 1,
      rodPitch: (fight ? .78 : .88) + load * .22 + (winding ? Math.sin(angle - .7) * .025 : 0) + pulse * .16 - clamp01(input.strikePulse ?? 0) * .34,
      reelAngle: winding ? angle : null,
      offsets: {
        spine: [.02 + load * .05 + sway * .012 - clamp01(input.strikePulse ?? 0) * .09, -.07 - load * .04 + sway * .018, sway * .008],
        chest: [.015 + load * .035 + Math.sin(angle - 1.15) * .008 * circle, -.045 - load * .03, 0],
        // Rod arm: butt tucked and braced, small load response only.
        'upper.R': [-.2 - load * .08, 0, -.04],
        'fore.R': [-.08 - load * .05, 0, 0],
        'hand.R': [load * .03, 0, 0],
        // Winding arm follows the handle circle with joint lag.
        'upper.L': [-.1 + Math.cos(shoulder) * .055 * circle, 0, Math.sin(shoulder) * .035 * circle],
        'fore.L': [Math.sin(elbow) * .15 * circle, Math.sin(hand) * .12 * circle, Math.cos(elbow) * .04 * circle],
        'hand.L': [Math.cos(hand) * .2 * circle, Math.sin(hand) * .05 * circle, Math.sin(hand) * .07 * circle],
      },
    };
  }

  // Idle/talk/walk/landing presentation. Breathing and weight shift live
  // in spine/chest/arms only: the root never translates, so feet stay
  // planted and contact shadows stay honest. All offsets are bounded
  // anatomical ranges (atlas reference note above); the scene restores
  // base quaternions before applying, so nothing accumulates.
  const t = input.time;
  const breath = Math.sin(t * 1.45);
  const weight = Math.sin(t * .42);
  const activity = input.activity ?? (input.twitching ? 'twitch' : 'idle');
  if (activity === 'landed') {
    // Crouch toward the fish/net, one arm reaching down-forward, the
    // other keeping the rod up and clear.
    const reach = .75 + Math.sin(t * 2.1) * .08;
    return {
      castClipTime: null, reelTimeScale: 1, rodPitch: .42, reelAngle: null,
      offsets: {
        spine: [.3 * reach, -.06, .03], chest: [.18 * reach, -.04, 0],
        'upper.R': [-.55 * reach, 0, -.1], 'fore.R': [.25, 0, 0], 'hand.R': [.1, 0, 0],
        'upper.L': [.28, 0, .16], 'fore.L': [-.35, 0, 0],
      },
    };
  }
  if (activity === 'talk') {
    const gesture = Math.sin(t * 3.1);
    return {
      castClipTime: null, reelTimeScale: 1, rodPitch: .58, reelAngle: null,
      offsets: {
        spine: [breath * .012, weight * .03, weight * .012],
        chest: [breath * .016, Math.sin(t * .9) * .035, 0],
        'upper.L': [-.34 + gesture * .14, 0, .18], 'fore.L': [-.5 + Math.sin(t * 3.1 + .7) * .18, 0, 0],
        'hand.L': [gesture * .12, 0, 0],
        'upper.R': [-.08, 0, -.05], 'fore.R': [-.12, 0, 0],
      },
    };
  }
  if (activity === 'walk') {
    const step = Math.sin(t * 6.4);
    return {
      castClipTime: null, reelTimeScale: 1, rodPitch: .62, reelAngle: null,
      offsets: {
        spine: [.045 + breath * .008, step * .045, step * .02],
        chest: [.02, -step * .035, 0],
        'upper.L': [step * .22, 0, .06], 'fore.L': [-.18 - Math.max(0, step) * .12, 0, 0],
        'upper.R': [-step * .16, 0, -.06], 'fore.R': [-.14, 0, 0],
      },
    };
  }
  if (activity === 'twitch') {
    const flick = Math.max(0, Math.sin(t * 18)) ** 2;
    return {
      castClipTime: null, reelTimeScale: 1, rodPitch: .68 - flick * .22, reelAngle: null,
      offsets: {
        spine: [.02 - flick * .05, -.04, 0], chest: [.01 - flick * .03, -.02, 0],
        'upper.R': [-.22 - flick * .3, 0, -.05], 'fore.R': [-.1 + flick * .22, 0, 0], 'hand.R': [flick * .14, 0, 0],
        'upper.L': [-.12, 0, .05], 'fore.L': [-.2, 0, 0],
      },
    };
  }
  return {
    castClipTime: null,
    reelTimeScale: 1,
    rodPitch: 0.58 + breath * .008,
    reelAngle: null,
    offsets: {
      spine: [breath * .014, weight * .028, weight * .014],
      chest: [breath * .02, weight * .018, 0],
      'upper.L': [breath * .02, 0, .035 + weight * .012], 'fore.L': [-.1, 0, 0],
      'upper.R': [breath * .016, 0, -.035 - weight * .012], 'fore.R': [-.1, 0, 0],
    },
  };
}

/**
 * Mara/stranger idle + talk offsets. Same bounded, root-planted rules as
 * the fisher; `pace` slows the stranger's older sway. Talk adds a small
 * hand gesture and head/spine turn toward the player.
 */
export function npcOffsets(time: number, talking: boolean, pace = 1): FisherPose['offsets'] {
  const t = time * pace;
  const breath = Math.sin(t * 1.3);
  const weight = Math.sin(t * .36);
  if (talking) {
    const gesture = Math.sin(t * 2.7);
    return {
      spine: [breath * .012, .08 + weight * .02, weight * .01],
      chest: [breath * .016, .05, 0],
      'upper.R': [-.38 + gesture * .16, 0, -.16], 'fore.R': [-.45 + Math.sin(t * 2.7 + .8) * .2, 0, 0],
      'hand.R': [gesture * .1, 0, 0],
      'upper.L': [-.06, 0, .05], 'fore.L': [-.14, 0, 0],
    };
  }
  return {
    spine: [breath * .013, weight * .026, weight * .013],
    chest: [breath * .018, weight * .016, 0],
    'upper.L': [breath * .018, 0, .04], 'fore.L': [-.08, 0, 0],
    'upper.R': [breath * .015, 0, -.04], 'fore.R': [-.08, 0, 0],
  };
}
