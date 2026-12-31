/** Fish that exist whether or not you are fishing. Pure data in, data out. x = metres from the angler, d = depth 0..1. */
import { clamp, pickWeighted, type Rng } from '../core/rng';
import { species, type Species, type Technique } from '../data/fish';
import type { Location } from '../data/locations';
import { activity, type Env } from './environment';

export type Mind = 'roam' | 'school' | 'feed' | 'hunt' | 'hide' | 'flee' | 'rest' | 'investigate' | 'territorial' | 'migrate';
export interface Personality { fire: number; grit: number; cunning: number; flash: number }
export interface Agent {
  id: number; alive: boolean; sp: Species; kg: number; p: Personality;
  x: number; d: number; vx: number; vd: number; home: number;
  mind: Mind; mindT: number; hunger: number; fear: number; interest: number; stay: number;
}
export interface Lure { x: number; d: number; tech: Technique; action: number; speed: number; vis: number; skill: number }
export type EcoEvent = { type: 'boil'; x: number; d: number } | { type: 'strike'; agent: Agent } | { type: 'left'; name: string };

export const FAR = 90;
export const POOL = 56;
/** Seconds a fish stays before moving on. Without this, fish the player cannot tempt slowly fill the spot. */
const STAY = [150, 480] as const;
const CELL = 10;

export function makePersonality(rng: Rng): Personality {
  const v = () => .75 + .5 * rng();
  return { fire: v(), grit: v(), cunning: v(), flash: v() };
}
export function temperament(p: Personality): string {
  const top = (Object.keys(p) as (keyof Personality)[]).sort((a, b) => p[b] - p[a])[0]!;
  return p[top] < 1.08 ? 'Even-tempered' : { fire: 'Hot-headed', grit: 'Never quits', cunning: 'Dirty fighter', flash: 'Show-off' }[top];
}
export function rollSize(sp: Species, rng: Rng, cls: 'wild' | 'average' | 'large' | 'trophy' = 'wild'): number {
  const u = rng();
  if (cls === 'trophy') return sp.typ + (sp.max - sp.typ) * (.55 + .45 * u);
  if (cls === 'large') return sp.typ + (sp.max - sp.typ) * (.25 + .25 * u);
  if (cls === 'average' || sp.fictional) return sp.typ * (.85 + .2 * u);
  return u < .9 ? sp.typ * (.45 + 1.1 * rng()) : sp.typ + (sp.max - sp.typ) * rng() ** 2;
}

export class Ecosystem {
  readonly agents: Agent[] = [];
  /** noise per 10 m cell, decays over time */
  readonly noise = new Array<number>(Math.ceil(FAR / CELL) + 1).fill(0);
  frenzy = 0;
  private grid: Agent[][] = [];
  private nextId = 1;
  private tick = 0;

  constructor(private readonly loc: Location, private readonly rng: Rng, env: Env, private readonly luck = 0) {
    for (let i = 0; i < POOL; i++) this.agents.push(this.spawn({} as Agent, env));
  }

  /** Reuses a pooled slot. */
  private spawn(a: Agent, env: Env): Agent {
    const names = Object.keys(this.loc.fish);
    const name = pickWeighted(this.rng, names, (n) => {
      const s = species(n);
      const rare = s.role === 'bait' ? 1 : 1 + this.luck * .25 * Math.min(4, s.value / 100);
      return this.loc.fish[n]! * rare * (s.role === 'bait' ? 1 : activity(env, s.temp));
    })!;
    const sp = species(name);
    const cover = this.loc.structures[Math.floor(this.rng() * this.loc.structures.length)]!;
    const home = this.rng() < .5 ? clamp(cover.dist + (this.rng() - .5) * 14, 4, FAR - 2) : 6 + this.rng() * (FAR - 10);
    return Object.assign(a, { id: this.nextId++, alive: true, sp, kg: rollSize(sp, this.rng), p: makePersonality(this.rng), home,
      x: home, d: clamp(sp.depth + (this.rng() - .5) * .25, .02, .98), vx: 0, vd: 0, mind: 'roam' as Mind, mindT: this.rng() * 4, hunger: this.rng(), fear: 0, interest: 0, stay: STAY[0] + this.rng() * (STAY[1] - STAY[0]) });
  }

