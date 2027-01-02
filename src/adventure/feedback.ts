/** Nibble/bite captions, haptics and voice. Text is always shown; recorded
 * Hype Storyteller clips are lazy-loaded in a tiny pack, with the device
 * voice only as a fallback if that pack cannot be fetched/decoded. */
export type FeedbackKind = 'approach' | 'nibble' | 'bite' | 'hook' | 'run' | 'tension' | 'lost' | 'landed' | 'fight';
export interface FeedbackContext { location?: string; weather?: string; species?: string }
export interface FeedbackSettings { haptics: boolean; voice: boolean; ambience: boolean }

export const NIBBLE_LINES = [
  'They’re nibbling… stay ready.',
  'Tap, tap — something is tasting the lure.',
  'Little nibbles. Keep it moving, nice and slow.',
  'There’s interest — feel that tap?',
] as const;
export const BITE_LINES = [
  'BITE! Something has taken your bait! Strike now!',
  'BITE! He’s got it — strike!',
  'BITE! That’s a real take — hit it!',
] as const;
export const APPROACH_LINES = [
  'Something is following the lure…',
  'A shadow is tracking it. Keep it moving.',
  'Movement behind the lure — stay ready.',
] as const;
export const HOOK_LINES = ['Hooked up! Keep a bend in the rod.', 'Clean strike — you’re on!', 'Hook set! Let it run against the drag.'] as const;
export const RUN_LINES = ['It’s running — let the drag work!', 'There it goes! Don’t wind against the run.', 'Big run! Rod up, steady pressure.'] as const;
export const TENSION_LINES = ['Careful — the line is near its limit!', 'Too tight! Ease the drag or stop winding.', 'That’s close to breaking — give it line.'] as const;
export const LOST_LINES = ['Gone. Shake it off — cast again.', 'It got away that time.', 'Lost it. The next one is still out there.'] as const;
export const LANDED_LINES = ['Landed! Beautiful fish.', 'In the net — well played!', 'Got it! What a catch.'] as const;

/** Recorded Option 2 clips extracted at build time (see vite config). */
export const RECORDED_CALLS = [
  { key: 'a nibble', bytes: 2760 },
  { key: 'nibble', bytes: 1829 },
  { key: 'strike now', bytes: 3741 },
  { key: 'strike', bytes: 1859 },
  { key: 'clean strike', bytes: 3112 },
] as const;

const LINES: Partial<Record<FeedbackKind, readonly string[]>> = {
  approach: APPROACH_LINES, nibble: NIBBLE_LINES, bite: BITE_LINES, hook: HOOK_LINES,
  run: RUN_LINES, tension: TENSION_LINES, lost: LOST_LINES, landed: LANDED_LINES,
};
export function commentaryFor(kind: FeedbackKind, seq: number, ctx: FeedbackContext = {}): string {
  const lines = LINES[kind];
  if (!lines) return '';
  let line = lines[Math.abs(seq - 1) % lines.length]!;
  if (kind === 'approach' && ctx.weather === 'rain') line = 'Something is moving under the rain rings…';
  if (kind === 'hook' && ctx.species) line = `Hooked a ${ctx.species}! Keep a bend in the rod.`;
  if (kind === 'nibble' && ctx.location && seq % 4 === 0) line = `Nibbles here at ${ctx.location} — stay ready.`;
  return line;
}
export function recordedCallFor(kind: FeedbackKind, seq: number): string | null {
  if (kind === 'nibble') return seq % 2 ? 'a nibble' : 'nibble';
  if (kind === 'bite') return ['strike now', 'strike'][Math.abs(seq - 1) % 2]!;
  if (kind === 'hook') return 'clean strike';
  return null;
}
/** Subtle double-tap for a nibble; unmistakable pattern for the bite. */
export function hapticPattern(kind: FeedbackKind, strength = .5): number[] {
  const s = Math.min(1, Math.max(0, strength));
  if (kind === 'approach') return [10];
  if (kind === 'nibble') { const tap = Math.round(14 + s * 18); return [tap, 55, tap]; }
  if (kind === 'bite') return [70, 45, 110, 45, 160];
  if (kind === 'hook') return [45, 40, 90];
  if (kind === 'run') return [30, 60, 30, 60, 30];
  if (kind === 'tension') return [22, 35, 22, 35, 22];
  if (kind === 'lost') return [90, 70, 45];
  if (kind === 'landed') return [40, 50, 40, 50, 110];
  return [18];
}

interface FeedbackDeps {
  vibrate?: (pattern: number[]) => boolean;
  speakFallback?: (text: string) => void;
  cancelFallback?: () => void;
  now?: () => number;
}

export class BiteFeedback {
  settings: FeedbackSettings;
  private readonly vibrateFn: (pattern: number[]) => boolean;
  private readonly speakFallback: (text: string) => void;
  private readonly cancelFallback: () => void;
  private readonly now: () => number;
  private lastNibbleVoiceAt = -Infinity;
  private lastBiteAt = -Infinity;
  private audio: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadPromise: Promise<boolean> | null = null;
  private recordedBroken = false;
  private source: AudioBufferSourceNode | null = null;
  /** For evidence/tests: which voice path last spoke. */
  lastVoiceSource: 'recorded' | 'device' | null = null;

