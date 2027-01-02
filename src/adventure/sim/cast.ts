import { clamp } from './math';

export interface CastLand { x: number; z: number; dist: number }

/** Hold-to-cast: power 0..1, yaw radians, from the angler. */
export function castLine(px: number, pz: number, yaw: number, power: number, skill: number, wind: number): CastLand {
  const p = clamp(power, .08, 1);
  const dist = clamp(8 + p * 26 * (1 + skill * .04) + wind * 1.4, 4, 38);
  const spray = (1 - skill * .06) * (p > .92 ? 1.8 : .6);
  const x = px + Math.sin(yaw) * dist + Math.cos(yaw) * spray * .15;
  const z = pz + Math.cos(yaw) * dist - Math.sin(yaw) * spray * .15;
  return { x, z, dist };
}
