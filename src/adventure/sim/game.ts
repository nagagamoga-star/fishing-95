/** Saltwake Estuary as one headless game. Renderer and HUD only read it. */
import { activity, makeClock, skyLabel, stepClock, type Clock } from './clock';
import { castLine } from './cast';
import { scare, spawnFromTable, spawnShoal, stepFish, type Lure, type Senses } from './fish';
import { locationById, type FishingLocation } from './locations';
import { startFight, stepFight, type Fight } from './line';
import { clamp, wrapAngle } from './math';
import { makeRng, type Rng } from './rng';
import { lengthCm, type Fish, type Tech } from './species';
import { LANDMARKS, depthAt, onJetty, walkable, waterY } from './terrain';
import { STRANGER_FIRST, STRANGER_LINES, STRANGER_NOTE, strangerInRange, strangerPresent } from './stranger';
import { atmosphereFor, castWind, type Atmosphere } from './atmosphere';

export type Phase = 'roam' | 'charging' | 'flying' | 'present' | 'bite' | 'fight' | 'landed';
export type Mode = 'foot' | 'kayak';
export interface KayakTransition {
  kind: 'enter' | 'exit';
  /** Elapsed seconds. */
  t: number;
  duration: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  fromYaw: number;
  toYaw: number;
}
export interface JournalEntry { name: string; kg: number; cm: number; place: string; sky: string; latin: string; habitat: string; fact: string; photo: string; credit: string }
export interface Quest { id: string; title: string; text: string; done: boolean }

export class AdventureGame {
  readonly rng: Rng;
  clock: Clock;
  fish: Fish[];
  phase: Phase = 'roam';
  mode: Mode = 'foot';
  x: number = LANDMARKS.spawn.x; z: number = LANDMARKS.spawn.z; yaw = Math.PI;
  /** The kayak stays where it was left; exiting never teleports it home. */
  kayakX: number = LANDMARKS.kayak.x;
  kayakZ: number = LANDMARKS.kayak.z;
  /** Bow toward the water when beached. */
  kayakYaw = Math.PI;
  kayakTransition: KayakTransition | null = null;
  private jettySeen = false;
  location: FishingLocation = locationById('saltwake');
  private travelCount = 0;
  power = 0; chargeT = 0; flyT = 0;
  lure: Lure | null = null;
  fight: Fight | null = null;
  hooked: Fish | null = null;
  biteT = 0;
  /** Nibble taps before a committed bite; seq counters drive haptics/voice/captions. */
  nibbleSeq = 0; biteSeq = 0; nibbleStrength = 0;
  approachSeq = 0; hookSeq = 0; runSeq = 0; tensionSeq = 0; lostSeq = 0; landedSeq = 0;
  private wasRunning = false; private tensionWarnAt = -Infinity;
  private nextNibbleAt = 0; private nibbleFishId = -1;
  tech: Tech = 'soft';
  drag = 2.4;
  reel = false;
  twitch = false;
  twitchSeq = 0;
  under = false;
  skill = { casting: 1, lure: 1, fighting: 1 };
  journal: JournalEntry[] = [];
  discoveredLocations: string[] = ['saltwake'];
  discoveredSpecies: string[] = [];
  quest: Quest = { id: 'jack', title: "Mara's jack", text: 'Talk to Mara on the jetty.', done: false };
  talked = false;
  /** Mysterious stranger (Task 11): seen/reward persist across travel. */
  strangerSeen = false;
  strangerReward = false;
  strangerTalks = 0;
  private strangerPrompted = false;
  /** Journal notes that are not catches (stranger lore, hints). */
  notes: string[] = [];
  foundDrain = false;
  spoke = 0;
  message = 'Saltwake Estuary. Walk the spit. The kayak is on the sand.';
  private messageHoldUntil = 0;
  noise = 0; noiseX = 0; noiseZ = 0;
  lastCatch: JournalEntry | null = null;
  /** One follow cue per cast, so interest is visible before the HIT. */
  private followed = false;
  time = 0;
  /** Debug captures freeze the clock so a chosen hour and weather stay put. */
  clockPaused = false;

