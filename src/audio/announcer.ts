/** The recorded announcer. Clips are packed inside the page, so he sounds the same on every phone and needs no network. */
import list from '../assets/voice/announcer.json';
import { plan } from './clips';

export interface Out { ctx: AudioContext; node: AudioNode; /** a path with a little stadium echo */ hall: AudioNode }
const at = new Map<string, [number, number]>(); { let n = 0; for (const [k, len] of list as [string, number][]) { at.set(k, [n, len]); n += len; } }

/** The recordings sit at the very end of the page (see scripts/single.mjs), so the game can open before they have arrived. */
const arriving = () => typeof document !== 'undefined' && document.readyState === 'loading', pack = () => typeof document === 'undefined' ? '' : document.getElementById('announcer')?.textContent?.trim() ?? '';

export class Announcer {
  /** True while the recordings are still downloading. */
  get waiting(): boolean { return !this.broken && !this.bytes && (this.url ? true : arriving()); }
  private bytes: Uint8Array | null = null; private readonly kept = new Map<string, Promise<AudioBuffer>>(); private broken = false;
  constructor(private readonly out: () => Out | null, private readonly duck: (on: boolean) => void = () => {}, private readonly url = '') {
    /* the 3D page keeps the recordings in a file beside it */
    if (url) void fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => { this.bytes = new Uint8Array(b); }).catch(() => { this.broken = true; });
  }

  /** True if this phrase can be said entirely from recordings. */
  can(text: string): boolean { return !this.broken && !this.waiting && !!this.out() && this.unpack() && !!plan(text, (k) => at.has(k))?.length; }
  /** Unpack the words that must never be late. */
  warm(texts: readonly string[]): void { const o = this.out(); if (o && !this.waiting && this.unpack()) for (const t of texts) for (const k of plan(t, (x) => at.has(x)) ?? []) void this.load(o.ctx, k).catch(() => {}); }

  private unpack(): boolean {
    if (this.bytes) return true; const s = atob(pack()); if (!s) { this.broken = true; return false; }
    this.bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) this.bytes[i] = s.charCodeAt(i); document.getElementById('announcer')?.remove(); return true;
  }
  private load(ctx: AudioContext, key: string): Promise<AudioBuffer> {
    let hit = this.kept.get(key); if (hit) { this.kept.delete(key); this.kept.set(key, hit); return hit; }
    const [from, len] = at.get(key)!, data = this.bytes!.slice(from, from + len).buffer;
    hit = new Promise<AudioBuffer>((ok, no) => { void ctx.decodeAudioData(data, ok, no)?.catch?.(no); }); this.kept.set(key, hit);
    hit.catch(() => { this.broken = true; }); /* an old phone that cannot read the format goes back to its own voice */
    if (this.kept.size > 90) this.kept.delete(this.kept.keys().next().value!); return hit;
  }
  /** Says the phrase, then calls `done` once. Returns a way to stop it at once. */
  play(text: string, hall: boolean, rate: number, done: () => void): () => void {
    const o = this.out(), keys = o && plan(text, (k) => at.has(k)); let over = false; const live: AudioBufferSourceNode[] = [];
    const finish = () => { if (over) return; over = true; this.duck(false); done(); };
    if (!o || !keys?.length) { setTimeout(finish, 0); return () => { over = true; }; }
    void Promise.all(keys.map((k) => this.load(o.ctx, k))).then((bufs) => {
      if (over) return; this.duck(true); let t = o.ctx.currentTime + .01;
      bufs.forEach((b, i) => { const s = o.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(hall ? o.hall : o.node); s.start(t); live.push(s); /* joined pieces run together like speech */ t += b.duration / rate - (i < bufs.length - 1 ? .045 : 0); if (i === bufs.length - 1) s.onended = finish; });
    }).catch(finish);
    return () => { if (over) return; over = true; this.duck(false); for (const s of live) { try { s.stop(); } catch { /* not started */ } } };
  }
}
