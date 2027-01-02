/**
 * Browser-local Saltwake save.
 *
 * This is deliberately separate from classic Fishing 95
 * (`fishing95-save-v3`): resetting Saltwake can never touch the classic
 * game's progress. No personal data and no server are involved.
 */
import { makeClock, stepClock, type Weather } from './sim/clock';
import type { AdventureGame, JournalEntry } from './sim/game';
import { LOCATIONS } from './sim/locations';
import { clamp, wrapAngle } from './sim/math';
import { KINDS } from './sim/species';
import { LANDMARKS, WORLD, depthAt } from './sim/terrain';
import { parseQuality, type QualityName } from './render/quality';
import type { FeedbackSettings } from './feedback';

export const SALTWAKE_SAVE_KEY = 'saltwake-adventure-save-v1';
export const SALTWAKE_SAVE_VERSION = 1;

export interface BestCatch { kg: number; cm: number; place: string }

export interface SaltwakeSave {
  version: typeof SALTWAKE_SAVE_VERSION;
  savedAt: number;
  journal: JournalEntry[];
  notes: string[];
  quest: { talked: boolean; foundDrain: boolean; done: boolean };
  stranger: { seen: boolean; reward: boolean; talks: number };
  skill: { casting: number; lure: number; fighting: number };
  locationId: string;
  discoveredLocations: string[];
  discoveredSpecies: string[];
  bestCatches: Record<string, BestCatch>;
  kayak: { x: number; z: number; yaw: number };
  clock: { hour: number; weather: Weather; weatherT: number; turbidity: number };
  quality: QualityName | null;
  feedback: FeedbackSettings;
}

export type SaveLoadStatus = 'new' | 'loaded' | 'recovered' | 'unavailable' | 'unsupported';
export interface SaveLoadResult { save: SaltwakeSave | null; status: SaveLoadStatus }

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const LOCATION_IDS = new Set(LOCATIONS.map((l) => l.id));
const SPECIES = new Set(Object.values(KINDS).map((k) => k.name));
const WEATHERS = new Set<Weather>(['clear', 'cloud', 'rain']);
const MAX_JOURNAL = 200;
const MAX_NOTES = 50;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
function bool(value: unknown): boolean { return value === true; }
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function text(value: unknown, max = 240): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}
function stringList(value: unknown, allowed: Set<string>, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.has(v)))].slice(0, max);
}

function cleanJournal(value: unknown): JournalEntry[] {
  if (!Array.isArray(value)) return [];
  const out: JournalEntry[] = [];
  for (const raw of value) {
    const e = record(raw);
    const name = text(e.name, 60);
    const kg = finite(e.kg, NaN);
    const cm = finite(e.cm, NaN);
    if (!name || !Number.isFinite(kg) || !Number.isFinite(cm)) continue;
    // Photo is only ever a bundled basename. Reject paths/URLs from a
    // hand-edited or corrupt save rather than letting them become requests.
    const photo = text(e.photo, 80);
    out.push({
      name,
      kg: clamp(Math.round(kg * 100) / 100, .01, 100),
      cm: Math.round(clamp(cm, 1, 300)),
      place: text(e.place, 100) || 'Saltwake Estuary',
      sky: text(e.sky, 100),
      latin: text(e.latin, 120),
      habitat: text(e.habitat, 240),
      fact: text(e.fact, 300),
      photo: /^[a-z0-9][a-z0-9-]*\.jpg$/i.test(photo) ? photo : '',
      credit: text(e.credit, 160),
    });
    if (out.length >= MAX_JOURNAL) break;
  }
  return out;
}

function bestFromJournal(journal: JournalEntry[]): Record<string, BestCatch> {
  const best: Record<string, BestCatch> = {};
  for (const entry of journal) {
    if (!best[entry.name] || entry.kg > best[entry.name]!.kg) {
      best[entry.name] = { kg: entry.kg, cm: entry.cm, place: entry.place };
    }
  }
  return best;
}

function cleanBest(value: unknown, journal: JournalEntry[]): Record<string, BestCatch> {
  const best = bestFromJournal(journal);
  for (const [name, raw] of Object.entries(record(value))) {
    if (!SPECIES.has(name)) continue;
    const e = record(raw);
    const kg = finite(e.kg, NaN);
    const cm = finite(e.cm, NaN);
    if (!Number.isFinite(kg) || !Number.isFinite(cm)) continue;
    const candidate = {
      kg: clamp(Math.round(kg * 100) / 100, .01, 100),
      cm: Math.round(clamp(cm, 1, 300)),
      place: text(e.place, 100) || 'Saltwake Estuary',
    };
    if (!best[name] || candidate.kg > best[name]!.kg) best[name] = candidate;
  }
  return best;
}

