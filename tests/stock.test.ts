import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { freshSave } from '../src/persist/schema';
/** Fish the player cannot tempt used to pile up until a spot went dead. Fish now come and go. */
test('a spot keeps producing after an hour of hard fishing', () => {
  let early = 0, late = 0;
  for (const seed of [1, 2, 3]) {
    const g = new Game(freshSave(Date.UTC(2026, 11, 31)), seed); let p = 0;
    for (let i = 0; i < 108000; i++) {
      if (g.phase === 'ready') { if (i % 30 === 0) { g.castStart(); p = 0; } }
      else if (g.phase === 'charging') { if (g.power > .65) g.castRelease(); }
      else if (g.phase === 'present') { p++; if (p % 45 === 0) g.twitch(); g.controls.wind = p % 90 > 75; g.controls.speed = .25; if (p > 1350) g.reset(); }
      else if (g.phase === 'bite') { if (g.strikeLeft() !== null) g.strike(); }
      else if (g.phase === 'fight') { const f = g.fight!; f.stamina = Math.min(f.stamina, .02); f.beh = 'rest'; f.dist = Math.min(f.dist, 3); g.controls.wind = true; if (f.canNet) g.net(); }
      else if (g.phase === 'landed') { if (i < 18000) early++; else if (i >= 72000) late++; g.settle(false); }
      g.update(1 / 30);
    }
  }
  expect(late / 2).toBeGreaterThan(early * .5); /* last 20 minutes against the first 10 */
}, 120000);
