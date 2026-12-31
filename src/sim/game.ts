/** The whole game as one headless object. Rendering, sound and UI only read it and send commands. */
import { clamp, makeRng, type Rng } from '../core/rng';
import { Fsm } from '../core/fsm';
import { species, SPECIES, type Species } from '../data/fish';
import { location, LOCATIONS, VESSELS, type Location, type Vessel } from '../data/locations';
import { HOOKS, LEADERS, LINES, REELS, RODS, TECH, type Rig } from '../data/tackle';
import { ACHIEVEMENTS, CHALLENGES, EVENTS, LEGENDS, TOURNAMENT, levelFor, type Goal } from '../data/progression';
import { mayKeep, type Verdict } from '../data/rules';
import type { SaveData } from '../persist/schema';
import { activity, makeEnv, stepEnv, type Env } from './environment';
import { Ecosystem, makePersonality, rollSize, type Agent, type Lure } from './ecosystem';
import { cast, nearest, type Landing } from './casting';
import { newLure, stepLure, type LureState } from './lure';
import { hooked, newFight, stepFight, type Fight, type Hooked, type RodPos } from './fight';

export type Phase = 'ready' | 'charging' | 'flying' | 'present' | 'bite' | 'fight' | 'landed';
const TABLE: Record<Phase, readonly Phase[]> = {
  ready: ['charging', 'present', 'fight'], charging: ['flying', 'ready'], flying: ['present', 'ready'],
  present: ['bite', 'ready'], bite: ['fight', 'ready'], fight: ['landed', 'ready'], landed: ['ready'],
};
export type GameEvent = { type: string; text?: string; big?: boolean };
export interface Controls { wind: boolean; speed: number; rod: RodPos; drag: number; angle: number; aim: number }
export interface Catch { fish: Hooked; agent: Species; verdict: Verdict; secs: number; jumps: number; runs: number; peak: number; value: number; tank: boolean; record: boolean; firstEver: boolean }
export const UPGRADES = {
  rod: { name: 'Better Rod', desc: '+25% catch value per level.', base: 40, growth: 2.3 },
  bait: { name: 'Fancy Bait', desc: 'Fish take notice faster.', base: 60, growth: 2.4 },
  auto: { name: 'Auto Fisher', desc: 'Earns coins while you are away (up to 8 h).', base: 100, growth: 1.9 },
  luck: { name: 'Lucky Lure', desc: 'Valuable fish turn up more often.', base: 150, growth: 2.6 },
} as const;
const STEP = 1 / 30;
/** Seconds. The window opens when the fish has the lure; a strike up to EARLY before that still hooks. */
export const STRIKE = { window: 2.8, assistWindow: 4.2, early: .3 } as const;

export class Game {
  readonly fsm = new Fsm<Phase>('ready', TABLE);
  controls: Controls = { wind: false, speed: .35, rod: 'up', drag: 3, angle: 34, aim: 0 };
  env!: Env; eco!: Ecosystem; lure: LureState | null = null; fight: Fight | null = null; landing: Landing | null = null;
  lastCatch: Catch | null = null;
  power = 0; flight = 0; near = 0;
  bite: { agent: Agent; t: number; nib: number; delay: number; window: number; quick: number; announced: boolean } | null = null;
  tournament: { left: number; score: number } | null = null;
  event: { id: string; name: string; left: number } | null = null;
  private tank = false; private twitched = false; private netted = false; private sinceStrike = 9; private t = 0; private acc = 0; private eventIn = 70; private autoIn = 20;
  private events: GameEvent[] = [];
  private readonly rng: Rng;

  constructor(public save: SaveData, seed: number) {
    this.rng = makeRng(seed);
    this.enter(save.spot);
  }

  get phase(): Phase { return this.fsm.state; }
  get loc(): Location { return location(this.save.spot); }
  get level(): number { return levelFor(this.save.xp); }
  drain(): GameEvent[] { return this.events.splice(0); }
  private say(type: string, text?: string, big?: boolean): void { this.events.push({ type, text, big }); }

  private enter(id: string): void {
    this.save.spot = id;
    this.env = makeEnv(new Date(this.save.clock), this.loc);
    this.eco = new Ecosystem(this.loc, this.rng, this.env, this.save.levels.luck);
  }

