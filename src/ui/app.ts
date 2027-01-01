/** The Windows 95 shell around the game, plus input. Holds no game state of its own. */
import { Game, type GameEvent } from '../sim/game';
import { HOOKS, LEADERS, LINES, REELS, RODS, SIZES, TECH, type Rig } from '../data/tackle';
import { freshSave } from '../persist/schema';
import { writeSave } from '../persist/store';
import { Announcer } from '../audio/announcer';
import { LINES as CALLS } from '../audio/lines';
import { Sound } from '../audio/sound';
import { CHEERS, cheerFor, Deck, Helper, moodFor } from '../audio/helper';
import { FISH_FACTS, PLACE_FACTS, WELCOMES } from '../data/facts';
import { species } from '../data/fish';
import { photoOf } from '../data/photos';
import { thumb } from '../render/portrait';
import { PondScene } from '../render/PondScene';
import { ANNOUNCER, APPS, RESET_CONFIRM, renderWindow, type AppId } from './windows';
import type { RodPos } from '../sim/fight';
import type { Vessel } from '../data/locations';
import { moonName } from '../sim/environment';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const RIGS: [keyof Rig, string, Record<string, { name: string; level?: number }>][] = [
  ['tech', 'Technique', TECH], ['size', 'Lure size', SIZES], ['rod', 'Rod', RODS], ['reel', 'Reel', REELS], ['line', 'Line', LINES], ['leader', 'Leader', LEADERS], ['hook', 'Hook', HOOKS]];

/** What the shell needs from whatever draws the water. */
export interface Scene { say(text: string, secs?: number): void; effect(type: string): void; startLeap(): number; showCard(c: HTMLCanvasElement, name: string): void; frame(real: number): void }
export interface Parts { scene?: (host: HTMLElement, game: () => Game, still: () => boolean) => Scene; write?: typeof writeSave; /** the last icon on the menu: a way to another page */ link?: { icon: string; name: string; href: string }; /** where the recordings are, if they are not inside the page */ voice?: string }