function cleanKayak(value: unknown): SaltwakeSave['kayak'] {
  const k = record(value);
  const x = finite(k.x, LANDMARKS.kayak.x);
  const z = finite(k.z, LANDMARKS.kayak.z);
  const yaw = finite(k.yaw, Math.PI);
  const inWorld = x >= WORLD.minX && x <= WORLD.maxX && z >= WORLD.minZ && z <= WORLD.maxZ;
  // A kayak can be afloat or pulled up on the beach, but a save that puts it
  // high on dry land could strand it. Fall back to the home beach instead.
  if (!inWorld || depthAt(x, z, 0) < -1.6) {
    return { x: LANDMARKS.kayak.x, z: LANDMARKS.kayak.z, yaw: Math.PI };
  }
  return { x, z, yaw: wrapAngle(yaw) };
}

/**
 * Validate/migrate an unknown parsed value. Version 1 is current; an
 * unversioned/partial object is treated as a pre-release v0 shape and
 * salvaged field by field. A newer version returns null so the caller can
 * avoid overwriting it with this build's schema.
 */
export function migrateSaltwakeSave(value: unknown): SaltwakeSave | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = record(value);
  const version = raw.version;
  if (typeof version === 'number' && version > SALTWAKE_SAVE_VERSION) return null;
  if (version !== undefined && version !== 0 && version !== SALTWAKE_SAVE_VERSION) return null;

  const journal = cleanJournal(raw.journal);
  const questRaw = record(raw.quest);
  const strangerRaw = record(raw.stranger);
  const skillRaw = record(raw.skill);
  const clockRaw = record(raw.clock);
  const reward = bool(strangerRaw.reward);
  const seen = bool(strangerRaw.seen) || reward;
  const locationId = typeof raw.locationId === 'string' && LOCATION_IDS.has(raw.locationId)
    ? raw.locationId
    : typeof raw.location === 'string' && LOCATION_IDS.has(raw.location)
      ? raw.location
      : 'saltwake';
  const discoveredLocations = stringList(raw.discoveredLocations, LOCATION_IDS, LOCATIONS.length);
  if (!discoveredLocations.includes('saltwake')) discoveredLocations.unshift('saltwake');
  if (!discoveredLocations.includes(locationId)) discoveredLocations.push(locationId);
  const discoveredSpecies = stringList(raw.discoveredSpecies, SPECIES, SPECIES.size);
  for (const entry of journal) {
    if (SPECIES.has(entry.name) && !discoveredSpecies.includes(entry.name)) discoveredSpecies.push(entry.name);
  }
  const feedbackRaw = record(raw.feedback);
  const weather = typeof clockRaw.weather === 'string' && WEATHERS.has(clockRaw.weather as Weather)
    ? clockRaw.weather as Weather
    : 'clear';

  return {
    version: SALTWAKE_SAVE_VERSION,
    savedAt: Math.max(0, finite(raw.savedAt, 0)),
    journal,
    notes: Array.isArray(raw.notes)
      ? raw.notes.filter((n): n is string => typeof n === 'string').map((n) => n.slice(0, 500)).slice(0, MAX_NOTES)
      : [],
    quest: {
      talked: bool(questRaw.talked) || bool(raw.talked),
      foundDrain: bool(questRaw.foundDrain) || bool(raw.foundDrain),
      done: bool(questRaw.done) || bool(raw.questDone),
    },
    stranger: {
      seen,
      reward,
      talks: Math.round(clamp(finite(strangerRaw.talks, seen ? 1 : 0), seen ? 1 : 0, 10000)),
    },
    skill: {
      casting: clamp(finite(skillRaw.casting, 1), .1, 10),
      lure: clamp(finite(skillRaw.lure, reward ? 1.5 : 1), .1, 10),
      fighting: clamp(finite(skillRaw.fighting, 1), .1, 10),
    },
    locationId,
    discoveredLocations,
    discoveredSpecies,
    bestCatches: cleanBest(raw.bestCatches, journal),
    kayak: cleanKayak(raw.kayak),
    clock: {
      hour: ((finite(clockRaw.hour, 16.4) % 24) + 24) % 24,
      weather,
      // Keep below the next weather-front threshold so restoring cannot
      // instantly flip weather in the first frame.
      weatherT: clamp(finite(clockRaw.weatherT, 0), 0, .25),
      turbidity: clamp(finite(clockRaw.turbidity, .28), .1, .8),
    },
    quality: parseQuality(typeof raw.quality === 'string' ? raw.quality : null),
    feedback: { haptics: feedbackRaw.haptics !== false, voice: feedbackRaw.voice !== false, ambience: feedbackRaw.ambience !== false },
  };
}

