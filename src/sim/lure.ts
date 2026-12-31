import { clamp, type Rng } from '../core/rng';
import { TECH } from '../data/tackle';
import type { Technique } from '../data/fish';
export interface LureState { tech: Technique; t: number; dist: number; depth: number; near: number; speed: number; sinceTwitch: number; gaps: number[]; act: number; kick: number; stripped: boolean; snagged: boolean }
export const newLure = (tech: Technique, dist: number, near: number): LureState =>
  ({ tech, t: 0, dist, depth: 0, near, speed: 0, sinceTwitch: 9, gaps: [], act: 0, kick: 0, stripped: false, snagged: false });
export function stepLure(s: LureState, i: { wind: boolean; speed: number; twitch: boolean }, dt: number, rng: Rng): void {
  const T = TECH[s.tech], spd = T.mode === 'troll' || i.wind ? i.speed : 0, changed = Math.abs(spd - s.speed) > .25;
  s.t += dt; s.sinceTwitch += dt;
  if (i.twitch) { s.gaps.push(s.sinceTwitch); if (s.gaps.length > 4) s.gaps.shift(); s.sinceTwitch = 0; }
  if (T.mode === 'troll') s.depth = clamp(.55 - spd * .5, .03, .6);
  else if (s.tech === 'surface') s.depth = 0;
  else if (s.tech === 'hard') s.depth = clamp(s.depth + (spd > 0 ? (.15 + .7 * spd - s.depth) * dt * 1.5 : -.12 * dt), 0, 1);
  else s.depth = clamp(s.depth + (T.sink - spd * .7) * dt - (i.twitch ? .06 : 0), 0, 1);
  if (T.mode === 'retrieve' || T.mode === 'jig') s.dist -= spd * 3.5 * dt;
  let act = 0;
  if (T.mode === 'wait') act = s.tech === 'dead' ? clamp(.35 + s.t / 30, 0, 1) : .8;
  else if (T.mode === 'troll') act = .85;
  else if (T.mode === 'jig') {
    act = .12;
    if (s.gaps.length >= 3 && s.sinceTwitch < 2) {
      const g = s.gaps.slice(-3), m = (g[0]! + g[1]! + g[2]!) / 3;
      const dev = g.reduce((a, v) => a + Math.abs(v - m), 0) / 3;
      act = m > .4 && m < 1.8 ? clamp(1.2 - dev * 3, .2, 1.2) : .2;
    }
  } else if (s.tech === 'soft') act = s.sinceTwitch > .25 && s.sinceTwitch < 2.5 && spd < .5 ? 1 : spd > 0 && spd < .5 ? .35 : .1;
  else if (s.tech === 'hard') act = spd > .15 ? .7 : s.speed > 0 || s.act > .5 ? .9 : .12;
  else if (s.tech === 'surface') act = s.sinceTwitch > .3 && s.sinceTwitch < 1.8 ? 1 : .08;
  else { if (changed) s.kick = .8; act = s.kick > 0 ? 1.2 : spd > .55 ? .75 : Math.max(.1, s.act - dt * .6); s.kick -= dt; }
  s.act = act; s.speed = spd;
  if (s.tech === 'bottom' && s.near > .5 && rng() < dt * .012) s.snagged = true;
  if (s.tech === 'dead' && s.t > 60) s.stripped = true;
}