  /** Add a particular fish (legends, events, tests). */
  inject(name: string, x: number, env: Env): Agent {
    const slot = this.agents.find((a) => a.sp.role !== 'bait') ?? this.agents[0]!;
    this.spawn(slot, env);
    const sp = species(name);
    return Object.assign(slot, { sp, kg: rollSize(sp, this.rng), x, home: x, d: sp.depth, hunger: 1 });
  }

  /** A splash or other racket. Scares fish nearby; repeated noise pushes big fish off. */
  disturb(x: number, strength: number): EcoEvent[] {
    const out: EcoEvent[] = [];
    const cell = clamp(Math.floor(x / CELL), 0, this.noise.length - 1);
    this.noise[cell]! += strength;
    for (const a of this.agents) {
      const gap = Math.abs(a.x - x);
      if (!a.alive || gap > 10) continue;
      a.fear = clamp(a.fear + strength * (1 - gap / 10) * a.p.cunning, 0, 1.5);
      a.interest = 0;
      if (this.noise[cell]! > 1.6 && a.kg > a.sp.typ * 1.4 && a.sp.role === 'predator') { a.alive = false; a.mindT = 40; out.push({ type: 'left', name: a.sp.name }); }
    }
    return out;
  }

  private near(x: number): Agent[] {
    const c = Math.floor(x / CELL);
    return [...(this.grid[c - 1] ?? []), ...(this.grid[c] ?? []), ...(this.grid[c + 1] ?? [])];
  }

