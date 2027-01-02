import { describe, expect, it } from 'vitest';
import {
  SALTWAKE_SAVE_KEY,
  SaltwakeSaveStore,
  applySaltwakeSave,
  migrateSaltwakeSave,
  snapshotSaltwakeSave,
  type SaveStorage,
} from '../src/adventure/save';
import { AdventureGame } from '../src/adventure/sim/game';
import { LANDMARKS } from '../src/adventure/sim/terrain';
import { STRANGER } from '../src/adventure/sim/stranger';

class MemoryStorage implements SaveStorage {
  data = new Map<string, string>();
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void { this.data.set(key, value); }
  removeItem(key: string): void { this.data.delete(key); }
}

function progressedGame(): AdventureGame {
  const g = new AdventureGame(5);
  g.clock.hour = 18.5;
  g.clock.weather = 'rain';
  g.clock.weatherT = .1;
  g.clock.turbidity = .5;
  g.x = LANDMARKS.mara.x; g.z = LANDMARKS.mara.z; g.talk();
  g.foundDrain = true;
  g.journal.unshift({
    name: 'Mangrove Jack', kg: 2.4, cm: 64, place: 'East drain', sky: 'Dusk · rain · run-out',
    latin: 'Lutjanus argentimaculatus', habitat: 'Drains, roots and hard structure',
    fact: 'Young mangrove jacks grow up in rivers and creeks, then move out to the reefs.',
    photo: 'mangrove-jack.jpg', credit: 'Taro Taylor, CC BY 2.0',
  });
  g.discoveredSpecies.push('Mangrove Jack');
  g.quest.done = true;
  g.skill.fighting = 1.2;
  g.x = STRANGER.x + 1; g.z = STRANGER.z; g.talk();
  g.kayakX = 2.5; g.kayakZ = 12.5; g.kayakYaw = 2.8;
  g.travelTo('balgal');
  return g;
}

