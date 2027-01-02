/**
 * Phase 8 camera direction.
 *
 * Techniques adapted from open-source research (see Phase 8 evidence):
 * critically damped spring follow and asymmetric boom correction from
 * m2-md/third-person-camera-rig-threejs (MIT), smooth transition/focal
 * offset/collider thinking from yomotsu/camera-controls (MIT), and
 * three.js OrbitControls damping (MIT, already a dependency). No code or
 * dependency is copied: Saltwake needs a fishing-context camera, not an
 * orbit controller, and phone-low cannot pay for a general control stack.
 */

export type CameraContext =
  | 'roam' | 'charging' | 'flying' | 'present' | 'bite' | 'fight'
  | 'landed' | 'kayak' | 'talk' | 'travel' | 'under';

export interface Vec3Like { x: number; y: number; z: number }

export interface CameraPlan {
  context: CameraContext;
  /** Desired boom length before collision shortening. */
  distance: number;
  /** Camera height above the fisher origin. */
  height: number;
  /** How far ahead of the fisher the look target starts. */
  lookAhead: number;
  /** Look-target height above the fisher origin. */
  lookHeight: number;
  /** Right-shoulder offset; keeps rod/line off the fisher silhouette. */
  shoulder: number;
  /** 0 = fisher/look-ahead only, 1 = lure/fish subject only. */
  subjectWeight: number;
  fov: number;
  /** Critically damped spring rate for position. */
  omega: number;
  /** Critically damped spring rate for the look target. */
  lookOmega: number;
  /** Maximum positional shake in metres. Zero under reduced motion. */
  shake: number;
}

