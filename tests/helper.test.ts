import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHEERS, Deck, Helper, spoken } from '../src/audio/helper';

/** A strict stand-in for the browser's voice: complains if a line starts while another is going. */
class FakeVoice {
  said: string[] = []; rates: number[] = []; voices: string[] = []; overlaps = 0; stuck = false; cur: any = null; timer: any;
  get speaking() { return !!this.cur; } pending = false;
  getVoices() { return [{ name: 'Sam', lang: 'en-US' }, { name: 'Olivia', lang: 'en_AU' }, { name: 'Robot espeak', lang: 'en-AU' }]; }
  addEventListener() {}
  speak(u: any) { if (this.cur) this.overlaps++; this.cur = u; this.said.push(u.text); this.rates.push(u.rate); this.voices.push(u.voice?.name); if (!this.stuck) this.timer = setTimeout(() => { this.cur = null; u.onend?.(); }, 1000); }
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
    expect(v.said).toEqual(['Great catch!', 'You caught a Bream!', 'Level 2!']); expect(v.overlaps).toBe(0);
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
  it('says shorthand as words', () => { expect(spoken('JUMPING! DROP THE ROD ▼')).toBe('Jumping! Drop The Rod down'); expect(spoken('🪙 62 cm, 1.4 kg. +40 coins')).toBe('62 centimetres, 1.4 kilos. plus 40 coins'); });
});
