/** Fight model: tension, drag, slack, and the weakest link. Headless. */
import { clamp } from './math';
import type { Kind } from './species';

export interface Fight {
  kind: Kind; kg: number; fire: number; grit: number; flash: number; cunning: number;
  dist: number; stamina: number; tension: number; drag: number; limit: number;
  over: number; slack: number; t: number; side: number; jumping: boolean;
  result: 'landed' | 'lost' | null; reason: string;
}

export function startFight(kind: Kind, kg: number, dist: number, traits: { fire: number; grit: number; flash: number; cunning: number }, knot = .82): Fight {
  return {
    kind, kg, ...traits, dist: clamp(dist, 4, 42), stamina: 1, tension: 1.2, drag: 2.4,
    limit: 4.5 * knot, over: 0, slack: 0, t: 0, side: 1, jumping: false, result: null, reason: '',
  };
}

export interface FightInput { reel: boolean; drag: number; net: boolean }

export function stepFight(f: Fight, input: FightInput, dt: number, rng: () => number): Fight {
  if (f.result) return f;
  f.t += dt;
  f.drag = clamp(input.drag, .4, 6);
  const pulse = .55 + .45 * Math.sin(f.t * (1.4 + f.fire));
  const run = pulse > .72;
  f.jumping = f.flash > 1 && pulse > .9 && f.stamina > .35;
  const pull = f.kind.pull * (f.kg / f.kind.kg) ** .7 * f.fire * (run ? 1.35 : .75) * (.4 + .6 * f.stamina);
  const want = pull * (input.reel ? 1.2 : .8) + (f.jumping ? pull * .45 : 0);
  f.tension = Math.min(want, f.drag);
  if (want > f.drag) {
    // A fresh fish runs; a tired one cannot keep taking line at full pace,
    // and winding still closes some distance. Before, stamina hit zero at
    // ~20 s with the fish 43 m out and the rest was a minute-long winch.
    f.dist += (1.1 + f.kind.speed * .25) * (.35 + .65 * f.stamina) * dt;
    if (input.reel) f.dist -= (.55 + (1 - f.stamina) * 1.15) * dt;
  } else if (input.reel) f.dist -= (1.6 + (1 - f.stamina)) * dt;
  if (run && want > f.drag * .9) f.dist += f.kind.speed * .35 * (.3 + .7 * f.stamina) * dt;
  f.dist = Math.max(1.4, f.dist);

  // Drain on tension against the line limit as well as against the fish's
  // pull: drag caps tension, so a big fish otherwise tired slower than a
  // bream and barramundi fights ran past 100 seconds.
  if (f.tension > .25) f.stamina -= dt * Math.max((f.tension / Math.max(f.kind.pull, .2)) * .08, (f.tension / f.limit) * .11) / f.grit;
  else f.stamina += dt * .03;
  f.stamina = clamp(f.stamina, 0, 1);

  if (f.tension > f.limit) {
    f.over += dt * (f.tension / f.limit);
    if (f.over > .32) { f.result = 'lost'; f.reason = 'The line parted. Ease the drag.'; return f; }
  } else f.over = Math.max(0, f.over - dt);

  const loose = f.tension < .28 && !input.reel;
  f.slack = loose ? f.slack + dt : Math.max(0, f.slack - dt * 2);
  if (f.slack > 1.05 && rng() < dt * .8) { f.result = 'lost'; f.reason = 'The hook fell out. Keep a bend in the rod.'; return f; }
  if (f.jumping && input.reel && rng() < dt * .35) { f.result = 'lost'; f.reason = 'Thrown on the jump. Ease off when it leaps.'; return f; }

  if (input.net && f.dist <= 3.2 && f.stamina < .38) { f.result = 'landed'; return f; }
  if (f.t > 180) { f.result = 'lost'; f.reason = 'The hook wore loose.'; }
  return f;
}

export function lineBroken(limit: number, tension: number, over: number): boolean {
  return tension > limit && over > .32;
}