  constructor(settings: FeedbackSettings, deps: FeedbackDeps = {}) {
    this.settings = { ...settings };
    this.vibrateFn = deps.vibrate ?? ((p) => {
      try { return typeof navigator !== 'undefined' && 'vibrate' in navigator ? navigator.vibrate(p) : false; }
      catch { return false; }
    });
    this.speakFallback = deps.speakFallback ?? ((text) => this.deviceSpeak(text));
    this.cancelFallback = deps.cancelFallback ?? (() => { try { window.speechSynthesis?.cancel(); } catch { /* no-op */ } });
    this.now = deps.now ?? (() => performance.now() / 1000);
  }

  setSettings(settings: FeedbackSettings): void {
    this.settings = { ...settings };
    if (!settings.voice) this.stopVoice();
    if (!settings.haptics) { try { this.vibrateFn([0]); } catch { /* no-op */ } }
  }

  /** Call from a user gesture (first tap / cast) so audio can start later. */
  unlock(): void {
    if (!this.settings.voice) return;
    this.ensureAudio();
    void this.audio?.resume().catch(() => {});
    void this.preload();
  }

  private ensureAudio(): AudioContext | null {
    if (this.audio) return this.audio;
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      this.audio = Ctor ? new Ctor() : null;
    } catch { this.audio = null; }
    return this.audio;
  }

  /** Fetch only ~13 KB of recorded calls, never the full 4.6 MB pack. */
  preload(): Promise<boolean> {
    if (this.buffers.size) return Promise.resolve(true);
    if (this.recordedBroken) return Promise.resolve(false);
    if (this.loadPromise) return this.loadPromise;
    const ctx = this.ensureAudio();
    if (!ctx) { this.recordedBroken = true; return Promise.resolve(false); }
    this.loadPromise = (async () => {
      try {
        const res = await fetch('./assets/voice/saltwake-calls.bin');
        if (!res.ok) throw new Error(String(res.status));
        const bytes = new Uint8Array(await res.arrayBuffer());
        let offset = 0;
        for (const clip of RECORDED_CALLS) {
          const slice = bytes.slice(offset, offset + clip.bytes).buffer;
          offset += clip.bytes;
          this.buffers.set(clip.key, await ctx.decodeAudioData(slice));
        }
        return true;
      } catch {
        this.recordedBroken = true;
        this.buffers.clear();
        return false;
      } finally { this.loadPromise = null; }
    })();
    return this.loadPromise;
  }

  private deviceSpeak(text: string): void {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const utter = new SpeechSynthesisUtterance(text.replace('…', ''));
      utter.lang = 'en-AU'; utter.rate = 1.08; utter.pitch = .85; utter.volume = 1;
      const voice = synth.getVoices().find((v) => /^en[-_]AU/i.test(v.lang))
        ?? synth.getVoices().find((v) => /^en/i.test(v.lang));
      if (voice) utter.voice = voice;
      synth.speak(utter);
    } catch { /* text caption remains */ }
  }

  private stopVoice(): void {
    try { this.source?.stop(); } catch { /* already ended */ }
    this.source = null;
    this.cancelFallback();
  }

  private async speak(kind: FeedbackKind, seq: number, caption: string): Promise<void> {
    if (!this.settings.voice) return;
    const key = recordedCallFor(kind, seq);
    const ready = key ? await this.preload() : false;
    const ctx = this.audio;
    const buffer = key ? this.buffers.get(key) : undefined;
    if (ready && ctx && buffer) {
      this.stopVoice();
      await ctx.resume().catch(() => {});
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = kind === 'bite' ? 1.05 : 1;
      const gain = ctx.createGain(); gain.gain.value = .95;
      source.connect(gain).connect(ctx.destination);
      this.source = source;
      this.lastVoiceSource = 'recorded';
      source.start();
      return;
    }
    this.cancelFallback();
    this.lastVoiceSource = 'device';
    this.speakFallback(caption);
  }

  /** Returns the caption to display, or null for silent fight pulses. */
  handle(kind: FeedbackKind, seq: number, strength = .5, ctx: FeedbackContext = {}): string | null {
    const now = this.now();
    if (this.settings.haptics) {
      try { this.vibrateFn(hapticPattern(kind, strength)); } catch { /* unsupported */ }
    }
    if (kind === 'fight') return null;
    const caption = commentaryFor(kind, seq, ctx);
    if (kind === 'approach') {
      // Stage 1 stays subtle: caption only, no voice nagging.
    } else if (kind === 'nibble' || kind === 'run' || kind === 'tension') {
      // Captions can tap along; voice waits so it never nags or overlaps.
      if (now - this.lastNibbleVoiceAt >= 4 && now - this.lastBiteAt >= 2) {
        this.lastNibbleVoiceAt = now;
        void this.speak(kind, seq, caption);
      }
    } else {
      this.lastBiteAt = now;
      this.lastNibbleVoiceAt = now;
      void this.speak(kind, seq, caption);
    }
    return caption;
  }
}