  constructor(seed = 7) {
    this.rng = makeRng(seed);
    this.clock = makeClock(16.4);
    this.fish = spawnShoal(this.rng, this.clock.tide);
  }

  get tideY(): number { return waterY(this.clock.tide); }
  get kayakTransitionProgress(): number {
    if (!this.kayakTransition) return 0;
    return clamp(this.kayakTransition.t / this.kayakTransition.duration, 0, 1);
  }
  get conditions(): string { return skyLabel(this.clock); }
  get biteHint(): string { return activity(this.clock) * this.atmosphere.biteModifier > 1.15 ? 'Fish are moving' : 'Quiet water'; }
  /** Phase 6 coherent wind/weather/tide field for renderer, audio and fish. */
  get atmosphere(): Atmosphere {
    return atmosphereFor(this.time, this.clock.hour, this.clock.weather, this.clock.tide, this.clock.flow, this.location.style);
  }
  get strangerPresent(): boolean { return strangerPresent(this.clock.hour, this.location.id); }
  get strangerNear(): boolean { return strangerInRange(this.x, this.z, this.clock.hour, this.location.id, this.mode); }

  say(text: string, holdSeconds = 0): void { this.message = text; if (holdSeconds) this.messageHoldUntil = this.time + holdSeconds; }

  /**
   * WASD / stick step. Foot travel is relative to the current facing.
   * Strafe and reverse keep that facing, so A/S/D cannot spin the yaw every frame.
   * Kayak A/D turns the hull; W/S paddles along the bow.
   */
  steer(strafe: number, forward: number, dt: number): void {
    if (this.phase !== 'roam' && this.phase !== 'present') return;
    if (this.kayakTransition) return;
    if (!strafe && !forward) return;
    if (this.mode === 'kayak') {
      // A hull resting on sand turns reluctantly; afloat it answers the paddle.
      const beached = depthAt(this.kayakX, this.kayakZ, this.clock.tide) <= .08;
      // D turns right: yaw decreases for a bow facing -z at yaw pi.
      this.yaw -= strafe * (beached ? .55 : 1.55) * dt;
      this.kayakYaw = this.yaw;
      if (Math.abs(forward) > .01) this.stepMove(Math.sin(this.yaw) * forward, Math.cos(this.yaw) * forward, dt, false);
      return;
    }
    const yaw = this.yaw;
    // Right vector for forward (sin yaw, cos yaw) is (-cos yaw, sin yaw);
    // the old sign made A/D move opposite the key on screen.
    const dx = Math.sin(yaw) * forward - Math.cos(yaw) * strafe;
    const dz = Math.cos(yaw) * forward + Math.sin(yaw) * strafe;
    const facingDot = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    // Face travel only on near-straight forward input. Turning to face a
    // diagonal re-aims the input axes every frame and spirals the walk.
    this.stepMove(dx, dz, dt, Math.abs(strafe) < .35 && facingDot > .2 * (Math.hypot(dx, dz) || 1));
  }

  move(dx: number, dz: number, dt: number): void {
    this.stepMove(dx, dz, dt, true);
  }