export function snapshotSaltwakeSave(
  game: AdventureGame,
  quality: QualityName | null,
  savedAt = Date.now(),
  feedback: FeedbackSettings = { haptics: true, voice: true, ambience: true },
): SaltwakeSave {
  const journal = game.journal.slice(0, MAX_JOURNAL).map((e) => ({ ...e }));
  const discoveredLocations = [...new Set(['saltwake', ...game.discoveredLocations, game.location.id])]
    .filter((id) => LOCATION_IDS.has(id));
  const discoveredSpecies = [...new Set([
    ...game.discoveredSpecies,
    ...journal.map((e) => e.name).filter((name) => SPECIES.has(name)),
  ])];
  return {
    version: SALTWAKE_SAVE_VERSION,
    savedAt,
    journal,
    notes: game.notes.slice(0, MAX_NOTES),
    quest: { talked: game.talked, foundDrain: game.foundDrain, done: game.quest.done },
    stranger: { seen: game.strangerSeen, reward: game.strangerReward, talks: game.strangerTalks },
    skill: { ...game.skill },
    locationId: game.location.id,
    discoveredLocations,
    discoveredSpecies,
    bestCatches: bestFromJournal(journal),
    // Only the kayak's resting place is saved. Mode/transition are transient:
    // reloading always starts on foot, so a mid-entry save cannot soft-lock.
    kayak: { x: game.kayakX, z: game.kayakZ, yaw: game.kayakYaw },
    clock: {
      hour: game.clock.hour,
      weather: game.clock.weather,
      weatherT: Math.min(game.clock.weatherT, .25),
      turbidity: game.clock.turbidity,
    },
    quality,
    feedback: { ...feedback },
  };
}

/** Apply a validated save to a fresh game. Transient cast/fight/camera state is never restored. */
export function applySaltwakeSave(game: AdventureGame, save: SaltwakeSave): void {
  game.journal = save.journal.map((e) => ({ ...e }));
  game.notes = [...save.notes];
  game.talked = save.quest.talked;
  game.foundDrain = save.quest.foundDrain;
  game.quest.done = save.quest.done;
  game.quest.text = save.quest.done
    ? 'Mara has her jack. The estuary knows you a little better.'
    : save.quest.talked
      ? save.quest.foundDrain
        ? 'Land a mangrove jack near the drain.'
        : 'Look under the east roots. There is a drain the jacks use.'
      : 'Talk to Mara on the jetty.';
  game.strangerSeen = save.stranger.seen;
  game.strangerReward = save.stranger.reward;
  game.strangerTalks = save.stranger.talks;
  game.skill = { ...save.skill };
  game.discoveredLocations = [...save.discoveredLocations];
  game.discoveredSpecies = [...save.discoveredSpecies];

  // Travel first for the correct stand point/fish, then restore the kayak
  // where it was left at Saltwake and the saved time/weather.
  game.travelTo(save.locationId);
  game.kayakX = save.kayak.x;
  game.kayakZ = save.kayak.z;
  game.kayakYaw = save.kayak.yaw;
  game.mode = 'foot';
  game.kayakTransition = null;
  game.phase = 'roam';
  game.lure = null;
  game.fight = null;
  game.hooked = null;
  game.lastCatch = null;
  game.under = false;

  const clock = makeClock(save.clock.hour);
  clock.weather = save.clock.weather;
  clock.weatherT = save.clock.weatherT;
  clock.turbidity = save.clock.turbidity;
  stepClock(clock, 0);
  clock.turbidity = save.clock.turbidity;
  game.clock = clock;
  game.say(save.journal.length || save.stranger.seen || save.quest.talked
    ? `Welcome back to ${game.location.name}. Your journal is saved on this device.`
    : game.message);
}

export class SaltwakeSaveStore {
  constructor(private readonly storage: SaveStorage | null) {}

  static browser(): SaltwakeSaveStore {
    try {
      return new SaltwakeSaveStore(window.localStorage);
    } catch {
      return new SaltwakeSaveStore(null);
    }
  }

  load(): SaveLoadResult {
    if (!this.storage) return { save: null, status: 'unavailable' };
    let textValue: string | null;
    try {
      textValue = this.storage.getItem(SALTWAKE_SAVE_KEY);
    } catch {
      return { save: null, status: 'unavailable' };
    }
    if (!textValue) return { save: null, status: 'new' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(textValue);
    } catch {
      return { save: null, status: 'recovered' };
    }
    const version = record(parsed).version;
    if (typeof version === 'number' && version > SALTWAKE_SAVE_VERSION) {
      return { save: null, status: 'unsupported' };
    }
    const save = migrateSaltwakeSave(parsed);
    return save ? { save, status: 'loaded' } : { save: null, status: 'recovered' };
  }

  write(save: SaltwakeSave): boolean {
    if (!this.storage) return false;
    try {
      this.storage.setItem(SALTWAKE_SAVE_KEY, JSON.stringify(save));
      return true;
    } catch {
      return false;
    }
  }

  /** Remove only Saltwake's key. Classic Fishing 95 keys are never touched. */
  reset(): boolean {
    if (!this.storage) return false;
    try {
      this.storage.removeItem(SALTWAKE_SAVE_KEY);
      return true;
    } catch {
      return false;
    }
  }
}