  /* ---------- travel, shop ---------- */
  canTravel(id: string): string | null {
    const l = location(id);
    if (!this.save.unlocked[id]) return 'Locked';
    if (l.vessel !== 'shore' && !this.save.vessels.includes(l.vessel) && !this.betterThan(l.vessel)) return `Needs a ${VESSELS[l.vessel].name}`;
    return null;
  }
  private betterThan(v: Vessel): boolean {
    const order: Vessel[] = ['kayak', 'tinny', 'boat', 'offshore'];
    return this.save.vessels.some((o) => order.indexOf(o) >= order.indexOf(v));
  }
  travel(id: string): boolean {
    if (this.canTravel(id)) return false;
    this.reset(); this.enter(id); this.say('travel', `Now fishing: ${this.loc.name}.`);
    return true;
  }
  unlock(id: string): boolean {
    const l = location(id), s = this.save;
    if (s.unlocked[id] || this.level < l.level || s.coins < l.cost) return false;
    s.coins -= l.cost; s.unlocked[id] = true; this.say('unlock', `${l.name} unlocked.`);
    return true;
  }
  buyVessel(v: Vessel): boolean {
    const d = VESSELS[v], s = this.save;
    if (s.vessels.includes(v) || this.level < d.level || s.coins < d.cost) return false;
    s.coins -= d.cost; s.vessels.push(v); this.say('unlock', `${d.name} is yours.`);
    return true;
  }
  upgradeCost(id: keyof typeof UPGRADES): number { const u = UPGRADES[id]; return Math.round(u.base * u.growth ** this.save.levels[id]); }
  buyUpgrade(id: keyof typeof UPGRADES): boolean {
    const c = this.upgradeCost(id);
    if (this.save.coins < c) return false;
    this.save.coins -= c; this.save.levels[id]++; this.say('coin', `Bought ${UPGRADES[id].name}.`);
    return true;
  }
  setRig<K extends keyof Rig>(key: K, value: Rig[K]): boolean {
    if (this.phase !== 'ready') return false;
    const tables: Partial<Record<keyof Rig, Record<string, { level: number }>>> = { rod: RODS, reel: REELS, line: LINES, leader: LEADERS, hook: HOOKS };
    const need = tables[key]?.[value as string]?.level ?? 1;
    if (this.level < need) return false;
    this.save.rig[key] = value;
    if (key === 'line' || key === 'leader') this.save.rig.knot = .8;
    return true;
  }
  tieKnot(accuracy: number): void { this.save.rig.knot = Math.round((.7 + .3 * clamp(accuracy, 0, 1)) * 100) / 100; this.say('coin', `Knot tied at ${Math.round(this.save.rig.knot * 100)}%.`); }