  private stepMove(dx: number, dz: number, dt: number, faceTravel: boolean): void {
    if (this.phase !== 'roam' && this.phase !== 'present') return;
    if (this.kayakTransition) return;
    const baseSpeed = this.mode === 'kayak' ? 3.4 : depthAt(this.x, this.z, this.clock.tide) > .15 ? 2.1 : 3.6;
    const len = Math.hypot(dx, dz) || 1;
    // Analogue stick magnitude matters: a gentle push walks slowly instead
    // of normalising to full speed. Keyboard/diagonal input stays capped.
    const speed = baseSpeed * Math.min(1, len);
    const nx = this.x + (dx / len) * speed * dt;
    const nz = this.z + (dz / len) * speed * dt;
    const launchCentre = { x: this.kayakX, z: this.kayakZ };
    const canEnter = (x: number, z: number): boolean => {
      const jettyHere = this.location.id === 'saltwake' || this.location.id === 'strand-jetty';
      if (!walkable(x, z, this.clock.tide, this.mode === 'kayak', launchCentre, jettyHere, this.location.id === 'ross-creek-wall')) return false;
      if (this.mode !== 'kayak') return true;
      const here = depthAt(this.x, this.z, this.clock.tide);
      // While the hull is on the beach it may slide downhill toward the
      // water, but it cannot be paddled across or up dry sand. Require a
      // real depth gain per metre: along-contour drift is not a launch.
      const distance = Math.hypot(x - this.x, z - this.z);
      return here > .08 || depthAt(x, z, this.clock.tide) - here >= distance * .08;
    };
    if (canEnter(nx, nz)) { this.x = nx; this.z = nz; }
    else if (canEnter(nx, this.z)) this.x = nx;
    else if (canEnter(this.x, nz)) this.z = nz;
    if (this.mode === 'kayak') { this.kayakX = this.x; this.kayakZ = this.z; }
    if (faceTravel && (dx || dz)) {
      this.yaw = Math.atan2(dx, dz);
      if (this.mode === 'kayak') this.kayakYaw = this.yaw;
    }
    if (this.mode === 'foot' && depthAt(this.x, this.z, this.clock.tide) > .2) {
      this.noise = Math.max(this.noise, .35); this.noiseX = this.x; this.noiseZ = this.z;
    }
    this.checkDrain();
  }

  private checkDrain(): void {
    if (this.foundDrain || !this.under) return;
    if (Math.hypot(this.x - LANDMARKS.drain.x, this.z - LANDMARKS.drain.z) >= 8) return;
    this.foundDrain = true;
    this.say('The drain under the east roots. Jack water.');
    if (this.talked) this.quest.text = 'Land a mangrove jack near the drain.';
  }

  toggleKayak(): void {
    if (this.phase !== 'roam' || this.kayakTransition) return;
    // The kayak lives at Saltwake. Without this, Bushland's stand point is
    // within entry range of the kayak landmark and the fisher boarded an
    // invisible kayak.
    if (this.location.id !== 'saltwake') return this.say('The kayak is back at Saltwake Estuary.');
    if (this.mode === 'kayak') {
      // Step out sideways onto wet sand. The kayak and paddle stay exactly
      // where they were left, ready to re-enter from the same spot.
      const sideX = Math.cos(this.kayakYaw);
      const sideZ = -Math.sin(this.kayakYaw);
      const candidates = [0.9, -0.9, 1.15, -1.15, 0.65, -0.65]
        .map((offset) => ({
          x: this.kayakX + sideX * offset,
          z: this.kayakZ + sideZ * offset,
        }))
        .filter((p) => walkable(p.x, p.z, this.clock.tide, false));
      // Prefer the nearest side that is properly shallow; only reach farther
      // when the near sides are still too wet.
      const exit = candidates.find((p) => depthAt(p.x, p.z, this.clock.tide) <= .02)
        ?? candidates.sort((a, b) => depthAt(a.x, a.z, this.clock.tide) - depthAt(b.x, b.z, this.clock.tide))[0];
      if (!exit) return this.say('Too deep to step out. Paddle to the sand.');
      this.kayakTransition = {
        kind: 'exit', t: 0, duration: .75,
        fromX: this.x, fromZ: this.z, toX: exit.x, toZ: exit.z,
        fromYaw: this.yaw, toYaw: this.yaw,
      };
      this.mode = 'foot';
      this.say('Back on the sand.');
      return;
    }
    const distance = Math.hypot(this.x - this.kayakX, this.z - this.kayakZ);
    if (distance > 1.9) return this.say('Walk to the kayak to launch it.');
    this.kayakTransition = {
      kind: 'enter', t: 0, duration: .85,
      fromX: this.x, fromZ: this.z, toX: this.kayakX, toZ: this.kayakZ,
      fromYaw: this.yaw,
      toYaw: this.yaw + wrapAngle(this.kayakYaw - this.yaw),
    };
    this.mode = 'kayak';
    this.say('Paddle quietly. Jacks hear a hull.');
  }