export interface CameraPlanOptions {
  aspect: number;
  width: number;
  reducedMotion: boolean;
  tension?: number;
  fishDistance?: number;
  power?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function cameraContextFor(input: {
  phase: string;
  mode: string;
  kayakTransition: boolean;
  under: boolean;
  talking: boolean;
  travelling: boolean;
}): CameraContext {
  if (input.under) return 'under';
  if (input.travelling) return 'travel';
  if (input.phase === 'landed') return 'landed';
  if (input.phase === 'fight') return 'fight';
  if (input.phase === 'bite') return 'bite';
  if (input.phase === 'charging' || input.phase === 'flying' || input.phase === 'present') return input.phase;
  if (input.kayakTransition || input.mode === 'kayak') return 'kayak';
  if (input.talking) return 'talk';
  return 'roam';
}

/**
 * Context framing. Portrait phones get a longer boom and wider lens so the
 * fisher, rod and water subject fit above the control cluster; landscape
 * and desktop can sit closer. Reduced motion removes FOV punches/shake and
 * uses a firmer spring (less lag/swim), while keeping transitions smooth.
 */
export function cameraPlan(context: CameraContext, opts: CameraPlanOptions): CameraPlan {
  const portrait = opts.aspect < 0.82;
  const phone = opts.width < 700 || portrait;
  const tension = clamp(opts.tension ?? 0, 0, 1);
  const fishDistance = clamp(opts.fishDistance ?? 7, 0, 24);
  const power = clamp(opts.power ?? 0, 0, 1);
  const baseDistance = phone ? 6.45 : 5.15;
  const baseFov = portrait ? 58 : phone ? 56 : 53;

  const plan: CameraPlan = {
    context,
    distance: baseDistance,
    height: 2.14,
    lookAhead: 4.35,
    lookHeight: 1.02,
    shoulder: 0.28,
    subjectWeight: 0,
    fov: baseFov,
    omega: opts.reducedMotion ? 7.2 : 5.4,
    lookOmega: opts.reducedMotion ? 9.5 : 7.0,
    shake: 0,
  };

  switch (context) {
    case 'charging':
      plan.distance = baseDistance - 1.15 - power * 0.25;
      plan.height = 2.0;
      plan.lookAhead = 4.9;
      plan.shoulder = 0.62;
      plan.fov = baseFov - (opts.reducedMotion ? 0 : 1.5);
      break;
    case 'flying':
      plan.distance = baseDistance - 0.35;
      plan.height = 2.42;
      plan.lookAhead = 6.8;
      plan.lookHeight = 0.72;
      plan.shoulder = 0.42;
      plan.subjectWeight = 0.48;
      plan.omega = opts.reducedMotion ? 8.0 : 6.2;
      break;
    case 'present':
      plan.distance = baseDistance - 0.55;
      plan.height = 2.22;
      plan.lookAhead = 5.6;
      plan.lookHeight = 0.78;
      plan.shoulder = 0.52;
      plan.subjectWeight = 0.36;
      break;
    case 'bite':
      plan.distance = baseDistance - 1.35;
      plan.height = 2.08;
      plan.lookAhead = 5.2;
      plan.lookHeight = 0.72;
      plan.shoulder = 0.48;
      plan.subjectWeight = 0.46;
      plan.fov = baseFov + (opts.reducedMotion ? 0 : 1.6);
      plan.omega = opts.reducedMotion ? 8.5 : 7.4;
      plan.lookOmega = opts.reducedMotion ? 11 : 9;
      plan.shake = opts.reducedMotion ? 0 : 0.012;
      break;
    case 'fight': {
      const reach = clamp(fishDistance * 0.13, 0, 2.1);
      plan.distance = baseDistance - 0.85 + reach + tension * 0.35;
      plan.height = 2.38 + tension * 0.15;
      plan.lookAhead = clamp(fishDistance * 0.58, 3.2, 7.2);
      plan.lookHeight = 0.72;
      plan.shoulder = 0.42;
      plan.subjectWeight = 0.42;
      plan.fov = baseFov + (opts.reducedMotion ? 0 : tension * 2.6);
      plan.omega = opts.reducedMotion ? 7.8 : 6.0;
      plan.lookOmega = opts.reducedMotion ? 10 : 8.2;
      // A whisper of load feedback, never a shake-cam: at most 3.5 cm.
      plan.shake = opts.reducedMotion ? 0 : tension * tension * 0.035;
      break;
    }
    case 'landed':
      plan.distance = phone ? 5.1 : 4.3;
      plan.height = 1.92;
      plan.lookAhead = 1.35;
      plan.lookHeight = 0.58;
      plan.shoulder = 0.34;
      plan.subjectWeight = 0.28;
      plan.fov = baseFov - 3;
      plan.omega = opts.reducedMotion ? 7.5 : 5.8;
      break;
    case 'kayak':
      plan.distance = phone ? 5.55 : 4.45;
      plan.height = 2.12;
      plan.lookAhead = 3.25;
      plan.lookHeight = 0.72;
      plan.shoulder = 0.34;
      plan.fov = baseFov - 1;
      break;
    case 'talk':
      plan.distance = phone ? 4.9 : 4.1;
      plan.height = 1.92;
      plan.lookAhead = 0.35;
      plan.lookHeight = 1.18;
      plan.shoulder = 0.72;
      plan.subjectWeight = 0.72;
      plan.fov = baseFov - 3.5;
      break;
    case 'travel':
      plan.distance = baseDistance + 1.15;
      plan.height = 2.85;
      plan.lookAhead = 4.4;
      plan.lookHeight = 0.95;
      plan.shoulder = 0.18;
      plan.fov = baseFov + (opts.reducedMotion ? 0 : 1.2);
      plan.omega = opts.reducedMotion ? 8.5 : 4.8;
      break;
    case 'under':
      plan.distance = 0;
      plan.height = 0;
      plan.lookAhead = 6;
      plan.lookHeight = 0;
      plan.shoulder = 0;
      plan.subjectWeight = 0.25;
      plan.fov = portrait ? 62 : 58;
      plan.omega = opts.reducedMotion ? 8.5 : 6.4;
      plan.lookOmega = opts.reducedMotion ? 11 : 8.5;
      break;
    case 'roam':
      break;
  }
  return plan;
}

/** Analytic critically damped spring: stable at any frame dt, no overshoot. */
export class SpringVec3 {
  readonly value: Vec3Like;
  private velocity: Vec3Like = { x: 0, y: 0, z: 0 };
  private initialised = false;

  constructor(initial: Vec3Like = { x: 0, y: 0, z: 0 }) {
    this.value = { ...initial };
  }

  snap(target: Vec3Like): void {
    this.value.x = target.x; this.value.y = target.y; this.value.z = target.z;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.initialised = true;
  }

