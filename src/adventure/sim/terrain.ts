/** Saltwake Estuary heightfield. Metres. Water sits near y = 0; tide lifts it a little. */
import { fbm, clamp } from './math';

export const WORLD = { minX: -58, maxX: 58, minZ: -46, maxZ: 42 };
export type Habitat = 'land' | 'shallows' | 'sand' | 'channel' | 'roots' | 'drain' | 'jetty';

export const LANDMARKS = {
  spawn: { x: 1.2, z: 18.4 },
  // Pulled up on the wet slope with the bow near the waterline, rather than
  // high on the dry spit where launching meant sliding metres over sand.
  kayak: { x: 5.8, z: 15.6 },
  mara: { x: -10, z: 16 },
  jetty: { x: -12, z: 8 },
  drain: { x: 24, z: -20 },
  roots: { x: -22, z: -16 },
} as const;

export function ground(x: number, z: number): number {
  const n = fbm(x * .045 + 3, z * .045);
  const spit = 1.15 - Math.max(0, z - 14) * .01 - Math.abs(x) * .012;
  const northT = clamp((-10 - z) / 10, 0, 1);
  const north = northT <= 0 ? -9 : northT * northT * (3 - 2 * northT) * (1.15 + Math.max(0, -18 - z) * .06);
  const bankT = clamp((Math.abs(x) - 34) / 8, 0, 1);
  const banks = bankT <= 0 ? -9 : bankT * bankT * (3 - 2 * bankT) * (1.05 + Math.max(0, Math.abs(x) - 38) * .1);
  let h = -1.55 + n * .55;
  /* main channel */
  h -= Math.max(0, 1 - Math.abs(x) / 16) * 1.35;
  /*
   * Sand spit south: spread the drop over a longer beach and partly
   * linearise the blend. A pure smoothstep concentrates the fall near the
   * waterline (about 0.86 m per metre at spawn); this keeps the same spit
   * top while bringing the steepest fall to about 0.50 m per metre.
   */
  const spitW = clamp((z - 8.8) / 8.8, 0, 1);
  const spitSmooth = spitW * spitW * (3 - 2 * spitW);
  const spitBlend = spitW * .6 + spitSmooth * .4;
  if (spitBlend > 0) h = h * (1 - spitBlend) + Math.max(h, spit + n * .25) * spitBlend;
  if (z > 24) h = Math.max(h, 0.85 + n * .2);
  /* mangrove banks */
  h = Math.max(h, north, banks);
  /* hidden drain: a deeper pocket under the east roots */
  const drain = Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z);
  if (drain < 8) h = Math.min(h, -1.15 - (1 - drain / 8) * .7);
  /* jetty pad */
  if (Math.hypot(x - LANDMARKS.jetty.x, z - LANDMARKS.jetty.z) < 3.2) h = Math.max(h, .35);
  /* Jetty approach causeway: without it a channel gap between the spit and
   * the pad (depth ~0.6 at (-12, 12)) made the deck unreachable on foot. */
  if (Math.abs(x - LANDMARKS.jetty.x) < 2.4 && z > 6 && z < 15.5) {
    const across = 1 - Math.abs(x - LANDMARKS.jetty.x) / 2.4;
    const along = clamp(Math.min(z - 6, 15.5 - z) / 2, 0, 1);
    h = Math.max(h, -0.4 + 0.75 * Math.min(1, across * 1.6) * along);
  }
  return h;
}

export function waterY(tide: number): number { return tide * .18; }

/**
 * Mara's jetty as a playable deck, matching jetty.glb placed at (-12, 0, 6):
 * planks run z 6 to -2.06 at deck height ~0.62, rails at x -12 +/- 1.08,
 * piles at x -12 +/- 1.02. The walkable strip stays inside the rails; the
 * south end ramps down to the shore pad so the deck is reached on foot.
 */
export const JETTY = { x: -12, zSouth: 6.6, zNorth: -2.3, halfWidth: .95, deckY: .72, pileOffset: 1.02 } as const;

export function onJetty(x: number, z: number): boolean {
  return Math.abs(x - JETTY.x) <= JETTY.halfWidth && z <= JETTY.zSouth && z >= JETTY.zNorth;
}

/** Distance to the jetty centreline segment, for habitat and cover. */
export function jettyDistance(x: number, z: number): number {
  const cz = clamp(z, JETTY.zNorth, JETTY.zSouth);
  return Math.hypot(x - JETTY.x, z - cz);
}

/** Standing height: deck on the jetty, a short ramp at its south end, else ground. */
export function surfaceY(x: number, z: number): number {
  if (onJetty(x, z)) return JETTY.deckY;
  if (Math.abs(x - JETTY.x) <= JETTY.halfWidth && z > JETTY.zSouth && z < JETTY.zSouth + 1.8) {
    const t = (z - JETTY.zSouth) / 1.8;
    return JETTY.deckY + (ground(x, z) - JETTY.deckY) * (t * t * (3 - 2 * t));
  }
  return ground(x, z);
}

export function depthAt(x: number, z: number, tide: number): number {
  return waterY(tide) - ground(x, z);
}

export function habitat(x: number, z: number, tide: number): Habitat {
  const d = depthAt(x, z, tide);
  if (d < -.05) return 'land';
  if (Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z) < 6 && d > .6) return 'drain';
  if (z < -12 && Math.abs(x) > 10 && d < 1.6) return 'roots';
  if (jettyDistance(x, z) < 4) return 'jetty';
  if (d < .45) return 'shallows';
  if (d < 1.3) return 'sand';
  return 'channel';
}

export function walkable(
  x: number,
  z: number,
  tide: number,
  kayak: boolean,
  launchCentre: { x: number; z: number } = LANDMARKS.kayak,
  allowJetty = true,
  allowPlatform = false,
): boolean {
  if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ) return false;
  const d = depthAt(x, z, tide);
  if (kayak) {
    // Open water, plus the launch beach around the actual beached kayak so a
    // paddle can start from the spit. The centre follows the kayak after an
    // exit; it is not tied to the original landmark.
    if (d > .08) return true;
    const launch = Math.hypot(x - launchCentre.x, z - launchCentre.z) < 5;
    return launch && d > -1.45;
  }
  // The jetty deck and its south ramp are dry footing over deeper water;
  // the rails keep a walker from stepping off the side into the channel.
  if (allowJetty && onJetty(x, z)) return true;
  if (allowJetty && Math.abs(x - JETTY.x) <= JETTY.halfWidth && z > JETTY.zSouth && z < JETTY.zSouth + 1.8) return true;
  // Ross Creek concrete wall platform: dry footing over the channel edge.
  if (allowPlatform && x >= -13.2 && x <= -10.8 && z >= -6 && z <= 8) return true;
  // Stay on wet sand at the waterline. Waist-deep wading is kayak water.
  return d < .08;
}

export function coverNear(x: number, z: number): number {
  const jetty = jettyDistance(x, z);
  const roots = Math.hypot(x - LANDMARKS.roots.x, z - LANDMARKS.roots.z);
  const drain = Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z);
  return clamp(1 - Math.min(jetty, roots, drain) / 10, 0, 1);
}