  talk(): void {
    if (this.kayakTransition) return;
    if (this.strangerNear) return this.talkStranger();
    if (this.location.id !== 'saltwake') return this.say('Mara is back at Saltwake Estuary.');
    if (Math.hypot(this.x - LANDMARKS.mara.x, this.z - LANDMARKS.mara.z) > 4.5) {
      // Evening hint so the stranger is discoverable without a marker.
      if (this.strangerPresent && !this.strangerSeen) return this.say('Mara is on the jetty. A lantern glows down the east spit…');
      return this.say('Mara is on the jetty.');
    }
    this.talked = true;
    this.spoke += 1;
    this.quest.text = this.foundDrain ? 'Land a mangrove jack near the drain.' : 'Look under the east roots. There is a drain the jacks use.';
    this.say('Mara: Bring me a jack from the drain. Look under the water — the roots hide the mouth.', 7);
  }

  private talkStranger(): void {
    this.spoke += 1;
    this.strangerTalks += 1;
    if (!this.strangerSeen) {
      this.strangerSeen = true;
      if (!this.strangerReward) {
        // Once-only reward: journal note + a small lure-skill lift from the
        // brass lure. No money/economy bloat.
        this.strangerReward = true;
        this.notes.unshift(STRANGER_NOTE);
        this.skill.lure = Math.min(10, this.skill.lure + .5);
      }
      return this.say(STRANGER_FIRST, 7);
    }
    const line = STRANGER_LINES[(this.strangerTalks - 2) % STRANGER_LINES.length]!;
    this.say(line, 7);
  }

  castStart(): void {
    if (this.phase !== 'roam' || this.kayakTransition) return;
    this.phase = 'charging'; this.chargeT = 0; this.power = 0;
  }
  castRelease(): void {
    if (this.phase !== 'charging') return;
    // A soft flick off the jetty deck drops the lure beside the piles
    // (2-8 m); a full cast from the deck still flies like a beach cast.
    const land = this.onJetty && this.power < .3
      ? { x: this.x + Math.sin(this.yaw) * (2 + this.power * 20), z: this.z + Math.cos(this.yaw) * (2 + this.power * 20), dist: 2 + this.power * 20 }
      : castLine(this.x, this.z, this.yaw, Math.max(.12, this.power), this.skill.casting, castWind(this.atmosphere, this.yaw));
    this.lure = { x: land.x, z: land.z, depth: .45, tech: this.tech, action: .4, speed: 0 };
    this.phase = 'flying'; this.flyT = 0; this.followed = false; this.nextNibbleAt = 0; this.nibbleFishId = -1;
    this.noise = .55; this.noiseX = land.x; this.noiseZ = land.z;
    scare(this.fish, land.x, land.z, .45);
    this.say(`${Math.round(land.dist)} m. Work the lure.`);
  }

  retrieve(dt: number, winding: boolean): void {
    if (!this.lure || this.phase !== 'present') return;
    const dx = this.x - this.lure.x, dz = this.z - this.lure.z, d = Math.hypot(dx, dz) || 1;
    // 3.4 m/s wound the lure past investigating fish before interest could
    // build; a steady wind is now a pace a following fish can close on.
    const spd = winding ? 2.6 : 0;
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
    this.drag = this.fight.limit * .65;
    this.phase = 'fight'; this.hookSeq += 1; this.wasRunning = false;
    this.say(`Hooked a ${f.kind.name}!`);
  }

  net(): void {
    if (this.phase === 'fight' && this.fight) this.fightStep(1 / 30, true);
  }

  private fightStep(dt: number, net: boolean): void {
    if (!this.fight) return;
    const prevDist = this.fight.dist;
    stepFight(this.fight, { reel: this.reel, drag: this.drag, net }, dt, this.rng);
    const running = this.fight.dist > prevDist + dt * .4 && this.fight.tension > this.fight.limit * .45;
    if (running && !this.wasRunning) this.runSeq += 1;
    this.wasRunning = running;
    if (this.fight.tension > this.fight.limit * .88 && this.time >= this.tensionWarnAt) {
      this.tensionSeq += 1; this.tensionWarnAt = this.time + 5;
    }
    if (this.fight.result === 'lost') { this.lostSeq += 1;
      this.say(this.fight.reason); this.fight = null; this.hooked = null; this.lure = null; this.phase = 'roam';
    } else if (this.fight.result === 'landed') this.land();
  }