describe('Saltwake save persistence', () => {
  it('round-trips journal, quest, stranger, skills, location, kayak, clock and quality', () => {
    const before = progressedGame();
    const save = snapshotSaltwakeSave(before, 'medium', 123456);
    expect(save.version).toBe(1);
    expect(save.bestCatches['Mangrove Jack']).toEqual({ kg: 2.4, cm: 64, place: 'East drain' });

    const after = new AdventureGame(9);
    applySaltwakeSave(after, migrateSaltwakeSave(JSON.parse(JSON.stringify(save)))!);
    expect(after.journal).toEqual(before.journal);
    expect(after.notes).toEqual(before.notes);
    expect(after.talked).toBe(true);
    expect(after.foundDrain).toBe(true);
    expect(after.quest.done).toBe(true);
    expect(after.strangerSeen).toBe(true);
    expect(after.strangerReward).toBe(true);
    expect(after.skill).toEqual(before.skill);
    expect(after.location.id).toBe('balgal');
    expect(after.discoveredLocations).toContain('balgal');
    expect(after.discoveredSpecies).toContain('Mangrove Jack');
    // Kayak was left at Saltwake before travelling; travel/restore keep it there.
    expect(after.kayakX).toBeCloseTo(2.5);
    expect(after.kayakZ).toBeCloseTo(12.5);
    expect(after.mode).toBe('foot');
    expect(after.phase).toBe('roam');
    expect(after.clock.hour).toBeCloseTo(18.5);
    expect(after.clock.weather).toBe('rain');
    expect(save.quality).toBe('medium');
  });

  it('stranger reward stays once-only across a reload', () => {
    const storage = new MemoryStorage();
    const store = new SaltwakeSaveStore(storage);
    const before = progressedGame();
    expect(store.write(snapshotSaltwakeSave(before, 'low'))).toBe(true);

    const loaded = store.load();
    expect(loaded.status).toBe('loaded');
    const after = new AdventureGame(11);
    applySaltwakeSave(after, loaded.save!);
    after.travelTo('saltwake');
    after.clockPaused = true;
    after.clock.hour = 18.5;
    after.x = STRANGER.x + 1; after.z = STRANGER.z;
    const lure = after.skill.lure;
    const notes = after.notes.length;
    after.talk();
    expect(after.skill.lure).toBeCloseTo(lure);
    expect(after.notes).toHaveLength(notes);
    expect(after.message).toMatch(/^Stranger:/);
  });

  it('migrates partial v0 saves and validates corrupt fields', () => {
    const migrated = migrateSaltwakeSave({
      journal: [
        { name: 'Bream', kg: .8, cm: 38, place: 'Mara’s jetty', photo: 'https://example.invalid/bream.jpg' },
        { name: '', kg: 'big', cm: null },
      ],
      notes: ['A note', 42],
      questDone: true,
      location: 'not-a-place',
      discoveredLocations: ['balgal', 'nope'],
      skill: { casting: 99, lure: -4, fighting: 'fast' },
      kayak: { x: 999, z: 999, yaw: 99 },
      clock: { hour: 99, weather: 'hail', weatherT: 99, turbidity: 99 },
      quality: 'ultra',
    })!;
    expect(migrated.version).toBe(1);
    expect(migrated.journal).toHaveLength(1);
    expect(migrated.journal[0]!.photo).toBe('');
    expect(migrated.notes).toEqual(['A note']);
    expect(migrated.quest.done).toBe(true);
    expect(migrated.locationId).toBe('saltwake');
    expect(migrated.discoveredLocations).toEqual(['saltwake', 'balgal']);
    expect(migrated.skill).toEqual({ casting: 10, lure: .1, fighting: 1 });
    expect(migrated.kayak).toEqual({ x: LANDMARKS.kayak.x, z: LANDMARKS.kayak.z, yaw: Math.PI });
    expect(migrated.clock.hour).toBe(3);
    expect(migrated.clock.weather).toBe('clear');
    expect(migrated.clock.weatherT).toBe(.25);
    expect(migrated.clock.turbidity).toBe(.8);
    expect(migrated.quality).toBeNull();
  });

  it('corrupt and newer saves fall back safely without overwriting newer data', () => {
    const storage = new MemoryStorage();
    const store = new SaltwakeSaveStore(storage);
    storage.setItem(SALTWAKE_SAVE_KEY, '{not json');
    expect(store.load()).toEqual({ save: null, status: 'recovered' });

    storage.setItem(SALTWAKE_SAVE_KEY, JSON.stringify({ version: 99, journal: [] }));
    expect(store.load()).toEqual({ save: null, status: 'unsupported' });
    expect(migrateSaltwakeSave({ version: 99 })).toBeNull();
    // The store itself does not rewrite on load; main pauses autosave for unsupported.
    expect(storage.getItem(SALTWAKE_SAVE_KEY)).toContain('"version":99');
  });

  it('reset removes only Saltwake and returns fresh progress', () => {
    const storage = new MemoryStorage();
    storage.setItem('fishing95-save-v3', '{"classic":true}');
    storage.setItem('fishing95-save-v2', '{"classicOld":true}');
    const store = new SaltwakeSaveStore(storage);
    const g = progressedGame();
    expect(store.write(snapshotSaltwakeSave(g, 'high'))).toBe(true);
    expect(store.reset()).toBe(true);
    expect(storage.getItem(SALTWAKE_SAVE_KEY)).toBeNull();
    expect(storage.getItem('fishing95-save-v3')).toBe('{"classic":true}');
    expect(storage.getItem('fishing95-save-v2')).toBe('{"classicOld":true}');

    g.resetProgress();
    expect(g.location.id).toBe('saltwake');
    expect(g.journal).toEqual([]);
    expect(g.notes).toEqual([]);
    expect(g.quest.done).toBe(false);
    expect(g.strangerSeen).toBe(false);
    expect(g.strangerReward).toBe(false);
    expect(g.skill).toEqual({ casting: 1, lure: 1, fighting: 1 });
    expect(g.kayakX).toBe(LANDMARKS.kayak.x);
    expect(g.phase).toBe('roam');
    expect(g.mode).toBe('foot');
  });

  it('storage failure is graceful', () => {
    const blocked: SaveStorage = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('quota'); },
      removeItem() { throw new Error('blocked'); },
    };
    const store = new SaltwakeSaveStore(blocked);
    expect(store.load()).toEqual({ save: null, status: 'unavailable' });
    expect(store.write(snapshotSaltwakeSave(new AdventureGame(1), null))).toBe(false);
    expect(store.reset()).toBe(false);
    expect(new SaltwakeSaveStore(null).load().status).toBe('unavailable');
  });
});