  /* ---------- commands ---------- */
  reset(msg?: string): void {
    this.fsm.state = 'ready'; this.lure = null; this.fight = null; this.bite = null; this.landing = null; this.tank = false;
    this.controls.wind = false; this.sinceStrike = 9;
    if (msg) this.say('status', msg);
  }
  castStart(): void {
    if (this.phase !== 'ready') return;
    const rig = this.save.rig, boat = this.loc.vessel !== 'shore' || this.save.vessels.length > 1;
    if (rig.tech === 'troll') {
      const can = this.save.vessels.some((v) => VESSELS[v].trolling);
      if (!can || !boat) return this.say('status', 'Trolling needs a tinny or bigger.');
      this.lure = newLure('troll', 40, .35); this.fsm.go('present'); return this.say('status', 'Trolling. Set the speed and watch the rod.');
    }
    if (this.loc.vessel === 'kayak' && rig.rod === 'heavy') return this.say('status', 'A heavy rod is too much for the kayak. Change rod.');
    this.t = 0; this.power = 0; this.fsm.go('charging');
  }
  castRelease(): void {
    if (this.phase !== 'charging') return;
    this.landing = cast(this.save.rig, Math.max(.08, this.power), this.controls.angle, this.controls.aim, this.env.wind, this.save.skills.casting, this.rng);
    this.fsm.go('flying'); this.flight = 0; this.say('cast');
  }
  twitch(): void { if (this.phase === 'present') { this.twitched = true; this.say('twitch'); } }
  net(): void { this.netted = true; }
  strike(): void {
    if (this.phase === 'present') { this.sinceStrike = 0; return this.say('status', 'Nothing there.'); }
    const b = this.bite;
    if (this.phase !== 'bite' || !b || !this.lure) return;
    if (b.nib && b.t < b.nib - STRIKE.early) return this.reset('Struck on the nibble and pulled it away. Wait for the run.');
    if (b.delay && b.t < b.delay - STRIKE.early) return this.reset('Too quick. You pulled the lure out of its mouth.');
    const fish = hooked(b.agent.sp.name, b.agent.kg, b.agent.p);
    b.agent.alive = false; b.agent.mindT = 60;
    this.startFight(fish, this.lure.dist, b.t - b.nib - b.delay < b.quick ? .95 : .7);
  }
  /** Share of the strike window left, 1 to 0, or null when a strike would not hook. */
  strikeLeft(): number | null {
    const b = this.bite;
    if (this.phase !== 'bite' || !b || b.t < b.nib + b.delay) return null;
    return clamp(1 - (b.t - b.nib - b.delay) / b.window, 0, 1);
  }
  /** Practice fight: any species, nothing recorded. */
  hookTank(name: string, cls: 'average' | 'large' | 'trophy'): void {
    if (this.phase !== 'ready') return;
    this.tank = true;
    this.startFight(hooked(name, rollSize(species(name), this.rng, cls), makePersonality(this.rng)), 30, .95);
  }
  private startFight(fish: Hooked, dist: number, hookSet: number): void {
    const rig = this.save.rig;
    this.fight = newFight({ fish, rig, dist, hookSet: hookSet * HOOKS[rig.hook].set, assist: this.save.settings.assist,
      structure: this.tank ? .6 : this.near, skill: this.save.skills.fighting }, this.rng);
    this.controls.drag = Math.round(this.fight.limit * 3.5) / 10; this.controls.rod = 'up'; this.controls.wind = false; this.netted = false;
    this.fsm.go('fight');
    const big = fish.kg > species(fish.name).typ * 2;
    this.say('hooked', big ? 'THAT IS A BIG FISH.' : 'Hooked up!', big);
  }
  /** After landing: keep (only if legal) or release. */
  settle(keep: boolean): void {
    const c = this.lastCatch;
    if (this.phase !== 'landed' || !c) return;
    const s = this.save, kept = keep && c.verdict.keep;
    if (!c.tank) {
      const coins = kept ? c.value : Math.round(c.value * .8);
      s.coins += coins;
      if (!kept) { s.released++; s.xp += Math.round(10 + c.value * .05); this.eco.frenzy = Math.max(this.eco.frenzy, 8); }
      const j = s.journal[0];
      if (j) j.kept = kept;
      this.say('coin', kept ? `Kept. +${coins} coins.` : `Released. +${coins} coins and a bonus to experience.`);
      this.checkGoals();
    }
    this.fsm.go('ready'); this.fight = null; this.lure = null; this.landing = null; this.tank = false;
  }
  private finishFight(): void {
    const f = this.fight!, fish = f.fish, sp = species(fish.name), s = this.save, tank = this.tank;
    s.rig.knot = Math.max(.7, Math.round((s.rig.knot - .05) * 100) / 100);
    if (f.result === 'lost') {
      this.say('lost', `Lost a ${fish.name} (${fish.cm} cm) after ${Math.round(f.t)}s. ${f.reason}`);
      return this.reset();
    }
    const size = clamp(Math.sqrt(fish.kg / sp.typ), .5, 3);
    const bonus = this.event?.id === 'bonus' ? 1.5 : 1;
    const value = tank ? 0 : Math.max(1, Math.round(sp.value * 2 * size * (1 + s.levels.rod * .25) * bonus));
    const old = s.best[fish.name], record = !tank && (!old || fish.kg > old.kg), firstEver = !tank && !s.caught[fish.name];
    this.lastCatch = { fish, agent: sp, verdict: mayKeep(fish.name, fish.cm, this.env.date, sp.fictional), secs: Math.round(f.t), jumps: f.jumps, runs: f.runs, peak: f.maxTension, value, tank, record, firstEver };
    if (!tank) {
      const before = this.level;
      s.totalCaught++; s.caught[fish.name] = (s.caught[fish.name] ?? 0) + 1;
      s.xp += Math.round((12 + Math.sqrt(sp.value) * 4) * size * (firstEver ? 2 : 1));
      s.skills.fighting = Math.min(10, s.skills.fighting + .1 * size); s.skills.lure = Math.min(10, s.skills.lure + .08);
      if (record) s.best[fish.name] = { kg: fish.kg, cm: fish.cm, secs: Math.round(f.t), jumps: f.jumps, spot: this.loc.name, assist: s.settings.assist };
      if (!s.techUsed.includes(s.rig.tech)) s.techUsed.push(s.rig.tech);
      if (LEGENDS.some((l) => l.name === fish.name) && !s.legends.includes(fish.name)) s.legends.push(fish.name);
      s.journal.unshift({ sp: fish.name, cm: fish.cm, kg: Math.round(fish.kg * 100) / 100, location: this.loc.id, date: this.env.date.toISOString().slice(0, 10), hour: this.env.hour,
        weather: this.env.weather, tide: Math.round(this.env.tide * 100) / 100, tech: s.rig.tech, rig: `${RODS[s.rig.rod].name}, ${LINES[s.rig.line].name}`, kept: false, assist: s.settings.assist, temper: fish.label });
      s.journal.length = Math.min(s.journal.length, 500);
      if (this.tournament) this.tournament.score += fish.cm;
      if (this.level > before) this.say('level', `Level ${this.level}! New gear and places may be open.`, true);
    }
    this.fsm.go('landed');
    this.say('landed', `Landed: ${fish.name}, ${fish.cm} cm.`, fish.cm >= 100 || record);
  }
  goalState(g: Goal): { value: number; done: boolean } { const value = g.progress(this.save); return { value: Math.min(value, g.need), done: value >= g.need }; }
  private checkGoals(): void {
    for (const g of [...CHALLENGES, ...ACHIEVEMENTS]) {
      if (this.save.claimed.includes(g.id) || !this.goalState(g).done) continue;
      this.save.claimed.push(g.id); this.save.coins += g.reward; this.save.xp += Math.round(g.reward / 4);
      this.say('achievement', `${g.name} complete: +${g.reward} coins.`, true);
    }
  }
  startTournament(): void { if (!this.tournament) { this.tournament = { left: TOURNAMENT.secs, score: 0 }; this.say('status', 'Tournament on: most centimetres in three minutes.'); } }