  get onJetty(): boolean {
    return this.mode === 'foot'
      && (this.location.id === 'saltwake' || this.location.id === 'strand-jetty')
      && onJetty(this.x, this.z);
  }

  /** Travel to a Townsville location: fresh fish and stand point, journal and quest kept. */
  travelTo(id: string): void {
    const loc = locationById(id);
    this.location = loc;
    if (!this.discoveredLocations.includes(loc.id)) this.discoveredLocations.push(loc.id);
    this.travelCount += 1;
    this.phase = 'roam'; this.mode = 'foot'; this.kayakTransition = null;
    this.lure = null; this.fight = null; this.hooked = null; this.lastCatch = null;
    this.reel = false; this.twitch = false; this.under = false;
    this.power = 0; this.chargeT = 0; this.flyT = 0; this.biteT = 0;
    this.noise = 0; this.followed = false; this.nextNibbleAt = 0; this.nibbleFishId = -1;
    this.x = loc.stand.x; this.z = loc.stand.z; this.yaw = loc.stand.yaw;
    // The kayak stays where it was left at Saltwake while visiting other
    // places; it is hidden and cannot be boarded away from Saltwake.
    this.fish = loc.spawn.length
      ? spawnFromTable(loc.spawn, this.rng, this.clock.tide, 1000 * this.travelCount)
      : spawnShoal(this.rng, this.clock.tide);
    this.say(`${loc.name}. ${loc.speciesNote}`);
  }

