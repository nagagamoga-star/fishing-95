import { clamp, type Rng } from '../core/rng';
import { LINES, RODS, lureWeight, type Rig } from '../data/tackle';
import type { Structure } from '../data/locations';
export interface Landing { dist: number; x: number; match: number }
export function cast(rig: Rig, power: number, angle: number, aim: number, wind: { speed: number; dir: number }, skill: number, rng: Rng): Landing {
  const rod = RODS[rig.rod], line = LINES[rig.line], w = lureWeight(rig);
  const match = w < rod.lo ? clamp(w / rod.lo, .45, 1) : w > rod.hi ? clamp(rod.hi / w, .5, 1) : 1;
  const arc = Math.max(0, Math.sin((2 * (angle + 4) * Math.PI) / 180)) ** .8;
  const heft = clamp(.62 + .12 * Math.log(w / 5 + 1), .6, 1.05);
  let dist = 58 * power ** .9 * arc * heft * match * rod.cast * line.cast * (1 + skill * .01);
  const light = clamp(30 / (w + 10), .25, 1.6), loft = clamp(angle / 40, .5, 1.5);
  dist += Math.cos(wind.dir) * wind.speed * .45 * light * loft * power;
  const sloppy = ((match < 1 ? 2.5 : 0) + (power > .92 ? (power - .92) * 70 : 0) + 1) / (1 + skill * .08);
  const x = aim * 20 + Math.sin(wind.dir) * wind.speed * .35 * light * loft + (rng() - .5) * 2 * sloppy;
  return { dist: clamp(dist + (rng() - .5) * sloppy, 2, 88), x, match };
}
export function nearest(land: Landing, list: readonly Structure[]): { s: Structure; gap: number } {
  return list.map((s) => ({ s, gap: Math.hypot(land.dist - s.dist, land.x - s.x) })).sort((a, b) => a.gap - b.gap)[0]!;
}