  step(dt: number, env: Env, lure: Lure | null): EcoEvent[] {
    const out: EcoEvent[] = [];
    this.tick++;
    this.frenzy = Math.max(0, this.frenzy - dt);
    for (let i = 0; i < this.noise.length; i++) this.noise[i] = Math.max(0, this.noise[i]! - dt * .05);
    this.grid = [];
    for (const a of this.agents) if (a.alive) (this.grid[Math.floor(a.x / CELL)] ??= []).push(a);
    const focus = lure?.x ?? 25;
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i]!;
      if (!a.alive) { a.mindT -= dt; if (a.mindT <= 0) this.spawn(a, env); continue; }
      a.stay -= dt;
      if (a.stay <= 0 && a.interest < .25 && !(lure && Math.abs(a.x - lure.x) < 12)) { a.alive = false; a.mindT = 2 + this.rng() * 6; continue; }
      /* level of detail: distant fish update at quarter rate */
      const far = Math.abs(a.x - focus) > 30;
      if (far && (this.tick + i) % 4 !== 0) continue;
      this.think(a, far ? dt * 4 : dt, env, lure, out);
    }
    return out;
  }

  private think(a: Agent, dt: number, env: Env, lure: Lure | null, out: EcoEvent[]): void {
    const sp = a.sp, act = activity(env, sp.temp) * (this.frenzy > 0 ? 1.8 : 1);
    a.hunger = clamp(a.hunger + dt * .012 * act, 0, 1);
    a.fear = Math.max(0, a.fear - dt * .12);
    a.mindT -= dt;
    let tx = a.home + Math.sin(a.id + this.tick * .01) * 6, td = sp.depth, pace = .35;
    const neighbours = this.near(a.x);
    const threat = sp.role !== 'predator' ? neighbours.find((o) => o.sp.role === 'predator' && o.kg > a.kg * 3 && Math.abs(o.x - a.x) < 5 && (o.mind === 'hunt')) : undefined;
    let mind: Mind;
    if (a.fear > .4) { mind = 'flee'; tx = a.x + (a.x > (lure?.x ?? a.home) ? 8 : -8); td = .9; pace = 1.6; }
    else if (threat) {
      const cover = this.loc.structures.reduce((b, s) => (Math.abs(s.dist - a.x) < Math.abs(b.dist - a.x) ? s : b));
      mind = 'hide'; tx = cover.dist; td = .85; pace = 1.2;
    } else {
      const prey = sp.role === 'predator' && a.hunger > .55 ? neighbours.find((o) => o.alive && o.sp.role !== 'predator' && o.kg < a.kg * .35 && Math.hypot(o.x - a.x, (o.d - a.d) * 12) < 8) : undefined;
      const rival = sp.territorial && Math.abs(a.x - a.home) < 6 ? neighbours.find((o) => o !== a && o.sp.territorial && Math.abs(o.x - a.x) < 4 && o.kg < a.kg) : undefined;
      if (prey) {
        mind = 'hunt'; tx = prey.x; td = prey.d; pace = 1.1;
        if (Math.hypot(prey.x - a.x, (prey.d - a.d) * 8) < 1) {
          prey.alive = false; prey.mindT = 6 + this.rng() * 10; a.hunger = 0; out.push({ type: 'boil', x: a.x, d: a.d });
        }
      } else if (rival) { mind = 'territorial'; tx = rival.x; td = rival.d; pace = .9; rival.fear = Math.max(rival.fear, .5); }
      else if (sp.school) {
        const mates = neighbours.filter((o) => o.sp === sp);
        mind = 'school';
        if (mates.length > 1) { tx = (mates.reduce((s, o) => s + o.x, 0) / mates.length) * .9 + tx * .1; td = mates.reduce((s, o) => s + o.d, 0) / mates.length; }
      } else if (act < .65) { mind = 'rest'; pace = .1; td = Math.min(.95, sp.depth + .2); }
      else if (Math.abs(env.flow) > .55) { mind = 'migrate'; tx = a.x + (env.tide > 0 ? -3 : 3); pace = .5; }
      else if (sp.role === 'forager' && a.hunger > .5) { mind = 'feed'; td = .97; pace = .25; if (this.rng() < dt * .2) a.hunger = .2; }
      else mind = 'roam';
    }

    /* the lure: fish notice it, approach, then commit */
    if (lure && a.fear < .4 && mind !== 'hide') {
      const liked = sp.tech.includes(lure.tech);
      const bait = lure.tech === 'live' || lure.tech === 'dead' || lure.tech === 'bottom';
      const sense = (bait ? 9 : 7 * (1 - env.turbidity * .6) + 6 * Math.min(1, lure.action) * env.turbidity) * (.6 + .4 * env.light + (bait ? .3 : 0));
      const gap = Math.hypot(a.x - lure.x, (a.d - lure.d) * 10);
      const depthOk = clamp(1 - Math.abs(lure.d - sp.depth) * (lure.tech === 'surface' ? .6 : 1.2), 0, 1);
      const speedOk = lure.speed === 0 || bait ? 1 : clamp(1 - Math.abs(lure.speed - sp.lure) * 1.5, .1, 1);
      const sizeOk = a.kg * 1000 < 80 && !bait ? .4 : 1;
      if (liked && gap < sense && depthOk > .15) {
        a.interest += dt * lure.action * depthOk * speedOk * sizeOk * act * (1 - lure.vis) * (.5 + a.hunger) * .7 * (1 + lure.skill * .03) / a.p.cunning;
        if (a.interest > .25) { mind = 'investigate'; tx = lure.x; td = lure.d; pace = .9; }
        if (a.interest > 1 && gap < 2.5) { a.interest = 0; a.hunger = 0; out.push({ type: 'strike', agent: a }); }
      } else a.interest = Math.max(0, a.interest - dt * .2);
    } else a.interest = Math.max(0, a.interest - dt * .2);

    a.mind = mind;
    const speed = sp.speed * pace * (mind === 'flee' ? 1.4 : 1);
    a.vx += (clamp(tx - a.x, -speed, speed) - a.vx) * Math.min(1, dt * 2);
    a.vd += (clamp((td - a.d) * .6, -.3, .3) - a.vd) * Math.min(1, dt * 2);
    a.x = clamp(a.x + a.vx * dt, 2, FAR);
    a.d = clamp(a.d + a.vd * dt, .02, .99);
  }
}
