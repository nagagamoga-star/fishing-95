/** Saltwake Estuary as one headless game. Renderer and HUD only read it. */
import { activity, makeClock, skyLabel, stepClock, type Clock } from './clock';
import { castLine } from './cast';
import { scare, spawnShoal, stepFish, type Lure, type Senses } from './fish';
import { startFight, stepFight, type Fight } from './line';
import { clamp } from './math';
import { makeRng, type Rng } from './rng';
import type { Fish, Tech } from './species';
import { LANDMARKS, depthAt, walkable, waterY } from './terrain';

export type Phase = 'roam' | 'charging' | 'flying' | 'present' | 'bite' | 'fight' | 'landed';
export type Mode = 'foot' | 'kayak';
export interface JournalEntry { name: string; kg: number; place: string; sky: string }
export interface Quest { id: string; title: string; text: string; done: boolean }

export class AdventureGame {
  readonly rng: Rng;
  clock: Clock;
  fish: Fish[];
  phase: Phase = 'roam';
  mode: Mode = 'foot';
  x: number = LANDMARKS.spawn.x; z: number = LANDMARKS.spawn.z; yaw = Math.PI;
  power = 0; chargeT = 0; flyT = 0;
  lure: Lure | null = null;
  fight: Fight | null = null;
  hooked: Fish | null = null;
  biteT = 0;
  tech: Tech = 'soft';
  drag = 2.4;
  reel = false;
  twitch = false;
  twitchSeq = 0;
  under = false;
  skill = { casting: 1, lure: 1, fighting: 1 };
  journal: JournalEntry[] = [];
  quest: Quest = { id: 'jack', title: "Mara's jack", text: 'Talk to Mara on the jetty.', done: false };
  talked = false;
  foundDrain = false;
  spoke = 0;
  message = 'Saltwake Estuary. Walk the spit. The kayak is on the sand.';
  noise = 0; noiseX = 0; noiseZ = 0;
  lastCatch: JournalEntry | null = null;
  time = 0;
  /** Debug captures freeze the clock so a chosen hour and weather stay put. */
  clockPaused = false;

  constructor(seed = 7) {
    this.rng = makeRng(seed);
    this.clock = makeClock(16.4);
    this.fish = spawnShoal(this.rng, this.clock.tide);
  }

  get tideY(): number { return waterY(this.clock.tide); }
  get conditions(): string { return skyLabel(this.clock); }
  get biteHint(): string { return activity(this.clock) > 1.15 ? 'Fish are moving' : 'Quiet water'; }

  say(text: string): void { this.message = text; }

  /**
   * WASD / stick step. Foot travel is relative to the current facing.
   * Strafe and reverse keep that facing, so A/S/D cannot spin the yaw every frame.
   * Kayak A/D turns the hull; W/S paddles along the bow.
   */
  steer(strafe: number, forward: number, dt: number): void {
    if (this.phase !== 'roam' && this.phase !== 'present') return;
    if (!strafe && !forward) return;
    if (this.mode === 'kayak') {
      this.yaw += strafe * 1.55 * dt;
      if (Math.abs(forward) > .01) this.stepMove(Math.sin(this.yaw) * forward, Math.cos(this.yaw) * forward, dt, false);
      return;
    }
    const yaw = this.yaw;
    const dx = Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    const dz = Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const facingDot = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    this.stepMove(dx, dz, dt, facingDot > .2 * (Math.hypot(dx, dz) || 1));
  }

  move(dx: number, dz: number, dt: number): void {
    this.stepMove(dx, dz, dt, true);
  }

  private stepMove(dx: number, dz: number, dt: number, faceTravel: boolean): void {
    if (this.phase !== 'roam' && this.phase !== 'present') return;
    const speed = this.mode === 'kayak' ? 3.4 : depthAt(this.x, this.z, this.clock.tide) > .15 ? 2.1 : 3.6;
    const len = Math.hypot(dx, dz) || 1;
    const nx = this.x + (dx / len) * speed * dt;
    const nz = this.z + (dz / len) * speed * dt;
    if (walkable(nx, nz, this.clock.tide, this.mode === 'kayak')) { this.x = nx; this.z = nz; }
    else if (walkable(nx, this.z, this.clock.tide, this.mode === 'kayak')) this.x = nx;
    else if (walkable(this.x, nz, this.clock.tide, this.mode === 'kayak')) this.z = nz;
    if (faceTravel && (dx || dz)) this.yaw = Math.atan2(dx, dz);
    if (this.mode === 'foot' && depthAt(this.x, this.z, this.clock.tide) > .2) {
      this.noise = Math.max(this.noise, .35); this.noiseX = this.x; this.noiseZ = this.z;
    }
    if (Math.hypot(this.x - LANDMARKS.drain.x, this.z - LANDMARKS.drain.z) < 8 && this.under) {
      if (!this.foundDrain) { this.foundDrain = true; this.say('The drain under the east roots. Jack water.'); if (this.talked) this.quest.text = 'Land a mangrove jack near the drain.'; }
    }
  }

