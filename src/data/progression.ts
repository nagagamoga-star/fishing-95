import type { SaveData } from '../persist/schema';
export const xpForLevel = (level: number): number => 60 * (level - 1) * level;
export function levelFor(xp: number): number { let l = 1; while (xp >= xpForLevel(l + 1)) l++; return l; }
export interface Goal { id: string; name: string; text: string; reward: number; need: number; progress: (s: SaveData) => number }
const caught = (s: SaveData, n: string) => s.caught[n] ?? 0;
const kinds = (s: SaveData) => Object.keys(s.caught).length;
const g = (id: string, name: string, text: string, need: number, reward: number, progress: Goal['progress']): Goal => ({ id, name, text, need, reward, progress });
export const CHALLENGES: readonly Goal[] = [
  g('first', 'Off the mark', 'Land your first fish.', 1, 30, (s) => s.totalCaught),
  g('five', 'Five species', 'Discover five species.', 5, 150, kinds),
  g('barra', 'Silver fever', 'Land three barramundi.', 3, 300, (s) => caught(s, 'Barramundi')),
  g('metre', 'The metre mark', 'Land a barramundi of 100 cm or more.', 100, 800, (s) => s.best['Barramundi']?.cm ?? 0),
  g('release', 'Let them swim', 'Release ten fish.', 10, 250, (s) => s.released),
  g('spots', 'Local knowledge', 'Find three hidden spots.', 3, 400, (s) => s.secrets.length),
  g('lures', 'Full tackle box', 'Land fish with five different techniques.', 5, 350, (s) => s.techUsed.length),
  g('places', 'Road trip', 'Land fish at four locations.', 4, 500, (s) => new Set(s.journal.map((j) => j.location)).size),
  g('night', 'Night shift', 'Land five fish after dark.', 5, 250, (s) => s.journal.filter((j) => j.hour < 5.5 || j.hour >= 18.5).length),
];
export const ACHIEVEMENTS: readonly Goal[] = [
  g('a100', 'Century', 'Land 100 fish.', 100, 1000, (s) => s.totalCaught),
  g('a12', 'Naturalist', 'Discover twelve species.', 12, 1000, kinds),
  g('legend', 'Believe it', 'Release a legendary fish.', 1, 2000, (s) => s.legends.length),
  g('tourney', 'Podium', 'Win a medal in a tournament.', 1, 500, (s) => s.medals.length),
  g('master', 'Species master', 'Land 25 of one species.', 25, 800, (s) => Math.max(0, ...Object.values(s.caught))),
];
export const mastery = (count: number): number => (count >= 25 ? 3 : count >= 10 ? 2 : count >= 3 ? 1 : 0);

export interface Legend { name: string; location: string; hint: string; when: (e: { hour: number; moon: number; flow: number; weather: string }, tech: string) => boolean }
export const LEGENDS: readonly Legend[] = [
  { name: 'Old Ironjaw', location: 'river', hint: 'Ross River, around dusk, near a new moon.', when: (e) => e.hour >= 17 && e.hour < 20 && (e.moon < .15 || e.moon > .85) },
  { name: 'The Mangrove Ghost', location: 'mangrove', hint: 'Mangrove Channels, at night, on a running tide.', when: (e) => (e.hour >= 19 || e.hour < 5) && Math.abs(e.flow) > .4 },
  { name: 'Sunset King', location: 'headland', hint: 'Rocky Headland at sunset, on a surface lure or jig.', when: (e, t) => e.hour >= 17 && e.hour < 19.5 && (t === 'surface' || t === 'jig') },
  { name: 'Storm Marlin', location: 'offshore', hint: 'Offshore, trolling, under rain or storm.', when: (e, t) => (e.weather === 'rain' || e.weather === 'storm') && t === 'troll' },
];
export const EVENTS = [
  { id: 'frenzy', name: 'Feeding frenzy', text: 'Baitfish are boiling. Predators are on the hunt.', secs: 45 },
  { id: 'bonus', name: 'Weekend comp', text: 'Catch values are up by half.', secs: 90 },
] as const;
export const TOURNAMENT = { secs: 180, medals: [['gold', 250, 600], ['silver', 150, 300], ['bronze', 70, 100]] as [string, number, number][] };
