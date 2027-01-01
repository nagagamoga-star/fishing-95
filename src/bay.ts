/** Island Bay in 3D, opened from the main game's menu. Still a test: it keeps its own save, so the real game's progress is never touched. */
import './ui/styles.css';
import './render3d/three.css';
import { freshSave, type SaveData } from './persist/schema';
import { migrate } from './persist/migrate';
import { Game } from './sim/game';
import { startApp } from './ui/app';
import voice from './assets/voice/announcer.bin?url';
import { Stage } from './render3d/Stage';

const KEY = 'fishing95-bay-3d-test';
function read(now: number): SaveData {
  let s: SaveData | null = null; try { s = migrate(JSON.parse(localStorage.getItem(KEY) ?? 'null'), now); } catch { /* private mode */ }
  if (!s) { const f = freshSave(now); s = { ...f, coins: 2000, xp: 1800, spot: 'bay', unlocked: { pond: true, bay: true }, vessels: ['shore', 'kayak'] }; }
  /* open in morning light, whatever the real time */
  const d = new Date(now); d.setHours(8, 20, 0, 0); s.clock = d.getTime(); s.spot = 'bay'; return s;
}
const now = Date.now(), game = new Game(read(now), now >>> 0);
startApp(document.getElementById('app')!, game, { scene: (host, g, still) => new Stage(host, g, still), link: { icon: '↩️', name: '2D game', href: '../' }, voice, write: (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full or blocked */ } } });
if (location.hash === '#debug') (window as unknown as { game: Game }).game = game;
