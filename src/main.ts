import './ui/styles.css';
import { loadSave, writeSave } from './persist/store';
import { Game } from './sim/game';
import { startApp } from './ui/app';

async function boot(): Promise<void> {
  const now = Date.now();
  const save = await loadSave(now);
  /* the game clock follows real dates when a player returns after a day away */
  if (now - save.clock > 86400000) save.clock = now;
  const game = new Game(save, now >>> 0);
  const earned = game.offline(now);
  save.lastSeen = now; writeSave(save);
  startApp(document.getElementById('app')!, game, { link: { icon: '🏝️', name: '3D Bay', href: '3d/' } });
  if (earned) document.getElementById('status')!.textContent = `Welcome back. Your auto fishers earned ${earned} coins.`;
  if (location.hash === '#debug') (window as unknown as { game: Game }).game = game;
}
void boot();
