import './style.css';
import { AdventureGame } from './sim/game';
import { EstuaryScene } from './render/scene';
import { mountHud } from './ui/hud';
import { depthAt, ground } from './sim/terrain';
import { SaltwakeSaveStore, applySaltwakeSave, snapshotSaltwakeSave } from './save';
import { defaultQuality, type QualityName } from './render/quality';
import { BiteFeedback, type FeedbackSettings } from './feedback';
import { Ambience, ambienceMix } from './ambience';
import { lightingFor } from './render/lighting';
import { DEFAULT_UI_PREFS, UI_PREFS_KEY, parseUiPrefs, type UiPrefs } from './ui/context';

const game = new AdventureGame(Date.now() % 100000);
const saveStore = SaltwakeSaveStore.browser();
const loadedSave = saveStore.load();
if (loadedSave.save) applySaltwakeSave(game, loadedSave.save);
let qualityPreference: QualityName | null = loadedSave.save?.quality ?? null;
let feedbackSettings: FeedbackSettings = loadedSave.save?.feedback ?? { haptics: true, voice: true, ambience: true };
const biteFeedback = new BiteFeedback(feedbackSettings);
const ambience = new Ambience(feedbackSettings.ambience);
let saveBlocked = loadedSave.status === 'unsupported';
let saveStatusText = loadedSave.status === 'loaded'
  ? 'Save loaded from this device. Autosave is on.'
  : loadedSave.status === 'recovered'
    ? 'The old Saltwake save could not be read, so a fresh game started. Autosave is on.'
    : loadedSave.status === 'unsupported'
      ? 'This save was made by a newer Saltwake version. Autosave is paused so it is not overwritten.'
      : loadedSave.status === 'unavailable'
        ? 'Save is unavailable in this browser. You can still play, but progress will not stay after reload.'
        : 'Autosave is on. Progress saves on this device.';
let saveTimer: number | null = null;
let pendingSaveSignature = '';
let lastSaveSignature = '';
let lastSaveCheckAt = 0;

function saveSignature(): string {
  // Meaningful progress only. Clock/camera/cast/fight transients are excluded
  // from change detection; the clock is still included in each snapshot.
  return JSON.stringify({
    journal: game.journal,
    notes: game.notes,
    quest: [game.talked, game.foundDrain, game.quest.done],
    stranger: [game.strangerSeen, game.strangerReward, game.strangerTalks],
    skill: game.skill,
    locationId: game.location.id,
    discoveredLocations: game.discoveredLocations,
    discoveredSpecies: game.discoveredSpecies,
    kayak: [Math.round(game.kayakX * 10) / 10, Math.round(game.kayakZ * 10) / 10, Math.round(game.kayakYaw * 100) / 100],
    quality: qualityPreference,
    feedback: feedbackSettings,
  });
}

function writeSaveNow(): void {
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; }
  pendingSaveSignature = '';
  if (saveBlocked) return;
  const signature = saveSignature();
  const now = Date.now();
  if (saveStore.write(snapshotSaltwakeSave(game, qualityPreference, now, feedbackSettings))) {
    lastSaveSignature = signature;
    saveStatusText = `Saved on this device at ${new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Autosave is on.`;
  } else {
    saveStatusText = 'Save is unavailable in this browser. You can still play, but progress will not stay after reload.';
  }
}

function scheduleSave(): void {
  const signature = saveSignature();
  if (saveBlocked || signature === lastSaveSignature) return;
  // Polling must not keep pushing the debounce out: only a further change
  // restarts the timer.
  if (saveTimer !== null && signature === pendingSaveSignature) return;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  pendingSaveSignature = signature;
  saveStatusText = 'Saving on this device…';
  saveTimer = window.setTimeout(writeSaveNow, 400);
}

let uiPrefs: UiPrefs = { ...DEFAULT_UI_PREFS };
try { uiPrefs = parseUiPrefs(JSON.parse(localStorage.getItem(UI_PREFS_KEY) ?? 'null')); } catch { uiPrefs = { ...DEFAULT_UI_PREFS }; }
const view = document.getElementById('view')!;
const scene = new EstuaryScene(view, () => game, qualityPreference);
scene.setReducedMotionOverride(uiPrefs.reducedMotion);
function applyUiPrefs(): void {
  const hudRoot = document.getElementById('hud')!;
  hudRoot.classList.toggle('large-text', uiPrefs.largeText);
  hudRoot.classList.toggle('high-contrast', uiPrefs.highContrast);
  hudRoot.classList.toggle('reduced-motion', scene.reducedMotion);
  scene.setReducedMotionOverride(uiPrefs.reducedMotion);
  hudRoot.classList.toggle('reduced-motion', scene.reducedMotion);
}
const keys = new Set<string>();
let stick = { x: 0, z: 0 };

const hud = mountHud(document.getElementById('hud')!, game, {
  castDown: () => { biteFeedback.unlock(); ambience.unlock(); game.castStart(); },
  castUp: () => game.castRelease(),
  reel: (on) => { game.reel = on; },
  twitch: () => { game.twitch = true; },
  kayak: () => { game.toggleKayak(); scheduleSave(); },
  talk: () => { game.talk(); scheduleSave(); },
  under: () => { game.under = !game.under; scene.under = game.under; },
  net: () => game.net(),
  dismiss: () => { game.dismissCatch(); scheduleSave(); },
  stick: (x, z) => { stick = { x, z }; },
  quality: (q) => { qualityPreference = q; scene.setQuality(q); scheduleSave(); },
  travel: (id) => { game.travelTo(id); scene.under = false; scheduleSave(); },
  currentQuality: () => scene.quality.name,
  saveStatus: () => saveStatusText,
  feedbackSettings: () => feedbackSettings,
  setFeedback: (next) => { feedbackSettings = next; biteFeedback.setSettings(next); ambience.setEnabled(next.ambience); if (next.voice) biteFeedback.unlock(); if (next.ambience) ambience.unlock(); scheduleSave(); },
  uiPrefs: () => uiPrefs,
  setUiPrefs: (next) => {
    uiPrefs = next;
    try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs)); } catch { /* comfort still applies this visit */ }
    applyUiPrefs();
  },
  resetSave,
  storm: () => scene.storm,
});
applyUiPrefs();

