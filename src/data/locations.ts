export type Cover = 'log' | 'mangrove' | 'pylon' | 'rock' | 'coral' | 'weed' | 'bait';
export interface Structure { id: string; name: string; kind: Cover; dist: number; x: number; hidden?: boolean }
export type Vessel = 'shore' | 'kayak' | 'tinny' | 'boat' | 'offshore';
export interface Location {
  id: string; name: string; inspired: string; blurb: string; level: number; cost: number; vessel: Vessel;
  water: 'fresh' | 'tidal'; clarity: number; depthM: number;
  fish: Record<string, number>; structures: Structure[];
  sky: number; sea: [number, number]; land: number; scenery: 'trees' | 'mangroves' | 'palms' | 'cliffs' | 'island' | 'ocean';
}
const s = (id: string, name: string, kind: Cover, dist: number, x: number, hidden = false): Structure => ({ id, name, kind, dist, x, hidden });
export const LOCATIONS: readonly Location[] = [
  { id: 'pond', name: 'Sunnyvale Pond', inspired: 'A made-up town pond', blurb: 'Calm water to learn on.', level: 1, cost: 0, vessel: 'shore', water: 'fresh', clarity: .7, depthM: 3,
    fish: { Minnow: 30, Perch: 20, Catfish: 5, 'Sooty Grunter': 4, 'Pond Leviathan': .15 }, structures: [s('log', 'sunken log', 'log', 24, -8), s('lilies', 'lily bed', 'weed', 41, 10, true)], sky: 0x7ec8f7, sea: [0x2e9bc6, 0x0d5a80], land: 0x4e9a51, scenery: 'trees' },
  { id: 'river', name: 'Ross River', inspired: 'The river through Townsville', blurb: 'Barra country.', level: 2, cost: 500, vessel: 'shore', water: 'fresh', clarity: .5, depthM: 5,
    fish: { Minnow: 25, Perch: 10, Bream: 12, Catfish: 10, 'Sooty Grunter': 10, Barramundi: 9, 'Mangrove Jack': 3 }, structures: [s('snags', 'fallen snags', 'log', 34, 9), s('weir', 'rock bar', 'rock', 52, -11, true)], sky: 0x8fd0c2, sea: [0x3a9e7f, 0x14532d], land: 0x3f7d3a, scenery: 'palms' },
  { id: 'strand', name: 'Townsville Coast', inspired: 'The Townsville foreshore', blurb: 'Sand, jetty pylons and tides.', level: 3, cost: 2000, vessel: 'shore', water: 'tidal', clarity: .65, depthM: 6,
    fish: { Minnow: 25, Bream: 14, 'Sand Whiting': 18, Flathead: 9, 'Giant Queenfish': 4, Barramundi: 3, 'Spanish Mackerel': 1 }, structures: [s('pylons', 'jetty pylons', 'pylon', 30, -10), s('gutter', 'deep gutter', 'weed', 48, 8, true)], sky: 0x6ec1ff, sea: [0x1fb6c9, 0x075985], land: 0xd9c27a, scenery: 'palms' },
  { id: 'mangrove', name: 'Mangrove Channels', inspired: 'Hinchinbrook estuary country', blurb: 'Roots, run-off and red fish.', level: 4, cost: 3500, vessel: 'tinny', water: 'tidal', clarity: .35, depthM: 5,
    fish: { Minnow: 25, Bream: 10, Barramundi: 11, 'Mangrove Jack': 9, Flathead: 6, 'Golden Snapper': 2, Catfish: 4 }, structures: [s('roots', 'mangrove roots', 'mangrove', 22, 11), s('drain', 'creek drain', 'mangrove', 44, -9, true)], sky: 0xa8d0c0, sea: [0x5f8f6a, 0x2b4a35], land: 0x1f5c33, scenery: 'mangroves' },
  { id: 'headland', name: 'Rocky Headland', inspired: 'North Queensland rocky points', blurb: 'White water and big shoulders.', level: 5, cost: 5000, vessel: 'shore', water: 'tidal', clarity: .7, depthM: 10,
    fish: { Minnow: 20, Bream: 10, 'Giant Queenfish': 9, 'Giant Trevally': 3, 'Mangrove Jack': 5, 'Spanish Mackerel': 3, 'Golden Snapper': 3 }, structures: [s('boulders', 'boulder wash', 'rock', 28, 8), s('ledge', 'submerged ledge', 'rock', 55, -6, true)], sky: 0x8ab8e8, sea: [0x2580a8, 0x0a3d62], land: 0x7a6a55, scenery: 'cliffs' },
  { id: 'bay', name: 'Island Bay', inspired: 'Magnetic Island bays', blurb: 'Clear water over weed and rock.', level: 6, cost: 7000, vessel: 'kayak', water: 'tidal', clarity: .85, depthM: 9,
    fish: { Minnow: 22, 'Sand Whiting': 10, Flathead: 8, 'Coral Trout': 5, 'Giant Queenfish': 6, 'Golden Snapper': 4, 'Giant Trevally': 2 }, structures: [s('bommie', 'coral bommie', 'coral', 33, -9), s('seagrass', 'seagrass edge', 'weed', 18, 7, true)], sky: 0x74c7f5, sea: [0x23b5b0, 0x0b5f70], land: 0x567a45, scenery: 'island' },
  { id: 'reef', name: 'Coral Reef', inspired: 'The Great Barrier Reef', blurb: 'Trout and emperor on the drop.', level: 8, cost: 12000, vessel: 'boat', water: 'tidal', clarity: .95, depthM: 18,
    fish: { Minnow: 20, 'Coral Trout': 12, 'Red Emperor': 6, 'Giant Trevally': 4, 'Spanish Mackerel': 4, 'Golden Snapper': 3 }, structures: [s('wall', 'reef wall', 'coral', 36, 9), s('isolated', 'lone bommie', 'coral', 62, -10, true)], sky: 0x6ab8ff, sea: [0x1aa9d6, 0x083b73], land: 0x2a7fb0, scenery: 'ocean' },
  { id: 'offshore', name: 'Offshore Grounds', inspired: 'Blue water beyond the reef', blurb: 'Fast fish and very big ones.', level: 10, cost: 25000, vessel: 'offshore', water: 'tidal', clarity: 1, depthM: 60,
    fish: { Minnow: 25, 'Spanish Mackerel': 10, 'Giant Queenfish': 5, 'Giant Trevally': 4, 'Black Marlin': 1.6 }, structures: [s('bait', 'bait school', 'bait', 38, 0), s('current', 'current line', 'bait', 70, 12, true)], sky: 0x5ea8f0, sea: [0x1668b0, 0x041c46], land: 0x1668b0, scenery: 'ocean' },
];
export const location = (id: string): Location => LOCATIONS.find((l) => l.id === id) ?? LOCATIONS[0]!;
export const VESSELS: Record<Vessel, { name: string; cost: number; level: number; trolling: boolean; heavy: boolean }> = {
  shore: { name: 'On foot', cost: 0, level: 1, trolling: false, heavy: true },
  kayak: { name: 'Kayak', cost: 1500, level: 4, trolling: false, heavy: false },
  tinny: { name: 'Aluminium tinny', cost: 3000, level: 3, trolling: true, heavy: true },
  boat: { name: 'Fishing boat', cost: 9000, level: 7, trolling: true, heavy: true },
  offshore: { name: 'Offshore vessel', cost: 20000, level: 9, trolling: true, heavy: true },
};
