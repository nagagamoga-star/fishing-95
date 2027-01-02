import './style.css';
import { AdventureGame } from './sim/game';
import { EstuaryScene } from './render/scene';
import { mountHud } from './ui/hud';
import { depthAt, ground } from './sim/terrain';

const game = new AdventureGame(Date.now() % 100000);
const view = document.getElementById('view')!;
const scene = new EstuaryScene(view, () => game);
const keys = new Set<string>();
let stick = { x: 0, z: 0 };

const hud = mountHud(document.getElementById('hud')!, game, {
  castDown: () => game.castStart(),
  castUp: () => game.castRelease(),
  reel: (on) => { game.reel = on; },
  twitch: () => { game.twitch = true; },
  kayak: () => game.toggleKayak(),
  talk: () => game.talk(),
  under: () => { game.under = !game.under; scene.under = game.under; },
  net: () => game.net(),
  dismiss: () => game.dismissCatch(),
  stick: (x, z) => { stick = { x, z }; },
  quality: (q) => scene.setQuality(q),
  storm: () => scene.storm,
});

window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (game.phase === 'bite') game.strike(); else if (game.phase === 'fight') game.reel = true; else game.castStart(); }
  if (e.key.toLowerCase() === 't') game.twitch = true;
  if (e.key.toLowerCase() === 'e') game.talk();
  if (e.key.toLowerCase() === 'k') game.toggleKayak();
  if (e.key.toLowerCase() === 'u') { game.under = !game.under; scene.under = game.under; }
  if (e.key.toLowerCase() === 'n') game.net();
  if (e.key === 'Enter' && game.phase === 'landed') game.dismissCatch();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
  if (e.key === ' ' || e.code === 'Space') { if (game.phase === 'charging') game.castRelease(); game.reel = false; }
  if (e.key.toLowerCase() === 'r') game.reel = false;
});
window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'r') game.reel = true; });

let look: { id: number; x: number; y: number } | null = null;
const lookEl = document.getElementById('look')!;
lookEl.addEventListener('pointerdown', (e) => { look = { id: e.pointerId, x: e.clientX, y: e.clientY }; lookEl.setPointerCapture(e.pointerId); });
lookEl.addEventListener('pointermove', (e) => { if (!look || look.id !== e.pointerId) return; scene.addLook(e.clientX - look.x, e.clientY - look.y); look.x = e.clientX; look.y = e.clientY; });
lookEl.addEventListener('pointerup', () => { look = null; });

scene.renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') { look = { id: e.pointerId, x: e.clientX, y: e.clientY }; }
});
window.addEventListener('pointermove', (e) => {
  if (!look || look.id !== e.pointerId || e.pointerType !== 'mouse') return;
  scene.addLook(e.clientX - look.x, e.clientY - look.y); look.x = e.clientX; look.y = e.clientY;
});
window.addEventListener('pointerup', (e) => { if (look && look.id === e.pointerId) look = null; });

if (location.hash === '#debug') {
  (window as unknown as { adventure: AdventureGame; estuary: EstuaryScene }).adventure = game;
  (window as unknown as { estuary: EstuaryScene }).estuary = scene;
}
void scene.ready;

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  scene.moving = false;
  let strafe = stick.x, forward = -stick.z;
  if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;
  if (keys.has('d') || keys.has('arrowright')) strafe += 1;
  if (keys.has('w') || keys.has('arrowup')) forward += 1;
  if (keys.has('s') || keys.has('arrowdown')) forward -= 1;
  if (strafe || forward) {
    const yaw = game.yaw;
    game.move(Math.sin(yaw) * forward + Math.cos(yaw) * strafe, Math.cos(yaw) * forward - Math.sin(yaw) * strafe, dt);
    const depth = depthAt(game.x, game.z, game.clock.tide);
    const wet = game.mode === 'kayak' || depth > 0.04 ? 1 : ground(game.x, game.z) < 0.28 ? 0.25 : 0;
    scene.feedback.walk(game.x, game.z, wet, true, dt);
    scene.moving = true;
  }
  if (game.phase === 'bite' && (keys.has(' ') || game.reel)) game.strike();
  game.step(dt);
  scene.frame(dt);
  hud.sync();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
