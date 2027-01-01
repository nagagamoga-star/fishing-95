import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHEERS, cheerFor, Deck, englishVoices, Helper, inWords, moodFor, phrases, spoken } from '../src/audio/helper';
import { LINES, PUNS } from '../src/audio/lines';
import { FISH_FACTS, PLACE_FACTS, WELCOMES } from '../src/data/facts';
import { SPECIES } from '../src/data/fish';
import { LOCATIONS } from '../src/data/locations';

/** A strict stand-in for the browser's voice: complains if a line starts while another is going. */
class FakeVoice {
  said: string[] = []; rates: number[] = []; pitches: number[] = []; voices: string[] = []; overlaps = 0; stuck = false; cur: any = null; timer: any;
  get speaking() { return !!this.cur; } pending = false;
  getVoices() { return [{ name: 'Sam', lang: 'en-US' }, { name: 'Olivia', lang: 'en_AU' }, { name: 'Robot espeak', lang: 'en-AU' }]; }
  addEventListener() {}
  speak(u: any) { if (this.cur) this.overlaps++; this.cur = u; this.said.push(u.text); this.rates.push(u.rate); this.pitches.push(u.pitch); this.voices.push(u.voice?.name); if (!this.stuck) this.timer = setTimeout(() => { this.cur = null; u.onend?.(); }, 1000); }
  cancel() { clearTimeout(this.timer); const u = this.cur; this.cur = null; u?.onerror?.(); }
}
let v: FakeVoice, h: Helper;
beforeEach(() => {
  vi.useFakeTimers(); v = new FakeVoice();
  vi.stubGlobal('window', { speechSynthesis: v, setTimeout }); vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
  h = new Helper(); h.unlock();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('helper voice', () => {
  it('queues the cheer, the catch and the news in order without overlap', () => {
    h.say('Great catch!', 'result', true); h.say('You caught a Bream!', 'result'); h.say('Level 2!', 'result'); vi.advanceTimersByTime(9000);
    expect(v.said).toEqual(['Great catch!', 'You caught a Bream!', 'Level two!']); expect(v.overlaps).toBe(0);
  });
  it('lets the bite alert cut in on anything', () => {
    h.say('A long story about the river', 'result'); h.say('More', 'result'); vi.advanceTimersByTime(100); h.say('Strike!', 'alert'); vi.advanceTimersByTime(9000);
    expect(v.said).toEqual(['A long story about the river', 'Strike!']); expect(v.overlaps).toBe(0);
  });
  it('never lets a hint interrupt', () => { h.say('Bought bait.'); h.say('Hold the big button', 'hint'); vi.advanceTimersByTime(5000); expect(v.said).toEqual(['Bought bait.']); });
  it('ignores mashing but repeats when asked', () => { for (let i = 0; i < 5; i++) h.say('Nothing there.'); h.say('Bream', 'result', true); vi.advanceTimersByTime(1500); h.say('Bream', 'result', true); vi.advanceTimersByTime(1500); expect(v.said.filter((x) => x === 'Bream')).toHaveLength(2); expect(v.said.length).toBeLessThanOrEqual(3); });
  it('stays silent when off but still captions', () => { const seen: string[] = []; h.caption = (t) => seen.push(t); h.on = false; h.say('Fish on!', 'result'); vi.advanceTimersByTime(2000); expect(v.said).toEqual([]); expect(seen).toEqual(['Fish on!']); });
  it('recovers if the phone never says a line has ended', () => { v.stuck = true; h.say('One', 'result'); h.say('Two', 'result'); vi.advanceTimersByTime(20000); expect(v.said).toEqual(['One', 'Two']); expect(v.overlaps).toBe(0); });
  it('talks slower on the slow setting', () => { h.say('One', 'result', true); vi.advanceTimersByTime(1500); h.slow = true; h.say('Two', 'result', true); vi.advanceTimersByTime(1500); expect(v.rates[1]!).toBeLessThan(v.rates[0]! * .8); });
  it('picks the Aussie voice, or the one chosen', () => { h.say('One', 'result', true); vi.advanceTimersByTime(1500); h.setVoice('Sam'); h.say('Two', 'result', true); vi.advanceTimersByTime(1500); expect(v.voices).toEqual(['Olivia', 'Sam']); });
  it('goes through every cheer before repeating', () => { const d = new Deck(['a', 'b', 'c']); const run = Array.from({ length: 30 }, () => d.next()); for (let i = 0; i < 30; i += 3) expect(new Set(run.slice(i, i + 3)).size).toBe(3); for (let i = 1; i < 30; i++) expect(run[i]).not.toBe(run[i - 1]); expect(CHEERS.miss.next()).toBeTruthy(); });
  it('says shorthand as words', () => { expect(spoken('JUMPING! DROP THE ROD ▼')).toBe('Jumping! Drop The Rod down'); expect(spoken('🪙 62 cm, 1.4 kg. +40 coins')).toBe('sixty-two centimetres, one point four kilos. plus forty coins'); });
  it('says numbers as words', () => { expect(inWords(0)).toBe('zero'); expect(inWords(115)).toBe('one hundred and fifteen'); expect(inWords(25000)).toBe('twenty-five thousand'); expect(spoken('2 kg')).toBe('two kilos'); expect(spoken('1 kg, 1.04 kg')).toBe('one kilo, one point zero four kilos'); expect(spoken('It opened in 1999. More than 1,600 fish.')).toBe('It opened in nineteen ninety-nine. More than one thousand six hundred fish.'); expect(spoken('21 m, 101 cm, 1 m')).toBe('twenty-one metres, one hundred and one centimetres, one metre'); expect(spoken('20 lb braid')).toBe('twenty pound braid'); });
  it('talks like an announcer: low, unhurried, with a long silence before the punchline', () => {
    const p = phrases(spoken('And the catch of the day goes to... YOU!'), 'show'); expect(p.map((x) => x.text)).toEqual(['And the catch of the day goes to...', 'You!']); expect(p[0]!.gap).toBeGreaterThan(400);
    for (const m of ['show', 'big', 'huge'] as const) for (const x of phrases('One thing... another thing! And a last thing. Really?', m)) { expect(x.pitch, m).toBeGreaterThanOrEqual(.8); expect(x.pitch, m).toBeLessThanOrEqual(.92); expect(x.rate, m).toBeLessThanOrEqual(.95); }
    const at = (m: 'calm' | 'show' | 'big' | 'huge') => phrases('What a fish!', m)[0]!; expect(at('show').pitch).toBeGreaterThan(at('big').pitch); expect(at('big').pitch).toBeGreaterThan(at('huge').pitch); expect(at('show').rate).toBeGreaterThan(at('huge').rate); expect(phrases('That costs ten coins.', 'calm')[0]!.pitch).toBeGreaterThan(at('show').pitch - .02);
  });
  it('hushes for the Leviathan, then explodes', () => { const p = phrases("Shh… nobody move… IT'S HERE! What a monster!", 'awe'); expect(p.map((x) => x.volume)).toEqual([.6, .6, 1, 1]); expect(p[0]!.rate).toBeLessThan(p[2]!.rate); expect(moodFor('mythic')).toBe('awe'); expect(moodFor('legendary')).toBe('huge'); expect(moodFor('common')).toBe('show'); });
  it('prefers a deep, natural Aussie man, but keeps the accent over a plain foreigner', () => {
    const best = (list: [string, string][]) => { v.getVoices = () => list.map(([name, lang]) => ({ name, lang })); return englishVoices()[0]!.name; };
    expect(best([['Karen', 'en-AU'], ['Lee', 'en-AU'], ['Daniel', 'en-GB']])).toBe('Lee'); expect(best([['Microsoft Natasha Online (Natural)', 'en-AU'], ['Microsoft William Online (Natural)', 'en-AU'], ['Microsoft James', 'en-AU']])).toContain('William');
    expect(best([['Karen', 'en-AU'], ['Samantha', 'en-US'], ['Fred', 'en-US']])).toBe('Karen'); expect(best([['eSpeak English male', 'en-AU'], ['Karen', 'en-AU']])).toBe('Karen'); expect(best([['English Australia', 'en_AU'], ['English United States', 'en_US']])).toBe('English Australia');
  });
  it('speaks a long line phrase by phrase, and the bite alert still cuts in mid-line', () => { h.say('One. Two. Three.', 'result', true); vi.advanceTimersByTime(1500); h.say('Strike!', 'alert', true); vi.advanceTimersByTime(9000); expect(v.said).toEqual(['One.', 'Two.', 'Strike!']); expect(v.overlaps).toBe(0); });
  it('cuts in during the pause between phrases too', () => { h.say('One... Two.', 'result', true); vi.advanceTimersByTime(1100); expect(v.speaking).toBe(false); h.say('Strike!', 'alert', true); vi.advanceTimersByTime(9000); expect(v.said).toEqual(['One...', 'Strike!']); expect(h.talking).toBe(false); });
  it('has enough lines, and saves the big energy for rare fish', () => {
    expect(LINES.catch.length).toBeGreaterThanOrEqual(10); for (const k of ['big', 'legend', 'miss', 'nibble', 'bite', 'hooked', 'fight', 'wait', 'fact'] as const) expect(LINES[k].length).toBeGreaterThanOrEqual(5); for (const l of [...LINES.bite, ...LINES.biteRare]) expect(l).toMatch(/^STRIKE/);
    for (const [k, l] of [['catch', LINES.catch], ['big', LINES.big], ['legend', LINES.legend], ['best', LINES.best], ['fresh', LINES.fresh], ['awe', LINES.awe]] as const) for (const x of l) expect(x, k).toMatch(/[!?]$/); for (const l of Object.values(PUNS)) for (const x of l) expect(x).toMatch(/[!?]$/);
    const always = () => .99; expect(LINES.catch).toContain(cheerFor('Bream', 'common', '', always)); expect(LINES.big).toContain(cheerFor('Coral Trout', 'rare', '', always)); expect(LINES.legend).toContain(cheerFor('Black Marlin', 'legendary', '', always)); expect(LINES.awe).toContain(cheerFor('Pond Leviathan', 'mythic', '', always)); expect(LINES.fresh).toContain(cheerFor('Bream', 'common', 'fresh')); expect(LINES.best).toContain(cheerFor('Bream', 'common', 'best')); expect(PUNS['Barramundi']).toContain(cheerFor('Barramundi', 'uncommon', '', () => 0));
  });
  it('has two facts for every fish and three for every place, and admits what is made up', () => {
    for (const s of SPECIES) { const f = FISH_FACTS[s.name]!; expect(new Set(f).size, s.name).toBeGreaterThanOrEqual(2); if (s.fictional) for (const x of f) expect(x, s.name).toMatch(/made up|made-up|pretend/); for (const x of f) { expect(x.length).toBeLessThan(110); expect(spoken(x)).not.toMatch(/\d/); } }
    for (const l of LOCATIONS) { expect(new Set(PLACE_FACTS[l.id]).size, l.id).toBe(3); for (const x of PLACE_FACTS[l.id]!) expect(x.length).toBeLessThan(90); expect(WELCOMES[l.id]).toMatch(/^Welcome to/); }
  });
});
