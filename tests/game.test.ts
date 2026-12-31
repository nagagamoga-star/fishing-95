import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { Fsm } from '../src/core/fsm';
import { LOCATIONS, location } from '../src/data/locations';
import { SPECIES, species } from '../src/data/fish';
import { DEFAULT_RIG, type Rig } from '../src/data/tackle';
import { mayKeep } from '../src/data/rules';
import { LEGENDS } from '../src/data/progression';
import { Ecosystem, makePersonality, rollSize } from '../src/sim/ecosystem';
import { makeEnv, moonPhase } from '../src/sim/environment';
import { hooked, newFight, stepFight } from '../src/sim/fight';
import { Game } from '../src/sim/game';
import { migrate } from '../src/persist/migrate';
import { freshSave } from '../src/persist/schema';

const NOW = Date.UTC(2026, 11, 31, 8);
const eco = (seed: number, id = 'river') => { const env = makeEnv(new Date(NOW), location(id)); return { env, e: new Ecosystem(location(id), makeRng(seed), env) }; };
const snap = (e: Ecosystem) => e.agents.map((a) => `${a.sp.name}:${a.x.toFixed(3)}:${a.d.toFixed(3)}:${a.mind}`).join('|');

function fightWith(name: string, cls: 'average' | 'large' | 'trophy', rig: Rig, skilled: boolean, rng = makeRng(5)) {
  const f = newFight({ fish: hooked(name, rollSize(species(name), rng, cls), makePersonality(rng)), rig, dist: 28, hookSet: .9, assist: false, structure: .6, skill: 0 }, rng);
  let beh = f.beh, seen = f.beh, since = 0;
  while (!f.result) {
    const dt = 1 / 30;
    if (f.beh !== seen) { seen = f.beh; since = 0; }
    if ((since += dt) > .35) beh = seen;
    if (!skilled) stepFight(f, { reel: true, rod: 'up', drag: f.limit * 1.2, net: true }, dt);
    else stepFight(f, { drag: f.limit * (f.inSnag ? .1 : beh === 'structure' ? .65 : beh === 'jump' ? .3 : .45), rod: f.inSnag || beh === 'jump' ? 'low' : beh === 'shake' ? 'up' : f.side > 0 ? 'left' : 'right', reel: !f.inSnag && beh !== 'jump' && !f.slipping, net: f.stamina < .28 }, dt);
  }
  return f;
}
const rate = (skilled: boolean, rig: Rig) => { const rng = makeRng(11); let w = 0; for (let i = 0; i < 120; i++) if (fightWith('Barramundi', 'trophy', rig, skilled, rng).result === 'landed') w++; return w / 120; };