  update(target: Vec3Like, omega: number, dt: number): Vec3Like {
    if (!this.initialised) { this.snap(target); return this.value; }
    const step = clamp(dt, 0, 0.1);
    if (step <= 0) return this.value;
    const w = Math.max(0.01, omega);
    const decay = Math.exp(-w * step);
    for (const axis of ['x', 'y', 'z'] as const) {
      const offset = this.value[axis] - target[axis];
      const temp = (this.velocity[axis] + w * offset) * step;
      this.velocity[axis] = (this.velocity[axis] - w * temp) * decay;
      this.value[axis] = target[axis] + (offset + temp) * decay;
    }
    return this.value;
  }
}

export class SpringScalar {
  value: number;
  private velocity = 0;
  private initialised = false;

  constructor(initial = 0) { this.value = initial; }

  snap(target: number): void {
    this.value = target;
    this.velocity = 0;
    this.initialised = true;
  }

  update(target: number, omega: number, dt: number): number {
    if (!this.initialised) { this.snap(target); return this.value; }
    const step = clamp(dt, 0, 0.1);
    if (step <= 0) return this.value;
    const w = Math.max(0.01, omega);
    const decay = Math.exp(-w * step);
    const offset = this.value - target;
    const temp = (this.velocity + w * offset) * step;
    this.velocity = (this.velocity - w * temp) * decay;
    this.value = target + (offset + temp) * decay;
    return this.value;
  }
}

/**
 * Boom correction is asymmetric: pull in instantly so the lens never enters
 * a trunk/rail, then grow back slowly so clearing an obstacle does not pop.
 */
export function resolveBoom(current: number, desired: number, obstruction: number, dt: number): number {
  const allowed = Math.max(1.15, Math.min(desired, obstruction));
  if (allowed < current) return allowed;
  const rate = 1 - Math.exp(-Math.max(0, dt) * 2.4);
  return current + (allowed - current) * rate;
}

export interface CameraCylinder { x: number; z: number; radius: number; minY: number; maxY: number }
export interface CameraBox { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }

/** Distance along a unit ray to an upright cylinder, or Infinity. */
export function rayCylinderDistance(origin: Vec3Like, dir: Vec3Like, cyl: CameraCylinder, maxDist: number): number {
  const ox = origin.x - cyl.x;
  const oz = origin.z - cyl.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-8) return Infinity;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - cyl.radius * cyl.radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return Infinity;
  const root = Math.sqrt(disc);
  for (const t of [(-b - root) / (2 * a), (-b + root) / (2 * a)]) {
    if (t < 0.05 || t > maxDist) continue;
    const y = origin.y + dir.y * t;
    if (y >= cyl.minY && y <= cyl.maxY) return t;
  }
  return Infinity;
}

/** Distance along a unit ray to an axis-aligned box, or Infinity. */
export function rayBoxDistance(origin: Vec3Like, dir: Vec3Like, box: CameraBox, maxDist: number): number {
  let near = 0.05;
  let far = maxDist;
  const axes = [
    [origin.x, dir.x, box.minX, box.maxX],
    [origin.y, dir.y, box.minY, box.maxY],
    [origin.z, dir.z, box.minZ, box.maxZ],
  ] as const;
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    let t0 = (lo - o) / d;
    let t1 = (hi - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return Infinity;
  }
  return near <= maxDist ? near : Infinity;
}

export function obstructionDistance(
  origin: Vec3Like,
  dir: Vec3Like,
  maxDist: number,
  cylinders: readonly CameraCylinder[],
  boxes: readonly CameraBox[],
): number {
  let best = Infinity;
  for (const cyl of cylinders) best = Math.min(best, rayCylinderDistance(origin, dir, cyl, maxDist));
  for (const box of boxes) best = Math.min(best, rayBoxDistance(origin, dir, box, maxDist));
  return best;
}

/** Bounded deterministic load feedback; amount is already reduced-motion gated. */
export function cameraShakeOffset(time: number, amount: number): Vec3Like {
  if (amount <= 0) return { x: 0, y: 0, z: 0 };
  return {
    x: Math.sin(time * 31.7) * amount * 0.55,
    y: Math.sin(time * 41.3 + 1.7) * amount * 0.75,
    z: Math.cos(time * 27.9 + 0.6) * amount * 0.45,
  };
}

/** Smooth 0..1 surface-crossing blend; reduced motion crosses faster/flatter. */
export function surfaceBlendStep(current: number, target: number, dt: number, reducedMotion: boolean): number {
  const rate = reducedMotion ? 7.5 : 3.4;
  const next = current + (target - current) * (1 - Math.exp(-Math.max(0, dt) * rate));
  return clamp(next, 0, 1);
}

export function smoothstep01(v: number): number {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
}
