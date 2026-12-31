import type { Technique } from './fish';
export type Mode = 'wait' | 'retrieve' | 'jig' | 'troll';
export const TECH: Record<Technique, { name: string; mode: Mode; sink: number; weight: number; help: string }> = {
  live: { name: 'Live bait', mode: 'wait', sink: .12, weight: 15, help: 'Leave it swimming. Ignore nibbles. Strike when the line runs.' },
  dead: { name: 'Dead bait', mode: 'wait', sink: .25, weight: 20, help: 'Scent builds while it soaks, until pickers strip it.' },
  soft: { name: 'Soft plastic', mode: 'retrieve', sink: .22, weight: 12, help: 'Twitch, then pause and let it sink. Fish hit on the drop.' },
  hard: { name: 'Hard body', mode: 'retrieve', sink: -.12, weight: 18, help: 'Wind to dive, faster is deeper. Pause and it floats up.' },
  surface: { name: 'Surface lure', mode: 'retrieve', sink: -1, weight: 22, help: 'Twitch, pause, twitch. After the boof, wait half a second.' },
  vib: { name: 'Vibration', mode: 'retrieve', sink: .45, weight: 25, help: 'Wind fast, then change pace to trigger reaction bites.' },
  jig: { name: 'Jigging', mode: 'jig', sink: .6, weight: 60, help: 'Let it reach the bottom, then twitch in a steady rhythm.' },
  troll: { name: 'Trolling', mode: 'troll', sink: 0, weight: 40, help: 'Needs a boat. Set the speed to suit your target.' },
  bottom: { name: 'Bottom fishing', mode: 'wait', sink: .8, weight: 50, help: 'Sinker on the floor. Strike the thump. Watch for snags.' },
};
export const RODS = {
  light: { name: 'Light spin (3-20 g)', lo: 3, hi: 20, flex: .85, power: .75, cast: 1, level: 1 },
  medium: { name: 'Medium (10-50 g)', lo: 10, hi: 50, flex: .65, power: 1, cast: 1.08, level: 1 },
  heavy: { name: 'Heavy (30-150 g)', lo: 30, hi: 150, flex: .4, power: 1.4, cast: .95, level: 4 },
};
export const REELS = { fast: { name: 'High speed reel', speed: 1.3, crank: .8, level: 1 }, power: { name: 'Power reel', speed: .85, crank: 1.3, level: 2 } };
export const LINES = {
  l10: { name: '10 lb braid', kg: 4.5, cap: 150, cast: 1.08, vis: 0, level: 1 }, l20: { name: '20 lb braid', kg: 9, cap: 200, cast: 1, vis: .03, level: 1 },
  l40: { name: '40 lb braid', kg: 18, cap: 250, cast: .9, vis: .08, level: 3 }, l80: { name: '80 lb braid', kg: 36, cap: 300, cast: .75, vis: .18, level: 6 },
};
export const LEADERS = { f20: { name: '20 lb fluorocarbon', kg: 9, tough: 1, vis: 0, level: 1 }, m60: { name: '60 lb mono', kg: 27, tough: 2.8, vis: .1, level: 1 }, wire: { name: 'Wire trace', kg: 32, tough: 7, vis: .25, level: 5 } };
export const HOOKS = { fine: { name: 'Fine wire', kg: 7, set: 1.15, level: 1 }, std: { name: 'Standard', kg: 15, set: 1, level: 1 }, strong: { name: '4X strong', kg: 40, set: .85, level: 3 } };
export const SIZES = { small: { name: 'Small', mult: .55 }, std: { name: 'Standard', mult: 1 }, big: { name: 'Big', mult: 1.8 } };
export interface Rig { tech: Technique; size: keyof typeof SIZES; rod: keyof typeof RODS; reel: keyof typeof REELS; line: keyof typeof LINES; leader: keyof typeof LEADERS; hook: keyof typeof HOOKS; knot: number }
export const DEFAULT_RIG: Rig = { tech: 'soft', size: 'std', rod: 'medium', reel: 'fast', line: 'l20', leader: 'm60', hook: 'std', knot: .8 };
export const lureWeight = (r: Rig): number => TECH[r.tech].weight * SIZES[r.size].mult;
