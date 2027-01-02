export type Role = 'bait' | 'forager' | 'predator';
export type Tech = 'soft' | 'hard' | 'surface';
export interface Kind {
  name: string; role: Role; school: boolean; territorial: boolean;
  colour: number; size: number; speed: number; depth: number;
  likes: Tech[]; pull: number; stamina: number; kg: number;
  /** Real species identity for the catch card. Photo is the credited
   *  Wikimedia image already used by classic Fishing 95 (assets/fish/CREDITS.md),
   *  copied under adventure assets and lazy-loaded only when a fish is landed. */
  latin: string; habitat: string; fact: string; photo: string; credit: string;
}

export const KINDS: Record<string, Kind> = {
  Minnow: { name: 'Minnow', role: 'bait', school: true, territorial: false, colour: 0x9fb8c8, size: .18, speed: 2.4, depth: .35, likes: ['soft'], pull: .2, stamina: 3, kg: .08, latin: 'Pimephales promelas (fathead minnow)', habitat: 'Shallow edges and jetty shade, in schools', fact: 'Minnow dads stay home and guard the eggs until they hatch.', photo: 'minnow.jpg', credit: 'US Fish and Wildlife Service, public domain' },
  Bream: { name: 'Bream', role: 'forager', school: true, territorial: false, colour: 0xc9c5ac, size: .38, speed: 1.8, depth: .7, likes: ['soft', 'hard'], pull: 1.1, stamina: 10, kg: .8, latin: 'Acanthopagrus australis (yellowfin bream)', habitat: 'Around jetty piles, roots and structure', fact: 'Bream munch on crabs, shellfish and worms around the piles.', photo: 'bream.jpg', credit: 'JaredMcKenzie, CC0' },
  Flathead: { name: 'Flathead', role: 'predator', school: false, territorial: false, colour: 0x9a7f4f, size: .55, speed: 1.5, depth: 1.1, likes: ['soft'], pull: 1.5, stamina: 12, kg: 1.4, latin: 'Platycephalus fuscus (dusky flathead)', habitat: 'Lying on sand beside structure and drop-offs', fact: 'A flathead lies still under the sand, then ambushes fish that swim past.', photo: 'flathead.jpg', credit: 'Richard Ling, CC BY-SA 2.0' },
  Barramundi: { name: 'Barramundi', role: 'predator', school: false, territorial: false, colour: 0xc9d3da, size: .95, speed: 2.6, depth: .85, likes: ['soft', 'hard', 'surface'], pull: 4.2, stamina: 22, kg: 6, latin: 'Lates calcarifer', habitat: 'Channel edges, snags and the jetty end at dusk', fact: 'Most barramundi start life as boys, and turn into girls when they get big.', photo: 'barramundi.jpg', credit: 'Mitch Ames, CC BY-SA 4.0' },
  'Mangrove Jack': { name: 'Mangrove Jack', role: 'predator', school: false, territorial: true, colour: 0xb4513a, size: .62, speed: 2.2, depth: .9, likes: ['hard', 'soft'], pull: 3.1, stamina: 16, kg: 2.2, latin: 'Lutjanus argentimaculatus', habitat: 'Drains, roots and hard structure', fact: 'Young mangrove jacks grow up in rivers and creeks, then move out to the reefs.', photo: 'mangrove-jack.jpg', credit: 'Taro Taylor, CC BY 2.0' },
  Trevally: { name: 'Trevally', role: 'predator', school: false, territorial: false, colour: 0x8fa8b8, size: .7, speed: 3, depth: .6, likes: ['hard', 'surface', 'soft'], pull: 3.4, stamina: 15, kg: 3.5, latin: 'Caranx ignobilis (giant trevally)', habitat: 'Jetty, breakwater and rock edges where bait schools gather', fact: 'Trevally hunt in packs and smash bait schools at the surface.', photo: 'trevally.jpg', credit: 'Dr. Dwayne Meadows, NOAA/NMFS/OPR, public domain' },
  Queenfish: { name: 'Queenfish', role: 'predator', school: false, territorial: false, colour: 0xb8c8c0, size: .8, speed: 3.2, depth: .5, likes: ['surface', 'hard'], pull: 2.8, stamina: 13, kg: 2.8, latin: 'Scomberoides commersonnianus (giant queenfish)', habitat: 'Open bay edges, jetty ends and creek mouths', fact: 'Queenfish leap and shake their heads when hooked.', photo: 'queenfish.jpg', credit: 'Abdullajid U. Basali, CC BY 3.0' },
  Whiting: { name: 'Whiting', role: 'forager', school: true, territorial: false, colour: 0xd8c8a0, size: .32, speed: 1.6, depth: .45, likes: ['soft'], pull: .7, stamina: 7, kg: .35, latin: 'Sillago ciliata (sand whiting)', habitat: 'Sandy beach flats and shallow gutters', fact: 'Whiting feed over sand flats as the tide rises.', photo: 'whiting.jpg', credit: 'Daryl McPhee, CC BY 3.0' },

};

export type Mind = 'school' | 'roam' | 'feed' | 'hunt' | 'flee' | 'hide' | 'investigate' | 'rest';
export interface Fish {
  id: number; kind: Kind; x: number; y: number; z: number; vx: number; vz: number;
  yaw: number; mind: Mind; hunger: number; fear: number; interest: number;
  homeX: number; homeZ: number; fire: number; grit: number; cunning: number; flash: number;
  alive: boolean;
  /** Phase 7 presentation state: smoothed turn rate (rad/s, for banking)
   *  and integrated swim phase. Neither feeds bite odds. */
  turnRate: number; swimPhase: number;
}

/** Estimated length (cm) from weight, scaling the kind's typical size. */
export function lengthCm(kind: Kind, kg: number): number {
  return Math.round(kind.size * 100 * Math.cbrt(Math.max(.05, kg / kind.kg)));
}
