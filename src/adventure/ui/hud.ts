import type { AdventureGame } from '../sim/game';
import { LOCATIONS } from '../sim/locations';
import type { FeedbackSettings } from '../feedback';
import { CONTEXT_HINTS_KEY, conditionSummary, contextHint, parseDismissedHints, tensionLabel, type UiPrefs } from './context';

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
  feedbackSettings: () => FeedbackSettings;
  setFeedback: (s: FeedbackSettings) => void;
  uiPrefs: () => UiPrefs;
  setUiPrefs: (p: UiPrefs) => void;
  storm?: () => boolean;
}): { sync: () => void; showCommentary: (text: string, bite: boolean) => void } {
  root.innerHTML = `
    <header class="top glass" aria-label="Place and conditions">
      <div class="place-line">
        <div>
          <strong>Saltwake</strong>
          <span id="place"></span>
        </div>
        <span class="condition-chip" id="condition-chip" role="status"></span>
      </div>
      <div class="weather-line" id="cond"></div>
      <nav class="utility" aria-label="Saltwake panels">
        <button id="places" type="button" aria-controls="places-panel" aria-expanded="false">Places</button>
        <button id="journal" type="button" aria-controls="journal-panel" aria-expanded="false">Journal</button>
        <button id="save" type="button" aria-controls="save-panel" aria-expanded="false">Save</button>
        <label class="q">Quality
          <select id="quality" aria-label="Graphics quality"><option>low</option><option>medium</option><option>high</option><option>cinematic</option></select>
        </label>
      </nav>
      <span id="hint" class="mode-chip"></span>
      <span id="tide" hidden></span><span id="wind" hidden></span>
    </header>
    <div class="msg" id="msg"></div>
    <details class="quest" id="quest">
      <summary id="quest-title"></summary>
      <span id="quest-text"></span>
    </details>
    <div class="commentary" id="commentary" role="status" aria-live="polite" hidden></div>
    <div class="context-hint" id="context-hint" hidden>
      <span id="context-hint-text"></span>
      <button id="context-hint-dismiss" type="button">Got it</button>
    </div>
    <div class="fight" id="fight" hidden>
      <div class="fight-head">
        <strong id="tension-label">Tension</strong>
        <span id="fight-distance"></span>
      </div>
      <div class="tension-track" role="meter" aria-label="Line tension" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="tension-meter"><i id="ten"></i></div>
      <label>Drag <span id="drag-value"></span><input id="drag" type="range" min="0.4" max="6" step="0.1" aria-label="Drag setting"></label>
      <button id="net" type="button">Net</button>
    </div>
    <div class="catch" id="catch" hidden role="dialog" aria-label="Catch card">
      <img id="catch-photo" alt="" loading="lazy">
      <div id="catch-text"></div>
      <button id="catch-keep" type="button">Tap to keep fishing</button>
    </div>
    <div class="stick" id="stick" aria-hidden="true"><b></b></div>
    <div class="look" id="look" aria-hidden="true"></div>
    <div class="btns" aria-label="Fishing controls">
      <button id="cast" type="button" aria-label="Cast. Hold to charge, release to throw. In a bite, tap to strike."><i class="ico cast"></i><span>Cast</span></button>
      <button id="reel" type="button" aria-label="Reel. Hold to wind in."><i class="ico reel"></i><span>Reel</span></button>
      <button id="twitch" type="button" aria-label="Twitch lure"><i class="ico twitch"></i><span>Twitch</span></button>
      <button id="kayak" type="button" aria-label="Get in or out of the kayak"><i class="ico kayak"></i><span>Kayak</span></button>
      <button id="talk" type="button" aria-label="Talk"><i class="ico talk"></i><span>Talk</span></button>
      <button id="under" type="button" aria-label="Look under the water"><i class="ico under"></i><span>Look under</span></button>
    </div>
    <section class="places panel" id="places-panel" hidden role="dialog" aria-label="Townsville fishing places"></section>
    <section class="journal-panel panel" id="journal-panel" hidden role="dialog" aria-labelledby="journal-title">
      <div class="panel-head">
        <h2 id="journal-title">Journal</h2>
        <button id="journal-close" type="button">Close</button>
      </div>
      <div id="journal-content"></div>
    </section>
    <section class="save-panel panel" id="save-panel" hidden role="dialog" aria-labelledby="save-title">
      <div class="panel-head">
        <h2 id="save-title">Save &amp; comfort</h2>
        <button id="save-close" type="button">Keep playing</button>
      </div>
      <p id="save-status" role="status" aria-live="polite"></p>
      <p>Your journal, Mara’s quest, the stranger, places you have found, kayak spot and quality choice save automatically in this browser. Nothing is sent to a server.</p>
      <p>Resetting Saltwake does not change classic Fishing 95.</p>
      <h3>Feedback</h3>
      <div class="feedback-toggles">
        <label><input type="checkbox" id="toggle-haptics"> Vibration for nibbles and bites</label>
        <label><input type="checkbox" id="toggle-voice"> Voice commentary</label>
        <label><input type="checkbox" id="toggle-ambience"> Nature sounds</label>
      </div>
      <h3>Comfort &amp; reading</h3>
      <div class="feedback-toggles">
        <label>Camera motion
          <select id="pref-motion" aria-label="Camera motion">
            <option value="device">Device setting</option>
            <option value="reduce">Reduce motion</option>
            <option value="full">Full motion</option>
          </select>
        </label>
        <label><input type="checkbox" id="pref-large-text"> Larger HUD text</label>
        <label><input type="checkbox" id="pref-high-contrast"> Higher-contrast HUD</label>
      </div>
      <div class="save-actions">
        <button id="save-reset" class="danger" type="button">Reset Saltwake save</button>
      </div>
      <div class="save-confirm" id="save-confirm" hidden>
        <p><strong>Start Saltwake again?</strong> This removes the Saltwake journal, quest, stranger reward, places and kayak spot saved on this device.</p>
        <div class="save-actions">
          <button id="save-reset-cancel" type="button">Cancel</button>
          <button id="save-reset-confirm" class="danger" type="button">Yes, reset Saltwake</button>
        </div>
      </div>
    </section>
    <div class="prompt" id="prompt" role="status"></div>
    <div class="compass" id="compass" aria-hidden="true"><b></b><span>tide</span></div>
    <div class="power" id="power" hidden role="meter" aria-label="Cast power" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
    <p class="help">Stick moves, drag looks. Hold Cast and release. Hold Reel. Keys: WASD, Space, R, T, E, K, U, N. Panels: Places, Journal, Save.</p>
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
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); sid = e.pointerId; origin = { x: e.clientX, y: e.clientY }; stick.setPointerCapture(e.pointerId); setStick(e); });
  stick.addEventListener('pointermove', (e) => { if (sid === e.pointerId) setStick(e); });
  const endStick = (e: PointerEvent) => { if (sid !== e.pointerId) return; sid = null; knob.style.transform = ''; hooks.stick(0, 0); };
  stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);

  // Holding a control must keep playing, never select text or open the
  // long-press callout. Pointer capture keeps the hold alive if the finger
  // drifts; release/cancel/lost-capture/blur all end it exactly once.
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('selectstart', (e) => e.preventDefault());
  root.addEventListener('dragstart', (e) => e.preventDefault());
  const hold = (el: HTMLElement, down: () => void, up: () => void) => {
    const active = new Set<number>();
    const end = (e: PointerEvent) => {
      if (!active.delete(e.pointerId)) return;
      el.classList.remove('holding');
      if (active.size === 0) up();
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch { /* mouse */ }
      if (active.size === 0) down();
      active.add(e.pointerId);
      el.classList.add('holding');
    });
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', () => { if (active.size) { active.clear(); el.classList.remove('holding'); up(); } });
  };
  hold($('cast'), () => { if (game.phase === 'bite') game.strike(); else hooks.castDown(); }, hooks.castUp);
  hold($('reel'), () => hooks.reel(true), () => hooks.reel(false));
  $('twitch').onclick = hooks.twitch;
  $('kayak').onclick = hooks.kayak;
  $('talk').onclick = hooks.talk;
  $('under').onclick = hooks.under;
  $('net').onclick = hooks.net;
  // Panels share one hierarchy: Places / Journal / Save are utilities in
  // the top bar, only one opens at a time, Escape closes, focus returns.
  const panelIds = ['places-panel', 'journal-panel', 'save-panel'] as const;
  const panelButtons: Record<string, string> = { 'places-panel': 'places', 'journal-panel': 'journal', 'save-panel': 'save' };
  let lastPanelButton: HTMLElement | null = null;
  const closePanels = (returnFocus = true) => {
    for (const id of panelIds) {
      $(id).hidden = true;
      $(panelButtons[id]!).setAttribute('aria-expanded', 'false');
    }
    root.classList.remove('panel-open');
    if (returnFocus) lastPanelButton?.focus();
  };
  const openPanel = (id: typeof panelIds[number]) => {
    const panel = $(id);
    const opening = panel.hidden;
    closePanels(false);
    if (!opening) return;
    lastPanelButton = $(panelButtons[id]!);
    panel.hidden = false;
    lastPanelButton.setAttribute('aria-expanded', 'true');
    root.classList.add('panel-open');
    panel.querySelector<HTMLElement>('button, select, input')?.focus();
  };
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelIds.some((id) => !$(id).hidden)) {
      e.preventDefault();
      closePanels();
    }
  });

  // Location picker built on first open so picker photos lazy-load and
  // phone-low first load carries none of them.
  let placesBuilt = false;
  $('places').onclick = () => {
    const panel = $('places-panel');
    if (!placesBuilt) {
      placesBuilt = true;
      panel.innerHTML = '<div class="panel-head"><h2>Townsville fishing places</h2><button id="places-close" type="button">Close</button></div><p class="places-note">Real spots, game-simplified fish. Check current Queensland rules and signs before fishing for real.</p>' +
        LOCATIONS.map((l) => `
        <article class="place-card" data-place="${l.id}">
          ${l.image ? `<img loading="lazy" src="./assets/places/${l.image}" alt="Photo: ${l.name}">` : `<div class="place-illustrated" aria-hidden="true">${l.style}</div>`}
          <h3>${l.name}</h3>
          <p>${l.description}</p>
          <p><strong>Fish:</strong> ${l.speciesNote}</p>
          <p><strong>Take care:</strong> ${l.safety}</p>
          <p class="place-credit">${l.imageCredit}</p>
          <button data-travel="${l.id}" type="button">Fish here</button>
        </article>`).join('');
      panel.querySelectorAll('[data-travel]').forEach((b) => {
        (b as HTMLElement).onclick = () => { hooks.travel((b as HTMLElement).dataset.travel!); closePanels(false); };
      });
      ($('places-close')).onclick = () => closePanels();
    }
    openPanel('places-panel');
  };

  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const renderJournal = () => {
    const best = new Map<string, { kg: number; cm: number; place: string }>();
    for (const entry of game.journal) {
      if (!best.has(entry.name) || entry.kg > best.get(entry.name)!.kg) best.set(entry.name, entry);
    }
    const catches = game.journal.length
      ? `<ul>${game.journal.slice(0, 30).map((e) => `<li><strong>${escapeHtml(e.name)}</strong> · ${e.cm} cm · ${e.kg} kg · ${escapeHtml(e.place)}</li>`).join('')}</ul>`
      : '<p>No catches yet. The first fish will start the journal.</p>';
    const notes = game.notes.length
      ? `<ul>${game.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`
      : '<p>No field notes yet.</p>';
    const places = LOCATIONS.filter((l) => game.discoveredLocations.includes(l.id)).map((l) => l.name).join(' · ');
    const species = game.discoveredSpecies.length ? game.discoveredSpecies.join(' · ') : 'None yet';
    const bestText = best.size
      ? [...best.entries()].map(([name, e]) => `${name} ${e.cm} cm / ${e.kg} kg`).join(' · ')
      : 'No best fish yet';
    $('journal-content').innerHTML = `
      <section><h3>${escapeHtml(game.quest.title)}</h3><p>${game.quest.done ? '✓ ' : ''}${escapeHtml(game.quest.text)}</p></section>
      <section><h3>Catches (${game.journal.length})</h3>${catches}</section>
      <section><h3>Best fish</h3><p>${escapeHtml(bestText)}</p></section>
      <section><h3>Species found</h3><p>${escapeHtml(species)}</p></section>
      <section><h3>Places found</h3><p>${escapeHtml(places)}</p></section>
      <section><h3>Field notes</h3>${notes}</section>`;
  };
  $('journal').onclick = () => { renderJournal(); openPanel('journal-panel'); };
  $('journal-close').onclick = () => closePanels();

  $('catch').onclick = hooks.dismiss;
  $('catch-keep').onclick = (e) => { e.stopPropagation(); hooks.dismiss(); };
  const hapticsToggle = $('toggle-haptics') as HTMLInputElement;
  const voiceToggle = $('toggle-voice') as HTMLInputElement;
  const ambienceToggle = $('toggle-ambience') as HTMLInputElement;
  const motionSelect = $('pref-motion') as HTMLSelectElement;
  const largeTextToggle = $('pref-large-text') as HTMLInputElement;
  const contrastToggle = $('pref-high-contrast') as HTMLInputElement;
  const syncToggles = () => {
    const f = hooks.feedbackSettings();
    hapticsToggle.checked = f.haptics; voiceToggle.checked = f.voice; ambienceToggle.checked = f.ambience;
    const prefs = hooks.uiPrefs();
    motionSelect.value = prefs.reducedMotion === null ? 'device' : prefs.reducedMotion ? 'reduce' : 'full';
    largeTextToggle.checked = prefs.largeText;
    contrastToggle.checked = prefs.highContrast;
  };
  const emitFeedback = () => hooks.setFeedback({ haptics: hapticsToggle.checked, voice: voiceToggle.checked, ambience: ambienceToggle.checked });
  const emitPrefs = () => hooks.setUiPrefs({
    reducedMotion: motionSelect.value === 'device' ? null : motionSelect.value === 'reduce',
    largeText: largeTextToggle.checked,
    highContrast: contrastToggle.checked,
  });
  syncToggles();
  hapticsToggle.onchange = emitFeedback;
  voiceToggle.onchange = emitFeedback;
  ambienceToggle.onchange = emitFeedback;
  motionSelect.onchange = emitPrefs;
  largeTextToggle.onchange = emitPrefs;
  contrastToggle.onchange = emitPrefs;
  const saveConfirm = $('save-confirm');
  $('save').onclick = () => { syncToggles(); saveConfirm.hidden = true; openPanel('save-panel'); };
  $('save-close').onclick = () => { saveConfirm.hidden = true; closePanels(); };
  $('save-reset').onclick = () => {
    saveConfirm.hidden = false;
    ($('save-reset-cancel') as HTMLButtonElement).focus();
  };
  $('save-reset-cancel').onclick = () => { saveConfirm.hidden = true; };
  $('save-reset-confirm').onclick = () => {
    hooks.resetSave();
    saveConfirm.hidden = true;
    closePanels(false);
    syncToggles();
  };

  // First-time contextual hints: one at a time, dismissible, persisted.
  let dismissedHints: string[] = [];
  try { dismissedHints = parseDismissedHints(JSON.parse(localStorage.getItem(CONTEXT_HINTS_KEY) ?? '[]')); } catch { dismissedHints = []; }
  let currentHintId = '';
  $('context-hint-dismiss').onclick = () => {
    if (!currentHintId) return;
    dismissedHints = [...new Set([...dismissedHints, currentHintId])];
    try { localStorage.setItem(CONTEXT_HINTS_KEY, JSON.stringify(dismissedHints)); } catch { /* private mode: hint still hides now */ }
    currentHintId = '';
    $('context-hint').hidden = true;
  };

  ($('drag') as HTMLInputElement).oninput = () => { game.drag = Number(($('drag') as HTMLInputElement).value); };
  const qsel = $('quality') as HTMLSelectElement;
  qsel.value = hooks.currentQuality();
  qsel.onchange = () => hooks.quality(qsel.value as 'low' | 'medium' | 'high' | 'cinematic');

  const els = {
    place: $('place'), cond: $('cond'), conditionChip: $('condition-chip'), hint: $('hint'), tide: $('tide'), wind: $('wind'),
    needle: $('compass').querySelector('b') as HTMLElement,
    prompt: $('prompt'), msg: $('msg'), quest: $('quest'), questTitle: $('quest-title'), questText: $('quest-text'),
    contextHint: $('context-hint'), contextHintText: $('context-hint-text'),
    fight: $('fight'), ten: $('ten'), tensionMeter: $('tension-meter'), tensionLabel: $('tension-label'), fightDistance: $('fight-distance'),
    drag: $('drag') as HTMLInputElement, dragValue: $('drag-value'),
    power: $('power'), powerBar: $('power').firstElementChild as HTMLElement,
    catch: $('catch'), catchPhoto: $('catch-photo'), catchText: $('catch-text'),
    under: $('under'), cast: $('cast'), reel: $('reel'), kayak: $('kayak'), talk: $('talk'),
    saveStatus: $('save-status'), quality: qsel, commentary: $('commentary'),
  };
  // Quest starts open on desktop, folded on phones so the world leads.
  (els.quest as HTMLDetailsElement).open = window.innerWidth > 700 && window.innerHeight > 500;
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
    if (written.get(k) !== v) { written.set(k, v); el.classList.toggle('on', on); el.setAttribute('aria-pressed', v === '1' ? 'true' : 'false'); }
  };

  let commentaryTimer = 0;
  return {
    showCommentary(text: string, bite: boolean) {
      const el = $('commentary');
      el.textContent = text;
      el.hidden = false;
      el.classList.toggle('bite', bite);
      window.clearTimeout(commentaryTimer);
      commentaryTimer = window.setTimeout(() => { el.hidden = true; }, bite ? 2600 : 2100);
    },
    sync() {
      const storm = hooks.storm?.() ?? false;
      const atmo = game.atmosphere;
      const summary = conditionSummary({
        location: game.location.name,
        hour: game.clock.hour,
        weather: storm ? 'storm' : game.clock.weather,
        flow: game.clock.flow,
        windSpeed: atmo.windSpeed * (storm ? 1.5 : 1),
        biteHint: game.biteHint,
        bait: atmo.bait,
        mode: game.mode,
        under: game.under,
      });
      root.dataset.phase = game.phase;
      root.dataset.mode = game.mode;
      root.dataset.under = game.under ? '1' : '0';
      setText('place', els.place, `· ${summary.placeLine}`);
      setText('cond', els.cond, summary.weatherLine);
      setText('conditionChip', els.conditionChip, summary.fishingLine);
      if (els.conditionChip.dataset.level !== summary.fishingLevel) els.conditionChip.dataset.level = summary.fishingLevel;
      if (els.conditionChip.getAttribute('aria-label') !== summary.ariaLabel) els.conditionChip.setAttribute('aria-label', summary.ariaLabel);
      setText('hint', els.hint, game.mode === 'kayak' ? 'Kayak' : 'On foot');
      setText('tide', els.tide, game.clock.flow > .25 ? 'Tide making' : game.clock.flow < -.25 ? 'Tide running out' : 'Slack water');
      setText('wind', els.wind, storm ? 'Gale' : game.clock.rain ? 'Wind rising' : 'Light breeze');
      setStyle('needle', els.needle, 'transform', `rotate(${Math.round(game.clock.flow * 70)}deg)`);
      setText('prompt', els.prompt, fightPrompt(game));
      setText('msg', els.msg, game.message);
      setText('questTitle', els.questTitle, (game.quest.done ? '✓ ' : '') + game.quest.title);
      setText('questText', els.questText, game.quest.text);
      setText('saveStatus', els.saveStatus, hooks.saveStatus());
      if (document.activeElement !== els.quality && els.quality.value !== hooks.currentQuality()) {
        els.quality.value = hooks.currentQuality();
      }

      const nearKayak = game.location.id === 'saltwake' && Math.hypot(game.x - game.kayakX, game.z - game.kayakZ) < 4.2;
      const nearTalk = game.strangerNear || (game.location.id === 'saltwake' && Math.hypot(game.x + 10, game.z - 16) < 4.5);
      const nibbling = game.phase === 'present' && game.fish.some((f) => f.alive && f.mind === 'investigate' && f.interest > .48);
      const hint = contextHint({
        phase: game.phase,
        mode: game.mode,
        under: game.under,
        nearKayak,
        nearTalk,
        journalCount: game.journal.length,
        discoveredPlaces: game.discoveredLocations.length,
        biteStage: nibbling ? 'nibble' : '',
      }, dismissedHints);
      currentHintId = hint?.id ?? '';
      setHidden('contextHint', els.contextHint, !hint || game.phase === 'landed');
      if (hint) setText('contextHint', els.contextHintText, hint.text);

      setHidden('fight', els.fight, game.phase !== 'fight');
      if (game.fight) {
        const t = game.fight.tension / game.fight.limit;
        const pct = Math.min(100, Math.round(t * 100));
        setStyle('ten', els.ten, 'width', pct + '%');
        setStyle('ten', els.ten, 'background', t > .95 ? '#d23b2f' : t > .72 ? '#e0a100' : '#7fd6b2');
        if (els.tensionMeter.getAttribute('aria-valuenow') !== String(pct)) els.tensionMeter.setAttribute('aria-valuenow', String(pct));
        setText('tensionLabel', els.tensionLabel, tensionLabel(t));
        setText('fightDistance', els.fightDistance, `${game.fight.dist.toFixed(1)} m`);
        if (document.activeElement !== els.drag && Math.abs(Number(els.drag.value) - game.drag) > 0.001) els.drag.value = String(game.drag);
      }
      setText('dragValue', els.dragValue, game.drag.toFixed(1));
      setHidden('power', els.power, game.phase !== 'charging');
      if (game.phase === 'charging') {
        const pct = Math.round(game.power * 100);
        setStyle('powerBar', els.powerBar, 'width', pct + '%');
        if (els.power.getAttribute('aria-valuenow') !== String(pct)) els.power.setAttribute('aria-valuenow', String(pct));
      }
      setHidden('catch', els.catch, game.phase !== 'landed');
      root.classList.toggle('landed', game.phase === 'landed');
      if (game.lastCatch) {
        const c = game.lastCatch;
        const src = `./assets/fish/${c.photo}`;
        if ((els.catchPhoto as HTMLImageElement).getAttribute('src') !== src) {
          (els.catchPhoto as HTMLImageElement).src = src;
          (els.catchPhoto as HTMLImageElement).alt = `Photo of a real ${c.name}`;
        }
        setText('catch', els.catchText, `${c.name} · ${c.cm} cm · ${c.kg} kg · ${c.place}. ${c.latin}. ${c.habitat}. ${c.fact} Photo: ${c.credit} (Wikimedia Commons).`);
      }
      const underLabel = game.under ? 'Come up' : 'Look under';
      if (written.get('underLabel') !== underLabel) {
        written.set('underLabel', underLabel);
        els.under.innerHTML = `<i class="ico under"></i><span>${underLabel}</span>`;
        els.under.setAttribute('aria-label', game.under ? 'Come up to the surface' : 'Look under the water');
      }
      const castLabel = game.phase === 'bite' ? 'Strike' : 'Cast';
      if (written.get('castLabel') !== castLabel) {
        written.set('castLabel', castLabel);
        const span = els.cast.querySelector('span');
        if (span) span.textContent = castLabel;
      }
      setOn('cast', els.cast, game.phase === 'charging' || game.phase === 'bite');
      setOn('reel', els.reel, game.reel || game.phase === 'fight');
      setOn('kayak', els.kayak, game.mode === 'kayak' || nearKayak);
      setOn('talk', els.talk, nearTalk);
      setOn('under', els.under, game.under);
    },
  };
}
