/* Fight engine, carried over from the tested v1.3 build and typed. */
import { clamp, type Rng } from '../core/rng';
import { species, lengthCm, type Species } from '../data/fish';
import { RODS, REELS, LINES, LEADERS, HOOKS, type Rig } from '../data/tackle';
import { temperament, type Personality } from './ecosystem';

export type Move = 'run' | 'surge' | 'jump' | 'shake' | 'structure' | 'charge' | 'rest' | 'cruise';
export type RodPos = 'up' | 'left' | 'right' | 'low';
export interface Hooked { name: string; kg: number; cm: number; p: Personality; label: string }
export const hooked = (name: string, kg: number, p: Personality): Hooked => ({ name, kg, p, cm: lengthCm(name, kg), label: temperament(p) });
export interface FightOpts { fish: Hooked; rig: Rig; dist: number; hookSet: number; assist: boolean; structure: number; skill: number }
export interface Fight {
  o: FightOpts; fish: Hooked; base: Species; rng: Rng; basePull: number; stamMax: number; speed: number; limit: number; weakest: string;
  stamina: number; dist: number; t: number; beh: Move; behT: number; side: number; tension: number; over: number; slack: number; snag: number;
  inSnag: boolean; wear: number; teeth: number; jumps: number; runs: number; maxTension: number; drag: number; slipping: boolean;
  result: 'landed' | 'lost' | null; reason: string; events: string[]; canNet: boolean;
}
export interface FightInput { reel: boolean; rod: RodPos; drag: number; net: boolean }