function resetSave(): void {
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; }
  pendingSaveSignature = '';
  const removed = saveStore.reset();
  saveBlocked = false;
  qualityPreference = null;
  feedbackSettings = { haptics: true, voice: true, ambience: true };
  biteFeedback.setSettings(feedbackSettings);
  ambience.setEnabled(true);
  game.resetProgress();
  scene.under = false;
  scene.setQuality(defaultQuality(view.clientWidth, matchMedia('(pointer: coarse)').matches));
  lastSaveSignature = '';
  writeSaveNow();
  saveStatusText = removed || saveStatusText.startsWith('Saved')
    ? 'Saltwake save reset. A fresh game is saved on this device. Classic Fishing 95 was not changed.'
    : 'Saltwake was reset for this visit, but this browser will not keep the save after reload. Classic Fishing 95 was not changed.';
  hud.sync();
}


window.addEventListener('pointerdown', () => { biteFeedback.unlock(); ambience.unlock(); }, { passive: true });
window.addEventListener('keydown', (e) => {
  biteFeedback.unlock(); ambience.unlock();
  keys.add(e.key.toLowerCase());
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (game.phase === 'bite') game.strike(); else if (game.phase === 'fight') game.reel = true; else game.castStart(); }
  if (e.key.toLowerCase() === 't') game.twitch = true;
  if (e.key.toLowerCase() === 'e') game.talk();
  if (e.key.toLowerCase() === 'k') game.toggleKayak();
  if (e.key.toLowerCase() === 'u') { game.under = !game.under; scene.under = game.under; }
  if (e.key.toLowerCase() === 'n') game.net();
  const target = e.target as HTMLElement | null;
  if (!target || !['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) {
    if (e.key.toLowerCase() === 'j') document.getElementById('journal')?.click();
    if (e.key.toLowerCase() === 'p') document.getElementById('places')?.click();
  }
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
// Baseline save for a first visit / recovered save, without overwriting a
// newer-version save. Loaded saves keep their status until progress changes.
lastSaveSignature = saveSignature();
if (loadedSave.status === 'new' || loadedSave.status === 'recovered') {
  lastSaveSignature = '';
  writeSaveNow();
  if (loadedSave.status === 'recovered' && saveStatusText.startsWith('Saved')) {
    saveStatusText = 'The old Saltwake save could not be read, so a fresh game started and saved on this device.';
  }
}
window.addEventListener('pagehide', writeSaveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) writeSaveNow(); });

let last = performance.now();
const seenSeq = { approach: game.approachSeq, nibble: game.nibbleSeq, bite: game.biteSeq, hook: game.hookSeq, run: game.runSeq, tension: game.tensionSeq, lost: game.lostSeq, landed: game.landedSeq };
let lastFightPulseAt = 0;
function loop(now: number): void {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  scene.moving = false;
  let strafe = stick.x, forward = -stick.z;
  if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;
  if (keys.has('d') || keys.has('arrowright')) strafe += 1;
  if (keys.has('w') || keys.has('arrowup')) forward += 1;
  if (keys.has('s') || keys.has('arrowdown')) forward -= 1;
  if (strafe || forward) {
    game.steer(strafe, forward, dt);
    const depth = depthAt(game.x, game.z, game.clock.tide);
    const wet = game.mode === 'kayak' || depth > 0.04 ? 1 : ground(game.x, game.z) < 0.28 ? 0.25 : 0;
    scene.feedback.walk(game.x, game.z, wet, true, dt);
    scene.moving = true;
  }
  if (game.phase === 'bite' && (keys.has(' ') || game.reel)) game.strike();
  game.step(dt);
  // Four-stage sequence + fight events: approach -> nibble -> bite ->
  // hook-set window -> run/tension/landed/lost, one feedback system.
  const ctx = { location: game.location.name, weather: game.clock.weather, species: game.hooked?.kind.name };
  const stages = [
    ['approach', game.approachSeq, .3, false], ['nibble', game.nibbleSeq, game.nibbleStrength, false],
    ['bite', game.biteSeq, 1, true], ['hook', game.hookSeq, .8, true],
    ['run', game.runSeq, .7, false], ['tension', game.tensionSeq, 1, true],
    ['lost', game.lostSeq, .6, false], ['landed', game.landedSeq, .8, true],
  ] as const;
  for (const [kind, seq, strength, strong] of stages) {
    if (seq !== seenSeq[kind]) {
      seenSeq[kind] = seq;
      const caption = biteFeedback.handle(kind, seq, strength, ctx);
      if (kind === 'bite' || kind === 'hook' || kind === 'landed') ambience.duck();
      if (caption) hud.showCommentary(caption, strong);
    }
  }
  if (game.phase === 'fight' && game.fight && game.fight.tension > game.fight.limit * .78 && now - lastFightPulseAt > 1200) {
    lastFightPulseAt = now;
    biteFeedback.handle('fight', 0, game.fight.tension / game.fight.limit);
  }
  ambience.update(dt, ambienceMix(game.atmosphere, game.clock.weather, game.location.style, lightingFor(game.clock.hour, game.clock.weather).nightAmount));
  scene.frame(dt);
  if (now - lastSaveCheckAt >= 500) { lastSaveCheckAt = now; scheduleSave(); }
  hud.sync();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
