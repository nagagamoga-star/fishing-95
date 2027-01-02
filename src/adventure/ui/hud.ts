import type { AdventureGame } from '../sim/game';
import { LOCATIONS } from '../sim/locations';

/** Fight guidance that changes with the fight, including the net window. */
export function fightPrompt(game: AdventureGame): string {
  if (game.phase === 'bite') return 'Strike — tap Cast';
  if (game.phase === 'roam' && game.strangerNear) return 'Talk to the stranger';
  if (game.phase === 'charging') return 'Release to cast';
  if (game.phase !== 'fight' || !game.fight) return '';
  const f = game.fight;
  if (f.dist <= 3.2 && f.stamina < .38) return 'Net it — tap Net';
  if (f.jumping) return 'Ease off — it is jumping';
  if (f.tension > f.limit * .8) return 'Ease the drag';
  if (f.dist <= 3.2) return 'Close — tire it, then Net';
  return 'Hold Reel, ease the drag';
}

export function mountHud(root: HTMLElement, game: AdventureGame, hooks: {
  castDown: () => void; castUp: () => void; reel: (on: boolean) => void; twitch: () => void;
  kayak: () => void; talk: () => void; under: () => void; net: () => void; dismiss: () => void;
  stick: (x: number, z: number) => void;   quality: (q: 'low' | 'medium' | 'high' | 'cinematic') => void;
  travel: (id: string) => void;
  currentQuality: () => 'low' | 'medium' | 'high' | 'cinematic';
  saveStatus: () => string;
  resetSave: () => void;
  storm?: () => boolean;
}): { sync: () => void } {
  root.innerHTML = `
    <div class="top glass">
      <div><strong>Saltwake Estuary</strong> <span id="cond"></span></div>
      <div id="hint"></div>
      <div class="meters"><span id="tide"></span><span id="wind"></span></div>
      <label class="q">Quality <select id="quality"><option>low</option><option>medium</option><option>high</option><option>cinematic</option></select></label>
    </div>
    <div class="msg" id="msg"></div>
    <div class="quest" id="quest"></div>
    <div class="fight" id="fight" hidden>
      <label>Tension <i id="ten"></i></label>
      <label>Drag <input id="drag" type="range" min="0.4" max="6" step="0.1"></label>
      <button id="net">Net</button>
    </div>
    <div class="catch" id="catch" hidden>
      <img id="catch-photo" alt="" loading="lazy">
      <div id="catch-text"></div>
    </div>
    <div class="stick" id="stick"><b></b></div>
    <div class="look" id="look"></div>
    <div class="btns">
      <button id="cast" aria-label="Cast"><i class="ico cast"></i>Cast</button>
      <button id="reel" aria-label="Reel"><i class="ico reel"></i>Reel</button>
      <button id="twitch" aria-label="Twitch"><i class="ico twitch"></i>Twitch</button>
      <button id="kayak" aria-label="Kayak"><i class="ico kayak"></i>Kayak</button>
      <button id="talk" aria-label="Talk"><i class="ico talk"></i>Talk</button>
      <button id="under" aria-label="Look under"><i class="ico under"></i>Look under</button>
      <button id="places" aria-label="Fishing places">Places</button>
      <button id="save" aria-label="Save on this device">Save</button>
    </div>
    <div class="places" id="places-panel" hidden></div>
    <section class="save-panel" id="save-panel" hidden aria-labelledby="save-title">
      <h2 id="save-title">Save on this device</h2>
      <p id="save-status" role="status" aria-live="polite"></p>
      <p>Your journal, Mara’s quest, the stranger, places you have found, kayak spot and quality choice save automatically in this browser. Nothing is sent to a server.</p>
      <p>Resetting Saltwake does not change classic Fishing 95.</p>
      <div class="save-actions">
        <button id="save-close">Keep playing</button>
        <button id="save-reset" class="danger">Reset Saltwake save</button>
      </div>
      <div class="save-confirm" id="save-confirm" hidden>
        <p><strong>Start Saltwake again?</strong> This removes the Saltwake journal, quest, stranger reward, places and kayak spot saved on this device.</p>
        <div class="save-actions">
          <button id="save-reset-cancel">Cancel</button>
          <button id="save-reset-confirm" class="danger">Yes, reset Saltwake</button>
        </div>
      </div>
    </section>
    <div class="prompt" id="prompt"></div>
    <div class="compass" id="compass" aria-hidden="true"><b></b><span>tide</span>
    </div>
    <div class="power" id="power" hidden><i></i></div>
    <p class="help">Phone: left stick move, right side look. Hold Cast, release to throw. Hold Reel. Desktop: WASD, mouse drag, Space cast, R reel, T twitch, E talk, K kayak, U under.</p>
  `;
  const $ = (id: string) => root.querySelector('#' + id) as HTMLElement;
  const stick = $('stick'), knob = stick.querySelector('b')!;
  let sid: number | null = null, origin = { x: 0, y: 0 };
  const setStick = (e: PointerEvent) => {
    const dx = e.clientX - origin.x, dy = e.clientY - origin.y;
    const l = Math.hypot(dx, dy) || 1, m = Math.min(1, l / 46);
    knob.style.transform = `translate(${(dx / l) * m * 28}px, ${(dy / l) * m * 28}px)`;
    hooks.stick((dx / l) * m, (dy / l) * m);
  };
  stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; origin = { x: e.clientX, y: e.clientY }; stick.setPointerCapture(e.pointerId); setStick(e); });
  stick.addEventListener('pointermove', (e) => { if (sid === e.pointerId) setStick(e); });
  const endStick = (e: PointerEvent) => { if (sid !== e.pointerId) return; sid = null; knob.style.transform = ''; hooks.stick(0, 0); };
  stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);

  const hold = (el: HTMLElement, down: () => void, up: () => void) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); });
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
  };
  hold($('cast'), () => { if (game.phase === 'bite') game.strike(); else hooks.castDown(); }, hooks.castUp);
  hold($('reel'), () => hooks.reel(true), () => hooks.reel(false));
  $('twitch').onclick = hooks.twitch;
  $('kayak').onclick = hooks.kayak;
  $('talk').onclick = hooks.talk;
  $('under').onclick = hooks.under;
  $('net').onclick = hooks.net;
  // Location picker built on first open so picker photos lazy-load and
  // phone-low first load carries none of them.
  let placesBuilt = false;
  $('places').onclick = () => {
    const panel = $('places-panel');
    if (!placesBuilt) {
      placesBuilt = true;
      panel.innerHTML = '<h2>Townsville fishing places</h2><p class="places-note">Real spots, game-simplified fish. Check current Queensland rules and signs before fishing for real.</p>' +
        LOCATIONS.map((l) => `
        <article class="place-card" data-place="${l.id}">
          ${l.image ? `<img loading="lazy" src="./assets/places/${l.image}" alt="Photo: ${l.name}">` : `<div class="place-illustrated" aria-hidden="true">${l.style}</div>`}
          <h3>${l.name}</h3>
          <p>${l.description}</p>
          <p><strong>Fish:</strong> ${l.speciesNote}</p>
          <p><strong>Take care:</strong> ${l.safety}</p>
          <p class="place-credit">${l.imageCredit}</p>
          <button data-travel="${l.id}">Fish here</button>
        </article>`).join('') +
        '<button id="places-close">Close</button>';
      panel.querySelectorAll('[data-travel]').forEach((b) => {
        (b as HTMLElement).onclick = () => { hooks.travel((b as HTMLElement).dataset.travel!); panel.hidden = true; };
      });
      ($('places-close')).onclick = () => { panel.hidden = true; };
    }
    panel.hidden = !panel.hidden;
  };
  $('catch').onclick = hooks.dismiss;
  const savePanel = $('save-panel');
  const saveConfirm = $('save-confirm');
  $('save').onclick = () => {
    saveConfirm.hidden = true;
    savePanel.hidden = !savePanel.hidden;
    if (!savePanel.hidden) ($('save-close') as HTMLButtonElement).focus();
  };
  $('save-close').onclick = () => { savePanel.hidden = true; saveConfirm.hidden = true; };
  $('save-reset').onclick = () => {
    saveConfirm.hidden = false;
    ($('save-reset-cancel') as HTMLButtonElement).focus();
  };
  $('save-reset-cancel').onclick = () => { saveConfirm.hidden = true; };
  $('save-reset-confirm').onclick = () => {
    hooks.resetSave();
    saveConfirm.hidden = true;
    savePanel.hidden = true;
  };
  ($('drag') as HTMLInputElement).oninput = () => { game.drag = Number(($('drag') as HTMLInputElement).value); };
  const qsel = $('quality') as HTMLSelectElement;
  qsel.value = hooks.currentQuality();
  qsel.onchange = () => hooks.quality(qsel.value as 'low' | 'medium' | 'high' | 'cinematic');

  const els = {
    cond: $('cond'), hint: $('hint'), tide: $('tide'), wind: $('wind'),
    needle: $('compass').querySelector('b') as HTMLElement,
    prompt: $('prompt'), msg: $('msg'), quest: $('quest'),
    fight: $('fight'), ten: $('ten'), drag: $('drag') as HTMLInputElement,
    power: $('power'), powerBar: $('power').firstElementChild as HTMLElement,
    catch: $('catch'), catchPhoto: $('catch-photo'), catchText: $('catch-text'), under: $('under'), cast: $('cast'), reel: $('reel'), kayak: $('kayak'),
    saveStatus: $('save-status'), quality: qsel,
  };
  const written = new Map<string, string>();
  const setText = (key: string, el: HTMLElement, value: string) => {
    if (written.get(key) !== value) { written.set(key, value); el.textContent = value; }
  };
  const setStyle = (key: string, el: HTMLElement, prop: 'transform' | 'width' | 'background', value: string) => {
    const k = key + ':' + prop;
    if (written.get(k) !== value) { written.set(k, value); el.style[prop] = value; }
  };
  const setHidden = (key: string, el: HTMLElement, hidden: boolean) => {
    const k = key + ':hidden';
    const v = hidden ? '1' : '0';
    if (written.get(k) !== v) { written.set(k, v); el.hidden = hidden; }
  };
  const setOn = (key: string, el: HTMLElement, on: boolean) => {
    const k = key + ':on';
    const v = on ? '1' : '0';
    if (written.get(k) !== v) { written.set(k, v); el.classList.toggle('on', on); }
  };

  return {
    sync() {
      const storm = hooks.storm?.() ?? false;
      const cond = storm ? game.conditions.replace(game.clock.weather, 'storm') : game.conditions;
      const hour = Math.floor(game.clock.hour);
      const minute = Math.floor((game.clock.hour - hour) * 60);
      setText('cond', els.cond, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} · ${cond} · ${game.biteHint}`);
      setText('hint', els.hint, game.mode === 'kayak' ? 'Kayak' : 'On foot');
      setText('tide', els.tide, game.clock.flow > .25 ? 'Tide making' : game.clock.flow < -.25 ? 'Tide running out' : 'Slack water');
      setText('wind', els.wind, storm ? 'Gale' : game.clock.rain ? 'Wind rising' : 'Light breeze');
      setStyle('needle', els.needle, 'transform', `rotate(${Math.round(game.clock.flow * 70)}deg)`);
      setText('prompt', els.prompt, fightPrompt(game));
      setText('msg', els.msg, game.message);
      setText('quest', els.quest, (game.quest.done ? '✓ ' : '') + game.quest.title + ' — ' + game.quest.text);
      setText('saveStatus', els.saveStatus, hooks.saveStatus());
      if (document.activeElement !== els.quality && els.quality.value !== hooks.currentQuality()) {
        // Reset can return quality to the device default; keep the select honest.
        els.quality.value = hooks.currentQuality();
      }
      setHidden('fight', els.fight, game.phase !== 'fight');
      if (game.fight) {
        const t = game.fight.tension / game.fight.limit;
        setStyle('ten', els.ten, 'width', Math.min(100, Math.round(t * 100)) + '%');
        setStyle('ten', els.ten, 'background', t > .95 ? '#d23b2f' : t > .7 ? '#e0a100' : '#d8efe8');
        if (document.activeElement !== els.drag && Math.abs(Number(els.drag.value) - game.drag) > 0.001) els.drag.value = String(game.drag);
      }
      setHidden('power', els.power, game.phase !== 'charging');
      if (game.phase === 'charging') setStyle('powerBar', els.powerBar, 'width', Math.round(game.power * 100) + '%');
      setHidden('catch', els.catch, game.phase !== 'landed');
      if (game.lastCatch) {
        const c = game.lastCatch;
        // Real credited photo, lazy-loaded only when a fish is landed so
        // phone-low first load carries no catch imagery.
        const src = `./assets/fish/${c.photo}`;
        if ((els.catchPhoto as HTMLImageElement).getAttribute('src') !== src) {
          (els.catchPhoto as HTMLImageElement).src = src;
          (els.catchPhoto as HTMLImageElement).alt = `Photo of a real ${c.name}`;
        }
        setText('catch', els.catchText, `${c.name} · ${c.cm} cm · ${c.kg} kg · ${c.place}. ${c.latin}. ${c.habitat}. ${c.fact} Photo: ${c.credit} (Wikimedia Commons). Tap to keep fishing.`);
      }
      const underLabel = game.under ? 'Come up' : 'Look under';
      if (written.get('underLabel') !== underLabel) {
        written.set('underLabel', underLabel);
        els.under.innerHTML = `<i class="ico under"></i>${underLabel}`;
      }
      setOn('cast', els.cast, game.phase === 'charging' || game.phase === 'bite');
      setOn('reel', els.reel, game.reel || game.phase === 'fight');
      setOn('kayak', els.kayak, game.mode === 'kayak');
      setOn('under', els.under, game.under);
    },
  };
}
