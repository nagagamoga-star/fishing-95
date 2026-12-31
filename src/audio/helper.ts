/** The helper voice. One line at a time, always with a caption, and the bite alert always wins. */
import { LINES, PUNS } from './lines';
export type Level = 'alert' | 'result' | 'info' | 'hint';
const RANK: Record<Level, number> = { alert: 3, result: 2, info: 1, hint: 0 };
interface Line { text: string; show: string; level: Level; at: number }

/** Lines shuffled like a deck, so nothing repeats until all have been heard. */
export class Deck {
  private left: string[] = []; private last = '';
  constructor(private readonly lines: readonly string[], private readonly rnd: () => number = Math.random) {}
  next(): string {
    if (!this.left.length) this.left = this.lines.slice();
    let i = Math.floor(this.rnd() * this.left.length);
    if (this.left[i] === this.last && this.left.length > 1) i = (i + 1) % this.left.length;
    return (this.last = this.left.splice(i, 1)[0]!);
  }
}
type Set_ = keyof typeof LINES;
export const CHEERS = Object.fromEntries((Object.keys(LINES) as Set_[]).map((k) => [k, new Deck(LINES[k])])) as Record<Set_, Deck>;
const jokes = new Map<string, Deck>();
/** The cheer for a catch: calmer for everyday fish, bigger as they get rarer, sometimes a joke about that very fish. */
export function cheerFor(name: string, rarity: string, best: boolean, rnd: () => number = Math.random): string {
  const legend = rarity === 'legendary' || rarity === 'mythic', plain = rarity === 'common' || rarity === 'uncommon';
  if (best) return plain ? CHEERS.best.next() : `${(legend ? CHEERS.legend : CHEERS.big).next()} ${CHEERS.best.next()}`;
  const own = PUNS[name]; if (own && rnd() < .4) { if (!jokes.has(name)) jokes.set(name, new Deck(own)); return jokes.get(name)!.next(); }
  return (legend ? CHEERS.legend : plain ? CHEERS.catch : CHEERS.big).next();
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** Whole numbers as words, up to 999,999. */
export function inWords(n: number): string {
  if (n < 20) return ONES[n]!; if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ' and ' + inWords(n % 100) : ''}`;
  if (n > 999999) return String(n); const r = n % 1000; return `${inWords(Math.floor(n / 1000))} thousand${r ? (r < 100 ? ' and ' : ' ') + inWords(r) : ''}`;
}
const year = (y: string) => { const a = +y.slice(0, 2), b = +y.slice(2); return b ? `${inWords(a)} ${b < 10 ? 'oh ' : ''}${inWords(b)}` : a % 10 ? `${inWords(a)} hundred` : inWords(+y); };
/** Turns on-screen shorthand into words that sound right. Three dots stay as a real pause. */
export function spoken(text: string): string {
  return text.replace(/\.{3,}/g, '…').replace(/▼/g, ' down').replace(/▲/g, ' up').replace(/◀/g, ' left').replace(/▶/g, ' right')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}★]/gu, ' ')
    .replace(/(\d),(\d{3})\b/g, '$1$2').replace(/\b(in|since|of) (1[5-9]\d\d|20\d\d)\b/g, (_, w, y) => `${w} ${year(y)}`)
    .replace(/(\d)\s*cm\b/g, '$1 centimetres').replace(/(\d)\s*kg\b/g, '$1 kilos').replace(/(\d)\s*m\b/g, '$1 metres').replace(/(\d)\s*km\/h\b/g, '$1 kilometres an hour').replace(/(\d)\s*s\b/g, '$1 seconds').replace(/(\d)-(\d+)\s*g\b/g, '$1 to $2 grams').replace(/(\d)\s*lb\b/g, '$1 pound')
    .replace(/\+\s*(\d)/g, 'plus $1').replace(/\bXP\b/g, 'experience').replace(/(\d+)\/(\d+)/g, '$1 out of $2').replace(/\s*·\s*/g, '. ')
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${inWords(+a)} point ${[...(b as string).replace(/0+$/, '') || '0'].map((d) => ONES[+d]).join(' ')}`).replace(/\d+/g, (d) => inWords(+d))
    .replace(/\bone (centimetre|kilometre|metre|kilo|second|gram|coin)s\b/g, 'one $1')
    .replace(/\b[A-Z]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/\.\s*(?=[.!?…])/g, '').replace(/\s+([.,!?…])/g, '$1').replace(/\s+/g, ' ').trim();
}

export interface Phrase { text: string; pitch: number; rate: number; /** silence afterwards, in ms */ gap: number }
/** Breaks a line into breaths. Questions rise, good news lifts, a trailing-off slows down, and no two phrases in a row sit on the same note. */
export function phrases(line: string, alert = false): Phrase[] {
  if (alert) return [{ text: line.replace(/…/g, '...'), pitch: 1.15, rate: 1.04, gap: 0 }];
  const out: string[] = [];
  for (const raw of line.match(/[^.!?…]+(?:[.!?]+|…|$)/g) ?? [line]) {
    const t = raw.trim(); if (!/[a-z]/i.test(t)) continue;
    /* a long sentence takes a breath at the comma nearest its middle */
    const at = t.length > 72 ? [...t.matchAll(/,\s/g)].map((m) => m.index!).filter((i) => i > 16 && i < t.length - 16).sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2))[0] : undefined;
    if (at === undefined) out.push(t); else out.push(t.slice(0, at + 1), t.slice(at + 1).trim());
  }
  return out.map((t, i) => { const end = t.slice(-1), base = 1.08 + (i % 2 ? -.025 : .015);
    return { text: t.replace(/…/g, '...'), pitch: Math.round((base + (end === '?' ? .07 : end === '!' ? .05 : end === '…' ? -.03 : 0)) * 1000) / 1000, rate: end === '…' ? .9 : end === '!' ? 1.01 : .97, gap: end === '…' ? 320 : end === ',' ? 90 : 190 }; });
}

