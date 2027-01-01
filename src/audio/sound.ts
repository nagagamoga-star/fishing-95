/** All sound is synthesised here: no audio files, so nothing to license. */
import type { Game } from '../sim/game';
import type { Rarity } from '../data/fish';
import { clamp } from '../core/rng';

/** How each place sounds: lapping, running water and surf, 0 to 1, and whether birds call by day. */
const PLACES: Record<string, { lap: number; flow: number; surf: number; birds: boolean }> = {
  pond: { lap: .8, flow: 0, surf: 0, birds: true }, river: { lap: .3, flow: 1, surf: 0, birds: true }, strand: { lap: .15, flow: 0, surf: 1, birds: true }, mangrove: { lap: .7, flow: .3, surf: 0, birds: true },
  headland: { lap: .1, flow: 0, surf: 1.3, birds: true }, bay: { lap: .8, flow: 0, surf: .4, birds: true }, reef: { lap: .5, flow: 0, surf: .7, birds: false }, offshore: { lap: .4, flow: 0, surf: .8, birds: false },
};
type Bed = 'lap' | 'flow' | 'surf' | 'wind' | 'rain';
interface Wander { now: number; to: number; left: number }
export interface Cue { dist?: number; rarity?: Rarity; coins?: number; big?: boolean }

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private fx!: GainNode; private air!: GainNode; private hiss!: AudioBuffer; private tick!: AudioBuffer;
  private beds: Record<Bed, GainNode> | null = null;
  private wander: Record<Bed, Wander> = { lap: { now: .5, to: .5, left: 0 }, flow: { now: .8, to: .8, left: 0 }, surf: { now: .3, to: .3, left: 0 }, wind: { now: .5, to: .5, left: 0 }, rain: { now: 1, to: 1, left: 0 } };
  private clickAt = 0; private birdAt = 12; private beatAt = 0; private free = 0; private lastJingle = { name: '', at: -9 }; private vol = -1; private airOn = -1;
  private mic: { ctx: AudioContext; node: GainNode; hall: GainNode } | null = null; private ducked = false;
  enabled = true; ambience = true; volume = .8;
  /** Names of the sounds played, newest last, for testing. */
  readonly played: string[] = [];

  /** Browsers only allow sound after a tap, so nothing exists until then. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      /* mix with the player's own music and obey the phone's silent switch */
      try { const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession; if (s) s.type = 'ambient'; } catch { /* older phones */ }
      this.attach(new AC());
    }
    this.wake();
  }
  private wake(): void { const c = this.ctx as AudioContext | null; if (c && c.state !== 'running' && c.state !== 'closed') void c.resume?.().catch?.(() => {}); }
  /** Quiet while the tab is hidden. */
  sleep(hidden: boolean): void { const c = this.ctx as AudioContext | null; if (!c) return; if (hidden) void c.suspend().catch(() => {}); else this.wake(); }

  attach(ctx: BaseAudioContext): void {
    this.ctx = ctx; const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 12; limit.attack.value = .003; limit.release.value = .16; limit.connect(ctx.destination);
    this.fx = ctx.createGain(); this.fx.gain.value = this.enabled ? this.volume : 0; this.fx.connect(limit); this.air = ctx.createGain(); this.air.gain.value = 0; this.air.connect(limit);
    { const c = ctx as AudioContext, node = ctx.createGain(), hall = ctx.createGain(); node.gain.value = .95; node.connect(limit); hall.connect(node); for (const [d, v] of [[.09, .16], [.19, .1], [.31, .06]] as const) { const e = ctx.createDelay(.5), g = ctx.createGain(); e.delayTime.value = d; g.gain.value = v; hall.connect(e).connect(g).connect(node); } this.mic = { ctx: c, node, hall }; }
    const noise = (secs: number, soft: number) => { const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = last * soft + (Math.random() * 2 - 1) * (1 - soft); d[i] = last; } /* join the ends so the loop has no click */ const n = Math.floor(ctx.sampleRate * .05); for (let i = 0; i < n; i++) d[d.length - n + i] = d[d.length - n + i]! * (1 - i / n) + d[i]! * (i / n); return b; };
    this.hiss = noise(1.7, 0); this.tick = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .012), ctx.sampleRate); { const d = this.tick.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    /* two long noises of unmatched length, each moved by its own slow wander, so no pattern comes round again */
    const long = [noise(9.7, .55), noise(13.3, .8)], bed = (b: number, type: BiquadFilterType, freq: number, q: number, side: number) => { const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = long[b]!; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; let end: AudioNode = src.connect(f).connect(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = side; end = end.connect(p); } end.connect(this.air); src.start(0, Math.random() * 9); return g; };
    this.beds = { lap: bed(1, 'lowpass', 480, .5, -.25), flow: bed(0, 'bandpass', 820, .5, .2), surf: bed(1, 'lowpass', 900, .3, .1), wind: bed(0, 'bandpass', 520, .7, .3), rain: bed(0, 'highpass', 2600, .3, 0) };
  }

  /** Where the recorded announcer plays: beside the effects, so switching those off leaves him talking. */
  voice(): { ctx: AudioContext; node: AudioNode; hall: AudioNode } | null { return this.mic; }
  /** Effects step back while the announcer speaks. */
  duck(on: boolean): void { this.ducked = on; }

  /* ---------- building blocks ---------- */
  private get live(): boolean { return !!this.ctx && this.enabled && this.volume > 0; }
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = .12, delay = 0, to?: number, out: AudioNode = this.fx, rise = .004): void {
    if (!this.ctx) return; const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(vol * .012, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .02); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .03);
  }
  private noise(dur: number, from: number, to: number, vol: number, delay = 0, type: BiquadFilterType = 'lowpass', rise = .006, q = .7, out: AudioNode = this.fx): void {
    if (!this.ctx) return; const t = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); s.buffer = this.hiss; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(rise, dur * .8)); g.gain.exponentialRampToValueAtTime(vol * .02, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .02); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .03);
  }
  private click(vol: number, pitch = 1, delay = 0): void { if (!this.ctx) return; const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); s.buffer = this.tick; s.playbackRate.value = pitch; f.type = 'bandpass'; f.frequency.value = 2600 * pitch; f.Q.value = 1.4; g.gain.value = vol * 3.2; s.connect(f).connect(g).connect(this.fx); s.start(this.ctx.currentTime + delay); }
  /** A soft brassy note: bright saw through a closing filter, with a plain octave under it. */
  private horn(freq: number, dur: number, vol: number, delay: number): void {
    if (!this.ctx) return; const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.setValueAtTime(freq * 5, t); f.frequency.exponentialRampToValueAtTime(freq * 1.8, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .02); g.gain.setTargetAtTime(.0001, t + dur * .6, dur * .16); o.connect(f).connect(g).connect(this.fx); o.start(t); o.stop(t + dur * 1.5); this.tone(freq, dur, 'triangle', vol * .8, delay);
  }
  private shimmer(delay: number, secs: number, n: number, vol = .035): void { const notes = [2093, 2349, 2637, 3136, 3520, 4186]; for (let i = 0; i < n; i++) this.tone(notes[Math.floor(Math.random() * 6)]!, .32, 'sine', vol * (.5 + Math.random() * .5), delay + (i / n) * secs); }
  /** A wooden or stretched-line creak: fast little slips, sliding in pitch. */
  private creak(delay: number, vol: number, low = 1): void { for (let i = 0; i < 9; i++) this.tone((210 + i * 16 + Math.random() * 30) * low, .035, 'sawtooth', vol * (.5 + .5 * Math.sin((i / 8) * Math.PI)), delay + i * .024 + Math.random() * .006); }
  /** Voices swelling on "ah": three formants over a detuned chord. */
  private choir(delay: number, secs: number, vol: number): void {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + secs * .45); g.gain.linearRampToValueAtTime(.0001, t + secs); const fs = [[700, 6, 1], [1150, 8, .5], [2600, 9, .18]].map(([f, q, a]) => { const b = c.createBiquadFilter(), k = c.createGain(); b.type = 'bandpass'; b.frequency.value = f!; b.Q.value = q!; k.gain.value = a!; b.connect(k).connect(g); return b; }); g.connect(this.fx);
    for (const n of [130.8, 196, 261.6, 311.1, 392]) for (const d of [-7, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = n; o.detune.value = d + Math.random() * 3; for (const b of fs) o.connect(b); o.start(t); o.stop(t + secs + .05); }
  }
  /** Tunes take turns. Returns how long to wait, or null when the queue is already long or the same tune just played. */
  private turn(name: string, secs: number): number | null { const now = this.ctx!.currentTime; if (this.lastJingle.name === name && now - this.lastJingle.at < .4) return null; const wait = Math.max(0, this.free - now); if (wait > 4) return null; this.lastJingle = { name, at: now }; this.free = now + wait + secs; return wait; }

  /* ---------- the sound bites ---------- */
  play(name: string, c: Cue = {}): void {
    if (!this.live) return; const heavy = !!c.rarity && c.rarity !== 'common' && c.rarity !== 'uncommon', note = () => { this.played.push(name); if (this.played.length > 400) this.played.shift(); };
    switch (name) {
      case 'cast': { const k = clamp((c.dist ?? 25) / 55, .15, 1.2); this.noise(.22 + k * .34, 420, 1700 + k * 1700, .2 + k * .4, 0, 'bandpass', .1 + k * .1, .9); this.tone(900 + k * 300, .3 + k * .5, 'sawtooth', .012 + k * .012, .12, 2600 + k * 900, this.fx, .08); for (let i = 0; i < 5 + k * 12; i++) this.click(.05, 1.3, .14 + i * (.022 + i * .0012)); break; }
      case 'splash': { const k = clamp(((c.dist ?? 25) - 8) / 42, 0, 1.1); if (k < .18) { this.tone(420, .11, 'sine', .2, 0, 1150); this.noise(.07, 3000, 1200, .05); } else { this.noise(.22 + k * .36, 3400, 380, .2 + k * .42); this.tone(150, .16, 'sine', .1 + k * .16, 0, 62); } this.drops(.12 + k * .2, 3 + Math.round(k * 5), .05); break; }
      case 'bite': if (heavy) { this.tone(98, .5, 'sine', .34, 0, 58); for (const [f, d] of [[392, 0], [294, .13], [392, .3], [294, .43]] as const) { this.tone(f, .15, 'square', .085, d); this.tone(f / 2, .17, 'sawtooth', .07, d); } } else for (const [f, d] of [[880, 0], [1318, .1], [880, .24], [1318, .34]] as const) this.tone(f, .11, 'square', .075, d); for (let i = 0; i < 12; i++) this.click(heavy ? .16 : .12, heavy ? .7 : 1.1, .06 + i * .034); break;
      case 'nibble': this.click(.12, .8); this.click(.1, .9, .09); break;
      case 'boof': this.tone(120, .2, 'sine', .4, 0, 52); this.noise(.36, 1700, 280, .3); this.drops(.2, 4, .05); break;
      case 'hooked': this.tone(170, .2, 'sine', .6, 0, 55); this.tone(95, .24, 'triangle', .3, 0, 50); this.noise(.07, 1800, 420, .5); this.creak(.12, .075); if (c.big) this.tone(62, .5, 'sine', .3, .1, 44); break;
      case 'miss': { /* a gentle slide down with a little wobble at the end */ this.tone(660, .34, 'sine', .1, 0, 470, this.fx, .03); this.tone(470, .5, 'sine', .1, .3, 262, this.fx, .03); this.tone(330, .2, 'triangle', .035, .72, 262, this.fx, .03); break; }
      case 'jump': this.noise(.42, 3200, 480, .4); this.drops(.22, 7, .06); this.noise(.5, 1900, 240, .32, 1.05); this.tone(110, .2, 'sine', .2, 1.05, 52); break;
      case 'surge': this.creak(0, .075, .72); this.noise(.34, 1700, 320, .3, .05); break;
      case 'run': this.noise(.32, 1300, 320, .2); break;
      case 'shake': for (let i = 0; i < 3; i++) this.noise(.1, 1700, 500, .2, i * .11); break;
      case 'snag': this.tone(120, .16, 'triangle', .2, 0, 82); this.creak(.05, .05, .6); break;
      case 'boil': this.noise(.24, 1100, 340, .16); break;
      case 'twitch': this.click(.13, 1.5); this.tone(520, .05, 'triangle', .035, 0, 720); break;
      case 'catch': this.free = 0; this.fanfare(c.rarity ?? 'common'); break;
      case 'record': { const w = this.turn(name, 1.15); if (w === null) return; this.shimmer(w, .7, 14, .05); for (const [f, d] of [[784, .1], [988, .2], [1175, .3], [1568, .42]] as const) { this.tone(f, .4, 'triangle', .12, w + d); this.tone(f * 2.01, .3, 'sine', .04, w + d); } this.noise(.7, 5200, 9000, .035, w + .3, 'highpass', .3); break; }
      case 'coins': { const n = Math.round(clamp(6 + Math.sqrt(c.coins ?? 20) * .75, 7, 18)); for (let i = 0; i < n; i++) { const f = 1400 + i * 46 + Math.random() * 260; this.tone(f, .09, 'sine', .075, i * .045); this.tone(f * 1.49, .13, 'sine', .035, i * .045 + .008); } this.tone(2093, .32, 'sine', .08, n * .045 + .02); this.free = Math.max(this.free, this.ctx!.currentTime + n * .045 + .25); break; }
      case 'buy': this.click(.3, .55); this.noise(.07, 3200, 1500, .14, .02, 'highpass'); this.tone(1319, .12, 'square', .045, .09); this.tone(2637, .5, 'sine', .11, .11); this.tone(3951, .4, 'sine', .05, .11); this.free = Math.max(this.free, this.ctx!.currentTime + .45); break;
      case 'nope': this.tone(125, .15, 'sine', .5, 0, 62); this.noise(.05, 900, 300, .3); this.tone(138, .15, 'square', .07, .1); this.tone(131, .19, 'square', .07, .28); break;
      case 'level': { const w = this.turn(name, .95); if (w === null) return; [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, .24, 'triangle', .13, w + i * .085)); this.horn(1047, .42, .05, w + .43); this.horn(784, .42, .04, w + .43); break; }
      case 'goal': { const w = this.turn(name, .75); if (w === null) return; [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, .22, 'triangle', .12, w + i * .1)); break; }
      case 'unlock': { const w = this.turn(name, 2.3); if (w === null) return; this.noise(1.15, 95, 190, .5, w, 'lowpass', .5); this.tone(46, 1.1, 'sawtooth', .09, w, 62, this.fx, .4); this.creak(w + .25, .06, .5); this.creak(w + .62, .06, .58); this.tone(90, .25, 'sine', .3, w + 1.12, 48); [392, 523, 659, 784].forEach((f, i) => this.horn(f, i === 3 ? .8 : .2, .085, w + 1.2 + i * .13)); break; }
      case 'travel': this.noise(1.7, 300, 1500, .22, 0, 'lowpass', .8); this.drops(.7, 5, .035, .8); break;
      case 'knot': this.creak(0, .045, 1.8); this.click(.16, .9, .2); break;
      case 'page': this.noise(.17, 2300, 5200, .17, 0, 'bandpass', .07, .8); this.noise(.1, 4800, 2400, .12, .15, 'bandpass', .02, .8); break;
      case 'click': this.click(.11, .75); this.tone(1050, .025, 'sine', .022); break;
      default: return;
    }
    note();
  }
  private drops(delay: number, n: number, vol: number, spread = .45): void { for (let i = 0; i < n; i++) { const f = 700 + Math.random() * 1300; this.tone(f, .06, 'sine', vol * (.4 + Math.random() * .6), delay + Math.random() * spread, f * 1.7); } }
  private fanfare(r: Rarity): void {
    const run = (notes: number[], gap: number, vol: number, last: number) => notes.forEach((f, i) => { this.tone(f, i === notes.length - 1 ? last : .24, 'triangle', vol, i * gap); this.tone(f * 2, .12, 'sine', vol * .22, i * gap); });
    let secs = .6;
    if (r === 'common' || r === 'uncommon') run([523, 659, 784], .11, .15, .4);
    else if (r === 'rare') { run([523, 659, 784, 1047, 1319], .1, .15, .6); this.horn(523, .5, .05, .4); this.horn(784, .5, .04, .4); secs = 1.05; }
    else {
      const deep = r === 'mythic', at = deep ? .55 : 0;
      if (deep) { this.tone(72, 1.5, 'sine', .5, 0, 27); this.tone(41, 1.7, 'triangle', .3, .02, 31); this.noise(.9, 420, 60, .4); this.choir(.15, 3.1, .3); }
      ([[392, 0], [392, .13], [392, .24], [523, .37], [659, .55], [784, .73]] as const).forEach(([f, d]) => this.horn(f, .17, .1, at + d));
      for (const f of [523, 659, 784, 1047]) this.horn(f, 1.15, .06, at + .92); this.tone(131, 1.2, 'triangle', .16, at + .92); this.noise(.9, 7000, 3500, .05, at + .92, 'highpass', .01); this.shimmer(at + .95, 1.1, 18); secs = at + 2;
    }
    this.free = this.ctx!.currentTime + secs;
  }

  /** The quiet bed under everything, plus reel, drag and the big-fish heartbeat. */
  frame(g: Game, dt: number): void {
    if (!this.ctx || !this.beds) return;
    const e = g.env, now = this.ctx.currentTime, v = this.enabled ? this.volume * (this.ducked ? .6 : 1) : 0, a = this.ambience ? 1 : 0, p = PLACES[g.loc.id] ?? PLACES.pond!;
    if (v !== this.vol) { this.vol = v; this.fx.gain.setTargetAtTime(v, now, .05); } if (a !== this.airOn) { this.airOn = a; this.air.gain.setTargetAtTime(a, now, .4); }
    if (a) {
      /* each layer drifts to a new random level, over a new random time */
      const drift = (k: Bed, lo: number, hi: number, short: number, long: number) => { const w = this.wander[k]; if ((w.left -= dt) <= 0) { w.left = short + Math.random() * (long - short); w.to = lo + Math.random() * (hi - lo); } w.now += (w.to - w.now) * Math.min(1, dt / (short * .55)); return w.now; };
      const set = (k: Bed, x: number) => this.beds![k].gain.setTargetAtTime(x, now, .6); /* changing place cross-fades */
      set('lap', p.lap * drift('lap', .12, 1, .9, 2.8) * .1); set('flow', p.flow * drift('flow', .65, 1, 2, 6) * (.05 + Math.abs(e.flow) * .02)); set('surf', p.surf * drift('surf', .05, 1, 3, 8) * .085);
      set('wind', (.004 + e.wind.speed * .0011) * drift('wind', .25, 1, 3, 9)); set('rain', e.weather === 'storm' ? .055 : e.weather === 'rain' ? .032 : 0);
      if ((this.birdAt -= dt) <= 0) {
        if (e.light > .45 && p.birds && e.weather !== 'storm' && e.weather !== 'rain') this.bird();
        else if (e.light < .25 && p.birds) for (let i = 0; i < 4 + Math.random() * 4; i++) this.tone(3900 + Math.random() * 120, .03, 'sine', .006, i * .07, undefined, this.air);
        this.birdAt = 16 + Math.random() * 34;
      }
    }
    const f = g.fight;
    if (!f || g.phase !== 'fight' || !this.live) return;
    /* the drag ticks faster the harder the fish pulls */
    const pull = clamp(f.tension / f.limit, 0, 1), gap = f.slipping ? .12 - pull * .085 : g.controls.wind ? .115 : 0;
    if (gap && now - this.clickAt > gap) { this.clickAt = now; if (f.slipping) this.click(.13 + pull * .09, 1.15 + pull * .5 + Math.random() * .1); else this.click(.08, .72); }
    if (f.fish.kg > f.base.typ * 2 && now - this.beatAt > .45 + .5 * f.stamina) { this.beatAt = now; this.tone(62, .14, 'sine', .22); this.tone(55, .16, 'sine', .16, .16); }
  }
  /** One distant call, never the same twice. */
  private bird(): void {
    const v = .007 + Math.random() * .007, f = 1500 + Math.random() * 1300, k = Math.random();
    if (k < .4) for (let i = 0; i < 2 + Math.random() * 3; i++) this.tone(f * (1 + Math.random() * .08), .1, 'sine', v, i * (.13 + Math.random() * .05), f * 1.28, this.air, .02);
    else if (k < .75) { this.tone(f * .8, .34, 'sine', v, 0, f * 1.15, this.air, .08); this.tone(f * 1.1, .26, 'sine', v * .8, .42, f * .82, this.air, .05); }
    else for (let i = 0; i < 5; i++) this.tone(f * (1.3 - i * .06), .06, 'triangle', v * .8, i * .085, undefined, this.air, .01);
  }
}
