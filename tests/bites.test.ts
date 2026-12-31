import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { freshSave } from '../src/persist/schema';
import { TECH } from '../src/data/tackle';
import type { Technique } from '../src/data/fish';

/** Fishes each technique the way its help text says, and counts hook-ups. */
function fishFor(tech: Technique, spot: string, seed: number): number | null {
  const save = freshSave(Date.UTC(2026, 11, 31, 7));
  save.xp = 100000; save.unlocked = { pond: true, river: true, strand: true, bay: true, reef: true, offshore: true }; save.vessels = ['offshore']; save.spot = spot;
  const g = new Game(save, seed); g.setRig('tech', tech);
  let clock = 0, casts = 0, inPresent = 0, i = 0;
  while (clock < 600) {
    if (g.phase === 'ready' && i % 15 === 0) { g.castStart(); if (g.phase === 'ready') { /* refused */ } casts++; inPresent = 0; }
    else if (g.phase === 'charging' && g.power > .65) g.castRelease();
    else if (g.phase === 'present') {
      inPresent++;
      const m = TECH[tech].mode, p = inPresent;
      if (m === 'troll') { g.controls.speed = .5; }
      else if (m === 'jig') { if (p % 27 === 0) g.twitch(); g.controls.wind = p % 27 > 20; g.controls.speed = .2; }
      else if (tech === 'soft') { if (p % 45 === 0) g.twitch(); g.controls.wind = p % 90 > 75; g.controls.speed = .25; }
      else if (tech === 'surface') { if (p % 30 === 0) g.twitch(); g.controls.wind = p % 30 < 8; g.controls.speed = .3; }
      else if (tech === 'hard') { g.controls.wind = p % 60 < 40; g.controls.speed = .4; }
      else if (tech === 'vib') { g.controls.wind = true; g.controls.speed = p % 45 < 22 ? .8 : .2; }
      if (p > 30 * 45) { g.reset(); g.controls.wind = false; }
    } else if (g.phase === 'bite' && g.bite && g.bite.announced && g.bite.t > g.bite.nib + g.bite.delay + .2) g.strike();
    else if (g.phase === 'fight') return clock;
    g.update(1 / 30); g.drain(); clock += 1 / 30; i++;
  }
  return casts ? null : -1;
}

test('every technique can hook a fish', () => {
  const rows: string[] = [];
  for (const tech of Object.keys(TECH) as Technique[]) {
    const times: number[] = []; let tries = 0;
    for (const spot of tech === 'troll' || tech === 'jig' ? ['bay', 'reef', 'offshore'] : ['pond', 'river', 'strand']) for (let s = 0; s < 8; s++) { tries++; const t = fishFor(tech, spot, 50 + s); if (t !== null && t >= 0) times.push(t); }
    times.sort((a, b) => a - b);
    rows.push(`${tech}: ${times.length}/${tries} hooked, median ${Math.round(times[Math.floor(times.length / 2)] ?? -1)}s`);
    expect(times.length, tech).toBeGreaterThan(tries / 2);
  }
  console.log(rows.join('\n'));
}, 200000);