export function newFight(o: FightOpts, rng: Rng): Fight {
  const f = o.fish, b = species(f.name), rel = f.kg / b.typ, k = o.rig.knot;
  const parts: [string, number][] = [['line', LINES[o.rig.line].kg], ['knot', LINES[o.rig.line].kg * k], ['leader knot', LEADERS[o.rig.leader].kg * k], ['hook', HOOKS[o.rig.hook].kg]];
  const weak = parts.sort((x, y) => x[1] - y[1])[0]!;
  return {
    o, fish: f, base: b, rng, basePull: b.pull * Math.pow(rel, .7) * f.p.fire, stamMax: b.stam * Math.pow(rel, .35) * f.p.grit, speed: b.speed * Math.pow(rel, .15),
    limit: weak[1], weakest: weak[0], stamina: 1, dist: clamp(o.dist, 6, 70), t: 0, beh: 'run', behT: 1.6, side: rng() < .5 ? -1 : 1,
    tension: 1, over: 0, slack: 0, snag: 0, inSnag: false, wear: 0, teeth: 0, jumps: 0, runs: 0, maxTension: 0, drag: 0, slipping: false,
    result: null, reason: '', events: ['hook'], canNet: false,
  };
}
function chooseBehaviour(s: Fight): void {
  const b = s.base.beh as Record<string, number>, p = s.fish.p, w: Record<string, number> = { cruise: 2.2, rest: (1 - s.stamina) * 6 };
  let k = 'cruise', total = 0;
  for (k in b) {
    const mult = k === 'jump' ? p.flash : k === 'structure' ? p.cunning * (.4 + 1.2 * s.o.structure) : k === 'charge' ? p.cunning : p.fire;
    w[k] = b[k]! * mult * (k === 'shake' ? 1 : .25 + .75 * s.stamina);
  }
  if (s.dist < 6) w.surge = (w.surge || 0) + 3 * s.stamina;
  for (k in w) total += w[k]!;
  let r = s.rng() * total;
  for (k in w) { r -= w[k]!; if (r <= 0) break; }
  s.beh = k as Move;
  s.behT = ({ jump:1.1, surge:1.2, shake:1.8, structure:2.6, run:2.4, charge:1.6, rest:2, cruise:1.6 } as Record<string, number>)[k]! * (.7 + .6 * s.rng());
  if (s.rng() < .45) s.side = -s.side;
  if (k === 'jump') s.jumps++;
  if (k === 'run' || k === 'surge') s.runs++;
  s.events.push(k);
}
function lose(s: Fight, why: string): Fight { s.result = 'lost'; s.reason = why; s.events.push('lost'); return s; }
/* input: { reel:bool, rod:'up'|'left'|'right'|'low', drag:kg, net:bool } */
export function stepFight(s: Fight, input: FightInput, dt: number): Fight {
  if (s.result) return s;
  const o = s.o, rod = RODS[o.rig.rod], reel = REELS[o.rig.reel], rng = s.rng;
  s.t += dt; s.behT -= dt;
  if (s.behT <= 0) chooseBehaviour(s);
  let beh = s.beh, fresh = .3 + .7 * s.stamina;
  let mult: number = { run:1.3, surge:1.75, jump:.5, shake:.9, structure:1.35, charge:.05, rest:.25, cruise:.65 }[beh];
  let pull = s.basePull * mult * fresh;
  let drag = input.drag;
  if (o.assist) drag = Math.min(drag, s.limit * (beh === 'jump' || beh === 'surge' ? .55 : .72));
  s.drag = drag;

  let up = input.rod === 'up', low = input.rod === 'low';
  let opposite = (input.rod === 'left' && s.side > 0) || (input.rod === 'right' && s.side < 0);
  let load = input.reel ? (.25 * s.limit + .3 * s.basePull) * .5 * reel.crank : 0;
  let want = pull * (up ? 1.15 : low ? .6 : 1) + Math.min(load, .2 * s.limit + s.basePull * .6);
  let slipping = want > drag;
  let tension = Math.min(want, drag);
  let shock = 0;
  if (beh === 'shake') shock = Math.max(0, Math.sin(s.t * 17)) * s.basePull * .55 * fresh;
  if (beh === 'surge') shock = s.basePull * .35 * fresh;
  if (beh === 'jump') shock = low ? 0 : s.basePull * (input.reel ? 1.3 : .7) * fresh;
  shock *= (1 - rod.flex * .75) * (low ? .5 : 1) * (o.assist ? .6 : 1);
  tension += shock;
  s.tension = tension; s.maxTension = Math.max(s.maxTension, tension);
  s.slipping = slipping && beh !== 'charge' && beh !== 'rest';

  /* line in and out */
  let v = 0;
  if (beh === 'run' || beh === 'surge' || beh === 'structure') v = s.speed * fresh * (beh === 'surge' ? 1.3 : beh === 'structure' ? .5 : 1) * (s.slipping ? clamp(1.3 - drag / Math.max(want, .01), .25, 1) : .15);
  if (beh === 'charge') v = -s.speed * .8;
  if (input.reel && !s.slipping) v -= 1.7 * reel.speed * clamp(1.15 - pull / Math.max(drag, .01), .1, 1) * (beh === 'jump' ? .3 : 1);
  if (s.inSnag) v = 0;
  s.dist = Math.max(1.5, s.dist + v * dt);
  if (s.dist > LINES[o.rig.line].cap) return lose(s, 'Spooled. The fish took every metre of line. Use heavier drag or more line.');

  /* tiring the fish */
  let pressure = clamp(tension / Math.max(s.basePull, .01), 0, 1.6);
  let angle = up ? 1.2 : opposite ? 1.4 : low ? .5 : input.rod === 'left' || input.rod === 'right' ? .75 : 1;
  if (pressure > .2) s.stamina -= dt * pressure * angle * rod.power / s.stamMax;
  else s.stamina += dt * .02;
  s.stamina = clamp(s.stamina, 0, 1);

  /* structure */
  if (beh === 'structure' && !s.inSnag) {
    let control = clamp(drag / Math.max(pull, .01), 0, 1.4) * .45 * rod.power + (opposite ? .45 : up ? .25 : 0);
    s.snag = clamp(s.snag + (.75 - control) * dt * .9, 0, 1);
    if (s.snag >= 1) { s.inSnag = true; s.events.push('snagged'); }
  } else if (!s.inSnag) s.snag = Math.max(0, s.snag - dt * .4);
  if (s.inSnag) {
    s.wear += dt * (.06 + tension / s.limit * .25) / LEADERS[o.rig.leader].tough * 1.6;
    /* easing right off lets the fish swim back out */
    if (tension < .25 * s.limit && !input.reel && rng() < dt * .55) { s.inSnag = false; s.snag = .3; s.events.push('free'); }
  } else if (beh === 'run' || beh === 'shake') s.wear += dt * .004 / LEADERS[o.rig.leader].tough * clamp(tension / 4, 0, 2);
  if (s.wear >= 1) return lose(s, 'Leader chewed through on the structure. A tougher leader or side strain helps.');
  if (s.base.teeth && o.rig.leader !== 'wire') {
    s.teeth += dt * (o.rig.leader === 'f20' ? .05 : .012);
    if (rng() < s.teeth * dt * .15) return lose(s, 'Bitten off. That mouth needs a wire trace.');
  }

  /* breaking and throwing the hook */
  if (tension > s.limit) {
    s.over += dt * (tension / s.limit);
    if (s.over > .3) return lose(s, s.weakest === 'hook' ? 'The hook straightened. Ease the drag or use a stronger hook.'
      : 'Snapped at the ' + s.weakest + '. Drag was too tight for your tackle.');
  } else s.over = Math.max(0, s.over - dt);
  let minT = Math.min(.12 * s.basePull, .5);
  let loose = tension < minT && !input.reel && !s.inSnag;
  s.slack = loose ? s.slack + dt : Math.max(0, s.slack - dt * 2);
  let throwRate = 0;
  if (s.slack > .9) throwRate += .5;
  if (beh === 'jump') throwRate += low ? .015 : input.reel || up ? .28 : .12;
  if (beh === 'shake') throwRate += loose ? .3 : up && tension > .5 * s.limit ? .06 : .006;
  throwRate *= (1.6 - o.hookSet) * (o.assist ? .45 : 1) / (1 + o.skill * .04);
  if (rng() < throwRate * dt) return lose(s, beh === 'jump' ? 'Thrown on the jump. Drop the rod tip when it leaps.' : 'The hook fell out. Keep a bend in the rod.');

  /* the net */
  s.canNet = s.dist <= 3.5 && !s.inSnag;
  if (s.canNet && input.net) {
    if (s.stamina > (o.assist ? .5 : .3)) { s.beh = 'surge'; s.behT = 1.4; s.dist += 7; s.runs++; s.events.push('surge'); }
    else { s.result = 'landed'; s.events.push('landed'); }
  }
  if (s.t > 600) return lose(s, 'Ten minutes. The hook wore loose.');
  return s;
}

