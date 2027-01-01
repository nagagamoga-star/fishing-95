/** Every phrase the game can say (bar the long rules guide), so each can be recorded once. Numbers are recorded as words and joined. */
import { readFileSync } from 'node:fs';
import { inWords, moodFor, phrases, spoken, type Mood } from '../../src/audio/helper';
import { keyOf } from '../../src/audio/clips';
import { LINES, PUNS } from '../../src/audio/lines';
import { FISH_FACTS, PLACE_FACTS, WELCOMES } from '../../src/data/facts';
import { SPECIES } from '../../src/data/fish';
import { LOCATIONS, VESSELS } from '../../src/data/locations';
import { HOOKS, LEADERS, LINES as BRAIDS, REELS, RODS, SIZES, TECH } from '../../src/data/tackle';
import { ACHIEVEMENTS, CHALLENGES, EVENTS, LEGENDS } from '../../src/data/progression';
import { RULES } from '../../src/data/rules';
import { Game, UPGRADES } from '../../src/sim/game';
import { freshSave } from '../../src/persist/schema';
import { renderWindow } from '../../src/ui/windows';

export interface Item { key: string; text: string; mood: Mood }
const NUM = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|point', RUN = new RegExp(`\\b(?:${NUM})(?:(?:-|\\s+(?:and\\s+)?)(?:${NUM}))*\\b`, 'gi');
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
/** Sentences written straight into the code. */
const literals = (file: string) => [...readFileSync(file, 'utf8').replace(/\$\{[^}]*\}/g, '§').matchAll(/'((?:[^'\\\n]|\\.){4,200}[.!?])'|"([^"\\\n]{4,200}[.!?])"/g)].map((m) => (m[1] ?? m[2]!).replace(/\\'/g, "'")).filter((t) => !t.includes('§') && /^[A-Z]/.test(t) && !/[<>{}=]/.test(t));

