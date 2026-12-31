/** The helper voice. One line at a time, always with a caption, and the bite alert always wins. */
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
export const CHEERS = {
  catch: new Deck([
    "Yes! You got one!",
    "Great catch, well done!",
    "Wow... look at that one!",
    "Nice fishing, mate!",
    "You did it! Beautiful fish!",
    "Woo hoo! Fish on the deck!",
    "Beautiful! Well done, you!",
    "Got him! Lovely work!",
    "Yes! That's the way!"
  ]),
  big: new Deck([
    "Wow! What a fish!",
    "Oh my goodness... that is amazing!",
    "Incredible! You are a fishing legend!",
    "Whoa! Everybody, look at this one!",
    "Unbelievable! What a beauty!"
  ]),
  best: new Deck([
    "That is your biggest one ever!",
    "A new personal best! Fantastic!",
    "You beat your own record!"
  ]),
  miss: new Deck([
    "So close! Try again.",
    "Nearly had it! Have another go.",
    "Good try! The next one is yours.",
    "It got away this time... cast again!",
    "Unlucky! You are getting better, though.",
    "Ah, sneaky fish! One more cast."
  ])
};

/** Turns on-screen shorthand into words that sound right. */
export function spoken(text: string): string {
  return text.replace(/▼/g, ' down').replace(/▲/g, ' up').replace(/◀/g, ' left').replace(/▶/g, ' right')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}★]/gu, ' ')
    .replace(/(\d)\s*cm\b/g, '$1 centimetres').replace(/(\d)\s*kg\b/g, '$1 kilos').replace(/(\d)\s*m\b/g, '$1 metres').replace(/(\d)\s*km\/h\b/g, '$1 kilometres an hour').replace(/(\d)\s*s\b/g, '$1 seconds').replace(/(\d)-(\d+)\s*g\b/g, '$1 to $2 grams')
    .replace(/\+\s*(\d)/g, 'plus $1').replace(/\bXP\b/g, 'experience').replace(/(\d+)\/(\d+)/g, '$1 out of $2').replace(/\s*·\s*/g, '. ')
    .replace(/\b[A-Z]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/\.\s*(?=[.!?])/g, '').replace(/\s+/g, ' ').trim();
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
  if (/compact|eloquence|espeak|festival|robot/.test(name)) score -= 60;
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
  private voice: SpeechSynthesisVoice | null = null; private recent = { text: '', at: -1e9 };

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
    this.caption(show, level);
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
    const s = this.synth!, mine = ++this.token, busy = s.speaking || s.pending;
    clearTimeout(this.timer); this.now = line;
    if (busy) s.cancel();
    /* some browsers drop a line that follows cancel() in the same breath */
    this.timer = window.setTimeout(() => {
      if (mine !== this.token) return;
      const u = new SpeechSynthesisUtterance(line.text), rate = this.slow ? .78 : .98;
      if (this.voice) u.voice = this.voice; u.lang = this.voice?.lang.replace('_', '-') ?? 'en-AU'; u.rate = line.level === 'alert' ? Math.max(.9, rate) : rate; u.pitch = line.level === 'alert' ? 1.12 : 1.05;
      const done = () => { if (mine !== this.token) return; clearTimeout(this.timer); this.now = null; this.next(); };
      u.onend = done; u.onerror = done; s.speak(u);
      /* a phone that never reports the end must not silence the helper, or let lines overlap */
      this.timer = window.setTimeout(() => { if (mine === this.token) { s.cancel(); done(); } }, 3000 + (line.text.length * 110) / u.rate);
    }, busy ? 60 : 0);
  }
  private next(): void {
    const t = Date.now();
    while (this.queue.length) { const q = this.queue.shift()!; if (q.level === 'info' && t - q.at > 6000) continue; this.caption(q.show, q.level); return this.play(q); }
  }
}
