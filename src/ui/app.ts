/** The Windows 95 shell around the game, plus input. Holds no game state of its own. */
import { Game } from '../sim/game';
import { HOOKS, LEADERS, LINES, REELS, RODS, SIZES, TECH, type Rig } from '../data/tackle';
import { freshSave } from '../persist/schema';
import { writeSave } from '../persist/store';
import { Sound } from '../audio/sound';
import { CHEERS, Helper } from '../audio/helper';
import { species } from '../data/fish';
import { photoOf } from '../data/photos';
import { thumb } from '../render/portrait';
import { PondScene } from '../render/PondScene';
import { APPS, RESET_CONFIRM, renderWindow, type AppId } from './windows';
import type { RodPos } from '../sim/fight';
import type { Vessel } from '../data/locations';
import { moonName } from '../sim/environment';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const RIGS: [keyof Rig, string, Record<string, { name: string; level?: number }>][] = [
  ['tech', 'Technique', TECH], ['size', 'Lure size', SIZES], ['rod', 'Rod', RODS], ['reel', 'Reel', REELS], ['line', 'Line', LINES], ['leader', 'Leader', LEADERS], ['hook', 'Hook', HOOKS]];

/** What the shell needs from whatever draws the water. */
export interface Scene { say(text: string, secs?: number): void; effect(type: string): void; startLeap(): number; showCard(c: HTMLCanvasElement, name: string): void; frame(real: number): void }
export interface Parts { scene?: (host: HTMLElement, game: () => Game, still: () => boolean) => Scene; write?: typeof writeSave }