  offline(now: number): number {
    const secs = Math.min(8 * 3600, Math.floor((now - this.save.lastSeen) / 1000));
    if (secs < 120 || !this.save.levels.auto) return 0;
    const coins = Math.floor(secs / 20) * this.save.levels.auto * 6;
    this.save.coins += coins;
    return coins;
  }

  /* ---------- time ---------- */
  /** Call with real elapsed seconds; the simulation advances in fixed steps. */
  update(seconds: number): void {
    this.acc += Math.min(.25, seconds);
    while (this.acc >= STEP) { this.acc -= STEP; this.step(STEP); }
  }
  step(dt: number): void {
    const s = this.save;
    stepEnv(this.env, dt / 60, this.loc, this.rng); /* one real second is one game minute */
    s.clock = this.env.date.getTime();
    this.tickEvents(dt);
    const rig = s.rig;
    let lure: Lure | null = null;
    this.sinceStrike += dt;
    if (this.phase === 'charging') { this.t += dt; this.power = (1 - Math.cos(this.t * (s.settings.assist ? 2 : 3))) / 2; }
    else if (this.phase === 'flying') { this.flight += dt; if (this.flight >= .8) this.splashdown(); }
    else if (this.phase === 'present' && this.lure) {
      stepLure(this.lure, { wind: this.controls.wind, speed: this.controls.speed, twitch: this.twitched }, dt, this.rng);
      if (this.lure.snagged) return this.reset('Snagged on the bottom. Lost the rig.');
      if (this.lure.stripped) return this.reset('Pickers stripped the bait. Cast a fresh one.');
      if (this.lure.dist < 3) return this.reset('Lure is back at your feet. Cast again.');
      lure = { x: this.lure.dist, d: this.lure.depth, tech: rig.tech, action: this.lure.act * (1 + s.levels.bait * .25), speed: this.lure.speed, vis: LINES[rig.line].vis + LEADERS[rig.leader].vis, skill: s.skills.lure };
    } else if (this.phase === 'bite' && this.bite) this.stepBite(dt);
    else if (this.phase === 'fight' && this.fight) {
      const slow = this.fight.beh === 'jump' && this.fight.fish.kg > this.fight.base.typ * 2 ? .55 : 1;
      stepFight(this.fight, { reel: this.controls.wind, rod: this.controls.rod, drag: this.controls.drag, net: this.netted }, dt * slow);
      this.netted = false;
      for (const e of this.fight.events.splice(0)) this.say('fight:' + e);
      if (this.fight.result) this.finishFight();
    }
    this.twitched = false;
    for (const e of this.eco.step(dt, this.env, lure)) {
      if (e.type === 'boil') this.say('boil');
      else if (e.type === 'left') this.say('status', `Too much noise. A big ${e.name} has cleared out.`);
      else if (this.phase === 'present') this.startBite(e.agent);
    }
  }
  private tickEvents(dt: number): void {
    if (this.event && (this.event.left -= dt) <= 0) this.event = null;
    this.eventIn -= dt;
    if (this.eventIn <= 0 && !this.event) {
      const e = EVENTS[Math.floor(this.rng() * EVENTS.length)]!;
      this.event = { id: e.id, name: e.name, left: e.secs }; this.eventIn = 120 + this.rng() * 120;
      if (e.id === 'frenzy') this.eco.frenzy = e.secs;
      this.say('event', `${e.name}: ${e.text}`, true);
    }
    if (this.tournament && (this.tournament.left -= dt) <= 0) {
      const score = this.tournament.score, medal = TOURNAMENT.medals.find((m) => score >= m[1]);
      this.tournament = null;
      if (medal) { this.save.medals.push(medal[0]); this.save.coins += medal[2]; this.checkGoals(); }
      this.say('achievement', medal ? `Tournament over: ${score} cm, ${medal[0]} medal, +${medal[2]} coins.` : `Tournament over: ${score} cm. No medal this time.`, true);
    }
    this.autoIn -= dt;
    if (this.autoIn <= 0) { this.autoIn = 20; this.save.coins += this.save.levels.auto * 6; }
  }
  private splashdown(): void {
    const land = this.landing!, rig = this.save.rig, { s, gap } = nearest(land, this.loc.structures);
    this.say('splash');
    this.eco.disturb(land.dist, .35 + TECH[rig.tech].weight / 120).forEach((e) => e.type === 'left' && this.say('status', `A big ${e.name} spooked and left.`));
    if (gap < 1.5 && s.kind !== 'weed' && s.kind !== 'bait') return this.reset(`Cast into the ${s.name} and snagged it. Aim just beside it.`);
    this.save.skills.casting = Math.min(10, this.save.skills.casting + (gap < 6 ? .08 : .02));
    if (s.hidden && gap < 5 && !this.save.secrets.includes(this.loc.id + ':' + s.id)) {
      this.save.secrets.push(this.loc.id + ':' + s.id); this.save.xp += 80;
      this.say('achievement', `Hidden spot found: ${s.name}.`, true); this.checkGoals();
    }
    this.near = clamp(1 - gap / 14, 0, 1);
    this.lure = newLure(rig.tech, land.dist, this.near);
    this.fsm.go('present');
    this.say('status', `${Math.round(land.dist)} m, ${gap < 12 && (!s.hidden || gap < 5) ? 'close to the ' + s.name : 'open water'}. ${TECH[rig.tech].help}`);
    const legend = LEGENDS.find((l) => l.location === this.loc.id && !this.save.legends.includes(l.name) && l.when(this.env, rig.tech));
    if (legend && this.near > .4 && this.rng() < .35) { const a = this.eco.inject(legend.name, land.dist + 4, this.env); a.hunger = 1; this.say('event', 'Something very large just moved below.', true); }
  }
  private startBite(agent: Agent): void {
    const tech = this.save.rig.tech, assist = this.save.settings.assist, mode = TECH[tech].mode;
    const nib = mode === 'wait' ? .7 + this.rng() * (tech === 'dead' ? 2.2 : 1.4) : 0, delay = tech === 'surface' ? (assist ? .2 : .45) : 0;
    this.bite = { agent, t: 0, nib, delay, window: assist ? STRIKE.assistWindow : STRIKE.window, quick: (tech === 'live' ? .96 : .72) * (assist ? 2 : 1), announced: !nib };
    this.fsm.go('bite');
    if (nib) this.say('nibble', 'Nibble. Wait for it.');
    else if (delay) this.say('boof', 'BOOF!');
    else this.say('strike', 'HIT! STRIKE!');
    /* the player struck a moment before the fish did: count it */
    if (this.sinceStrike + nib + delay <= STRIKE.early) { this.bite.t = nib + delay; this.strike(); }
  }
  private stepBite(dt: number): void {
    const b = this.bite!;
    b.t += dt;
    if (!b.announced && b.t >= b.nib) { b.announced = true; this.say('strike', 'LINE RUNNING! STRIKE!'); }
    if (b.t > b.nib + b.delay + b.window) { b.agent.fear = 1; this.reset('Missed it. Strike sooner.'); }
  }
  /** Things a good angler would know right now. */
  conditions(): string {
    const e = this.env;
    return activity(e, [22, 31]) > 1.15 ? 'Fish are active' : activity(e, [22, 31]) < .75 ? 'Fish are quiet' : 'Fair fishing';
  }
}
export const allLocations = LOCATIONS;
export const allSpecies = SPECIES;