  toggleKayak(): void {
    if (this.phase !== 'roam') return;
    if (this.mode === 'kayak') {
      if (depthAt(this.x, this.z, this.clock.tide) > .7) return this.say('Too deep to step out. Paddle to the sand.');
      this.mode = 'foot'; this.say('Back on the sand.'); return;
    }
    const nearKayak = Math.hypot(this.x - LANDMARKS.kayak.x, this.z - LANDMARKS.kayak.z) <= 4.2;
    if (!nearKayak && depthAt(this.x, this.z, this.clock.tide) < .25)
      return this.say('The kayak is pulled up on the spit.');
    if (nearKayak) { this.x = LANDMARKS.kayak.x; this.z = LANDMARKS.kayak.z; }
    this.mode = 'kayak'; this.say('Paddle quietly. Jacks hear a hull.');
  }

  talk(): void {
    if (Math.hypot(this.x - LANDMARKS.mara.x, this.z - LANDMARKS.mara.z) > 4.5) return this.say('Mara is on the jetty.');
    this.talked = true;
    this.spoke += 1;
    this.quest.text = this.foundDrain ? 'Land a mangrove jack near the drain.' : 'Look under the east roots. There is a drain the jacks use.';
    this.say('Mara: Bring me a jack from the drain. Look under the water — the roots hide the mouth.');
  }

  castStart(): void {
    if (this.phase !== 'roam') return;
    this.phase = 'charging'; this.chargeT = 0; this.power = 0;
  }
  castRelease(): void {
    if (this.phase !== 'charging') return;
    const land = castLine(this.x, this.z, this.yaw, Math.max(.12, this.power), this.skill.casting, this.clock.rain ? 2 : 0);
    this.lure = { x: land.x, z: land.z, depth: .45, tech: this.tech, action: .4, speed: 0 };
    this.phase = 'flying'; this.flyT = 0;
    this.noise = .55; this.noiseX = land.x; this.noiseZ = land.z;
    scare(this.fish, land.x, land.z, .45);
    this.say(`${Math.round(land.dist)} m. Work the lure.`);
  }

  retrieve(dt: number, winding: boolean): void {
    if (!this.lure || this.phase !== 'present') return;
    const dx = this.x - this.lure.x, dz = this.z - this.lure.z, d = Math.hypot(dx, dz) || 1;
    const spd = winding ? 3.4 : 0;
    this.lure.x += (dx / d) * spd * dt; this.lure.z += (dz / d) * spd * dt;
    this.lure.speed = spd;
    if (this.twitch) { this.lure.action = 1; this.lure.depth = clamp(this.lure.depth + .08, .1, 1.2); this.twitchSeq += 1; }
    else this.lure.action = winding ? .7 : Math.max(.12, this.lure.action - dt * .5);
    this.twitch = false;
    if (d < 2.2) { this.lure = null; this.phase = 'roam'; this.say('Lure at your feet.'); }
  }

  strike(): void {
    if (this.phase !== 'bite' || !this.hooked || !this.lure) return;
    if (this.biteT > 2.4) { this.hooked.fear = 1; this.hooked = null; this.phase = 'present'; return this.say('Missed it.'); }
    const f = this.hooked;
    f.alive = false;
    this.fight = startFight(f.kind, f.kind.kg * (.85 + this.rng() * .4), Math.hypot(f.x - this.x, f.z - this.z), f);
    this.drag = this.fight.limit * .55;
    this.phase = 'fight';
    this.say(`Hooked a ${f.kind.name}!`);
  }

  net(): void {
    if (this.phase === 'fight' && this.fight) this.fightStep(1 / 30, true);
  }

  private fightStep(dt: number, net: boolean): void {
    if (!this.fight) return;
    stepFight(this.fight, { reel: this.reel, drag: this.drag, net }, dt, this.rng);
    if (this.fight.result === 'lost') {
      this.say(this.fight.reason); this.fight = null; this.hooked = null; this.lure = null; this.phase = 'roam';
    } else if (this.fight.result === 'landed') this.land();
  }