describe('core', () => {
  it('state machine rejects illegal moves', () => { expect(() => new Fsm<'a' | 'b'>('a', { a: [], b: [] }).go('b')).toThrow(); });
  it('every location and legend refers to real data', () => {
    for (const l of LOCATIONS) for (const n of Object.keys(l.fish)) expect(species(n).name).toBe(n);
    for (const l of LEGENDS) expect(location(l.location).id).toBe(l.location);
    expect(new Set(SPECIES.map((s) => s.name)).size).toBe(SPECIES.length);
  });
  it('moon phase stays in range', () => { expect(moonPhase(new Date(NOW))).toBeGreaterThanOrEqual(0); expect(moonPhase(new Date(NOW))).toBeLessThan(1); });
});
describe('ecosystem', () => {
  it('is deterministic for a seed', () => {
    const a = eco(3), b = eco(3);
    for (let i = 0; i < 600; i++) { a.e.step(1 / 30, a.env, null); b.e.step(1 / 30, b.env, null); }
    expect(snap(a.e)).toBe(snap(b.e));
  });
  it('predators hunt without the player', () => {
    const { e, env } = eco(9); let boils = 0;
    for (let i = 0; i < 30 * 300; i++) boils += e.step(1 / 30, env, null).filter((x) => x.type === 'boil').length;
    expect(boils).toBeGreaterThan(0);
  });
  it('noise scares fish and repeated noise clears big predators', () => {
    const { e, env } = eco(4); const big = e.inject('Barramundi', 30, env); big.kg = 20;
    e.disturb(30, .8); expect(big.fear).toBeGreaterThan(.4);
    e.disturb(30, .8); e.disturb(30, .8); expect(big.alive).toBe(false);
  });
  it('a fish can find and take a worked lure', () => {
    const { e, env } = eco(6); const a = e.inject('Barramundi', 30, env); let struck = false;
    for (let i = 0; i < 30 * 60 && !struck; i++) struck = e.step(1 / 30, env, { x: 30, d: .45, tech: 'soft', action: 1, speed: .35, vis: .1, skill: 0 }).some((x) => x.type === 'strike');
    expect(struck).toBe(true); expect(a.id).toBeGreaterThan(0);
  });
});
describe('fight', () => {
  const rig: Rig = { ...DEFAULT_RIG, line: 'l40', reel: 'power' };
  it('rewards skill on a trophy barra', () => { expect(rate(true, rig)).toBeGreaterThan(.4); expect(rate(false, rig)).toBeLessThan(.1); });
  it('punishes light tackle', () => { expect(rate(true, { ...rig, line: 'l10', leader: 'f20', hook: 'fine', rod: 'light' })).toBeLessThan(.15); });
});
describe('rules', () => {
  const day = (m: number, d: number) => new Date(2026, m - 1, d, 12);
  it('barramundi closed season and size window', () => {
    expect(mayKeep('Barramundi', 70, day(12, 31)).keep).toBe(false);
    expect(mayKeep('Barramundi', 70, day(3, 1)).keep).toBe(true);
    expect(mayKeep('Barramundi', 125, day(3, 1)).keep).toBe(false);
    expect(mayKeep('Mangrove Jack', 30, day(3, 1)).keep).toBe(false);
  });
});
describe('saves', () => {
  it('migrates a v1.0 save', () => {
    const s = migrate({ coins: 50, caught: { Perch: 2 }, totalCaught: 2, levels: { rod: 1, lure: 2 } }, NOW)!;
    expect(s.version).toBe(3); expect(s.levels.luck).toBe(2); expect(s.coins).toBe(50);
  });
  it('keeps v1.3 unlocks, rig and trophies', () => {
    const s = migrate({ version: 2, coins: 9, totalCaught: 1, caught: {}, levels: { rod: 0 }, spot: 'strand', unlocked: { strand: true }, prep: { line: 'l40' }, best: { Perch: { cm: 30 } } }, NOW)!;
    expect(s.rig.line).toBe('l40'); expect(s.unlocked.strand).toBe(true); expect(s.best.Perch).toBeTruthy(); expect(new Game(s, 1).level).toBeGreaterThanOrEqual(3);
  });
  it('rejects junk', () => { expect(migrate(null, NOW)).toBeNull(); expect(migrate('x', NOW)).toBeNull(); });
});
describe('whole game without a screen', () => {
  it('cast, lure work, strike, fight and land', () => {
    const g = new Game(freshSave(NOW), 2); g.save.settings.assist = true;
    let landed = 0;
    for (let i = 0; i < 30 * 900 && !landed; i++) {
      if (g.phase === 'ready') g.castStart();
      else if (g.phase === 'charging' && g.power > .55) g.castRelease();
      else if (g.phase === 'present') { g.controls.wind = i % 60 < 14; if (i % 24 === 0) g.twitch(); }
      else if (g.phase === 'bite' && g.bite!.t > g.bite!.nib + g.bite!.delay + .05) g.strike();
      else if (g.phase === 'fight') { const f = g.fight!; g.controls.rod = f.beh === 'jump' || f.inSnag ? 'low' : f.side > 0 ? 'left' : 'right'; g.controls.wind = !f.slipping && !f.inSnag && f.beh !== 'jump'; g.controls.drag = f.limit * (f.inSnag ? .1 : .45); if (f.canNet && f.stamina < .45) g.net(); }
      else if (g.phase === 'landed') { g.settle(true); landed++; }
      g.step(1 / 30);
    }
    expect(landed).toBe(1); expect(g.save.totalCaught).toBe(1); expect(g.save.journal.length).toBe(1); expect(g.save.coins).toBeGreaterThan(0);
  });
});
