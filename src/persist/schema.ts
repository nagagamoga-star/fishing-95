import { DEFAULT_RIG, type Rig } from '../data/tackle';
import type { Vessel } from '../data/locations';
export interface Trophy { kg: number; cm: number; secs: number; jumps: number; spot: string; assist: boolean }
export interface CatchRecord { sp: string; cm: number; kg: number; location: string; date: string; hour: number; weather: string; tide: number; tech: string; rig: string; kept: boolean; assist: boolean; temper: string }
export interface SaveData {
  version: 3; coins: number; xp: number; totalCaught: number; released: number;
  caught: Record<string, number>; levels: { rod: number; bait: number; auto: number; luck: number };
  spot: string; unlocked: Record<string, boolean>; vessels: Vessel[];
  rig: Rig; best: Record<string, Trophy>; journal: CatchRecord[];
  secrets: string[]; techUsed: string[]; legends: string[]; medals: string[]; claimed: string[];
  skills: { casting: number; lure: number; fighting: number };
  settings: { sound: boolean; /** background water, breeze and birds */ ambience: boolean; /** effects volume, 0 to 1 */ volume: number; voice: boolean; assist: boolean; motion: boolean; /** helper voice speed; missing in older saves means normal */ slow?: boolean; /** the recorded announcer, rather than one of the device's voices */ announcer: boolean; /** chosen helper voice; missing means the best one found */ voiceName?: string };
  lastSeen: number; clock: number;
}
export function freshSave(now: number): SaveData {
  return { version: 3, coins: 0, xp: 0, totalCaught: 0, released: 0, caught: {}, levels: { rod: 0, bait: 0, auto: 0, luck: 0 }, spot: 'pond', unlocked: { pond: true },
    vessels: ['shore'], rig: { ...DEFAULT_RIG }, best: {}, journal: [], secrets: [], techUsed: [], legends: [], medals: [], claimed: [],
    skills: { casting: 0, lure: 0, fighting: 0 }, settings: { sound: true, ambience: true, volume: .8, announcer: true, voice: true, assist: false, motion: true }, lastSeen: now, clock: now };
}
