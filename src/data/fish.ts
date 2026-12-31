export type Technique = 'live' | 'dead' | 'soft' | 'hard' | 'surface' | 'vib' | 'jig' | 'troll' | 'bottom';
export type Behaviour = 'run' | 'surge' | 'jump' | 'shake' | 'structure' | 'charge';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type Role = 'bait' | 'forager' | 'predator';
export interface Species {
  name: string; emoji: string; value: number; rarity: Rarity; role: Role;
  /** typical and maximum kg; fight pull (kg) and stamina (s) at typical size; run speed m/s */
  typ: number; max: number; pull: number; stam: number; speed: number;
  /** preferred depth 0 surface .. 1 bottom; preferred retrieve speed; water temperature comfort in C */
  depth: number; lure: number; temp: [number, number];
  school: boolean; territorial: boolean; teeth: boolean;
  beh: Partial<Record<Behaviour, number>>; tech: Technique[];
  colour: number; mark: 'none' | 'stripes' | 'spots' | 'bars' | 'bill'; body: number;
  about: string; fictional?: boolean;
}
function sp(name: string, o: Omit<Species, 'name' | 'school' | 'territorial' | 'teeth' | 'mark' | 'body' | 'emoji'> & Partial<Species>): Species {
  return { name, emoji: '🐟', school: false, territorial: false, teeth: false, mark: 'none', body: 0.34, ...o };
}
export const SPECIES: readonly Species[] = [
  sp('Minnow', { value: 3, rarity: 'common', role: 'bait', typ: .05, max: .15, pull: .06, stam: 3, speed: .9, depth: .2, lure: .3, temp: [18, 32], school: true, beh: { run: 2, shake: 1 }, tech: ['live', 'soft', 'bottom'], colour: 0x9fb8c8, body: .24, about: 'A catch-all name for small baitfish. Where they gather, predators follow.' }),
  sp('Perch', { value: 8, rarity: 'common', role: 'forager', typ: .6, max: 2, pull: .6, stam: 8, speed: 1, depth: .6, lure: .35, temp: [18, 30], beh: { run: 3, shake: 3, structure: 2 }, tech: ['live', 'soft', 'vib', 'dead'], colour: 0x8a9a4a, mark: 'bars', about: 'Game name for small freshwater perch-like fish.' }),
  sp('Sooty Grunter', { value: 20, rarity: 'uncommon', role: 'predator', typ: 1, max: 4, pull: 1.5, stam: 16, speed: 1.6, depth: .5, lure: .45, temp: [20, 31], beh: { run: 3, surge: 3, shake: 2, structure: 4 }, tech: ['hard', 'surface', 'soft', 'live'], colour: 0x3d3a32, about: 'A dark freshwater grunter of northern Australian streams, known for hard runs.' }),
  sp('Bream', { value: 15, rarity: 'common', role: 'forager', typ: .8, max: 2.5, pull: .9, stam: 12, speed: 1.3, depth: .75, lure: .25, temp: [16, 30], school: true, beh: { run: 3, shake: 3, structure: 4 }, tech: ['soft', 'dead', 'bottom', 'surface'], colour: 0xc9c5ac, body: .46, about: 'Deep-bodied silver fish that browses around structure.' }),
  sp('Catfish', { value: 25, rarity: 'uncommon', role: 'forager', typ: 3, max: 12, pull: 2.2, stam: 25, speed: .9, depth: .95, lure: .15, temp: [18, 32], beh: { run: 2, shake: 4, structure: 3 }, tech: ['dead', 'bottom', 'live'], colour: 0x5a5560, about: 'Bottom feeder with whiskers. Handle with care: many catfish have sharp spines.' }),
  sp('Barramundi', { value: 45, rarity: 'uncommon', role: 'predator', typ: 6, max: 32, pull: 4, stam: 34, speed: 2, depth: .45, lure: .35, temp: [22, 32], beh: { run: 3, surge: 3, jump: 3, shake: 3, structure: 3, charge: 1 }, tech: ['soft', 'hard', 'live', 'surface', 'vib'], colour: 0xc9d3da, about: 'Silver ambush predator of rivers and estuaries, famous for gill-flaring leaps.' }),
  sp('Mangrove Jack', { value: 80, rarity: 'rare', role: 'predator', typ: 2, max: 9, pull: 3, stam: 22, speed: 1.8, depth: .7, lure: .45, temp: [22, 32], territorial: true, beh: { run: 2, surge: 4, shake: 2, structure: 8 }, tech: ['hard', 'soft', 'surface', 'live'], colour: 0xb4513a, body: .4, about: 'Reddish ambusher that bolts back into roots and rock the moment it is hooked.' }),
  sp('Sand Whiting', { value: 14, rarity: 'common', role: 'forager', typ: .35, max: 1, pull: .45, stam: 9, speed: 1.4, depth: .95, lure: .2, temp: [18, 30], school: true, beh: { run: 4, shake: 3 }, tech: ['live', 'dead', 'bottom', 'surface'], colour: 0xd8cfa8, body: .22, about: 'Slender sandy-bottom fish of beaches and flats.' }),
  sp('Flathead', { value: 40, rarity: 'uncommon', role: 'predator', typ: 1.2, max: 6, pull: 1.4, stam: 14, speed: 1.2, depth: .98, lure: .25, temp: [16, 29], beh: { run: 2, shake: 5 }, tech: ['soft', 'vib', 'live', 'dead'], colour: 0x9a7f4f, mark: 'spots', body: .2, about: 'Flat ambush hunter that lies on sand. Mind the head spines.' }),
  sp('Giant Queenfish', { value: 90, rarity: 'rare', role: 'predator', typ: 3, max: 12, pull: 3.2, stam: 24, speed: 3.4, depth: .2, lure: .85, temp: [23, 32], school: true, beh: { run: 5, jump: 5, shake: 2 }, tech: ['surface', 'vib', 'troll', 'hard'], colour: 0xbfd0c4, mark: 'spots', body: .26, about: 'Fast, acrobatic surface hunter.' }),
  sp('Coral Trout', { value: 140, rarity: 'rare', role: 'predator', typ: 3, max: 12, pull: 3.4, stam: 24, speed: 1.7, depth: .85, lure: .4, temp: [22, 30], territorial: true, beh: { run: 2, surge: 4, shake: 2, structure: 6 }, tech: ['jig', 'live', 'soft', 'dead', 'troll'], colour: 0xd9583b, mark: 'spots', body: .38, about: 'Bright reef fish covered in small blue spots.' }),
  sp('Red Emperor', { value: 190, rarity: 'rare', role: 'predator', typ: 5, max: 20, pull: 5, stam: 34, speed: 1.5, depth: .92, lure: .25, temp: [21, 29], beh: { run: 3, surge: 2, shake: 3, structure: 4 }, tech: ['bottom', 'dead', 'jig'], colour: 0xd9433f, mark: 'bars', body: .48, about: 'Deep-bodied red reef snapper.' }),
  sp('Spanish Mackerel', { value: 240, rarity: 'epic', role: 'predator', typ: 9, max: 40, pull: 5, stam: 36, speed: 4, depth: .3, lure: .85, temp: [21, 30], teeth: true, beh: { run: 8, surge: 2, shake: 2, charge: 3 }, tech: ['troll', 'vib', 'hard', 'jig'], colour: 0x7f9fb8, mark: 'bars', body: .2, about: 'Long, fast pelagic with cutting teeth. A wire trace earns its place.' }),
  sp('Golden Snapper', { value: 450, rarity: 'epic', role: 'predator', typ: 4, max: 16, pull: 4, stam: 30, speed: 1.6, depth: .9, lure: .2, temp: [21, 31], beh: { run: 3, shake: 3, structure: 5 }, tech: ['live', 'dead', 'bottom', 'jig'], colour: 0xd9a03a, body: .42, about: 'Also called fingermark. Golden-bronze, often with a dark flank spot.' }),
  sp('Giant Trevally', { value: 700, rarity: 'legendary', role: 'predator', typ: 14, max: 55, pull: 9, stam: 55, speed: 3, depth: .35, lure: .8, temp: [23, 31], beh: { run: 5, surge: 5, shake: 2, structure: 4 }, tech: ['surface', 'jig', 'vib', 'troll', 'live'], colour: 0x6b7680, body: .46, about: 'Powerful reef and headland hunter with a blunt head.' }),
  sp('Black Marlin', { value: 1050, rarity: 'legendary', role: 'predator', typ: 60, max: 250, pull: 15, stam: 80, speed: 4.5, depth: .15, lure: .9, temp: [22, 30], beh: { run: 6, jump: 5, shake: 3, charge: 2 }, tech: ['troll', 'live'], colour: 0x27466b, mark: 'bill', body: .24, about: 'Offshore billfish with rigid side fins.' }),
  sp('Pond Leviathan', { emoji: '🐉', value: 1600, rarity: 'mythic', role: 'predator', typ: 40, max: 90, pull: 13, stam: 90, speed: 1.4, depth: .9, lure: .2, temp: [15, 32], teeth: true, beh: { run: 3, surge: 4, shake: 4, structure: 4 }, tech: ['dead', 'bottom', 'live', 'jig'], colour: 0x2f6b4f, mark: 'spots', body: .4, about: 'A pond legend. Entirely made up.', fictional: true }),
  /* Fictional legends: each needs particular conditions. */
  sp('Old Ironjaw', { value: 2500, rarity: 'mythic', role: 'predator', typ: 34, max: 40, pull: 11, stam: 85, speed: 2.2, depth: .5, lure: .3, temp: [20, 33], beh: { run: 2, surge: 4, jump: 4, shake: 4, structure: 5 }, tech: ['surface', 'soft', 'live'], colour: 0x8f7a4a, about: 'A fictional giant barra said to rise in the Ross River at dusk on a new moon.', fictional: true }),
  sp('The Mangrove Ghost', { value: 2600, rarity: 'mythic', role: 'predator', typ: 12, max: 14, pull: 9, stam: 60, speed: 2.4, depth: .7, lure: .45, temp: [20, 33], territorial: true, beh: { surge: 6, shake: 3, structure: 10 }, tech: ['hard', 'soft'], colour: 0xe8d8d0, body: .4, about: 'A fictional pale jack that only moves on a running tide at night.', fictional: true }),
  sp('Sunset King', { value: 3000, rarity: 'mythic', role: 'predator', typ: 48, max: 55, pull: 16, stam: 100, speed: 3.6, depth: .25, lure: .8, temp: [20, 33], beh: { run: 6, surge: 5, shake: 3, charge: 2 }, tech: ['surface', 'jig'], colour: 0xc9862f, body: .46, about: 'A fictional golden trevally-like brute that haunts the headland at sunset.', fictional: true }),
  sp('Storm Marlin', { value: 4000, rarity: 'mythic', role: 'predator', typ: 180, max: 200, pull: 24, stam: 140, speed: 5, depth: .15, lure: .9, temp: [18, 33], beh: { run: 6, jump: 7, shake: 3, charge: 2 }, tech: ['troll'], colour: 0x3a2a6b, mark: 'bill', body: .24, about: 'A fictional marlin seen only when the offshore weather turns.', fictional: true }),
];
const byName = new Map(SPECIES.map((s) => [s.name, s]));
export function species(name: string): Species {
  const s = byName.get(name);
  if (!s) throw new Error('Unknown species ' + name);
  return s;
}
export function lengthCm(name: string, kg: number): number {
  const k = ({ Minnow: 1e-5, Barramundi: 1.3e-5, 'Old Ironjaw': 1.3e-5, 'Black Marlin': .55e-5, 'Storm Marlin': .55e-5, 'Spanish Mackerel': .8e-5, 'Giant Queenfish': .9e-5, Flathead: 1e-5, 'Sand Whiting': .9e-5 } as Record<string, number>)[name] ?? 1.6e-5;
  return Math.round(Math.cbrt(kg / k));
}