/** Scores voices for naturalness: Aussie first, then neural, natural and online voices. */
function voiceScore(v: SpeechSynthesisVoice): number {
  const lang = (v.lang || '').replace('_', '-').toLowerCase(), name = (v.name || '').toLowerCase();
  if (!lang.startsWith('en')) return -1;
  let score = ({ 'en-au': 100, 'en-nz': 60, 'en-gb': 55, 'en-us': 35 } as Record<string, number>)[lang] ?? 20;
  if (/natural|neural/.test(name)) score += 60;
  if (/online/.test(name)) score += 45;
  if (/premium|enhanced/.test(name)) score += 35;
  if (/google/.test(name)) score += 30;
  if (/microsoft/.test(name)) score += 18;
  if (/siri/.test(name)) score += 25;
  if (/network/.test(name)) score += 30; /* Android's better voices */
  if (/compact|eloquence|espeak|festival|robot/.test(name)) score -= 80;
  /* joke and old formant voices that some phones and Macs list as ordinary English */
  if (/^(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/.test(name)) score -= 80;
  if (v.localService === false) score += 12;
  return score;
}
/** The device's English voices, most natural first. */
export function englishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => voiceScore(v) >= 0).sort((a, b) => voiceScore(b) - voiceScore(a));
}
function bestVoice(name: string): SpeechSynthesisVoice | null { const list = englishVoices(); return list.find((v) => v.name === name) ?? list[0] ?? null; }

export class Helper {
  on = true; slow = false; private voiceName = '';
  /** Shows the words, whether or not the voice is on. */
  caption: (text: string, level: Level) => void = () => {};
  private queue: Line[] = []; private now: Line | null = null; private token = 0; private timer = 0; private ready = false;
  private voice: SpeechSynthesisVoice | null = null; private recent = { text: '', at: -1e9 }; private saying: SpeechSynthesisUtterance | null = null;

  constructor() {
    if (!this.synth) return;
    const pick = () => { this.voice = bestVoice(this.voiceName); };
    pick(); this.synth.addEventListener?.('voiceschanged', pick);
  }
  private get synth(): SpeechSynthesis | null { return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null; }
  get talking(): boolean { return !!this.now || this.queue.length > 0; }
  /** Remembers the player's choice; an empty name means the best one found. */
  setVoice(name: string): void { if (name === this.voiceName) return; this.voiceName = name; this.voice = bestVoice(name); }
  /** Browsers only allow speech after a tap. */
  unlock(): void { this.ready = true; }

  /** `now` is for things the player asked to hear: it replaces whatever is being said. */
  say(text: string, level: Level = 'info', now = false, show = text): void {
    const t = Date.now(), words = spoken(text);
    if (!words) return;
    if (!now && level !== 'alert' && words === this.recent.text && t - this.recent.at < 4000) return; /* button mashing */
    this.recent = { text: words, at: t };
    if (show) this.caption(show, level); /* an empty caption means the words are already on screen */
    if (!this.on || !this.synth || !this.ready) return;
    const line: Line = { text: words, show, level, at: t }, r = RANK[level];
    if (now || level === 'alert') { this.queue = []; this.play(line); return; }
    if (!this.now) { this.play(line); return; }
    const cur = RANK[this.now.level];
    if (level === 'hint') return;
    if (r > cur || (r === cur && level === 'info')) { this.queue = this.queue.filter((q) => RANK[q.level] >= r && q.level !== 'info'); this.play(line); return; }
    if (level === 'info') this.queue = this.queue.filter((q) => q.level !== 'info'); /* only the newest matters */
    this.queue.push(line); this.queue = this.queue.slice(-4);
  }
  stop(): void { this.queue = []; this.token++; this.now = null; clearTimeout(this.timer); this.synth?.cancel(); }

  private play(line: Line): void {
    const s = this.synth!, mine = ++this.token, busy = s.speaking || s.pending, alert = line.level === 'alert', parts = phrases(line.text, alert);
    clearTimeout(this.timer); this.now = line;
    if (busy) s.cancel();
    const speak = (i: number): void => {
      if (mine !== this.token) return;
      const p = parts[i]; if (!p) { this.now = null; this.next(); return; }
      this.voice ??= bestVoice(this.voiceName);
      const u = new SpeechSynthesisUtterance(p.text); u.rate = p.rate * (this.slow ? (alert ? .9 : .78) : 1); u.pitch = p.pitch;
      if (this.voice) u.voice = this.voice; u.lang = this.voice?.lang.replace('_', '-') ?? 'en-AU';
      const done = () => { if (mine !== this.token || u !== this.saying) return; this.saying = null; clearTimeout(this.timer); if (i + 1 < parts.length) this.timer = window.setTimeout(() => speak(i + 1), p.gap * (this.slow ? 1.5 : 1)); else speak(i + 1); };
      this.saying = u; u.onend = done; u.onerror = done; s.speak(u);
      /* a phone that never reports the end must not silence the helper, or let lines overlap */
      this.timer = window.setTimeout(() => { if (mine === this.token && u === this.saying) { s.cancel(); done(); } }, 3000 + (p.text.length * 110) / u.rate);
    };
    /* some browsers drop a line that follows cancel() in the same breath */
    this.timer = window.setTimeout(() => speak(0), busy ? 60 : 0);
  }
  private next(): void {
    const t = Date.now();
    while (this.queue.length) { const q = this.queue.shift()!; if (q.level === 'info' && t - q.at > 6000) continue; if (q.show) this.caption(q.show, q.level); return this.play(q); }
  }
}
