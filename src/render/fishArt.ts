/** Side-on fish painted from anatomy tables, then bent slice by slice when they swim. */
import type { Species } from '../data/fish';
import { css, curve, hgrad, layer, mix, poly, seeded, soft, vgrad, type G, type Layer } from './paint';

type Prof = readonly (readonly [number, number])[];
type Tail = 'fork' | 'lunate' | 'round' | 'square';
interface Art { top: Prof; bot: Prof; tail: Tail; dorsal: 'two' | 'long' | 'sail' | 'jack' | 'mack'; back: number; side: number; belly: number; fin: number; eye?: number; marks?: (g: G, b: Body) => void }
interface Body { h: number; X: (t: number) => number; T: (t: number) => number; B: (t: number) => number }

const SNOUT = 366, PED = 104, MID = 120;
export const SPRITE_W = 400, SPRITE_H = 240;
/** Visible fish length inside the sprite, used to scale by real length. */
const SPAN = 332;

const PERCH: Prof = [[0, .06], [.07, .4], [.18, .75], [.34, 1], [.5, .96], [.7, .66], [.87, .32], [1, .22]];
const BELLY: Prof = [[0, .06], [.07, .36], [.2, .74], [.38, .95], [.55, .86], [.72, .56], [.88, .28], [1, .2]];
const BARRA: Prof = [[0, .05], [.08, .22], [.17, .42], [.27, .78], [.38, 1], [.54, .92], [.72, .64], [.88, .36], [1, .28]];
const BARRAB: Prof = [[0, .12], [.08, .4], [.2, .68], [.4, .86], [.56, .78], [.74, .54], [.88, .32], [1, .26]];
const DEEP: Prof = [[0, .06], [.06, .42], [.15, .8], [.3, 1], [.48, .95], [.7, .6], [.88, .24], [1, .16]];
const BLUNT: Prof = [[0, .3], [.05, .72], [.14, .96], [.3, 1], [.5, .86], [.72, .5], [.9, .14], [1, .08]];
const BLUNTB: Prof = [[0, .22], [.06, .5], [.18, .72], [.38, .84], [.55, .76], [.74, .46], [.9, .14], [1, .08]];
const SLIM: Prof = [[0, .05], [.1, .55], [.25, .92], [.4, 1], [.6, .86], [.8, .46], [.93, .16], [1, .11]];
const FLAT: Prof = [[0, .2], [.1, .55], [.2, .85], [.35, 1], [.55, .8], [.8, .42], [1, .26]];
const FLATB: Prof = [[0, .14], [.12, .4], [.3, .62], [.55, .6], [.8, .36], [1, .24]];
const CAT: Prof = [[0, .18], [.06, .55], [.18, .86], [.33, 1], [.5, .82], [.72, .52], [.9, .26], [1, .2]];

const bars = (n: number, colour: number, a: number, w = .035, from = .24, to = .92) => (g: G, b: Body) => {
  for (let i = 0; i < n; i++) {
    const t = from + (to - from) * (i / (n - 1)), x = b.X(t), q = hgrad(g, x - w * 262, x + w * 262, [[0, css(colour, 0)], [.5, css(colour, a)], [1, css(colour, 0)]]);
    g.fillStyle = q; g.fillRect(x - w * 262, MID - b.h * .5, w * 524, b.h * .78);
  }
};
const dots = (n: number, colour: number, a: number, r: number, low = .5) => (g: G, b: Body) => {
  const rnd = seeded(71);
  for (let i = 0; i < n; i++) { const t = .06 + rnd() * .9, y = MID + b.T(t) * .92 + rnd() * (b.B(t) - b.T(t)) * low * 1.5; g.fillStyle = css(colour, a * (.6 + rnd() * .4)); g.beginPath(); g.arc(b.X(t), y, r * (.6 + rnd() * .7), 0, 7); g.fill(); }
};
const A = (top: Prof, bot: Prof, tail: Tail, dorsal: Art['dorsal'], back: number, side: number, belly: number, fin: number, marks?: Art['marks'], eye?: number): Art => ({ top, bot, tail, dorsal, back, side, belly, fin, marks, eye });