export function manifest(): Item[] {
  const out = new Map<string, Item>();
  const add = (text: string, mood: Mood) => { const key = keyOf(text); if (key && !out.has(key)) out.set(key, { key, text, mood }); };
  /** fixed: recorded exactly as said, numbers and all */
  const fixed = (raw: string, mood: Mood = 'calm') => { for (const p of phrases(spoken(raw), mood)) add(p.text, mood); };
  /** open: the numbers change, so record what is around them */
  const open = (raw: string) => { for (const p of phrases(spoken(raw), 'calm')) { if (out.has(keyOf(p.text))) continue; if (!p.text.match(RUN)) { add(p.text, 'calm'); continue; } for (const piece of p.text.split(RUN)) if (/[a-z]/i.test(piece)) add(piece.trim(), 'calm'); } };

  const MOOD: Record<keyof typeof LINES, Mood> = { catch: 'show', big: 'big', legend: 'huge', awe: 'awe', best: 'show', fresh: 'show', miss: 'show', nibble: 'show', bite: 'alert', biteRare: 'alert', hooked: 'show', hookedBig: 'big', fight: 'show', near: 'show', wait: 'show', fact: 'show' };
  for (const k of Object.keys(LINES) as (keyof typeof LINES)[]) for (const t of LINES[k]) fixed(t, MOOD[k]);
  for (const s of SPECIES) { for (const t of PUNS[s.name] ?? []) fixed(t, moodFor(s.rarity) === 'show' ? 'show' : 'big'); for (const t of FISH_FACTS[s.name]!) fixed(t, 'show'); }
  for (const l of LOCATIONS) { for (const t of PLACE_FACTS[l.id]!) fixed(t, 'show'); fixed(WELCOMES[l.id]!, 'show'); fixed(`Now fishing: ${l.name}.`, 'show'); fixed(`${l.name} unlocked.`); for (const s of l.structures) { fixed(`Cast into the ${s.name} and snagged it. Aim just beside it.`); fixed(`Hidden spot found: ${s.name}.`); open(`40 m, close to the ${s.name}.`); } }
  for (const f of ['src/sim/game.ts', 'src/sim/fight.ts', 'src/ui/app.ts']) for (const t of literals(f)) fixed(t, t.startsWith('Welcome') ? 'show' : 'calm');
  for (const s of SPECIES) {
    const an = /^The /.test(s.name) ? '' : /^[AEIOU]/.test(s.name) ? 'an ' : 'a '; fixed(`You caught ${an}${s.name}!`, 'show'); fixed(`${s.name}. ${s.about}`);
    open(`${s.name}, 40 cm, 2.5 kg.`); fixed(`${s.name} is in a closed season: release it.`); fixed(`Too much noise. A big ${s.name} has cleared out.`); fixed(`A big ${s.name} spooked and left.`);
  }
  for (const w of ['line', 'knot', 'leader knot']) fixed(`Snapped at the ${w}. Drag was too tight for your tackle.`);
  for (const side of ['▶', '◀']) fixed(`Heading for cover! Pull ${side}`); fixed('Jumping! Drop the rod ▼'); fixed('THAT IS A BIG FISH. Hooked up! Nibble. BOOF! Wait for it. Strike! Wound in. Cast again.');
  for (const t of Object.values(TECH)) { fixed(`${t.name}. ${t.help}`); fixed(`Technique: ${t.name}.`); }
  for (const [label, table] of [['Lure size', SIZES], ['Rod', RODS], ['Reel', REELS], ['Line', BRAIDS], ['Leader', LEADERS], ['Hook', HOOKS]] as const) for (const v of Object.values(table)) fixed(`${label}: ${v.name}.`);
  for (const t of ['Sound', 'Background sounds', 'Assisted fishing', 'Water animation']) for (const s of ['on', 'off']) fixed(`${t} ${s}.`);
  for (const u of Object.values(UPGRADES)) fixed(`Bought ${u.name}. ${u.name}. ${u.desc}`); for (const v of Object.values(VESSELS)) { fixed(`${v.name} is yours.`); fixed(`${v.name}. Needs a ${v.name}`); }
  for (const g of [...CHALLENGES, ...ACHIEVEMENTS]) { fixed(`${g.name}. ${g.text}`); open(`${g.name} complete: +30 coins.`); open(`40 out of ${g.need} so far. ${g.reward} coins.`); } fixed('Done!');
  for (const l of LEGENDS) fixed(`${l.name}. ${l.hint}`); for (const e of EVENTS) fixed(`${e.name}: ${e.text}`);
  for (const r of Object.values(RULES)) { if (r.min) fixed(`Under the ${r.min} cm minimum: release it.`); if (r.max) fixed(`Over the ${r.max} cm maximum: release it.`); fixed(`Legal size. Limit: ${r.bag}.`); } fixed('No rule modelled for this fish. Check before keeping one for real. Legends always go back.');
  for (const m of ['gold', 'silver', 'bronze']) open(`Tournament over: 240 cm, ${m} medal, +600 coins.`);
  for (const t of ['40 m, open water.', '40 cm long. Keep it for 40 coins, or let it go for 30 coins.', 'or let it go for 30 coins.', '1 cm long. Keep it for 1 coin, or let it go for 1 coin.', 'You get 40 coins.', 'You get 1 coin. Kept. +1 coin. Released. +1 coin and a bonus to experience. 1 kg.',  'Kept. +40 coins.', 'Released. +40 coins and a bonus to experience.', 'Level 4! New gear and places may be open.', 'Knot tied at 40%.', 'Tournament over: 40 cm. No medal this time.', 'Tackle shop. You have 40 coins. Tap something to hear about it.', 'Journal. You have found 40 kinds of fish. You have found 1 kind of fish. Catch a fish to start your collection.', 'Career. You are level 4.', 'Fishing guide. Settings. Map. Tap a place to hear about it.', 'percent', 'It costs 40 coins. You have enough. You need 40 more.', 'Tap again to erase all progress.', 'Hold the big button to cast!']) open(t);
  /* every card in every window, for a new player, a middling one and one who has done the lot */
  for (const [coins, xp, all] of [[40, 0, false], [900, 700, false], [99999, 99999, true]] as const) {
    const s = freshSave(Date.UTC(2026, 11, 5)); s.coins = coins; s.xp = xp; if (all) { for (const l of LOCATIONS) s.unlocked[l.id] = true; s.vessels = ['shore', 'kayak']; s.levels = { rod: 2, bait: 2, auto: 2, luck: 2 }; }
    if (coins > 100) for (const x of SPECIES) { s.caught[x.name] = 4; s.best[x.name] = { kg: 2.5, cm: 40, secs: 1, jumps: 0, spot: 'x', assist: false }; }
    s.journal = all ? LOCATIONS.flatMap((l) => [true, false].map((kept) => ({ sp: 'Bream', cm: 40, kg: 2.5, location: l.id, date: '', hour: 1, weather: '', tide: 0, tech: 'soft', rig: '', kept, assist: false, temper: '' }))) : [];
    const g = new Game(s, 1); for (const w of ['map', 'shop', 'journal', 'career'] as const) for (const m of renderWindow(w, g).matchAll(/data-say="([^"]*)"/g)) open(plain(m[1]!));
  }
  for (let i = 0; i < 100; i++) add(inWords(i), 'calm'); for (let i = 1; i < 10; i++) { add(`${inWords(i)} hundred`, 'calm'); add(`${inWords(i)} hundred and`, 'calm'); } add('thousand', 'calm'); add('thousand and', 'calm'); add('point', 'calm');
  return [...out.values()];
}
