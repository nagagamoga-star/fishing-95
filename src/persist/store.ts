import { migrate } from './migrate';
import { freshSave, type SaveData } from './schema';
export const KEY = 'fishing95-save-v3';
/** Old keys are read once and never deleted, so the previous version still works. */
export const LEGACY = ['fishing95-save-v2', 'fishing95-save-v1'];

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('fishing95', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('save');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('save', mode), req = run(tx.objectStore('save'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
const readLocal = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };

export async function loadSave(now: number): Promise<SaveData> {
  let main: unknown = null;
  try { main = await idb('readonly', (s) => s.get(KEY)); } catch { /* private mode or blocked */ }
  const mirror = readLocal(KEY);
  const newest = [main, mirror].map((v) => migrate(v, now)).filter((v): v is SaveData => !!v).sort((a, b) => b.lastSeen - a.lastSeen)[0];
  if (newest) return newest;
  for (const k of LEGACY) { const m = migrate(readLocal(k), now); if (m) return m; }
  return freshSave(now);
}
/** localStorage mirror is synchronous so a closing tab never loses the last catch. */
export function writeSave(s: SaveData): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full or blocked */ }
  try { void idb('readwrite', (o) => o.put(s, KEY)).catch(() => {}); } catch { /* no IndexedDB */ }
}
