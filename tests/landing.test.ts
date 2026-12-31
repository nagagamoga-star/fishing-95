import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { freshSave } from '../src/persist/schema';
/** Balance guard: a trophy barra should be winnable but never a formality without assist. */
test('trophy barramundi stays a real contest', () => {
  let landed = 0;
  for (let i = 0; i < 100; i++) {
    const g = new Game(freshSave(Date.UTC(2026, 11, 31)), 1000 + i); g.save.settings.assist = false;
    g.hookTank('Barramundi', 'trophy');
    for (let n = 0; g.phase === 'fight' && n < 27000; n++) {
      const f = g.fight!;
      if (n % 12 === 0) {
        g.controls.rod = f.inSnag || f.beh === 'jump' ? 'low' : f.side > 0 ? 'left' : 'right';
        g.controls.wind = !f.inSnag && f.beh !== 'jump' && (!f.slipping || f.tension < f.limit * .7);
        g.controls.drag = f.limit * (f.inSnag ? .1 : .55);
        if (f.canNet && f.stamina < .45) g.net();
      }
      g.update(1 / 30);
    }
    if (g.phase === 'landed') landed++;
  }
  expect(landed).toBeGreaterThan(30);
  expect(landed).toBeLessThan(75);
}, 120000);
