import { freshSave, type SaveData } from './schema';
import { xpForLevel } from '../data/progression';
import { LOCATIONS } from '../data/locations';
type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);

/** Accepts a v1 (1.0), v2 (1.1 to 1.3) or v3 save. Returns null when it is not a save at all. */
export function migrate(raw: unknown, now: number): SaveData | null {
  if (!isObj(raw) || !isObj(raw.levels)) return null;
  const f = freshSave(now);
  const out: SaveData = { ...f, ...(raw as Partial<SaveData>), version: 3 };
  out.coins = num(raw.coins); out.totalCaught = num(raw.totalCaught);
  out.caught = isObj(raw.caught) ? raw.caught : {};
  const l = raw.levels;
  out.levels = { rod: num(l.rod), bait: num(l.bait), auto: num(l.auto), luck: num(l.luck ?? l.lure) };
  out.unlocked = { pond: true, ...(isObj(raw.unlocked) ? raw.unlocked : {}) };
  const set: Obj = isObj(raw.settings) ? raw.settings : {};
  /* a player who had turned sound off should not be surprised by background noise after an update */
  out.settings = { ...f.settings, ambience: set.sound !== false, ...set, volume: typeof set.volume === 'number' && set.volume >= 0 && set.volume <= 1 ? set.volume : f.settings.volume };
  out.rig = { ...f.rig, ...(isObj(raw.rig) ? raw.rig : isObj(raw.prep) ? raw.prep : {}) };
  out.skills = { ...f.skills, ...(isObj(raw.skills) ? raw.skills : {}) };
  out.best = isObj(raw.best) ? raw.best : {};
  if (!LOCATIONS.some((x) => x.id === out.spot)) out.spot = 'pond';
  if (raw.version !== 3) {
    /* older players keep their progress: start at a level that matches what they had unlocked */
    const level = Math.max(1, ...LOCATIONS.filter((x) => out.unlocked[x.id]).map((x) => x.level));
    out.xp = Math.max(xpForLevel(level), out.totalCaught * 12);
    out.clock = now;
  }
  return out;
}
