import { describe, expect, it } from 'vitest';
import list from '../src/assets/voice/announcer.json';
import { manifest } from '../scripts/voice/manifest';
import { keyOf, plan } from '../src/audio/clips';
import { inWords, phrases, spoken } from '../src/audio/helper';
import { SPECIES } from '../src/data/fish';
import { ACHIEVEMENTS, CHALLENGES } from '../src/data/progression';
import { LOCATIONS } from '../src/data/locations';
import { freshSave } from '../src/persist/schema';
import { Game } from '../src/sim/game';
import { renderWindow } from '../src/ui/windows';
import type { Technique } from '../src/data/fish';

const keys = new Set((list as unknown as [string, number][]).map((x) => x[0])), has = (k: string) => keys.has(k);
const missing = (text: string) => phrases(spoken(text)).filter((p) => !plan(p.text, has)).map((p) => p.text);
describe('the recorded announcer', () => {
  it('has recorded everything on the list', () => { expect(manifest().filter((x) => !has(x.key)).map((x) => x.text)).toEqual([]); });
  it('can say any size, weight or price', () => { const bad: number[] = []; for (let n = 0; n <= 30000; n += n < 1300 ? 1 : 97) if (!plan(inWords(n), has)) bad.push(n); expect(bad).toEqual([]); expect(missing('You caught a Bream! 1 cm long. Keep it for 1 coin, or let it go for 12345 coins. Perch, 34 cm, 1.04 kg.')).toEqual([]); });
  it('never runs out of words during real play, at any place, with any technique', () => {
    const gaps = new Set<string>(); let heard = 0;
    for (const l of LOCATIONS) for (const tech of ['soft', 'hard', 'surface', 'live', 'dead', 'bottom', 'jig', 'vib'] as Technique[]) {
      const s = freshSave(Date.UTC(2026, 6, 5, 8)); s.spot = l.id; s.xp = 50000; s.coins = 50; s.vessels = ['shore', 'kayak', 'tinny', 'boat', 'offshore']; for (const x of LOCATIONS) s.unlocked[x.id] = true; s.rig = { ...s.rig, tech, line: 'l80', leader: 'wire', hook: 'strong', rod: 'medium' }; s.settings.assist = true;
      const g = new Game(s, l.level * 31 + tech.length); let t = 0;
      for (let i = 0; i < 30 * 420; i++) {
        g.step(1 / 30); t += 1 / 30; for (const e of g.drain()) if (e.text && e.type !== 'landed') { heard++; /* same trims as the app */ const said = e.type === 'lost' ? e.text.replace(/^Lost an? .*?s\. /, '') : e.text; for (const m of missing(said)) gaps.add(m); }
        if (g.phase === 'ready') { g.controls.aim = Math.sin(t) * .6; g.castStart(); } else if (g.phase === 'charging' && g.power > .3 + (i % 7) * .09) g.castRelease(); else if (g.phase === 'present' && i % 40 === 0) { g.twitch(); g.controls.wind = i % 80 === 0; }
        else if (g.phase === 'bite' && i % 300 > 60) { if (g.strikeLeft() !== null) g.strike(); } else if (g.phase === 'fight' && g.fight) { const f = g.fight; g.controls.rod = f.beh === 'jump' ? 'low' : 'up'; g.controls.wind = !f.slipping; g.controls.drag = f.limit * (i % 9000 > 8000 ? 1.4 : .6); if (f.canNet && f.stamina < .45) g.net(); }
        else if (g.phase === 'landed') g.settle(i % 2 === 0);
      }
    }
    expect([...gaps]).toEqual([]); expect(heard).toBeGreaterThan(2000);
  }, 120000);
  it('can read every shop, map, journal and career card', () => {
    const s = freshSave(Date.UTC(2026, 6, 5)); s.coins = 1234; s.xp = 3000; for (const x of SPECIES) { s.caught[x.name] = 7; s.best[x.name] = { kg: 12.34, cm: 87, secs: 1, jumps: 0, spot: '', assist: false }; }
    s.journal = SPECIES.map((x, i) => ({ sp: x.name, cm: 31 + i, kg: 1.07 * i, location: LOCATIONS[i % 8]!.id, date: '', hour: 1, weather: '', tide: 0, tech: 'soft', rig: '', kept: i % 2 > 0, assist: false, temper: '' }));
    const gaps = new Set<string>(); for (const save of [freshSave(0), s]) for (const w of ['map', 'shop', 'journal', 'career'] as const) for (const m of renderWindow(w, new Game(save, 3)).matchAll(/data-say="([^"]*)"/g)) for (const x of missing(m[1]!.replace(/&amp;/g, '&'))) gaps.add(x);
    expect([...gaps]).toEqual([]);
  });
  it('can announce every challenge and achievement', () => { expect([...CHALLENGES, ...ACHIEVEMENTS].flatMap((g) => missing(`${g.name} complete: +${g.reward} coins.`))).toEqual([]); });
  it('finds a way round a dead end', () => { const k = new Set(['five species', 'five', 'species complete plus', 'ten', 'coins']); expect(plan('Five species complete: plus ten coins.', (x) => k.has(x))).toEqual(['five', 'species complete plus', 'ten', 'coins']); });
  it('keeps keys simple', () => { expect(keyOf("Barra... BOOM!")).toBe('barra boom'); expect(keyOf('thirty-four')).toBe('thirty-four'); });
});
