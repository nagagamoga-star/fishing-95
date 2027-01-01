export type Role = 'bait' | 'forager' | 'predator';
export type Tech = 'soft' | 'hard' | 'surface';
export interface Kind {
  name: string; role: Role; school: boolean; territorial: boolean;
  colour: number; size: number; speed: number; depth: number;
  likes: Tech[]; pull: number; stamina: number; kg: number;
}

export const KINDS: Record<string, Kind> = {
  Minnow: { name: 'Minnow', role: 'bait', school: true, territorial: false, colour: 0x9fb8c8, size: .18, speed: 2.4, depth: .35, likes: ['soft'], pull: .2, stamina: 3, kg: .08 },
  Bream: { name: 'Bream', role: 'forager', school: true, territorial: false, colour: 0xc9c5ac, size: .38, speed: 1.8, depth: .7, likes: ['soft', 'hard'], pull: 1.1, stamina: 10, kg: .8 },
  Flathead: { name: 'Flathead', role: 'predator', school: false, territorial: false, colour: 0x9a7f4f, size: .55, speed: 1.5, depth: 1.1, likes: ['soft'], pull: 1.5, stamina: 12, kg: 1.4 },
  Barramundi: { name: 'Barramundi', role: 'predator', school: false, territorial: false, colour: 0xc9d3da, size: .95, speed: 2.6, depth: .85, likes: ['soft', 'hard', 'surface'], pull: 4.2, stamina: 22, kg: 6 },
  'Mangrove Jack': { name: 'Mangrove Jack', role: 'predator', school: false, territorial: true, colour: 0xb4513a, size: .62, speed: 2.2, depth: .9, likes: ['hard', 'soft'], pull: 3.1, stamina: 16, kg: 2.2 },
};

export type Mind = 'school' | 'roam' | 'feed' | 'hunt' | 'flee' | 'hide' | 'investigate' | 'rest';
export interface Fish {
  id: number; kind: Kind; x: number; y: number; z: number; vx: number; vz: number;
  yaw: number; mind: Mind; hunger: number; fear: number; interest: number;
  homeX: number; homeZ: number; fire: number; grit: number; cunning: number; flash: number;
  alive: boolean;
}
