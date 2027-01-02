/**
 * Phase 6 procedural environmental audio. No samples, no download:
 * filtered noise = wind/water/rain, oscillators = birds/insects.
 * Optional, gesture-unlocked, mastered well under voice commentary.
 * Research: Tone.js/Howler.js (both MIT) rejected as dependencies —
 * a handful of native WebAudio nodes does this job at zero bundle cost
 * beyond this file; see Phase 6 evidence README.
 */
import type { Atmosphere } from './sim/atmosphere';
import type { LocationStyle } from './sim/locations';
import { clamp } from './sim/math';

export interface AmbienceMix {
  wind: number; water: number; rain: number; birds: number; insects: number;
}

/** Pure mix levels 0..1 by atmosphere/location; unit-tested. */
export function ambienceMix(
  atmo: Atmosphere, weather: string, style: LocationStyle, night: number,
): AmbienceMix {
  const rain = weather === 'rain' ? 1 : weather === 'storm' ? 1.3 : 0;
  const surf = style === 'beach' || style === 'rocks' || style === 'jetty' ? 1 : style === 'weir' ? 0.35 : 0.62;
  return {
    wind: clamp(0.10 + atmo.windSpeed * 0.42, 0, 0.72),
    water: clamp(surf * (0.30 + atmo.chop * 0.16), 0, 0.62),
    rain: clamp(rain * 0.78, 0, 1),
    birds: clamp(atmo.birds * (1 - night) * 0.8, 0, 0.8),
    insects: clamp(atmo.insects * (0.35 + night * 0.65), 0, 0.85),
  };
}

export class Ambience {
  enabled: boolean;
  /** Live node count for perf evidence. */
  nodeCount = 0;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private gains = new Map<string, GainNode>();
  private filters = new Map<string, BiquadFilterNode>();
  private chirpTimer = 0;
  private lastMix: AmbienceMix | null = null;
  private duckUntil = 0;

  constructor(enabled: boolean) { this.enabled = enabled; }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.rampMaster(0);
    else if (this.ctx) { void this.ctx.resume().catch(() => {}); this.rampMaster(0.14); }
  }

  /** Call from a user gesture. Builds the graph once. */
  unlock(): void {
    if (!this.enabled) return;
    if (!this.ctx) this.build();
    if (this.ctx) { void this.ctx.resume().catch(() => {}); this.rampMaster(0.14); }
  }

  /** Duck under voice commentary for a couple of seconds. */
  duck(seconds = 2.2): void {
    this.duckUntil = performance.now() / 1000 + seconds;
    this.rampMaster(0.045);
  }

  private rampMaster(v: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(v, t, 0.35);
  }

  private noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * white) / 1.02; d[i] = last * 3.2; }
      else d[i] = white;
    }
    return buf;
  }

  private build(): void {
    try {
      const Ctor = window.AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0;
      // Gentle limiter-ish safety: a compressor before destination.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24; comp.ratio.value = 6;
      this.master.connect(comp).connect(ctx.destination);
      let nodes = 2;
      const layer = (name: string, brown: boolean, type: BiquadFilterType, freq: number, q: number, rate: number) => {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer(ctx, 3, brown); src.loop = true; src.playbackRate.value = rate;
        const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
        const gain = ctx.createGain(); gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(this.master!);
        src.start();
        this.gains.set(name, gain); this.filters.set(name, filter);
        nodes += 3;
      };
      layer('wind', true, 'bandpass', 420, 0.55, 0.7);
      layer('water', true, 'lowpass', 620, 0.4, 0.5);
      layer('rain', false, 'highpass', 1400, 0.3, 1);
      layer('insects', false, 'bandpass', 5200, 9, 1.4);
      // Slow LFOs so wind/water breathe instead of sitting static.
      for (const [name, rate, depth] of [['wind', 0.07, 190], ['water', 0.11, 150]] as const) {
        const osc = ctx.createOscillator(); osc.frequency.value = rate;
        const og = ctx.createGain(); og.gain.value = depth;
        osc.connect(og).connect(this.filters.get(name)!.frequency);
        osc.start(); nodes += 2;
      }
      this.nodeCount = nodes;
    } catch { this.ctx = null; }
  }

  /** Short two-note chirp; sparse and quiet, dawn/dusk only via mix. */
  private chirp(level: number): void {
    if (!this.ctx || !this.master || level <= 0.03) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    const base = 2400 + Math.random() * 1600;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (0.78 + Math.random() * 0.3), t + 0.11);
    osc.frequency.setValueAtTime(base * 1.12, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.27);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.05 * level, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + 0.34);
  }

  update(dt: number, mix: AmbienceMix): void {
    this.lastMix = mix;
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const set = (name: string, v: number, scale: number) => {
      this.gains.get(name)?.gain.setTargetAtTime(clamp(v, 0, 1) * scale, t, 0.6);
    };
    set('wind', mix.wind, 0.5);
    set('water', mix.water, 0.42);
    set('rain', mix.rain, 0.30);
    set('insects', mix.insects, 0.055);
    if (performance.now() / 1000 > this.duckUntil && this.master && this.master.gain.value < 0.1) {
      this.rampMaster(0.14);
    }
    this.chirpTimer -= dt;
    if (this.chirpTimer <= 0) {
      this.chirpTimer = 2.5 + Math.random() * 6 / Math.max(0.12, mix.birds);
      if (Math.random() < mix.birds) this.chirp(mix.birds);
    }
  }

  get mix(): AmbienceMix | null { return this.lastMix; }
}