const barra = A(BARRA, BARRAB, 'round', 'two', 0x4c6650, 0xa9bcb0, 0xeef2ec, 0x4d564a, undefined, 0xd9a548);
const jack = A(PERCH, BELLY, 'square', 'long', 0x6b2a1c, 0xb4513a, 0xe0a084, 0x7d2f22, bars(8, 0x5a2015, .22, .03));
const gt = A(BLUNT, BLUNTB, 'lunate', 'jack', 0x3c4a54, 0x93a3ab, 0xe6ebea, 0x39444c, dots(26, 0x1c262c, .4, 1.6));
const marlin = A(SLIM, SLIM, 'lunate', 'sail', 0x122c52, 0x3f6f9e, 0xe9eef0, 0x0f2547, bars(12, 0x7fc0e6, .22, .02, .2, .92));
const ART: Record<string, Art> = {
  Minnow: A(SLIM, SLIM, 'fork', 'long', 0x4f6b74, 0xb9ccd4, 0xf4f8f8, 0x9fb0b4, (g, b) => { g.fillStyle = css(0xffffff, .55); g.fillRect(b.X(.92), MID - 5, b.X(.2) - b.X(.92), 7); }),
  Perch: A(PERCH, BELLY, 'fork', 'long', 0x4a5527, 0x8f9d50, 0xe3dfb4, 0x7a7236, bars(6, 0x2c3414, .5, .03)),
  'Sooty Grunter': A(PERCH, BELLY, 'square', 'long', 0x1d1c18, 0x454137, 0x77705f, 0x1b1a17),
  Bream: A(DEEP, BELLY, 'fork', 'long', 0x5d6250, 0xbdbca4, 0xf2f0e2, 0xb9a24e),
  Catfish: A(CAT, CAT, 'fork', 'two', 0x38343d, 0x6a6470, 0xcfc8c6, 0x3c3842),
  Barramundi: barra,
  'Mangrove Jack': jack,
  'Sand Whiting': A(SLIM, SLIM, 'fork', 'two', 0x9c8f63, 0xd9d2b0, 0xfbf8ea, 0xd9b65a, bars(7, 0x8a7a48, .16, .03)),
  Flathead: A(FLAT, FLATB, 'round', 'two', 0x6a5530, 0x9f8557, 0xe9dfc4, 0x82693d, dots(90, 0x3d2f18, .4, 2.2, .6)),
  'Giant Queenfish': A(SLIM, SLIM, 'lunate', 'jack', 0x4c6a66, 0xbccbc2, 0xf6f8f4, 0x6f7f70, (g, b) => { for (let i = 0; i < 6; i++) { g.fillStyle = css(0x33413d, .5); g.beginPath(); g.ellipse(b.X(.3 + i * .09), MID - b.h * .09, 6, 8, 0, 0, 7); g.fill(); } }),
  'Coral Trout': A(PERCH, BELLY, 'square', 'long', 0x9c2c1c, 0xd9553a, 0xf0a287, 0xb63a26, (g, b) => { dots(120, 0x123a9c, .55, 2.7, .62)(g, b); dots(90, 0x56b4ff, .95, 1.6, .62)(g, b); }),
  'Red Emperor': A(DEEP, BELLY, 'fork', 'long', 0xa82a2c, 0xe05a50, 0xfbd3c8, 0xb12c30, bars(3, 0x7a1118, .5, .075, .16, .8)),
  'Spanish Mackerel': A(SLIM, SLIM, 'lunate', 'mack', 0x2f5474, 0x9fb9c8, 0xf3f6f6, 0x33485a, bars(22, 0x27455c, .42, .01, .24, .95)),
  'Golden Snapper': A(DEEP, BELLY, 'square', 'long', 0x8e6420, 0xd9a440, 0xf6dfa2, 0xb9822c, (g, b) => soft(g, b.X(.62), MID - b.h * .16, 17, 0x4a3010, .6)),
  'Giant Trevally': gt,
  'Black Marlin': marlin,
  'Pond Leviathan': A(BLUNT, CAT, 'round', 'long', 0x173a2a, 0x3b7a5a, 0xa9c79a, 0x1c4a34, dots(70, 0xbfe08a, .5, 3, .6), 0xffd23a),
  'Old Ironjaw': { ...barra, back: 0x4a3f22, side: 0x9a8653, belly: 0xe2d6ac, fin: 0x3a321d },
  'The Mangrove Ghost': { ...jack, back: 0xb9a49c, side: 0xe6d6ce, belly: 0xfdf6f2, fin: 0xc9b2a9, marks: undefined, eye: 0xd03a30 },
  'Sunset King': { ...gt, back: 0x8a5316, side: 0xd29236, belly: 0xffe6a6, fin: 0x7d4a12 },
  'Storm Marlin': { ...marlin, back: 0x1e1346, side: 0x574a9c, belly: 0xdad6ee, fin: 0x1a1040 },
};

