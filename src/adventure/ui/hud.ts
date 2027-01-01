import type { AdventureGame } from '../sim/game';

export function mountHud(root: HTMLElement, game: AdventureGame, hooks: {
  castDown: () => void; castUp: () => void; reel: (on: boolean) => void; twitch: () => void;
  kayak: () => void; talk: () => void; under: () => void; net: () => void; dismiss: () => void;
  stick: (x: number, z: number) => void;
}): { sync: () => void } {
  root.innerHTML = `
    <div class="top">
      <div><strong>Saltwake</strong> <span id="cond"></span></div>
      <div id="hint"></div>
    </div>
    <div class="msg" id="msg"></div>
    <div class="quest" id="quest"></div>
    <div class="fight" id="fight" hidden>
      <label>Tension <i id="ten"></i></label>
      <label>Drag <input id="drag" type="range" min="0.4" max="6" step="0.1"></label>
      <button id="net">Net</button>
    </div>
    <div class="catch" id="catch" hidden></div>
    <div class="stick" id="stick"><b></b></div>
    <div class="look" id="look"></div>
    <div class="btns">
      <button id="cast">Cast</button>
      <button id="reel">Reel</button>
      <button id="twitch">Twitch</button>
      <button id="kayak">Kayak</button>
      <button id="talk">Talk</button>
      <button id="under">Look under</button>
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
  $('catch').onclick = hooks.dismiss;
  ($('drag') as HTMLInputElement).oninput = () => { game.drag = Number(($('drag') as HTMLInputElement).value); };

  return {
    sync() {
      $('cond').textContent = game.conditions + ' · ' + game.biteHint;
      $('hint').textContent = game.mode === 'kayak' ? 'Kayak' : 'On foot';
      $('msg').textContent = game.message;
      $('quest').textContent = (game.quest.done ? '✓ ' : '') + game.quest.title + ' — ' + game.quest.text;
      const fight = $('fight'); fight.hidden = game.phase !== 'fight';
      if (game.fight) {
        const t = game.fight.tension / game.fight.limit;
        ($('ten') as HTMLElement).style.width = Math.min(100, t * 100) + '%';
        ($('ten') as HTMLElement).style.background = t > .95 ? '#d23b2f' : t > .7 ? '#e0a100' : '#d8efe8';
        ($('drag') as HTMLInputElement).value = String(game.drag);
      }
      const p = $('power'); p.hidden = game.phase !== 'charging';
      if (!p.hidden) (p.firstElementChild as HTMLElement).style.width = game.power * 100 + '%';
      const c = $('catch');
      c.hidden = game.phase !== 'landed';
      if (game.lastCatch) c.textContent = `${game.lastCatch.name} · ${game.lastCatch.kg} kg · ${game.lastCatch.place}. Tap to keep fishing.`;
      $('under').textContent = game.under ? 'Come up' : 'Look under';
    },
  };
}