  private land(): void {
    const f = this.fight!, name = f.kind.name;
    const entry = { name, kg: Math.round(f.kg * 100) / 100, place: this.foundDrain && name === 'Mangrove Jack' ? 'East drain' : 'Saltwake Estuary', sky: this.conditions };
    this.journal.unshift(entry); this.lastCatch = entry;
    this.skill.fighting = Math.min(10, this.skill.fighting + .2);
    this.phase = 'landed';
    this.say(`Landed ${name}, ${entry.kg} kg. Journal updated.`);
    if (name === 'Mangrove Jack' && this.talked) {
      this.quest.done = true; this.quest.text = 'Mara has her jack. The estuary knows you a little better.';
    }
  }

  dismissCatch(): void {
    if (this.phase !== 'landed') return;
    this.phase = 'roam'; this.fight = null; this.hooked = null; this.lure = null; this.lastCatch = null;
  }

  step(dt: number): void {
    this.time += dt;
    if (!this.clockPaused) stepClock(this.clock, dt * .045);
    this.noise = Math.max(0, this.noise - dt * .4);
    // Twitch must animate even before a lure is in the water. Retrieve still
    // consumes the flag once the lure is working.
    if (this.twitch && this.phase !== 'present') {
      this.twitchSeq += 1;
      this.twitch = false;
    }
    if (this.phase === 'charging') { this.chargeT += dt; this.power = (1 - Math.cos(this.chargeT * 2.6)) / 2; }
    else if (this.phase === 'flying') { this.flyT += dt; if (this.flyT > .55) { this.phase = 'present'; } }
    else if (this.phase === 'present') this.retrieve(dt, this.reel);
    else if (this.phase === 'bite') {
      this.biteT += dt;
      if (this.biteT > 2.6) { if (this.hooked) this.hooked.fear = 1; this.hooked = null; this.phase = 'present'; this.say('The fish threw the lure.'); }
    } else if (this.phase === 'fight') this.fightStep(dt, false);

    const senses: Senses = {
      noiseX: this.noiseX, noiseZ: this.noiseZ, noise: this.noise + this.clock.rain * .15,
      shadowX: this.x, shadowZ: this.z, shadow: this.mode === 'kayak' ? .55 : .28,
    };
    const lure = this.phase === 'present' ? this.lure : null;
    const ev = stepFish(this.fish, dt, this.clock, lure, senses, this.rng);
    if (ev.boil) this.say('Bait boiled. Something hunted.');
    if (ev.strike && this.phase === 'present') {
      this.hooked = ev.strike; this.phase = 'bite'; this.biteT = 0; this.say('HIT! Strike!');
    }
  }

  /** Test helper: put a hungry jack on a working lure and land it with a careful fight. */
  debugCatchJack(): boolean {
    const jack = this.fish.find((f) => f.kind.name === 'Mangrove Jack' && f.alive);
    if (!jack) return false;
    this.x = 0; this.z = 14; this.yaw = Math.PI;
    this.talked = true; this.foundDrain = true;
    jack.x = this.x; jack.z = this.z - 8; jack.hunger = 1; jack.fear = 0; jack.interest = 0;
    this.phase = 'roam'; this.castStart(); this.power = .7; this.castRelease();
    this.phase = 'present'; this.flyT = 1;
    if (this.lure) { this.lure.x = jack.x; this.lure.z = jack.z; this.lure.action = 1; this.lure.tech = 'soft'; }
    const phaseNow = (): Phase => this.phase;
    for (let i = 0; i < 30 * 20; i++) {
      const p = phaseNow();
      if (p === 'bite' || p === 'fight' || p === 'landed') break;
      if (this.lure) { this.lure.action = 1; this.lure.x = jack.x; this.lure.z = jack.z; }
      this.step(1 / 30);
    }
    if (phaseNow() === 'bite') this.strike();
    for (let i = 0; i < 30 * 90 && phaseNow() === 'fight' && this.fight; i++) {
      this.reel = this.fight.tension < this.fight.limit * .7 && !this.fight.jumping;
      this.drag = this.fight.limit * (this.fight.jumping ? .35 : .55);
      this.step(1 / 30);
      if (this.fight && this.fight.dist < 3.1 && this.fight.stamina < .36) this.net();
    }
    return phaseNow() === 'landed' && this.journal.length > 0;
  }
}