export function startApp(root: HTMLElement, game: Game, parts: Parts = {}): void {
  const sound = new Sound(), helper = new Helper();
  let idle = 0, hinted = false, greeted = false, cuedBite: unknown = null, wasPhase = '';
  let open: AppId = 'fish', knotStart = 0, lastPhase = '', lastSave = 0, lastHud = 0;
  root.innerHTML = `
<nav class="icons">${(Object.keys(APPS) as AppId[]).map((k) => `<button class="icon" data-app="${k}"><span>${APPS[k][0]}</span>${APPS[k][1]}</button>`).join('')}</nav>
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
    if (t.id === 'angle') game.controls.angle = +t.value; else if (t.id === 'aim') game.controls.aim = +t.value / 100;
    else if (t.id === 'speed') game.controls.speed = +t.value / 100; else if (t.id === 'drag') game.controls.drag = +t.value;
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.rig) { const k = t.dataset.rig as keyof Rig; game.setRig(k, t.value as never); fillRigs(); save(); const now = game.save.rig[k] as string, row = RIGS.find((r) => r[0] === k)!; helper.say(`${row[1]}: ${row[2][now]!.name}.${k === 'tech' ? ' ' + TECH[game.save.rig.tech].help : ''}`, 'info', true); }
    if (t.dataset.set) { game.save.settings[t.dataset.set as 'sound'] = t.checked; save();
      if (t.dataset.set === 'voice') { helper.on = t.checked; if (t.checked) helper.say('Voice help is on.', 'result', true); else { helper.stop(); helper.caption('Voice help is off.', 'info'); } }
      else helper.say(`${{ sound: 'Sound', assist: 'Assisted fishing', motion: 'Water animation' }[t.dataset.set as 'sound']} ${t.checked ? 'on' : 'off'}.`, 'info', true); }
    if (t.id === 'voice95') { game.save.settings.voiceName = t.value; helper.setVoice(t.value); save(); helper.say("G'day! This is my new voice. How do I sound?", 'result', true); }
    if (t.id === 'speed95') { game.save.settings.slow = helper.slow = t.value === 'slow'; save(); helper.say(helper.slow ? 'I will talk slowly.' : 'I will talk at normal speed.', 'result', true); }
  });
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const read = (e.target as HTMLElement).closest<HTMLElement>('[data-say]');
    if (b?.dataset.hear !== undefined && read) return hear(read);
    if (!b) { const line = open === 'guide' && !(e.target as HTMLElement).closest('a') ? (e.target as HTMLElement).closest('li,p,.entry')?.textContent : ''; if (read) hear(read); else if (line) helper.say(line, 'result', true); return; }
    if (b.dataset.app) return showApp(b.dataset.app as AppId, true);
    if (b.dataset.rod) { game.controls.rod = b.dataset.rod as RodPos; return; }
    const act = b.dataset.act, arg = b.dataset.arg ?? '';
    if (!act) return;
    if (act === 'voicetest') { helper.say('G\'day! I am your fishing helper.', 'result', true); return; }
    if (act === 'keep' || act === 'release') { helper.stop(); game.settle(act === 'keep'); save(); return; }
    if (act === 'travel' && game.travel(arg)) { save(); return showApp('fish'); }
    if (act === 'unlock') game.unlock(arg);
    if (act === 'buy') game.buyUpgrade(arg as never);
    if (act === 'vessel') game.buyVessel(arg as Vessel);
    if (act === 'tourney') { game.startTournament(); return showApp('fish'); }
    if (act === 'tank') { const n = $<HTMLSelectElement>('tankFish').value, c = $<HTMLSelectElement>('tankSize').value as 'trophy'; showApp('fish'); game.reset(); game.hookTank(n, c); return; }
    if (act === 'reset' && b.textContent !== RESET_CONFIRM) { b.textContent = RESET_CONFIRM; helper.say(RESET_CONFIRM + '.', 'result', true); return; }
    if (act === 'reset') { game.save = freshSave(Date.now()); game.reset(); game.travel('pond'); fillRigs(); }
    save(); showApp(open);
  });
  document.addEventListener('pointerdown', () => {
    sound.unlock(); helper.unlock();
    /* say hello once, unless they are already busy with something */
    if (!greeted) { greeted = true; setTimeout(() => { if (open === 'fish' && game.phase === 'ready' && !helper.talking) helper.say('Welcome to Fishing 95! Hold the big button, then let go to cast.'); }, 700); }
  });
  document.addEventListener('keydown', (e) => {
    sound.unlock(); helper.unlock(); greeted = true;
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
    $('card').innerHTML = `<div class="window catch"><div class="titlebar"><span>${metre ? '🏆 METRE BARRA' : c.firstEver ? '✨ New species' : '🎉 Landed'}</span></div><div class="body"><div class="cheer">${cheer}</div>${shot ? `<img class="photo" src="${shot.src}" alt="Photo of a ${shot.of}"><div class="credit">Photo${shot.standIn ? ` of a real ${shot.of}` : ''}: ${shot.by}, ${shot.licence}</div>` : ''}<canvas id="catchFish" role="img" aria-label="${c.fish.name}"></canvas>
<b class="name">${c.fish.name}</b><div class="size">${c.fish.cm} cm · ${c.fish.kg < 1 ? c.fish.kg.toFixed(2) : c.fish.kg.toFixed(1)} kg${c.tank ? '' : ` · 🪙 ${c.verdict.keep ? c.value : Math.round(c.value * .8)}`}</div><div class="muted">${c.fish.label} · ${c.secs}s · ${c.jumps} jumps · ${c.runs} runs · peak ${c.peak.toFixed(1)} kg${c.record ? ' · ⭐ personal best' : ''}</div>
<p>${c.tank ? 'Test tank: not recorded.' : c.verdict.why}</p>${c.tank ? '<button data-act="release">OK</button>' : `<div class="row">${c.verdict.keep ? `<button data-act="keep">Keep · ${c.value}</button>` : ''}<button data-act="release">Release · ${Math.round(c.value * .8)} + XP</button></div>`}</div></div>`;
    const size = `${c.fish.cm} cm`, pay = Math.round(c.value * .8), line = `You caught ${/^The /.test(c.fish.name) ? '' : /^[AEIOU]/.test(c.fish.name) ? 'an ' : 'a '}${c.fish.name}! ${size} long. ${c.tank ? '' : c.verdict.keep ? `Keep it for ${c.value} coins, or let it go for ${pay} coins.` : `${c.verdict.why} You get ${pay} coins.`}`;
    const again = document.createElement('button'); again.textContent = '🔊'; again.setAttribute('aria-label', 'Hear it again'); again.dataset.hear = ''; again.id = 'hearCatch';
    const box = $('card').querySelector<HTMLElement>('.catch')!; box.dataset.say = line; box.querySelector('.titlebar')!.append(again);
    helper.say(line, 'result', false, `${c.fish.name}, ${size}.`); waiting = false; news.splice(0).forEach((n) => helper.say(n, 'result'));
    const photo = $('card').querySelector<HTMLImageElement>('img.photo');
    if (photo) { photo.onload = () => ($('catchFish').hidden = true); photo.onerror = () => { photo.nextElementSibling?.remove(); photo.remove(); }; }
    scene.showCard($<HTMLCanvasElement>('catchFish'), c.fish.name);
  };

  const hud = () => {
    const e = game.env, f = game.fight, p = game.phase, rig = game.save.rig;
    const h = `${String(Math.floor(e.hour)).padStart(2, '0')}:${String(Math.floor((e.hour % 1) * 60)).padStart(2, '0')}`;
    $('title').textContent = `🎣 Pond.exe — ${game.loc.name}`;
    $('env').innerHTML = `<span>🕒 ${h}</span><span>${{ clear: '☀️', cloudy: '⛅', overcast: '☁️', rain: '🌧️', storm: '⛈️' }[e.weather]} ${e.wind.speed} km/h</span><span>🌊 ${game.loc.water === 'tidal' ? (e.flow > .2 ? 'rising' : e.flow < -.2 ? 'falling' : 'slack') : 'fresh'} ${e.temp}°</span><span title="${moonName(e.moon)}">🌙 ${moonName(e.moon)}</span><span>${game.event ? '⚡ ' + game.event.name : game.tournament ? `🏁 ${Math.ceil(game.tournament.left)}s ${game.tournament.score}cm` : game.conditions()}</span>`;
    $('coins').textContent = `🪙 ${game.save.coins}`; $('clock').textContent = `Lv ${game.level}`;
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
  const handle = () => {
    /* the cheer comes before any level or badge news from the same catch */
    for (const ev of game.drain().sort((a, b) => +(b.type === 'landed') - +(a.type === 'landed'))) {
      sound.event(ev.type, ev.big); scene.effect(ev.type);
      const text = ev.type === 'fight:structure' ? `Heading for cover! Pull ${game.fight && game.fight.side > 0 ? '◀' : '▶'}` : SHOUT[ev.type] ?? ev.text;
      const missed = (ev.type === 'status' && wasPhase === 'bite' && game.phase === 'ready' && !!text && !text.startsWith('Wound in')) || ev.type === 'lost';
      if (ev.type === 'landed') {
        const c = game.lastCatch!, grand = !['common', 'uncommon'].includes(c.agent.rarity), best = c.record && !c.firstEver;
        cheer = (best ? CHEERS.best : grand ? CHEERS.big : CHEERS.catch).next(); if (best && grand) cheer = `${CHEERS.big.next()} ${cheer}`;
        scene.say(cheer, 2.4); helper.say(cheer, 'result', true); waiting = true; news = [];
      } else if (missed) {
        /* kind words first, then what happened */
        const kind = CHEERS.miss.next(), why = text!.replace(/^Lost an? .*?s\. /, ''); scene.say(kind, 3); helper.say(`${kind} ${why}`, 'result', true);
      } else if (text) {
        scene.say(text, ev.big ? 3 : 1.8);
        if (ev.type === 'strike') { helper.say('Strike!', 'alert', true, text); cuedBite = game.bite; }
        else if (ev.type === 'hooked') helper.say(ev.big ? 'Big fish! Hold on!' : 'Fish on!', 'result', true, text);
        else if (ev.type === 'boof') helper.say('Wait for it.', 'result', true, text);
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

  let last = performance.now(), raf = 0;
  const loop = (now: number) => {
    const dt = Math.min(.25, (now - last) / 1000); last = now;
    sound.enabled = game.save.settings.sound; helper.on = game.save.settings.voice; helper.slow = !!game.save.settings.slow; helper.setVoice(game.save.settings.voiceName ?? '');
    $('status').setAttribute('aria-live', helper.on ? 'off' : 'polite');
    /* the world pauses while another window is on top */
    if (open === 'fish') game.update(dt);
    handle(); sound.frame(game, dt);
    if (open === 'fish') scene.frame(dt);
    if (knotStart) $('knotMark').style.left = 50 + 48 * Math.sin((now - knotStart) / 250) + '%';
    const left = game.strikeLeft(), hit = $('strike');
    hit.classList.toggle('live', left !== null);
    /* a surface take has its own pause, so it gets its cue when a strike will hold */
    if (left !== null && game.bite && cuedBite !== game.bite) { cuedBite = game.bite; helper.say('Strike!', 'alert', true, 'STRIKE NOW!'); scene.say('STRIKE NOW!'); }
    /* one gentle nudge each time the player has been still for 20 seconds */
    if (game.phase !== 'ready') { idle = 0; hinted = false; }
    else if (open === 'fish' && !hinted && !helper.talking && (idle += dt) > 20) { hinted = true; helper.say('Hold the big button to cast!', 'hint'); scene.say('Hold the big button to cast!', 4); }
    if (left !== null) { hit.style.setProperty('--left', left.toFixed(3)); hit.style.setProperty('--ring', left > .5 ? '#1fae3a' : left > .22 ? '#ff9a00' : '#e00000'); }
    if (now - lastHud > 90) { lastHud = now; hud(); }
    if (now - lastSave > 15000) { lastSave = now; save(); }
    if (!document.hidden) raf = requestAnimationFrame(loop);
  };
  /* nothing runs while the tab is hidden */
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (document.hidden) helper.stop(); else { last = performance.now(); raf = requestAnimationFrame(loop); } });
  fillRigs(); raf = requestAnimationFrame(loop);
}