export function startApp(root: HTMLElement, game: Game, parts: Parts = {}): void {
  const sound = new Sound(), helper = new Helper(), announcer = new Announcer(() => sound.voice(), (on) => sound.duck(on), parts.voice); helper.recorder = announcer; let warmed = false;
  const wake = () => { sound.unlock(); helper.unlock(); if (!warmed && sound.voice() && !announcer.waiting) { warmed = true; announcer.warm([...CALLS.bite, ...CALLS.biteRare]); } };
  /* facts come round like the cheers: all of them before any repeat */
  const decks = new Map<string, Deck>(), fact = (book: Record<string, readonly string[]>, key: string) => { let d = decks.get(key); if (!d) { if (!book[key]) return ''; decks.set(key, d = new Deck(book[key]!)); } return d.next(); };
  /** What a coin or unlock event should sound like: only the button that caused it knows. */
  let coinCue = 'knot', payout = 0, shown = -1, chat = { fight: null as unknown, at: 0, wait: 0, next: 0 };
  let idle = 0, hinted = false, greeted = false, cuedBite: unknown = null, wasPhase = '';
  let open: AppId = 'fish', knotStart = 0, lastPhase = '', lastSave = 0, lastHud = 0;
  root.innerHTML = `
<nav class="icons">${(Object.keys(APPS) as AppId[]).map((k) => `<button class="icon" data-app="${k}"><span>${APPS[k][0]}</span>${APPS[k][1]}</button>`).join('')}${parts.link ? `<a class="icon" id="otherPage" href="${parts.link.href}"><span>${parts.link.icon}</span>${parts.link.name}</a>` : ''}</nav>
<main class="window" id="fishWin">
  <div class="titlebar"><span id="title"></span></div>
  <div class="hudline" id="env"></div>
  <div id="stage" class="inset"></div>
  <div class="body">
    <div class="status inset" id="status" aria-live="polite">Hold the big button, then let go to cast.</div>
    <div id="castRow"><button class="primary hold wide" id="cast">🎣 HOLD TO CAST</button>
      <div class="row"><label class="slide">Angle <input type="range" id="angle" min="10" max="65" value="34"></label><label class="slide">Aim left / right <input type="range" id="aim" min="-100" max="100" value="0"></label></div></div>
    <div id="workRow" hidden><div class="row"><button class="primary hold grow" id="wind">⟲ WIND</button><button class="primary" id="twitch">⚡ Twitch</button><button class="primary" id="strike">❗ STRIKE</button></div>
      <div class="row"><label class="slide">Retrieve / boat speed <input type="range" id="speed" min="10" max="100" value="35"></label><button id="cancel">Wind in</button></div></div>
    <div id="fightRow" hidden><div class="bar inset"><div id="tFill"></div></div><div class="muted" id="fightInfo"></div>
      <div class="rods"><button data-rod="left">◀ Side</button><button data-rod="up">▲ Up</button><button data-rod="low">▼ Low</button><button data-rod="right">Side ▶</button></div>
      <div class="row"><button class="primary hold grow" id="reel">⟲ REEL</button><button class="primary" id="net">🥅 Net</button></div>
      <label class="slide">Drag <b id="dragVal"></b><input type="range" id="drag" min="0.3" max="10" step="0.1"></label><b id="hint"></b></div>
    <details id="prep" open><summary>Tackle box</summary><div class="prep">${RIGS.map(([k, label]) => `<label>${label}<select data-rig="${k}"></select></label>`).join('')}<label>Knot <b id="knotVal"></b><button id="knot">Tie knot</button></label></div>
      <div class="bar inset knot" id="knotBar" hidden><i id="knotMark"></i></div><div class="muted" id="help"></div></details>
  </div>
</main>
<div id="card"></div>
<section class="window app" id="appWin" hidden><div class="titlebar"><span id="appTitle"></span><button id="close" aria-label="Close window">✕</button></div><div class="body" id="appBody"></div><div id="appCaption" hidden></div></section>
<footer class="taskbar"><button id="start"><b>🪟 Start</b></button><button id="task" class="pressed">🎣 Fishing</button><span class="tray"><span id="coins"></span> · <span id="clock"></span></span></footer>`;

  const reducedQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const still = () => !game.save.settings.motion || !!reducedQuery?.matches;
  const scene: Scene = parts.scene ? parts.scene($('stage'), () => game, still) : new PondScene($('stage'), () => game, still);

  const fillRigs = () => RIGS.forEach(([key, , table]) => {
    const el = root.querySelector<HTMLSelectElement>(`[data-rig="${key}"]`)!;
    el.innerHTML = Object.entries(table).map(([k, v]) => `<option value="${k}" ${(v.level ?? 1) > game.level ? 'disabled' : ''}>${v.name}${(v.level ?? 1) > game.level ? ` (level ${v.level})` : ''}</option>`).join('');
    el.value = game.save.rig[key] as string;
  });
  const save = () => { game.save.lastSeen = Date.now(); (parts.write ?? writeSave)(game.save); };
  /* captions: the message box while fishing, a strip under any other window */
  helper.caption = (text) => { if (open === 'fish') $('status').textContent = text; else { $('appCaption').hidden = false; $('appCaption').textContent = text; } };
  /* pictures are painted a few at a time so the window opens at once */
  let painting = 0;
  const paintPictures = () => {
    cancelAnimationFrame(painting);
    const todo = [...document.querySelectorAll<HTMLCanvasElement>('#appBody canvas[data-fish]')];
    const step = () => { for (const c of todo.splice(0, 2)) {
      const locked = c.dataset.locked !== undefined, t = thumb(species(c.dataset.fish!), locked), g = c.getContext('2d')!; c.width = t.width; c.height = t.height; g.drawImage(t, 0, 0);
      /* a caught fish shows its real photo; the drawing stays if the photo cannot load */
      const p = locked ? null : photoOf(c.dataset.fish!); if (!p) continue;
      const img = new Image(); img.onload = () => { const k = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; g.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h); }; img.src = p.src;
    } if (todo.length) painting = requestAnimationFrame(step); };
    step();
  };
  const hear = (el: HTMLElement) => helper.say(el.dataset.say!, 'result', true);
  const INTRO: Partial<Record<AppId, () => string>> = {
    map: () => 'Map. Tap a place to hear about it.', shop: () => `Tackle shop. You have ${game.save.coins} coins. Tap something to hear about it.`,
    journal: () => { const n = Object.keys(game.save.caught).length; return `Journal. ${n ? `You have found ${n} kind${n > 1 ? 's' : ''} of fish.` : 'Catch a fish to start your collection.'}`; }, career: () => `Career. You are level ${game.level}.`, guide: () => 'Fishing guide.', settings: () => 'Settings.' };
  const showApp = (id: AppId, fresh = false) => {
    if (fresh) sound.play(id === 'journal' ? 'page' : 'click');
    if (fresh || id === 'fish') { helper.stop(); $('appCaption').hidden = true; }
    idle = 0; open = id; game.controls.wind = false;
    $('appWin').hidden = id === 'fish';
    if (id !== 'fish') { $('appTitle').textContent = `${APPS[id][0]} ${APPS[id][1]}`; const top = fresh ? 0 : $('appBody').scrollTop; $('appBody').innerHTML = renderWindow(id, game); $('appBody').scrollTop = top; paintPictures(); if (fresh) helper.say(INTRO[id]!()); }
  };

  const hold = (id: string, down: () => void, up: () => void) => {
    const el = $(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } down(); });
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  hold('cast', () => game.castStart(), () => game.castRelease());
  for (const id of ['wind', 'reel']) hold(id, () => (game.controls.wind = true), () => (game.controls.wind = false));
  $('twitch').onclick = () => game.twitch();
  /* on touch, not on release, so the reaction counts from the tap */
  $('strike').addEventListener('pointerdown', () => game.strike());
  $('strike').addEventListener('click', (e) => { if (e.detail === 0) game.strike(); });
  $('cancel').onclick = () => game.reset('Wound in. Cast again.');
  $('net').onclick = () => game.net();
  $('close').onclick = () => showApp('fish');
  $('task').onclick = $('start').onclick = () => showApp('fish');
  $('knot').onclick = () => {
    if (!knotStart) { knotStart = performance.now(); $('knot').textContent = 'Cinch it!'; $('knotBar').hidden = false; return; }
    game.tieKnot(1 - Math.abs(Math.sin((performance.now() - knotStart) / 250))); knotStart = 0; $('knot').textContent = 'Tie knot'; $('knotBar').hidden = true;
  };
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'vol95') { game.save.settings.volume = sound.volume = +t.value / 100; return; }
    if (t.id === 'angle') game.controls.angle = +t.value; else if (t.id === 'aim') game.controls.aim = +t.value / 100;
    else if (t.id === 'speed') game.controls.speed = +t.value / 100; else if (t.id === 'drag') game.controls.drag = +t.value;
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.rig) { const k = t.dataset.rig as keyof Rig; game.setRig(k, t.value as never); fillRigs(); save(); const now = game.save.rig[k] as string, row = RIGS.find((r) => r[0] === k)!; helper.say(`${row[1]}: ${row[2][now]!.name}.${k === 'tech' ? ' ' + TECH[game.save.rig.tech].help : ''}`, 'info', true); }
    if (t.dataset.set) { game.save.settings[t.dataset.set as 'sound'] = t.checked; save();
      if (t.dataset.set === 'voice') { helper.on = t.checked; if (t.checked) helper.say('Voice help is on.', 'result', true); else { helper.stop(); helper.caption('Voice help is off.', 'info'); } }
      else helper.say(`${{ sound: 'Sound', ambience: 'Background sounds', assist: 'Assisted fishing', motion: 'Water animation' }[t.dataset.set as 'sound']} ${t.checked ? 'on' : 'off'}.`, 'info', true); }
    if (t.id === 'vol95') { sound.volume = game.save.settings.volume; sound.play('splash', { dist: 30 }); save(); }
    if (t.id === 'voice95') { const own = t.value === ANNOUNCER; game.save.settings.announcer = helper.recorded = own; if (!own) { game.save.settings.voiceName = t.value; helper.setVoice(t.value); } save(); helper.say("G'day! This is my new voice. How do I sound?", 'result', true); }
    if (t.id === 'speed95') { game.save.settings.slow = helper.slow = t.value === 'slow'; save(); helper.say(helper.slow ? 'I will talk slowly.' : 'I will talk at normal speed.', 'result', true); }
  });
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const read = (e.target as HTMLElement).closest<HTMLElement>('[data-say]');
    if (b?.dataset.hear !== undefined && read) return hear(read);
    /* a button you cannot afford is switched off, so the tap lands on its card: give it a dull thunk, then the card still reads itself aloud */
    if (!b) { const off = [...(read?.querySelectorAll<HTMLButtonElement>('button:disabled') ?? [])].find((x) => { const q = x.getBoundingClientRect(); return e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom; }); if (off?.dataset.act && off.textContent !== 'Owned') sound.play('nope'); }
    if (!b) { const line = open === 'guide' && !(e.target as HTMLElement).closest('a') ? (e.target as HTMLElement).closest('li,p,.entry')?.textContent : ''; if (read) hear(read); else if (line) helper.say(line, 'result', true); return; }
    if (b.dataset.app) return showApp(b.dataset.app as AppId, true);
    if (b.dataset.rod) { sound.play('click'); game.controls.rod = b.dataset.rod as RodPos; return; }
    const act = b.dataset.act, arg = b.dataset.arg ?? '';
    /* buttons with a sound of their own stay out of this */
    if (!['cast', 'wind', 'reel', 'strike', 'twitch', 'knot'].includes(b.id) && !['keep', 'release', 'travel', 'unlock', 'buy', 'vessel'].includes(act ?? '')) sound.play('click');
    if (!act) return;
    if (act === 'voicetest') { helper.say('G\'day! I am your fishing helper.', 'result', true); return; }
    if (act === 'keep' || act === 'release') { const before = game.save.coins; helper.stop(); game.settle(act === 'keep'); payout = game.save.coins - before; if (payout) coinCue = 'coins'; else sound.play('click'); save(); return; }
    if (act === 'travel' && game.travel(arg)) { save(); return showApp('fish'); }
    if (act === 'unlock') { if (game.unlock(arg)) coinCue = 'gate'; else sound.play('nope'); }
    if (act === 'buy') { const ok = game.buyUpgrade(arg as never); sound.play(ok ? 'buy' : 'nope'); if (ok) coinCue = 'buy'; }
    if (act === 'vessel') sound.play(game.buyVessel(arg as Vessel) ? 'buy' : 'nope');
    if (act === 'tourney') { game.startTournament(); return showApp('fish'); }
    if (act === 'tank') { const n = $<HTMLSelectElement>('tankFish').value, c = $<HTMLSelectElement>('tankSize').value as 'trophy'; showApp('fish'); game.reset(); game.hookTank(n, c); return; }
    if (act === 'reset' && b.textContent !== RESET_CONFIRM) { b.textContent = RESET_CONFIRM; helper.say(RESET_CONFIRM + '.', 'result', true); return; }
    if (act === 'reset') { game.save = freshSave(Date.now()); game.reset(); game.travel('pond'); fillRigs(); }
    save(); showApp(open);
  });
  document.addEventListener('pointerdown', () => {
    wake();
    /* say hello once, unless they are already busy with something */
    if (!greeted) { greeted = true; setTimeout(() => { if (open === 'fish' && game.phase === 'ready' && !helper.talking) helper.say('Welcome to Fishing 95! Hold the big button, then let go to cast.', 'info', false, undefined, 'show'); }, 700); }
  });
  document.addEventListener('keydown', (e) => {
    wake(); greeted = true;
    if (e.repeat || open !== 'fish' || /SELECT|INPUT/.test((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); if (game.phase === 'ready') game.castStart(); else if (game.phase === 'bite') game.strike(); else game.controls.wind = true; }
    else if (k === 't') game.twitch(); else if (k === 'n') game.net();
    else { const r = ({ arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'low' } as Record<string, RodPos>)[k]; if (r && game.phase === 'fight') { e.preventDefault(); game.controls.rod = r; } }
  });
  document.addEventListener('keyup', (e) => { if (e.key === ' ') { game.castRelease(); game.controls.wind = false; } });
  window.addEventListener('blur', () => (game.controls.wind = false));
  window.addEventListener('pagehide', save);

  let cheer = '', news: string[] = [], waiting = false;
  const card = () => {
    const c = game.lastCatch!;
    const metre = c.fish.name === 'Barramundi' && c.fish.cm >= 100;
    const shot = photoOf(c.fish.name);
    /* a new species always comes with a fact; after that, about one catch in three */
    const know = c.firstEver || Math.random() < 1 / 3 ? fact(FISH_FACTS, c.fish.name) : '';
    $('card').innerHTML = `<div class="window catch"><div class="titlebar"><span>${metre ? '🏆 METRE BARRA' : c.firstEver ? '✨ New species' : '🎉 Landed'}</span></div><div class="body"><div class="cheer">${cheer}</div>${shot ? `<img class="photo" src="${shot.src}" alt="Photo of a ${shot.of}"><div class="credit">Photo${shot.standIn ? ` of a real ${shot.of}` : ''}: ${shot.by}, ${shot.licence}</div>` : ''}<canvas id="catchFish" role="img" aria-label="${c.fish.name}"></canvas>
<b class="name">${c.fish.name}</b><div class="size">${c.fish.cm} cm · ${c.fish.kg < 1 ? c.fish.kg.toFixed(2) : c.fish.kg.toFixed(1)} kg${c.tank ? '' : ` · 🪙 ${c.verdict.keep ? c.value : Math.round(c.value * .8)}`}</div><div class="muted">${c.fish.label} · ${c.secs}s · ${c.jumps} jumps · ${c.runs} runs · peak ${c.peak.toFixed(1)} kg${c.record ? ' · ⭐ personal best' : ''}</div>
<p>${c.tank ? 'Test tank: not recorded.' : c.verdict.why}</p>${know ? `<p class="fact">💡 ${know}</p>` : ''}${c.tank ? '<button data-act="release">OK</button>' : `<div class="row">${c.verdict.keep ? `<button data-act="keep">Keep · ${c.value}</button>` : ''}<button data-act="release">Release · ${Math.round(c.value * .8)} + XP</button></div>`}</div></div>`;
    const size = `${c.fish.cm} cm`, pay = Math.round(c.value * .8), line = `You caught ${/^The /.test(c.fish.name) ? '' : /^[AEIOU]/.test(c.fish.name) ? 'an ' : 'a '}${c.fish.name}! ${size} long. ${c.tank ? '' : c.verdict.keep ? `Keep it for ${c.value} coins, or let it go for ${pay} coins.` : `${c.verdict.why} You get ${pay} coins.`}`;
    const again = document.createElement('button'); again.textContent = '🔊'; again.setAttribute('aria-label', 'Hear it again'); again.dataset.hear = ''; again.id = 'hearCatch';
    const box = $('card').querySelector<HTMLElement>('.catch')!; box.dataset.say = line; box.querySelector('.titlebar')!.append(again);
    helper.say(line, 'result', false, `${c.fish.name}, ${size}.`); waiting = false; news.splice(0).forEach((n) => helper.say(n, 'result')); if (know) helper.say(`${CHEERS.fact.next()} ${know}`, 'result', false, '', 'show');
    const photo = $('card').querySelector<HTMLImageElement>('img.photo');
    if (photo) { photo.onload = () => ($('catchFish').hidden = true); photo.onerror = () => { photo.nextElementSibling?.remove(); photo.remove(); }; }
    scene.showCard($<HTMLCanvasElement>('catchFish'), c.fish.name);
  };

  const hud = () => {
    const e = game.env, f = game.fight, p = game.phase, rig = game.save.rig;
    const h = `${String(Math.floor(e.hour)).padStart(2, '0')}:${String(Math.floor((e.hour % 1) * 60)).padStart(2, '0')}`;
    $('title').textContent = `🎣 Pond.exe — ${game.loc.name}`;
    $('env').innerHTML = `<span>🕒 ${h}</span><span>${{ clear: '☀️', cloudy: '⛅', overcast: '☁️', rain: '🌧️', storm: '⛈️' }[e.weather]} ${e.wind.speed} km/h</span><span>🌊 ${game.loc.water === 'tidal' ? (e.flow > .2 ? 'rising' : e.flow < -.2 ? 'falling' : 'slack') : 'fresh'} ${e.temp}°</span><span title="${moonName(e.moon)}">🌙 ${moonName(e.moon)}</span><span>${game.event ? '⚡ ' + game.event.name : game.tournament ? `🏁 ${Math.ceil(game.tournament.left)}s ${game.tournament.score}cm` : game.conditions()}</span>`;
    /* pay-outs count up with the coin sound; anything else changes at once */
    const purse = game.save.coins; if (shown < 0 || purse <= shown || purse - shown > payout || !payout) { shown = purse; payout = 0; } else { const left = purse - shown; shown = left < 1 ? purse : Math.min(purse, shown + Math.max(1, Math.ceil(left * .3))); }
    $('coins').textContent = `🪙 ${shown}`; $('clock').textContent = `Lv ${game.level}`;
    $('castRow').hidden = !(p === 'ready' || p === 'charging'); $('workRow').hidden = !(p === 'present' || p === 'bite'); $('fightRow').hidden = p !== 'fight';
    $('prep').hidden = p !== 'ready' && p !== 'charging';
    $('cast').textContent = p === 'charging' ? 'RELEASE!' : '🎣 HOLD TO CAST';
    $('help').textContent = TECH[rig.tech].help; $('knotVal').textContent = Math.round(rig.knot * 100) + '%';
    if (f) {
      const t = f.tension / f.limit, fill = $('tFill');
      fill.style.width = Math.min(100, t * 100) + '%'; fill.style.background = t > .85 ? '#d00' : t > .6 ? '#e08a00' : t < .1 ? '#888' : '#1a7a1a';
      $('fightInfo').textContent = `Tension ${f.tension.toFixed(1)}/${f.limit.toFixed(1)} kg (${f.weakest}) · ${Math.round(f.dist)} m · fish ${f.stamina > .65 ? 'fresh' : f.stamina > .35 ? 'tiring' : f.stamina > .15 ? 'worn' : 'beaten'}${f.wear > .05 ? ` · leader ${Math.round(f.wear * 100)}% chewed` : ''}${f.slipping ? ' · DRAG RUNNING' : ''}`;
      $('dragVal').textContent = ` ${game.controls.drag.toFixed(1)} kg`;
      $<HTMLButtonElement>('net').disabled = !f.canNet;
      root.querySelectorAll<HTMLElement>('[data-rod]').forEach((b) => b.classList.toggle('pressed', b.dataset.rod === game.controls.rod));
      $('hint').textContent = !game.save.settings.assist ? '' : f.canNet && f.stamina < .5 ? 'Net it now.' : f.inSnag ? 'Let go of REEL and wait.' : f.beh === 'jump' ? 'Tap ▼, stop winding.' : f.beh === 'structure' ? 'Tap ' + (f.side > 0 ? '◀' : '▶') : f.slipping ? 'Let it run.' : 'Hold REEL.';
    }
  };

  const SHOUT: Record<string, string> = { 'fight:jump': 'JUMPING! DROP THE ROD ▼', 'fight:run': 'Running! Let the drag work.', 'fight:shake': 'Head shakes. Keep it tight.', 'fight:charge': 'Swimming at you. Wind!', 'fight:snagged': 'In the snags! Stop winding, ease the drag.', 'fight:free': 'It swam out!', 'fight:surge': 'Surge!' };
  /** One game event, one sound. */
  const noise = (ev: GameEvent, early: boolean) => {
    const t = ev.type, dist = game.landing?.dist, c = game.lastCatch;
    if (t === 'cast' || t === 'splash') sound.play(t, { dist });
    else if (t === 'strike') { if (!early) sound.play('bite', { rarity: game.bite?.agent.sp.rarity }); } /* struck at the same instant: the thunk is enough */
    else if (t === 'nibble' || t === 'boof' || t === 'boil' || t === 'twitch' || t === 'level') sound.play(t);
    else if (t === 'hooked') sound.play('hooked', { big: ev.big });
    else if (t === 'lost') sound.play('miss');
    else if (t === 'landed' && c) { sound.play('catch', { rarity: c.agent.rarity }); if (c.record) sound.play('record'); }
    else if (t === 'coin') { if (coinCue === 'buy') sound.play('level'); else if (coinCue === 'coins') sound.play('coins', { coins: payout }); else sound.play('knot'); coinCue = 'knot'; }
    else if (t === 'unlock') { sound.play(coinCue === 'gate' ? 'unlock' : 'level'); coinCue = 'knot'; }
    else if (t === 'travel') sound.play('travel');
    else if (t === 'achievement') sound.play('goal');
    else if (t.startsWith('fight:')) { const k = { jump: 'jump', surge: 'surge', run: 'run', shake: 'shake', snagged: 'snag' }[t.slice(6)]; if (k) sound.play(k); }
  };
  const handle = () => {
    /* the cheer comes before any level or badge news from the same catch */
    const evs = game.drain().sort((a, b) => +(b.type === 'landed') - +(a.type === 'landed')), early = evs.some((e) => e.type === 'hooked');
    for (const ev of evs) {
      noise(ev, early); scene.effect(ev.type);
      const text = ev.type === 'fight:structure' ? `Heading for cover! Pull ${game.fight && game.fight.side > 0 ? '◀' : '▶'}` : SHOUT[ev.type] ?? ev.text;
      const missed = (ev.type === 'status' && wasPhase === 'bite' && game.phase === 'ready' && !!text && !text.startsWith('Wound in')) || ev.type === 'lost';
      if (ev.type === 'landed') {
        const c = game.lastCatch!; cheer = cheerFor(c.fish.name, c.agent.rarity, c.firstEver ? 'fresh' : c.record ? 'best' : '');
        scene.say(cheer, 3); helper.say(cheer, 'result', true, cheer, moodFor(c.agent.rarity)); waiting = true; news = [];
      } else if (missed) {
        /* kind words first, then what happened */
        if (ev.type !== 'lost') sound.play('miss');
        const kind = CHEERS.miss.next(), why = text!.replace(/^Lost an? .*?s\. /, ''); scene.say(kind, 3); helper.say(`${kind} ${why}`, 'result', true, undefined, 'show');
      } else if (text) {
        scene.say(text, ev.big ? 3 : 1.8);
        if (ev.type === 'strike') { helper.say(shout(), 'alert', true, text); cuedBite = game.bite; }
        else if (ev.type === 'hooked') helper.say((ev.big ? CHEERS.hookedBig : CHEERS.hooked).next(), 'result', true, text, ev.big ? 'big' : 'show');
        else if (ev.type === 'boof') helper.say('Wait for it.', 'result', true, text);
        else if (ev.type === 'nibble') helper.say(CHEERS.nibble.next(), 'result', true, text, 'show');
        else if (ev.type === 'travel') helper.say(`${text} ${WELCOMES[game.loc.id] ?? ''}`, 'result', true, undefined, 'show');
        else if (waiting) news.push(text); /* the fish comes first, then levels and badges */
        else helper.say(text, ['achievement', 'level', 'unlock', 'nibble'].includes(ev.type) ? 'result' : 'info', ev.type === 'nibble');
      }
      if (ev.type === 'hooked' && game.fight) { const d = $<HTMLInputElement>('drag'); d.max = String(Math.round(game.fight.limit * 12) / 10); d.value = String(game.controls.drag); }
    }
    wasPhase = game.phase;
    if (game.phase !== lastPhase) {
      if (game.phase === 'landed') { const wait = scene.startLeap(), shown = game.lastCatch; setTimeout(() => { if (game.phase === 'landed' && game.lastCatch === shown) card(); }, wait * 1000); } else if (lastPhase === 'landed') $('card').innerHTML = '';
      if (game.phase === 'ready') { fillRigs(); save(); }
      lastPhase = game.phase;
    }
  };

  const shout = () => (['common', 'uncommon'].includes(game.bite?.agent.sp.rarity ?? 'common') ? CHEERS.bite : CHEERS.biteRare).next();
  /** Company while you wait or fight. It only ever speaks into silence, and anything else cuts it off. */
  const chatter = (dt: number) => {
    const f = game.fight, p = game.phase; chat.next -= dt;
    if (p === 'fight' && f) {
      if (chat.fight !== f) { chat.fight = f; chat.at = 5 + Math.random() * 6; }
      if (chat.at > 0 && (chat.at -= dt) <= 0) { if (helper.talking || f.canNet) chat.at = f.canNet ? 0 : 1; else { chat.at = 0; helper.say((f.dist < 9 && f.stamina < .4 ? CHEERS.near : CHEERS.fight).next(), 'hint', false, undefined, moodFor(f.base.rarity) === 'show' ? 'show' : 'big'); } }
    } else if (p === 'present') {
      /* one thing at most per cast, and a fact about the place no more than once in 50 seconds */
      if (chat.wait >= 0 && (chat.wait += dt) > 7 && !helper.talking) { chat.wait = -1; const n = chat.next <= 0 ? `${CHEERS.fact.next()} ${fact(PLACE_FACTS, game.loc.id)}` : Math.random() < .4 ? CHEERS.wait.next() : ''; if (n) { if (chat.next <= 0) chat.next = 50; helper.say(n, 'hint', false, undefined, 'show'); } }
    } else chat.wait = 0;
  };
  let last = performance.now(), raf = 0;
  const loop = (now: number) => {
    const dt = Math.min(.25, (now - last) / 1000); last = now;
    sound.enabled = game.save.settings.sound; sound.ambience = game.save.settings.ambience; sound.volume = game.save.settings.volume; helper.on = game.save.settings.voice; helper.recorded = game.save.settings.announcer; helper.slow = !!game.save.settings.slow; helper.setVoice(game.save.settings.voiceName ?? '');
    $('status').setAttribute('aria-live', helper.on ? 'off' : 'polite');
    /* the world pauses while another window is on top */
    if (open === 'fish') game.update(dt);
    handle(); if (open === 'fish') chatter(dt); sound.frame(game, dt);
    if (open === 'fish') scene.frame(dt);
    if (knotStart) $('knotMark').style.left = 50 + 48 * Math.sin((now - knotStart) / 250) + '%';
    const left = game.strikeLeft(), hit = $('strike');
    hit.classList.toggle('live', left !== null);
    /* a surface take has its own pause, so it gets its cue when a strike will hold */
    if (left !== null && game.bite && cuedBite !== game.bite) { cuedBite = game.bite; sound.play('bite', { rarity: game.bite.agent.sp.rarity }); helper.say(shout(), 'alert', true, 'STRIKE NOW!'); scene.say('STRIKE NOW!'); }
    /* one gentle nudge each time the player has been still for 20 seconds */
    if (game.phase !== 'ready') { idle = 0; hinted = false; }
    else if (open === 'fish' && !hinted && !helper.talking && (idle += dt) > 20) { hinted = true; helper.say('Hold the big button to cast!', 'hint'); scene.say('Hold the big button to cast!', 4); }
    if (left !== null) { hit.style.setProperty('--left', left.toFixed(3)); hit.style.setProperty('--ring', left > .5 ? '#1fae3a' : left > .22 ? '#ff9a00' : '#e00000'); }
    if (now - lastHud > 90) { lastHud = now; hud(); }
    if (now - lastSave > 15000) { lastSave = now; save(); }
    if (!document.hidden) raf = requestAnimationFrame(loop);
  };
  /* nothing runs while the tab is hidden */
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); sound.sleep(document.hidden); if (document.hidden) helper.stop(); else { last = performance.now(); raf = requestAnimationFrame(loop); } });
  if (location.hash === '#debug') Object.assign(window, { sound, announcer });
  fillRigs(); raf = requestAnimationFrame(loop);
}
