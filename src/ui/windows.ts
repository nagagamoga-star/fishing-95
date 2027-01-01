/** Desktop windows. Each is a pure function of the game, redrawn when something changes. */
import type { Game } from '../sim/game';
import { UPGRADES } from '../sim/game';
import { SPECIES } from '../data/fish';
import { LOCATIONS, VESSELS, type Vessel } from '../data/locations';
import { RULES, RULE_LINKS, RULES_CHECKED } from '../data/rules';
import { ACHIEVEMENTS, CHALLENGES, LEGENDS, mastery, xpForLevel, type Goal } from '../data/progression';
import { TECH } from '../data/tackle';
import { PHOTOS } from '../data/photos';
import { englishVoices } from '../audio/helper';
import { moonName } from '../sim/environment';

export const APPS = { fish: ['🎣', 'Fishing'], map: ['🗺️', 'Map'], shop: ['🛒', 'Tackle Shop'], journal: ['📖', 'Journal'], career: ['🏆', 'Career'], guide: ['📚', 'Guide'], settings: ['⚙️', 'Settings'] } as const;
export type AppId = keyof typeof APPS;
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const btn = (act: string, arg: string, label: string, off = false) => `<button data-act="${act}" data-arg="${esc(arg)}" ${off ? 'disabled' : ''}>${label}</button>`;
const say = (text: string) => `data-say="${esc(text)}"`;
/** Tap the card to hear it, or use its speaker button. */
const ear = (what: string) => `<button class="ear" data-hear aria-label="Hear about ${esc(what)}">🔊</button>`;
const picture = (name: string, locked: boolean) => `<canvas class="pic" data-fish="${esc(name)}" ${locked ? 'data-locked' : ''} role="img" aria-label="${locked ? 'Undiscovered fish' : esc(name)}"></canvas>`;
const price = (cost: number, coins: number) => `It costs ${cost} coins. ${coins >= cost ? 'You have enough.' : `You need ${cost - coins} more.`}`;
export const ANNOUNCER = '*announcer';
function voiceOptions(chosen = '', recorded = false): string {
  const list = englishVoices(); if (!list.length) return `<option value="" ${recorded ? '' : 'selected'}>Your device's voice</option>`;
  const now = list.some((v) => v.name === chosen) ? chosen : list[0]!.name;
  return list.map((v) => `<option value="${esc(v.name)}" ${!recorded && v.name === now ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
}
const link = (url: string, text: string) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);
const clockText = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export function renderWindow(id: Exclude<AppId, 'fish'>, g: Game): string {
  const s = g.save;
  if (id === 'map') return `<p class="muted">Level ${g.level} · ${s.coins} coins. ${g.env.date.toDateString()}, ${clockText(g.env.hour)}, ${moonName(g.env.moon)}.</p><div class="cards">` + LOCATIONS.map((l) => {
    const why = g.canTravel(l.id), here = s.spot === l.id, found = l.structures.filter((x) => x.hidden && s.secrets.includes(l.id + ':' + x.id)).length;
    const act = here ? btn('', '', '📍 Fishing here', true) : !s.unlocked[l.id] ? btn('unlock', l.id, g.level < l.level ? `Level ${l.level}` : `Unlock · ${l.cost}`, g.level < l.level || s.coins < l.cost) : btn('travel', l.id, why ?? 'Go fishing', !!why);
    const line = `${l.name}. ${l.blurb} ${here ? 'You are fishing here now.' : s.unlocked[l.id] ? why ?? 'You can go fishing here.' : g.level < l.level ? `Opens at level ${l.level}, for ${l.cost} coins.` : 'Unlock this spot. ' + price(l.cost, s.coins)}`;
    return `<div class="card inset${here ? ' active' : ''}" ${say(line)}>${ear(l.name)}<div class="swatch" style="background:linear-gradient(#${l.sky.toString(16).padStart(6, '0')} 45%,#${l.sea[0].toString(16).padStart(6, '0')} 45%,#${l.sea[1].toString(16).padStart(6, '0')})"></div><b>${l.name}</b><div class="muted">${l.blurb}<br><i>${l.inspired}</i><br>Hidden spots found: ${found}/${l.structures.filter((x) => x.hidden).length}</div>${act}</div>`;
  }).join('') + '</div>';
  if (id === 'shop') return `<p><b>${s.coins}</b> coins · Level ${g.level}</p><h3>Upgrades</h3><div class="cards">` + (Object.keys(UPGRADES) as (keyof typeof UPGRADES)[]).map((k) =>
    `<div class="card inset" ${say(`${UPGRADES[k].name}. ${UPGRADES[k].desc} ${price(g.upgradeCost(k), s.coins)}`)}>${ear(UPGRADES[k].name)}<b>${UPGRADES[k].name}</b> Lv ${s.levels[k]}<div class="muted">${UPGRADES[k].desc}</div>${btn('buy', k, `Buy · ${g.upgradeCost(k)}`, s.coins < g.upgradeCost(k))}</div>`).join('') + '</div><h3>Vessels</h3><div class="cards">' +
    (Object.keys(VESSELS) as Vessel[]).filter((v) => v !== 'shore').map((v) => { const d = VESSELS[v], own = s.vessels.includes(v);
      return `<div class="card inset" ${say(`${d.name}. ${own ? 'You own this.' : (g.level < d.level ? `Needs level ${d.level}. ` : '') + price(d.cost, s.coins)}`)}>${ear(d.name)}<b>${d.name}</b><div class="muted">${d.trolling ? 'Allows trolling. ' : 'No trolling. '}${d.heavy ? '' : 'No heavy rod. '}Level ${d.level}.</div>${btn('vessel', v, own ? 'Owned' : `Buy · ${d.cost}`, own || s.coins < d.cost || g.level < d.level)}</div>`; }).join('') + '</div>';
  if (id === 'journal') {
    const profiles = SPECIES.map((sp) => { const n = s.caught[sp.name] ?? 0, b = s.best[sp.name];
      return `<div class="card inset" ${say(n ? `${sp.name}. ${sp.about} You have caught ${n}.${b ? ` Your best is ${b.cm} cm.` : ''}` : 'A mystery fish! You have not caught this one yet.')}>${picture(sp.name, !n)}${ear(n ? sp.name : 'mystery fish')}<b>${n ? sp.name : '???'}</b> <span class="r-${sp.rarity}">${sp.rarity}</span><div class="muted">${n ? `${sp.fictional ? 'Fictional. ' : ''}${sp.about}<br>Likes: ${sp.tech.map((t) => TECH[t].name).join(', ')}<br>Caught ${n} ${'★'.repeat(mastery(n))}${b ? `<br>Best ${b.cm} cm, ${b.kg.toFixed(1)} kg, ${b.spot}` : ''}` : 'Not caught yet'}</div></div>`; }).join('');
    const rows = s.journal.slice(0, 40).map((j) => `<div class="entry" ${say(`${j.sp}, ${j.cm} cm, ${j.kg} kg. ${j.kept ? 'Kept' : 'Released'}. Caught at ${LOCATIONS.find((l) => l.id === j.location)?.name}.`)}>${ear('this catch')}<b>${j.sp}</b> ${j.cm} cm, ${j.kg} kg · ${j.kept ? 'kept' : 'released'}${j.assist ? ' · assisted' : ''}<br><span class="muted">${j.date} ${clockText(j.hour)} · ${LOCATIONS.find((l) => l.id === j.location)?.name} · ${j.weather}, tide ${j.tide} · ${TECH[j.tech as keyof typeof TECH]?.name}, ${esc(j.rig)} · ${j.temper}</span></div>`).join('');
    return `<p>${Object.keys(s.caught).length}/${SPECIES.length} species · ${s.totalCaught} fish · ${s.released} released</p><h3>Logbook</h3><div class="inset log">${rows || 'Your first catch will be written here.'}</div><h3>Fish Collection</h3><div class="cards">${profiles}</div>`;
  }
  if (id === 'career') {
    const goals = (list: readonly Goal[]) => list.map((x) => { const st = g.goalState(x); return `<div class="entry" ${say(`${x.name}. ${x.text} ${st.done ? 'Done!' : `${st.value} out of ${x.need} so far.`} ${x.reward} coins.`)}>${st.done ? '✅' : '⬜'} <b>${x.name}</b> · ${x.text} <span class="muted">${st.value}/${x.need} · ${x.reward} coins</span></div>`; }).join('');
    const next = xpForLevel(g.level + 1);
    return `<h3>Angler level ${g.level}</h3><div class="bar inset"><div style="width:${Math.min(100, ((s.xp - xpForLevel(g.level)) / (next - xpForLevel(g.level))) * 100)}%"></div></div><p class="muted">${s.xp} / ${next} experience</p>
<p>Skills: casting ${s.skills.casting.toFixed(1)} · lure work ${s.skills.lure.toFixed(1)} · fighting ${s.skills.fighting.toFixed(1)} (max 10)</p>
<h3>Tournament</h3><p class="muted">Most centimetres in three minutes. Gold 250, silver 150, bronze 70.${s.medals.length ? ' Medals: ' + s.medals.join(', ') : ''}</p>${btn('tourney', '', g.tournament ? `Running: ${g.tournament.score} cm` : 'Start tournament', !!g.tournament)}
<h3>Challenges</h3>${goals(CHALLENGES)}<h3>Achievements</h3>${goals(ACHIEVEMENTS)}
<h3>Legends (fictional)</h3>${LEGENDS.map((l) => `<div class="entry" ${say(`${l.name}. ${l.hint}`)}>${s.legends.includes(l.name) ? '🏆 ' + l.name : '❔ ' + l.name} <span class="muted">${l.hint}</span></div>`).join('')}`;
  }
  if (id === 'guide') return `<h3>Responsible fishing</h3><ul><li>Wet your hands, support the belly and get the fish back quickly.</li><li>Measure before deciding. If in doubt, release it.</li><li>Check marine park zoning maps: some zones ban fishing altogether.</li></ul>
<h3>Tides and light</h3><p>Fish in this game feed more when water is moving and around dawn and dusk. The game's tide and weather are simplified and are not a forecast.</p>
<h3>Tackle</h3><p>Your weakest link breaks first: line, knot, leader knot or hook. Toothy fish need wire. Rough structure needs a tough leader.</p>
<h3>Techniques</h3>${Object.values(TECH).map((t) => `<div class="entry"><b>${t.name}</b> · ${t.help}</div>`).join('')}
<h3>Queensland east coast rules used here</h3><p class="muted">Simplified, checked ${RULES_CHECKED}, tidal waters only. Rules change: check the official pages before you fish.</p>
${Object.entries(RULES).map(([n, r]) => `<div class="entry"><b>${n}</b> · ${r.min ? 'min ' + r.min + ' cm' : 'no minimum'}${r.max ? ', max ' + r.max + ' cm' : ''} · limit ${r.bag}${r.closed ? ' · has closed seasons' + (r.closed(g.env.date) ? ' <b>(closed now)</b>' : '') : ''}</div>`).join('')}
<ul>${RULE_LINKS.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('')}</ul>
<h3>Photo credits</h3><p class="muted">Real fish photos from Wikimedia Commons, made smaller to fit the game.</p>${Object.entries(PHOTOS).map(([n, p]) => `<div class="entry"><b>${n}</b> · ${link(p.page, p.by)} · ${link(p.licenceUrl, p.licence)}</div>`).join('')}`;
  const box = (k: keyof typeof s.settings, label: string) => `<label class="entry"><input type="checkbox" data-set="${k}" ${s.settings[k] ? 'checked' : ''}> ${label}</label>`;
  return box('sound', 'Sound effects') + `<label class="entry">Effects volume <input type="range" id="vol95" min="0" max="100" step="5" value="${Math.round(s.settings.volume * 100)}"></label>` + box('ambience', 'Background sounds: water, breeze and birds (very quiet)') + box('voice', 'Voice help: cheers, reads things aloud and gives hints') + `<label class="entry">Speaking speed <select id="speed95"><option value="normal" ${s.settings.slow ? '' : 'selected'}>Normal</option><option value="slow" ${s.settings.slow ? 'selected' : ''}>Slow</option></select> <button data-act="voicetest">🔊 Try it</button></label><label class="entry">Helper voice <select id="voice95"><option value="${ANNOUNCER}" ${s.settings.announcer ? 'selected' : ''}>Big-game announcer (recorded)</option>${voiceOptions(s.settings.voiceName, s.settings.announcer)}</select><br><span class="muted">The announcer sounds the same on every phone. The others are your device's own voices, and may sound robotic.</span></label>` + box('assist', 'Assisted fishing: hints, longer strike window, drag guard') + box('motion', 'Water animation (your device reduced-motion setting also applies)') +
    `<h3>Test tank</h3><p class="muted">Fight any species. Nothing is recorded or paid.</p><select id="tankFish">${SPECIES.map((x) => `<option ${x.name === 'Barramundi' ? 'selected' : ''}>${x.name}</option>`).join('')}</select> <select id="tankSize"><option value="average">Average</option><option value="large">Large</option><option value="trophy" selected>Trophy</option></select> ${btn('tank', '', 'Hook one')}
<h3>Save</h3><p class="muted">Stored in this browser. Older saves are upgraded and left in place.</p>${btn('reset', '', 'Reset game')}`;
}
export const RESET_CONFIRM = 'Tap again to erase all progress';