function sample(p: Prof, t: number): number {
  for (let i = 1; i < p.length; i++) { const a = p[i - 1]!, b = p[i]!; if (t <= b[0]) { const k = (t - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * (k * .6 + k * k * (3 - 2 * k) * .4); } }
  return p[p.length - 1]![1];
}

function fin(g: G, base: [number, number][], tip: [number, number][], colour: number, a = .92): void {
  curve(g, base); for (let i = tip.length - 1; i >= 0; i--) g.lineTo(tip[i]![0], tip[i]![1]); g.closePath();
  g.fillStyle = css(colour, a); g.fill();
  g.strokeStyle = css(mix(colour, 0x000000, .5), .35); g.lineWidth = 1; g.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) { const p = at(base, i / n), q = at(tip, i / n); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
  g.stroke();
}
function at(pts: [number, number][], t: number): [number, number] {
  const f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i, a = pts[i]!, b = pts[i + 1]!;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

function paint(sp: Species): Layer {
  const art = ART[sp.name] ?? barra, L = layer(SPRITE_W, SPRITE_H), g = L.g, len = SNOUT - PED - (sp.mark === 'bill' ? 26 : 0);
  const snout = PED + len, h = Math.max(.2, sp.body) * len * (sp.body < .28 ? 1.02 : .98);
  const b: Body = { h, X: (t) => snout - t * len, T: (t) => -sample(art.top, t) * h * .52, B: (t) => sample(art.bot, t) * h * .48 };
  const X = b.X, T = (t: number) => MID + b.T(t), B = (t: number) => MID + b.B(t);
  const f = art.fin, along = (side: (t: number) => number, t0: number, t1: number, inset: number): [number, number][] => Array.from({ length: 7 }, (_, i) => { const t = t0 + (t1 - t0) * (i / 6); return [X(t), side(t) + inset]; });
  const raise = (base: [number, number][], hs: number[], lean: number): [number, number][] => base.map(([x, y], i) => { const v = hs[i]!; return [x - Math.abs(v) * lean, y - v]; });

  /* tail */
  const pt = T(1) + 2, pb = B(1) - 2, span = art.tail === 'lunate' ? Math.min(82, h * .85 + 22) : art.tail === 'fork' ? h * .5 + 14 : h * .36 + 10;
  g.beginPath(); g.moveTo(PED + 12, pt);
  if (art.tail === 'round') { g.bezierCurveTo(PED - 22, MID - span * 1.1, 42, MID - span, 38, MID); g.bezierCurveTo(42, MID + span, PED - 22, MID + span * 1.1, PED + 12, pb); }
  else {
    const notch = art.tail === 'lunate' ? 88 : art.tail === 'fork' ? 70 : 48, tip = art.tail === 'square' ? 40 : 36;
    g.quadraticCurveTo(PED - 14, MID - span * .7, tip, MID - span); g.quadraticCurveTo(notch - 4, MID - span * .36, notch, MID);
    g.quadraticCurveTo(notch - 4, MID + span * .36, tip, MID + span); g.quadraticCurveTo(PED - 14, MID + span * .7, PED + 12, pb);
  }
  g.closePath(); g.fillStyle = hgrad(g, 34, PED + 12, [[0, css(mix(f, 0, .25), .9)], [.6, css(f, .95)], [1, css(art.side)]]); g.fill();
  g.save(); g.clip(); g.strokeStyle = css(mix(f, 0, .55), .4); g.lineWidth = 1;
  for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(PED + 8, MID + i * .9); g.lineTo(34, MID + i * span * .125); g.stroke(); }
  g.restore();

  /* dorsal, anal and belly fins sit behind the body */
  if (art.dorsal === 'two') {
    let p = along(T, .36, .58, 5); fin(g, p, raise(p, [6, h * .34, h * .36, h * .3, h * .22, h * .13, 3], .3), f);
    p = along(T, .6, .8, 5); fin(g, p, raise(p, [6, h * .22, h * .28, h * .27, h * .22, h * .15, 4], .45), f);
  } else if (art.dorsal === 'long') {
    const p = along(T, .28, .84, 5); fin(g, p, raise(p, [5, h * .19, h * .23, h * .2, h * .2, h * .22, 5], .55), f);
  } else if (art.dorsal === 'jack') {
    let p = along(T, .3, .42, 5); fin(g, p, raise(p, [3, 14, 16, 13, 9, 5, 2], .6), f);
    p = along(T, .46, .94, 4); fin(g, p, raise(p, [5, h * .42, h * .2, 11, 9, 7, 3], .75), f);
  } else if (art.dorsal === 'mack') {
    let p = along(T, .28, .54, 5); fin(g, p, raise(p, [4, 15, 14, 12, 10, 7, 3], .5), f);
    p = along(T, .56, .7, 4); fin(g, p, raise(p, [5, 24, 15, 9, 6, 4, 2], .8), f);
    for (let i = 0; i < 7; i++) { const t = .72 + i * .036; poly(g, [[X(t), T(t) + 2], [X(t) - 8, T(t) - 5], [X(t) - 5, T(t) + 3]]); g.fill(); poly(g, [[X(t), B(t) - 2], [X(t) - 8, B(t) + 5], [X(t) - 5, B(t) - 3]]); g.fillStyle = css(f, .9); g.fill(); }
  } else {
    const p = along(T, .16, .72, 6); fin(g, p, raise(p, [8, h * .82, h * .5, h * .3, h * .22, h * .16, 4], .5), f);
  }
  const fal = art.dorsal === 'jack' || art.dorsal === 'mack' || art.dorsal === 'sail', an = along(B, fal ? .56 : .66, fal && art.dorsal === 'jack' ? .94 : .83, -5);
  fin(g, an, raise(an, fal ? [-4, -h * .34, -h * .16, -9, -8, -6, -2] : [-4, -h * .22, -h * .26, -h * .22, -h * .17, -h * .1, -3], .7), f);
  const pv = along(B, .36, .43, -5); fin(g, pv, raise(pv, [-4, -h * .2, -h * .25, -h * .22, -h * .16, -h * .1, -3], 1), f);

  if (sp.mark === 'bill') { poly(g, [[snout - 16, MID - 7], [396, MID - 2], [snout - 12, MID + 4]]); g.fillStyle = css(mix(art.back, 0x888888, .3)); g.fill(); }

  /* body: countershaded, scaled, with a wet sheen */
  const N = 30, top: [number, number][] = [], bot: [number, number][] = [];
  for (let i = 0; i <= N; i++) { top.push([X(i / N), T(i / N)]); bot.push([X(i / N), B(i / N)]); }
  const outline = () => { curve(g, top); curve(g, bot.slice().reverse(), false); g.closePath(); };
  outline();
  const y0 = MID - h * .52, y1 = MID + h * .48;
  g.fillStyle = vgrad(g, y0, y1, [[0, css(mix(art.back, 0, .25))], [.16, css(art.back)], [.42, css(art.side)], [.68, css(mix(art.side, art.belly, .6))], [.9, css(art.belly)], [1, css(mix(art.belly, 0x445055, .35))]]);
  g.fill(); g.save(); g.clip();
  art.marks?.(g, b);
  if (sp.name !== 'Catfish' && sp.mark !== 'bill') {
    g.strokeStyle = css(mix(art.back, 0, .4), .2); g.lineWidth = .9; const s = sp.body > .3 ? 7 : 5.5;
    for (let r = 0, y = y0; y < y1; y += s * .62, r++) for (let x = PED - 4 + (r % 2) * s * .5; x < X(.23); x += s) { g.beginPath(); g.arc(x, y, s * .52, 1.9, 4.4); g.stroke(); }
    g.strokeStyle = css(0xffffff, .16);
    for (let r = 0, y = y0 + h * .3; y < y0 + h * .75; y += s * .62, r++) for (let x = PED - 4 + (r % 2) * s * .5; x < X(.23); x += s) { g.beginPath(); g.arc(x - 1, y, s * .4, 2.2, 3.8); g.stroke(); }
  }
  const sheen = vgrad(g, MID - h * .3, MID + h * .06, [[0, css(0xffffff, 0)], [.5, css(0xffffff, .34)], [1, css(0xffffff, 0)]]);
  g.fillStyle = sheen; g.fillRect(PED - 10, MID - h * .3, len + 20, h * .36);
  g.fillStyle = hgrad(g, PED - 10, PED + 90, [[0, css(0x0a1418, .3)], [1, css(0x0a1418, 0)]]); g.fillRect(PED - 10, y0, 100, h);
  g.fillStyle = hgrad(g, X(.24), snout, [[0, css(mix(art.back, 0, .2), 0)], [1, css(mix(art.back, 0, .2), .38)]]); g.fillRect(X(.24), y0, len * .24, h * .6);
  /* lateral line, gill plate, cheek, jaw */
  g.strokeStyle = css(mix(art.back, 0, .4), .45); g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(X(.25), MID - h * .17); g.quadraticCurveTo(X(.5), MID - h * .2, X(1), MID - 1); g.stroke();
  const gx = X(.235); g.lineWidth = 3; g.strokeStyle = css(mix(art.back, 0, .6), .5);
  g.beginPath(); g.moveTo(gx + 5, T(.235) + h * .16); g.quadraticCurveTo(gx - 15, MID + h * .02, gx + 9, B(.22) - h * .06); g.stroke();
  g.lineWidth = 1.4; g.strokeStyle = css(0xffffff, .35); g.beginPath(); g.moveTo(gx + 9, T(.235) + h * .18); g.quadraticCurveTo(gx - 10, MID + h * .02, gx + 12, B(.22) - h * .08); g.stroke();
  g.strokeStyle = css(mix(art.back, 0, .5), .28); g.beginPath(); g.moveTo(X(.15), MID - h * .08); g.quadraticCurveTo(X(.19), MID + h * .1, X(.14), MID + h * .22); g.stroke();
  g.restore();
  const my = MID + (T(0) + B(0) - 2 * MID) / 2 + 2;
  g.strokeStyle = css(mix(art.back, 0, .7), .75); g.lineWidth = 2; g.beginPath(); g.moveTo(snout - 1, my); g.quadraticCurveTo(X(.05), my + 3, X(.105), my + h * .09 + 3); g.stroke();
  outline(); g.strokeStyle = css(mix(art.back, 0, .55), .45); g.lineWidth = 1.2; g.stroke();
  if (sp.name === 'Catfish') { g.strokeStyle = css(0x2a2630, .9); g.lineWidth = 2; for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(snout - 8, my + 4); g.quadraticCurveTo(snout + 12, my + 12 + k * 9, snout + 2 - k * 12, my + 32 + k * 4); g.stroke(); } }

  /* eye */
  const ex = X(sp.body < .24 ? .115 : .125), flat = sp.name === 'Flathead', ey = MID + b.T(.125) * (flat ? .72 : .38), er = sp.mark === 'bill' ? 8 : Math.max(5.5, Math.min(9.5, h * .085));
  g.fillStyle = css(0x0c0f10, .55); g.beginPath(); g.arc(ex, ey, er + 1.6, 0, 7); g.fill();
  const iq = g.createRadialGradient(ex, ey, er * .3, ex, ey, er); iq.addColorStop(0, css(art.eye ?? 0xcfc48c)); iq.addColorStop(1, css(mix(art.eye ?? 0xcfc48c, 0, .45)));
  g.fillStyle = iq; g.beginPath(); g.arc(ex, ey, er, 0, 7); g.fill();
  g.fillStyle = '#050607'; g.beginPath(); g.arc(ex + .5, ey, er * .52, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(ex + er * .25, ey - er * .32, er * .2, 0, 7); g.fill();

  /* pectoral fin over the flank */
  const px = X(.27), py = MID + h * .13, pl = fal ? 52 : 38;
  fin(g, [[px, py - 6], [px - 1, py], [px - 1, py + 6]], [[px - pl, py + (fal ? 12 : 4)], [px - pl * .92, py + 16], [px - pl * .55, py + 20]], mix(f, art.side, .35), .8);
  return L;
}

export interface FishSprite { full: HTMLCanvasElement; mid: HTMLCanvasElement; small: HTMLCanvasElement }
const cache = new Map<string, FishSprite>();
function shrink(src: HTMLCanvasElement, w: number): HTMLCanvasElement {
  const l = layer(w, (w * SPRITE_H) / SPRITE_W); l.g.imageSmoothingQuality = 'high'; l.g.drawImage(src, 0, 0, l.w, l.h); return l.c;
}
export function fishSprite(sp: Species, water?: { key: string; colour: number; amount: number }): FishSprite {
  const key = sp.name + (water ? '|' + water.key : ''), hit = cache.get(key);
  if (hit) return hit;
  let full: HTMLCanvasElement;
  if (water) {
    const base = fishSprite(sp).full, l = layer(SPRITE_W, SPRITE_H);
    l.g.drawImage(base, 0, 0); l.g.globalCompositeOperation = 'source-atop'; l.g.fillStyle = css(water.colour, water.amount); l.g.fillRect(0, 0, SPRITE_W, SPRITE_H);
    full = l.c;
    /* keep only the current lighting for each species and shade */
    for (const k of cache.keys()) if (k.startsWith(`${sp.name}|${water.key.split('|')[0]}|`)) cache.delete(k);
  } else full = paint(sp).c;
  const mid = shrink(full, 170), s: FishSprite = { full, mid, small: shrink(mid, 60) };
  cache.set(key, s);
  return s;
}

export interface Swim { x: number; y: number; len: number; dir: number; rot: number; phase: number; wag: number; alpha: number; /** body depth, 1 is standard */ deep?: number }
/** Draws the sprite in vertical slices so a wave travels down the spine and the tail beats. */
export function drawFish(g: G, s: FishSprite, o: Swim, px = 2): void {
  const k = o.len / SPAN, real = o.len * px, img = real > 150 ? s.full : real > 46 ? s.mid : s.small, sc = img.width / SPRITE_W;
  const n = o.len < 16 ? 4 : o.len < 40 ? 10 : Math.min(30, Math.round(o.len / 3)), step = SPRITE_W / n;
  g.save(); g.globalAlpha *= o.alpha; g.translate(o.x, o.y); g.rotate(o.rot); g.scale(k * o.dir, k * (o.deep ?? 1));
  for (let i = 0; i < n; i++) {
    const x = i * step, t = 1 - (x + step / 2) / SPRITE_W; /* 0 snout, 1 tail */
    const amp = o.wag * (2 + 17 * t * t), dy = Math.sin(o.phase - t * 4.2) * amp;
    /* the tail swings toward and away from us, so it also foreshortens */
    const squash = 1 - o.wag * .16 * t * t * (1 - Math.cos(o.phase - 4.2 * t) ** 2);
    g.drawImage(img, x * sc, 0, step * sc, img.height, (x - 200) * (x < 120 ? squash : 1), -SPRITE_H / 2 + dy, step + 1, SPRITE_H);
  }
  g.restore();
}