  private land(): void {
    const f = this.fight!, name = f.kind.name;
    const kg = Math.round(f.kg * 100) / 100;
    const entry: JournalEntry = {
      name, kg, cm: lengthCm(f.kind, kg),
      place: this.location.id !== 'saltwake' ? this.location.name : this.foundDrain && name === 'Mangrove Jack' ? 'East drain' : this.onJetty ? "Mara's jetty" : 'Saltwake Estuary',
      sky: this.conditions, latin: f.kind.latin, habitat: f.kind.habitat,
      fact: f.kind.fact, photo: f.kind.photo, credit: f.kind.credit,
    };
    this.journal.unshift(entry); this.lastCatch = entry;
    if (!this.discoveredSpecies.includes(name)) this.discoveredSpecies.push(name);
    this.skill.fighting = Math.min(10, this.skill.fighting + .2);
    this.phase = 'landed'; this.landedSeq += 1;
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
    if (this.onJetty && !this.jettySeen) {
      this.jettySeen = true;
      this.say('On the jetty. Bream hold around the piles — cast along the shade line.');
    }
    // Looking under while stationary in the kayak still finds the drain;
    // discovery used to require a movement step.
    this.checkDrain();
    // One gentle prompt per evening when the player first comes near him.
    if (!this.strangerPresent) this.strangerPrompted = false;
    else if (this.strangerNear && !this.strangerPrompted && this.phase === 'roam') {
      this.strangerPrompted = true;
      if (!this.strangerSeen) this.say('A stranger with a lantern is fishing the east spit. Tap Talk.');
    }
    if (this.kayakTransition) {
      const tr = this.kayakTransition;
      tr.t = Math.min(tr.duration, tr.t + dt);
      const raw = tr.t / tr.duration;
      const eased = raw * raw * (3 - 2 * raw);
      this.x = tr.fromX + (tr.toX - tr.fromX) * eased;
      this.z = tr.fromZ + (tr.toZ - tr.fromZ) * eased;
      this.yaw = tr.fromYaw + (tr.toYaw - tr.fromYaw) * eased;
      if (raw >= 1) {
        this.x = tr.toX;
        this.z = tr.toZ;
        this.yaw = tr.kind === 'enter' ? this.kayakYaw : tr.toYaw;
        this.kayakTransition = null;
      }
    }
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
      biteModifier: this.atmosphere.biteModifier,
    };
    const lure = this.phase === 'present' ? this.lure : null;
    const ev = stepFish(this.fish, dt, this.clock, lure, senses, this.rng);
    if (ev.boil && this.time >= this.messageHoldUntil) this.say('Bait boiled. Something hunted.');
    if (!this.followed && this.phase === 'present' && this.fish.some((f) => f.alive && f.mind === 'investigate' && f.interest > .55)) {
      this.followed = true; this.approachSeq += 1;
      // Gameplay feedback outranks dialogue hold; bait-boil chatter does not.
      this.say('Something is following the lure. Keep it moving.');
    }
    // Fair nibble phase: an investigating fish close to the lure taps it
    // before interest commits to a strike. Nibbles signal interest only;
    // they never guarantee a bite and do not change strike odds.
    if (this.phase === 'present' && this.lure) {
      let candidate: Fish | null = null; let best = 0;
      for (const f of this.fish) {
        if (!f.alive || f.mind !== 'investigate') continue;
        const gap = Math.hypot(f.x - this.lure.x, f.z - this.lure.z);
        const score = f.interest - gap * .06;
        if (f.interest > .48 && gap < 4.2 && score > best) { best = score; candidate = f; }
      }
      if (candidate && this.time >= this.nextNibbleAt) {
        if (candidate.id !== this.nibbleFishId) { this.nibbleFishId = candidate.id; this.nextNibbleAt = this.time; }
        this.nibbleSeq += 1;
        this.nibbleStrength = clamp(.35 + candidate.interest * .55, .35, 1);
        // Irregular taps, closer together as interest builds.
        this.nextNibbleAt = this.time + clamp(1.05 - candidate.interest * .55, .42, .9) + this.rng() * .25;
      } else if (!candidate) this.nibbleFishId = -1;
    }
    if (ev.strike && this.phase === 'present') {
      this.hooked = ev.strike; this.phase = 'bite'; this.biteT = 0; this.biteSeq += 1;
      this.say('BITE! Something has taken your bait! Strike now!');
    }
  }

  /** Fresh Saltwake progress for Reset save. Classic Fishing 95 is separate. */
  resetProgress(): void {
    this.clock = makeClock(16.4);
    this.clockPaused = false;
    this.phase = 'roam';
    this.mode = 'foot';
    this.x = LANDMARKS.spawn.x; this.z = LANDMARKS.spawn.z; this.yaw = Math.PI;
    this.kayakX = LANDMARKS.kayak.x; this.kayakZ = LANDMARKS.kayak.z; this.kayakYaw = Math.PI;
    this.kayakTransition = null;
    this.jettySeen = false;
    this.location = locationById('saltwake');
    this.travelCount = 0;
    this.power = 0; this.chargeT = 0; this.flyT = 0;
    this.lure = null; this.fight = null; this.hooked = null; this.biteT = 0;
    this.tech = 'soft'; this.drag = 2.4;
    this.reel = false; this.twitch = false; this.twitchSeq = 0; this.under = false;
    this.skill = { casting: 1, lure: 1, fighting: 1 };
    this.journal = [];
    this.discoveredLocations = ['saltwake'];
    this.discoveredSpecies = [];
    this.quest = { id: 'jack', title: "Mara's jack", text: 'Talk to Mara on the jetty.', done: false };
    this.talked = false;
    this.strangerSeen = false; this.strangerReward = false; this.strangerTalks = 0;
    this.strangerPrompted = false;
    this.notes = [];
    this.foundDrain = false;
    this.spoke = 0;
    this.messageHoldUntil = 0;
    this.noise = 0; this.noiseX = 0; this.noiseZ = 0;
    this.lastCatch = null;
    this.followed = false; this.nextNibbleAt = 0; this.nibbleFishId = -1;
    this.time = 0;
    this.fish = spawnShoal(this.rng, this.clock.tide);
    this.say('Saltwake Estuary. Walk the spit. The kayak is on the sand.');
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
      // Keep the debug catch deterministic: other fish stay scared off.
      for (const f of this.fish) if (f !== jack) { f.fear = 1.2; f.interest = 0; }
      jack.fear = 0; jack.hunger = 1;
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
