/** The shape of Island Bay, and how the game's flat "metres from the angler" becomes a place in it. */
const cell = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise2 = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (cell(i, j) * (1 - a) + cell(i + 1, j) * a) * (1 - b) + (cell(i, j + 1) * (1 - a) + cell(i + 1, j + 1) * a) * b; };
export const fbm = (x: number, y: number) => noise2(x, y) * .5 + noise2(x * 2.1, y * 2.1) * .27 + noise2(x * 4.3, y * 4.3) * .15 + noise2(x * 8.7, y * 8.7) * .08;
/** Repeatable scatter: the same bay every visit. */
export const rnd = (i: number) => { const s = Math.sin(i * 78.233 + 1.7) * 43758.5453; return s - Math.floor(s); };

/** World metres per game metre. The bay is drawn at half scale so a 40 m cast is still easy to see on a phone. */
export const SCALE = .5;
export const BED = -5.4;
/** Height of the ground: one function for the bed, the beach and the island. */
export function ground(x: number, z: number): number {
  const isle = Math.max(0, 1 - Math.hypot((x + 10) / 78, (z + 96) / 40)), rise = isle ** 1.25 * 27 * (.45 + fbm(x * .045 + 9, z * .045) * 1.1);
  /* a second, lower point closes off the right side of the bay */
  const point = Math.max(0, 1 - Math.hypot((x - 66) / 30, (z + 58) / 40)) ** 1.2 * 13 * (.5 + fbm(x * .06, z * .06 + 4));
  return BED + rise + point + (fbm(x * .06, z * .06) - .5) * 2.2 + Math.sin(x * .9 + fbm(x * .2, z * .2) * 6) * .05;
}
export interface Spot { x: number; y: number; z: number }
/** dist: game metres out. lat: game metres to the right. d: 0 surface, 1 bed. */
export function place(dist: number, lat: number, d: number, out: Spot): Spot {
  out.x = lat * SCALE + .85 * Math.exp(-dist / 5); out.z = -(2.2 + dist * SCALE);
  const bed = Math.min(-1, floorAt(out.x, out.z) + .22); out.y = -.12 + (bed + .12) * d; return out;
}
/** The bommie's rock lumps: offset, height above the bed and size. Shared by the drawing, the fish, the lure and the camera. */
export const LUMPS: readonly [number, number, number, number][] = [[0, 0, 0, 2.1], [1.5, -.2, .7, 1.4], [-1.5, -.1, .3, 1.5], [.4, -.3, 1.7, 1.1], [-.6, .7, -.5, 1.5]];
export const BOMMIE = { x: -9 * SCALE, z: -(2.2 + 33 * SCALE) };
export function coral(x: number, z: number, grow = 0): number {
  const base = ground(BOMMIE.x, BOMMIE.z); let h = -99;
  for (const [lx, ly, lz, s] of LUMPS) { const d = Math.hypot(x - BOMMIE.x - lx, z - BOMMIE.z - lz) / (s * .92 + grow); if (d < 1) h = Math.max(h, base + ly + s * .35 + Math.sqrt(1 - d * d) * (s * .7 + grow)); }
  return h;
}
/** Highest solid thing under a point. */
export const floorAt = (x: number, z: number): number => Math.max(ground(x, z), coral(x, z, .3));
