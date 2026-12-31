/** All sound is synthesised here: no audio files, so nothing to license. */
import type { Game } from '../sim/game';
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private beds: Record<'water' | 'wind' | 'rain', GainNode> | null = null;
  private clickAt = 0; private birdAt = 2; private beatAt = 0;
  enabled = true; voice = true;

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!AC) return;
      const ctx: AudioContext = new AC();
      this.ctx = ctx; this.master = ctx.createGain(); this.master.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = last * .6 + (Math.random() * 2 - 1) * .4; d[i] = last; }
      const bed = (type: BiquadFilterType, freq: number) => {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = buf; src.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = 0;
        src.connect(f).connect(g).connect(this.master); src.start(); return g;
      };
      this.beds = { water: bed('lowpass', 420), wind: bed('bandpass', 700), rain: bed('highpass', 2500) };
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = .12, delay = 0, to?: number): void {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .02);
  }
  private noise(dur: number, from: number, to: number, vol: number): void {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime, buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.value = vol;
    s.connect(f).connect(g).connect(this.master); s.start();
  }
  private speak(text: string): void {
    if (!this.voice || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-AU'; speechSynthesis.speak(u);
  }
  event(type: string, text?: string, big?: boolean): void {
    if (type === 'cast') this.noise(.4, 500, 2400, .18);
    else if (type === 'splash' || type === 'fight:jump' || type === 'fight:surge') this.noise(type === 'fight:jump' ? .55 : .3, 1400, 250, .3);
    else if (type === 'boil') this.noise(.2, 900, 300, .1);
    else if (type === 'boof') { this.tone(120, .18, 'sine', .4, 0, 60); this.noise(.35, 1600, 300, .3); }
    else if (type === 'strike') { this.tone(880, .09, 'square'); this.tone(1318, .14, 'square', .12, .1); this.speak('Strike!'); }
    else if (type === 'twitch') this.tone(500, .05, 'square', .05);
    else if (type === 'hooked') this.speak(big ? 'Big fish! Hold on!' : 'Fish on!');
    else if (type === 'coin') { this.tone(1568, .09); this.tone(2093, .2, 'sine', .12, .08); }
    else if (type === 'lost') { this.tone(300, .4, 'triangle', .15, 0, 120); }
    else if (type === 'landed' || type === 'achievement' || type === 'level' || type === 'unlock') {
      (big ? [523, 659, 784, 1047, 1319] : [523, 659, 784]).forEach((n, i) => this.tone(n, .25, 'triangle', .14, i * .11));
      if (type === 'landed' && text) this.speak(text);
    }
  }
  /** Layered ambience plus reel, drag, birds, insects and the big-fish heartbeat. */
  frame(g: Game, dt: number): void {
    if (!this.ctx || !this.beds) return;
    const e = g.env, now = this.ctx.currentTime, on = this.enabled ? 1 : 0;
    const set = (n: GainNode, v: number) => n.gain.setTargetAtTime(v * on, now, .5);
    set(this.beds.water, .05 + Math.abs(e.flow) * .06 + e.wind.speed * .001);
    set(this.beds.wind, e.wind.speed * .0022);
    set(this.beds.rain, e.weather === 'storm' ? .12 : e.weather === 'rain' ? .07 : 0);
    if ((this.birdAt -= dt) <= 0) {
      if (e.light > .5 && e.weather !== 'storm') { const f = 1800 + Math.random() * 1400; for (let i = 0; i < 3; i++) this.tone(f, .09, 'sine', .03, i * .13, f * 1.3); this.birdAt = 3 + Math.random() * 7; }
      else if (e.light < .25) { for (let i = 0; i < 6; i++) this.tone(4200, .02, 'square', .012, i * .05); this.birdAt = .8 + Math.random(); }
      else this.birdAt = 3;
    }
    const f = g.fight;
    if (!f) return;
    const gap = f.slipping ? .045 : g.controls.wind ? .11 : 0;
    if (gap && now - this.clickAt > gap) { this.clickAt = now; if (f.slipping) this.tone(2100 + Math.random() * 500, .04, 'sawtooth', .045); else this.tone(1300, .025, 'square', .045); }
    if (f.fish.kg > f.base.typ * 2 && now - this.beatAt > .45 + .5 * f.stamina) { this.beatAt = now; this.tone(62, .14, 'sine', .3); this.tone(55, .16, 'sine', .22, .16); }
  }
}
