import { describe, expect, it } from 'vitest';
import { Game, STRIKE } from '../src/sim/game';
import { freshSave } from '../src/persist/schema';
import type { Technique } from '../src/data/fish';

const STEP = 1 / 30;
/** Fishes until a bite starts, then hands over at that instant. */
function toBite(seed: number, tech: Technique, each?: (g: Game) => void): Game {
  const save = freshSave(Date.UTC(2026, 11, 31, 0)); save.settings.assist = false; save.unlocked.river = true; save.spot = 'river';
  const g = new Game(save, seed); g.setRig('tech', tech); let n = 0;
  while (g.phase !== 'bite' && g.phase !== 'fight' && n++ < 30 * 900) {
    if (g.phase === 'ready') g.castStart(); else if (g.phase === 'charging' && g.power > .6) g.castRelease();
    if (g.phase === 'present') { if (tech === 'soft' && n % 40 === 0) g.twitch(); if (tech === 'surface') { if (n % 30 === 0) g.twitch(); } each?.(g); }
    g.update(STEP);
  }
  return g;
}
const wait = (g: Game, s: number) => { for (let i = 0; i < Math.round(s / STEP); i++) g.update(STEP); };

describe('strike window', () => {
  it.each([.1, .4, .9, 1.5, 2.2, 2.7])('hooks %s s after the hit', (s) => { const g = toBite(7, 'soft'); wait(g, s); g.strike(); expect(g.phase).toBe('fight'); });
  it('is missed after the window closes', () => { const g = toBite(7, 'soft'); wait(g, STRIKE.window + .2); expect(g.phase).toBe('ready'); });
  it('keeps the old timing for the quick-reaction bonus', () => {
    const a = toBite(7, 'soft'); wait(a, .4); a.strike(); const b = toBite(7, 'soft'); wait(b, 1.2); b.strike();
    expect(a.fight!.o.hookSet).toBeGreaterThan(b.fight!.o.hookSet);
  });
  it('counts mashing just before the bite', () => { let n = 0; expect(toBite(7, 'soft', (g) => { if (n++ % 7 === 0) g.strike(); }).phase).toBe('fight'); });
  it('forgives a strike just before the run, but not on the nibble', () => {
    const g = toBite(9, 'live'); wait(g, g.bite!.nib - .2); g.strike(); expect(g.phase).toBe('fight');
    const h = toBite(9, 'live'); wait(h, .1); h.strike(); expect(h.phase).toBe('ready');
  });
});
