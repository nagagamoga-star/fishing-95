/** Saltwake Estuary heightfield. Metres. Water sits near y = 0; tide lifts it a little. */
import { fbm, clamp } from './math';

export const WORLD = { minX: -58, maxX: 58, minZ: -46, maxZ: 42 };
export type Habitat = 'land' | 'shallows' | 'sand' | 'channel' | 'roots' | 'drain' | 'jetty';

export const LANDMARKS = {
  spawn: { x: 1.2, z: 18.4 },
  kayak: { x: 5.8, z: 17.6 },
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
  /* sand spit south: a longer sloping beach so the waterline is not a cliff */
  const spitW = clamp((z - 11.2) / 6.4, 0, 1);
  const spitBlend = spitW * spitW * (3 - 2 * spitW);
  if (spitBlend > 0) h = h * (1 - spitBlend) + Math.max(h, spit + n * .25) * spitBlend;
  if (z > 24) h = Math.max(h, 0.85 + n * .2);
  /* mangrove banks */
  h = Math.max(h, north, banks);
  /* hidden drain: a deeper pocket under the east roots */
  const drain = Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z);
  if (drain < 8) h = Math.min(h, -1.15 - (1 - drain / 8) * .7);
  /* jetty pad */
  if (Math.hypot(x - LANDMARKS.jetty.x, z - LANDMARKS.jetty.z) < 3.2) h = Math.max(h, .35);
  return h;
}

export function waterY(tide: number): number { return tide * .18; }

export function depthAt(x: number, z: number, tide: number): number {
  return waterY(tide) - ground(x, z);
}

export function habitat(x: number, z: number, tide: number): Habitat {
  const d = depthAt(x, z, tide);
  if (d < -.05) return 'land';
  if (Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z) < 6 && d > .6) return 'drain';
  if (z < -12 && Math.abs(x) > 10 && d < 1.6) return 'roots';
  if (Math.hypot(x - LANDMARKS.jetty.x, z - 10) < 4) return 'jetty';
  if (d < .45) return 'shallows';
  if (d < 1.3) return 'sand';
  return 'channel';
}

export function walkable(x: number, z: number, tide: number, kayak: boolean): boolean {
  if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ) return false;
  const d = depthAt(x, z, tide);
  if (kayak) {
    // Open water, plus the launch beach around the beached kayak so a paddle can start from the spit.
    if (d > .08) return true;
    const launch = Math.hypot(x - LANDMARKS.kayak.x, z - LANDMARKS.kayak.z) < 8;
    return launch && d > -1.45;
  }
  // Stay on wet sand at the waterline. Waist-deep wading is kayak water.
  return d < .08;
}

export function coverNear(x: number, z: number): number {
  const jetty = Math.hypot(x - LANDMARKS.jetty.x, z - 10);
  const roots = Math.hypot(x - LANDMARKS.roots.x, z - LANDMARKS.roots.z);
  const drain = Math.hypot(x - LANDMARKS.drain.x, z - LANDMARKS.drain.z);
  return clamp(1 - Math.min(jetty, roots, drain) / 10, 0, 1);
}
