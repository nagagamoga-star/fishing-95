/** Scenery, painted once in neutral daylight and relit by the scene. */
import type { Cover, Location, Vessel } from '../data/locations';
import { css, curve, hgrad, layer, mix, poly, seeded, soft, vgrad, type G, type Layer } from './paint';

/* ---------- clouds ---------- */
export function cloud(seed: number, w: number, h: number, scale: number): Layer {
  const L = layer(w, h, scale), g = L.g, r = seeded(seed), puffs: [number, number, number][] = [];
  for (let i = 0; i < 26; i++) { const u = r(), arch = Math.sin(u * Math.PI); puffs.push([w * (.14 + u * .72), h * (.72 - arch * r() * .42), h * (.1 + arch * .17 * (.6 + r() * .6))]); }
  for (const [x, y, s] of puffs) soft(g, x, y + s * .35, s * 1.25, 0x8fa0b4, .5);
  for (const [x, y, s] of puffs) soft(g, x, y, s * 1.1, 0xdfe7ef, .55);
  for (const [x, y, s] of puffs) soft(g, x - s * .2, y - s * .35, s * .8, 0xffffff, .75);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = vgrad(g, h * .3, h * .9, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(92,110,134,.55)']]); g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = vgrad(g, h * .74, h * .95, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,1)']]); g.fillRect(0, h * .7, w, h * .3);
  return L;
}

/* ---------- far shore ---------- */
function ridge(g: G, w: number, base: number, amp: number, seed: number, top: number, low: number, rough: number): void {
  const r = seeded(seed), ph = [r() * 9, r() * 9, r() * 9, r() * 9], y = (x: number) => base - amp * (.52 + .3 * Math.sin(x * .0085 + ph[0]!) + .16 * Math.sin(x * .021 + ph[1]!) + rough * (.05 * Math.sin(x * .09 + ph[2]!) + .035 * Math.sin(x * .23 + ph[3]!)));
  g.beginPath(); g.moveTo(0, base + 2); for (let x = 0; x <= w + 2; x += 2) g.lineTo(x, y(x)); g.lineTo(w + 2, base + 2); g.closePath();
  g.fillStyle = vgrad(g, base - amp, base, [[0, css(top)], [1, css(low)]]); g.fill();
  g.save(); g.clip();
  for (let i = 0; i < w / 5; i++) { const x = r() * w, yy = y(x) + r() * amp * .7; soft(g, x, yy, 4 + r() * 11, r() < .5 ? mix(top, 0, .35) : mix(top, 0xfff2c0, .3), .16); }
  g.restore();
}
function canopy(g: G, x: number, y: number, rw: number, rh: number, tone: number, r: () => number): void {
  const clump = (dx: number, dy: number, s: number, c: number, a: number) => {
    g.fillStyle = css(c, a); g.beginPath();
    for (let k = 0; k <= 9; k++) { const an = (k / 9) * 6.283, q = s * (.78 + r() * .44), px = x + dx + Math.cos(an) * q, py = y + dy + Math.sin(an) * q * .72; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
    g.fill();
  };
  for (let i = 0; i < 10; i++) clump((r() - .5) * rw * 1.5, (r() - .3) * rh * .9, rw * .34, mix(tone, 0x04140c, .5), .95);
  for (let i = 0; i < 12; i++) clump((r() - .5) * rw * 1.35, (r() - .66) * rh * 1.15, rw * .17, mix(tone, 0x0a2412, r() * .35), .95);
  for (let i = 0; i < 34; i++) { const a = r() * 6.283, q = Math.sqrt(r()); clump(Math.cos(a) * q * rw * .72 - rw * .06, -rh * .28 + Math.sin(a) * q * rh * .5, rw * (.045 + r() * .05), mix(tone, 0xe2dc86, .12 + r() * .26 * (1 - (Math.sin(a) + 1) / 2.4)), .75); }
}
function palm(g: G, x: number, base: number, h: number, r: () => number): void {
  const lean = (r() - .35) * h * .35, tx = x + lean, ty = base - h;
  for (let i = 0; i < 10; i++) { const t = i / 10, u = (i + 1) / 10, q = (k: number) => [x + lean * k * k, base - h * k] as const; const a = q(t), b = q(u); g.strokeStyle = css(mix(0x7b6248, 0x3a2b1d, (i % 2) * .4)); g.lineWidth = 2.6 - t * 1.2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  for (let i = 0; i < 11; i++) {
    const an = -2.95 + i * .28 + r() * .1, L = h * (.42 + r() * .12), ex = tx + Math.cos(an) * L, ey = ty + Math.sin(an) * L * .55 + L * .3;
    const c = mix(0x2f6b33, i % 2 ? 0x9db84d : 0x123a1c, .3); g.strokeStyle = css(c); g.lineWidth = .9;
    const cx = tx + Math.cos(an) * L * .55, cy = ty + Math.sin(an) * L * .6;
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
    g.lineWidth = .7; for (let k = 2; k < 9; k++) { const t = k / 9, px = (1 - t) ** 2 * tx + 2 * (1 - t) * t * cx + t * t * ex, py = (1 - t) ** 2 * ty + 2 * (1 - t) * t * cy + t * t * ey; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(an) * 1.5, py + 4.2 - t * 2); g.stroke(); }
  }
}
function boulder(g: G, x: number, y: number, w: number, h: number, tone: number, r: () => number): void {
  const pts: [number, number][] = []; for (let i = 0; i <= 10; i++) { const a = Math.PI + (i / 10) * Math.PI; pts.push([x + Math.cos(a) * w * (.88 + r() * .22), y + Math.sin(a) * h * (.82 + r() * .3)]); }
  curve(g, pts); g.closePath(); g.fillStyle = vgrad(g, y - h, y, [[0, css(mix(tone, 0xffffff, .3))], [.45, css(tone)], [1, css(mix(tone, 0, .55))]]); g.fill();
  g.save(); g.clip(); for (let i = 0; i < 10; i++) soft(g, x + (r() - .5) * w * 2, y - r() * h, w * (.1 + r() * .22), r() < .5 ? 0x1b1a18 : 0xfff6e0, .2);
  g.strokeStyle = css(mix(tone, 0, .7), .5); g.lineWidth = .8; for (let i = 0; i < 3; i++) { const sx = x + (r() - .5) * w; g.beginPath(); g.moveTo(sx, y - h); g.lineTo(sx + (r() - .5) * w * .5, y - h * .4); g.lineTo(sx + (r() - .5) * w * .7, y); g.stroke(); }
  g.restore();
}
/** Hills with haze, then a textured tree line. Baseline is the bottom of the layer. */
export function shore(loc: Location, w: number, h: number, scale: number): Layer {
  const L = layer(w, h, scale), g = L.g, r = seeded(loc.id.length * 97 + loc.level * 31), sc = loc.scenery;
  if (sc === 'ocean') { g.fillStyle = vgrad(g, h - 7, h, [[0, 'rgba(214,232,240,0)'], [1, 'rgba(214,232,240,.75)']]); g.fillRect(0, h - 7, w, 7); if (loc.id === 'reef') { const r2 = seeded(5); for (let i = 0; i < 40; i++) soft(g, w * (.4 + r2() * .6), h - 1, 3 + r2() * 5, 0xffffff, .3); } return L; }
  const tall = sc === 'island' ? 1 : sc === 'cliffs' ? .86 : .74;
  ridge(g, w, h, h * .98 * tall, loc.level * 13 + 3, 0xa3c3c9, 0xc3d9d9, .7);
  ridge(g, w, h, h * .7 * tall, loc.level * 17 + 8, 0x75a190, 0xa0c0b0, 1);
  ridge(g, w, h, h * .44 * tall, loc.level * 23 + 1, mix(0x4b7d5a, loc.land, .22), mix(0x7aa283, loc.land, .15), 1.2);
  g.fillStyle = vgrad(g, h * .55, h, [[0, 'rgba(226,238,234,0)'], [1, 'rgba(226,238,234,.34)']]); g.fillRect(0, 0, w, h);
  if (sc === 'cliffs') for (let x = w * .3; x < w + 20; x += 13 + r() * 14) boulder(g, x, h + 1, 12 + r() * 12, 9 + r() * h * .3, mix(0x9a8a74, 0x6d6256, r()), r);
  else {
    const low = sc === 'mangroves', tones = low ? [0x2f6a3c, 0x4b7a37, 0x27583a] : [0x3c7340, 0x5c8743, 0x2f6448, 0x6d8a45];
    for (let row = 0; row < 2; row++) for (let x = -6 + row * 5; x < w + 10; x += (low ? 11 : 13) + r() * 8) {
      const s = (low ? 8 : 9) + r() * (row ? 6 : 9), y = h - (row ? 4.5 : 8) - r() * 4;
      if (!low && row && r() < .4) { g.strokeStyle = css(0x5a4a3a, .8); g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, h); g.lineTo(x + (r() - .5) * 3, y); g.stroke(); }
      canopy(g, x, y, s, s * (low ? .7 : 1), mix(tones[Math.floor(r() * tones.length)]!, 0x9fbfae, row ? 0 : .28), r);
    }
    if (low) { g.strokeStyle = css(0x3a2a1c, .85); g.lineWidth = .9; for (let x = 0; x < w; x += 5) { g.beginPath(); g.moveTo(x, h - 5); g.quadraticCurveTo(x + (r() - .5) * 6, h - 3, x + (r() - .5) * 9, h); g.stroke(); } }
    if (sc === 'palms' || sc === 'island') { for (let i = 0; i < 7; i++) palm(g, w * (.33 + i * .1) + r() * 12, h - 1, h * (.42 + r() * .2), r); }
    if (sc === 'island') for (let i = 0; i < 9; i++) boulder(g, w * .3 + r() * w * .7, h + 1, 5 + r() * 9, 4 + r() * 7, 0xa8937c, r);
  }
  if (loc.water === 'tidal' && sc !== 'mangroves' && sc !== 'cliffs') { g.fillStyle = vgrad(g, h - 2.6, h, [[0, css(0xf0dfb6, .9)], [1, css(0xc9b083, .95)]]); g.fillRect(0, h - 2.2, w, 2.2); }
  else { g.fillStyle = css(0x14241c, .55); g.fillRect(0, h - 1.3, w, 1.3); }
  return L;
}

/* ---------- dock and boats ---------- */
/** Origin: x 0 at the left edge, y `deck` is the walking surface; posts run to the bed. */
export function dock(w: number, deck: number, water: number, bed: number, scale: number): Layer {
  const L = layer(w + 34, bed + 8, scale), g = L.g, r = seeded(41), span = bed - water;
  const post = (x: number, pw: number, dark: number) => {
    g.fillStyle = hgrad(g, x, x + pw, [[0, css(mix(0x5d4a38, 0, dark))], [.35, css(mix(0x9c8468, 0, dark))], [1, css(mix(0x3e3024, 0, dark))]]); g.fillRect(x, deck + 2, pw, bed - deck - 2);
    g.strokeStyle = css(0x2a1e14, .4); g.lineWidth = .6; for (let i = 0; i < 4; i++) { const px = x + 1 + r() * (pw - 2); g.beginPath(); g.moveTo(px, deck + 6); g.lineTo(px + (r() - .5) * 2, bed); g.stroke(); }
    /* wet band, tide line and weed */
    g.fillStyle = vgrad(g, water - 9, water + 5, [[0, css(0x120c08, 0)], [.45, css(0x120c08, .62)], [1, css(0x0d1210, .7)]]); g.fillRect(x, water - 9, pw, 14);
    g.fillStyle = css(0xd8d2b8, .4); g.fillRect(x, water - 5.5, pw, 1); g.fillStyle = css(0x5f7a3a, .55); g.fillRect(x, water + 1, pw, 4.5);
    g.fillStyle = vgrad(g, water + 4, bed, [[0, css(0x33402c, .5)], [1, css(0x1a2f2a, .55)]]); g.fillRect(x, water + 4, pw, bed - water);
    for (let i = 0; i < 12; i++) { g.fillStyle = css(r() < .5 ? 0x6f8a4a : 0xbfb9a2, .5); g.beginPath(); g.arc(x + r() * pw, water + r() * 34, .7 + r() * 1.1, 0, 7); g.fill(); }
  };
  post(w * .24, 5, .42); post(w * .74, 5, .42);
  /* cross-braces and a rubble bank, so it reads as a jetty in shallow water */
  const brace = (x0: number, y0: number, x1: number, y1: number, dark: number) => { for (const [lw, c, o] of [[4.4, 0x2a2018, 0], [3, 0x7d6850, -.4], [1, 0xa8927a, -1]] as const) { g.strokeStyle = css(mix(c, 0, dark)); g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0 + o); g.lineTo(x1, y1 + o); g.stroke(); } };
  brace(w * .13, water + span * .1, w * .87, water + span * .46, .3); brace(w * .87, water + span * .1, w * .13, water + span * .46, .12); brace(w * .1, water + span * .5, w * .9, water + span * .5, .2);
  /* deck seen slightly from above */
  const d = 8;
  poly(g, [[0, deck - d * .45], [w - 7, deck - d * .45], [w, deck + d * .55], [0, deck + d * .55]]); g.fillStyle = vgrad(g, deck - 4, deck + 5, [[0, css(0xb29d80)], [1, css(0x8f7a5f)]]); g.fill();
  for (let x = 0; x < w - 14; x += 8.5) {
    const t = x / w; g.fillStyle = css(mix(0xb8a286, 0x6e5b45, r() * .75), .75); poly(g, [[x, deck - d * .45], [x + 7.7, deck - d * .45], [Math.min(w, x + 8.1 + t * 7), deck + d * .55], [x + t * 7, deck + d * .55]]); g.save(); g.clip(); g.fillRect(x, deck - d, 20, d * 2);
    g.strokeStyle = css(0x3e2f20, .3); g.lineWidth = .5; for (let i = 0; i < 3; i++) { const q = x + 1 + r() * 7; g.beginPath(); g.moveTo(q, deck - d); g.lineTo(q + t * 6, deck + d); g.stroke(); }
    g.restore(); g.strokeStyle = css(0x2a1d12, .75); g.lineWidth = .8; g.beginPath(); g.moveTo(x, deck - d * .45); g.lineTo(x + t * 7, deck + d * .55); g.stroke();
    g.fillStyle = css(0x2b2622, .7); g.fillRect(x + 3 + t * 6, deck + d * .25, .9, .9);
  }
  /* edge beam with grain */
  g.fillStyle = vgrad(g, deck + 4, deck + 11, [[0, css(0x8a7359)], [.5, css(0x6a5540)], [1, css(0x3a2c1f)]]); g.fillRect(0, deck + d * .55, w, 6.5);
  g.strokeStyle = css(0x2a1d12, .4); g.lineWidth = .5; for (let i = 0; i < 9; i++) { const y = deck + 5 + r() * 5.5, x = r() * w * .6; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 10, y + (r() - .5) * 2, x + 20, y + (r() - .5) * 2, x + 16 + r() * 26, y); g.stroke(); }
  post(w * .1, 7.5, 0); post(w - 13, 7.5, 0);
  g.fillStyle = css(0x3a2c1f, .55); g.fillRect(0, deck + 11, w, 1.6);
  for (let row = 3; row >= 0; row--) for (let i = 0; i < 7 - row * 1.5; i++) { const q = 5 + r() * 5; boulder(g, i * 12.5 + r() * 7 - 2, bed + 7 - row * 7.5, q * 1.25, q, [0x4d5048, 0x3f433e, 0x5a584c][Math.floor(r() * 3)]!, r); }
  return L;
}
/** Hull with the waterline at y = `wl`. */
export function boat(kind: Vessel, w: number, h: number, wl: number, scale: number): Layer {
  const L = layer(w, h, scale), g = L.g, kay = kind === 'kayak', hull = kay ? 0xe08a2a : kind === 'tinny' ? 0xb4bdc2 : 0xeef1f2, top = wl - (kay ? 9 : kind === 'offshore' ? 25 : 19);
  g.beginPath(); g.moveTo(-6, top + 2);
  if (kay) { g.quadraticCurveTo(w * .5, top + 3, w - 3, top - 4); g.quadraticCurveTo(w * .86, wl + 6, w * .5, wl + 7); g.lineTo(-6, wl + 7); }
  else { g.quadraticCurveTo(w * .6, top + 2, w - 3, top - 7); g.quadraticCurveTo(w * .9, wl - 1, w * .72, wl + 9); g.lineTo(-6, wl + 9); }
  g.closePath(); g.fillStyle = vgrad(g, top - 6, wl + 9, [[0, css(mix(hull, 0xffffff, .45))], [.35, css(hull)], [.75, css(mix(hull, 0x1c2a34, .5))], [1, css(0x14202a)]]); g.fill();
  g.save(); g.clip();
  g.strokeStyle = css(0x1a2630, .28); g.lineWidth = .8; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, top + i * 5 + 2); g.quadraticCurveTo(w * .6, top + i * 5 + 2, w, top + i * 5 - 6); g.stroke(); }
  if (!kay && kind !== 'tinny') { g.fillStyle = css(kind === 'offshore' ? 0x1d3f6e : 0x2f7f8d, .92); g.beginPath(); g.moveTo(-6, wl - 8); g.quadraticCurveTo(w * .6, wl - 8, w, wl - 18); g.lineTo(w, wl - 13); g.quadraticCurveTo(w * .6, wl - 3, -6, wl - 3); g.fill(); }
  g.fillStyle = css(0x0b1418, .45); g.fillRect(-6, wl - 2, w + 6, 12);
  g.restore();
  g.strokeStyle = css(mix(hull, 0, .35)); g.lineWidth = 2; g.beginPath(); g.moveTo(-6, top + 2); if (kay) g.quadraticCurveTo(w * .5, top + 3, w - 3, top - 4); else g.quadraticCurveTo(w * .6, top + 2, w - 3, top - 7); g.stroke();
  g.strokeStyle = css(0xffffff, .55); g.lineWidth = .7; g.stroke();
  return L;
}

/* ---------- the fisher: feet at (40, 100), about 7.5 heads tall, facing right ---------- */
export const BODY_W = 80, BODY_H = 108, FEET_X = 38, FEET_Y = 104, SHOULDER = { x: 40, y: 39 };
const SKIN = 0xc68f69, SHIRT = 0x4d7ea6;
export function fisher(scale: number): Layer {
  const L = layer(BODY_W, BODY_H, scale), g = L.g;
  const limb = (pts: [number, number, number][], c0: number, c1: number) => {
    const l: [number, number][] = [], r: [number, number][] = []; pts.forEach(([x, y, w]) => { l.push([x - w, y]); r.push([x + w, y]); });
    curve(g, l); curve(g, r.reverse(), false); g.closePath(); const x0 = Math.min(...l.map((p) => p[0])), x1 = Math.max(...r.map((p) => p[0])); g.fillStyle = hgrad(g, x0, x1, [[0, css(mix(c0, 0, .42))], [.5, css(c0)], [1, css(c1)]]); g.fill();
  };
  const shoe = (x: number, c: number) => { g.beginPath(); g.moveTo(x - 4, 97); g.quadraticCurveTo(x - 5, 103, x - 4, 104); g.lineTo(x + 9, 104); g.quadraticCurveTo(x + 10, 100.5, x + 4, 99.5); g.lineTo(x + 2.5, 96.5); g.closePath(); g.fillStyle = vgrad(g, 96, 104, [[0, css(mix(c, 0xffffff, .15))], [1, css(mix(c, 0, .5))]]); g.fill(); g.fillStyle = css(0xd9d2c4); g.fillRect(x - 4, 103, 13.4, 1.3); };
  /* back leg, front leg */
  limb([[34, 76, 3.9], [31.5, 84, 3.4], [30, 92, 2.5], [30, 98, 2.2]], mix(SKIN, 0, .3), mix(SKIN, 0, .15)); shoe(30, 0x4a3b2e);
  limb([[42, 76, 4.2], [43, 84, 3.8], [43, 91, 2.9], [42.5, 98, 2.3]], SKIN, mix(SKIN, 0xffe2c0, .3)); shoe(42.5, 0x5e4a38);
  /* cargo shorts */
  g.beginPath(); g.moveTo(31.5, 58); g.lineTo(46.5, 58); g.quadraticCurveTo(49, 68, 48, 79); g.lineTo(38.6, 80); g.lineTo(38, 70); g.lineTo(37, 79.5); g.lineTo(28.8, 78); g.quadraticCurveTo(29.5, 66, 31.5, 58); g.closePath();
  g.fillStyle = hgrad(g, 28, 49, [[0, css(0x5d5642)], [.55, css(0x9b9071)], [1, css(0xb4a985)]]); g.fill();
  g.strokeStyle = css(0x3b3526, .55); g.lineWidth = .7; for (const [a, b, c, d] of [[38, 62, 38, 70], [41, 66, 46, 66], [41, 66, 41.4, 73], [31, 68, 34, 74], [44, 72, 47, 77]] as const) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
  g.fillStyle = css(0x3b2a1c); g.fillRect(31, 57, 16, 2.4); g.fillStyle = css(0xc9b06a); g.fillRect(44, 57.2, 2.2, 2);
  /* neck */
  g.beginPath(); g.moveTo(36.4, 26); g.lineTo(36, 36); g.lineTo(44, 36); g.lineTo(42.6, 27); g.closePath(); g.fillStyle = hgrad(g, 36, 44, [[0, css(mix(SKIN, 0, .5))], [1, css(mix(SKIN, 0, .18))]]); g.fill();
  /* shirt with side light and folds */
  g.beginPath(); g.moveTo(35.4, 33); g.quadraticCurveTo(29.5, 35, 28.8, 41); g.quadraticCurveTo(29.4, 50, 30, 60); g.quadraticCurveTo(39, 62.4, 48, 60); g.quadraticCurveTo(50.4, 48, 48.6, 40); g.quadraticCurveTo(47.4, 34.6, 43.6, 33.4); g.quadraticCurveTo(39.6, 36.4, 35.4, 33); g.closePath();
  g.fillStyle = hgrad(g, 28, 51, [[0, css(mix(SHIRT, 0, .52))], [.42, css(SHIRT)], [.8, css(mix(SHIRT, 0xffffff, .24))], [1, css(mix(SHIRT, 0, .08))]]); g.fill();
  g.save(); g.clip();
  g.lineCap = 'round';
  for (const [a, b, c, d, e, f] of [[31, 44, 36, 48, 41, 49], [30, 52, 37, 55, 43, 53], [47, 45, 43, 50, 44, 56], [33, 58, 38, 56, 46, 58], [34, 38, 35, 43, 33, 47]] as const) {
    g.strokeStyle = css(0x14283a, .34); g.lineWidth = 1.5; g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(c, d, e, f); g.stroke();
    g.strokeStyle = css(0xffffff, .16); g.lineWidth = .9; g.beginPath(); g.moveTo(a, b + 1.5); g.quadraticCurveTo(c, d + 1.6, e, f + 1.5); g.stroke();
  }
  g.strokeStyle = css(0x14283a, .4); g.lineWidth = .6; g.strokeRect(41.5, 41, 5.5, 6); g.beginPath(); g.moveTo(41.5, 42.8); g.lineTo(47, 42.8); g.stroke();
  g.restore();
  poly(g, [[36, 32.6], [39.6, 36.6], [43.8, 33], [43, 31.6], [39.4, 34.4], [36.6, 31.4]]); g.fillStyle = css(mix(SHIRT, 0xffffff, .3)); g.fill();
  /* head in profile: 13 units from chin to crown */
  g.beginPath(); g.moveTo(34.6, 20); g.quadraticCurveTo(34.4, 14.8, 40, 14.6); g.quadraticCurveTo(45, 14.6, 45.4, 19); g.lineTo(45.5, 20.6); g.lineTo(47.3, 23.4); g.quadraticCurveTo(47.2, 24.3, 45.8, 24.3); g.lineTo(46, 25.8); g.lineTo(45.6, 26.7); g.quadraticCurveTo(46, 29.6, 43, 29.7); g.quadraticCurveTo(39.4, 29.4, 37.6, 27); g.quadraticCurveTo(34.8, 24.6, 34.6, 20); g.closePath();
  g.fillStyle = hgrad(g, 34, 47, [[0, css(mix(SKIN, 0, .36))], [.5, css(SKIN)], [1, css(mix(SKIN, 0xffe6c8, .3))]]); g.fill();
  g.save(); g.clip();
  g.fillStyle = vgrad(g, 17, 24, [[0, css(0x2a1408, .62)], [.55, css(0x2a1408, .42)], [1, css(0x2a1408, 0)]]); g.fillRect(34, 16, 14, 9); /* shade from the brim */
  soft(g, 43, 28, 4.6, 0x3a281c, .34);
  g.fillStyle = css(0x35241a); g.beginPath(); g.moveTo(34, 18); g.lineTo(39.4, 18.4); g.quadraticCurveTo(39.6, 21, 38.2, 21.6); g.quadraticCurveTo(37.6, 24.4, 36.4, 26); g.lineTo(33.8, 23); g.fill();
  g.restore();
  g.fillStyle = css(mix(SKIN, 0, .22)); g.beginPath(); g.ellipse(39.4, 22.6, 1.4, 2.1, .1, 0, 7); g.fill(); g.strokeStyle = css(0x5a3522, .7); g.lineWidth = .5; g.stroke();
  g.fillStyle = css(0x1c120c); g.beginPath(); g.ellipse(44, 21.3, .75, .6, 0, 0, 7); g.fill(); g.strokeStyle = css(0x2a1a10, .8); g.lineWidth = .8; g.beginPath(); g.moveTo(42.6, 19.9); g.lineTo(45.2, 20); g.stroke();
  g.strokeStyle = css(0x6a3626, .8); g.lineWidth = .7; g.beginPath(); g.moveTo(45.9, 26); g.lineTo(43.6, 26.2); g.stroke();
  /* cap */
  const CAP = 0xa83246;
  g.beginPath(); g.moveTo(33.9, 19); g.quadraticCurveTo(33.2, 11.4, 40, 11.2); g.quadraticCurveTo(45.6, 11.4, 46, 18.2); g.quadraticCurveTo(40, 17.4, 33.9, 19); g.closePath(); g.fillStyle = hgrad(g, 33, 46, [[0, css(mix(CAP, 0, .5))], [.55, css(CAP)], [1, css(mix(CAP, 0xffffff, .22))]]); g.fill();
  g.strokeStyle = css(0x3c0d16, .5); g.lineWidth = .5; g.beginPath(); g.moveTo(40, 11.4); g.quadraticCurveTo(38.4, 14, 38.6, 18); g.stroke();
  g.beginPath(); g.moveTo(44.2, 17.3); g.quadraticCurveTo(49.6, 16.9, 53.2, 19.2); g.quadraticCurveTo(49, 19.5, 44.4, 19.2); g.closePath(); g.fillStyle = vgrad(g, 16.8, 19.6, [[0, css(mix(CAP, 0xffffff, .22))], [.6, css(mix(CAP, 0, .2))], [1, css(mix(CAP, 0, .6))]]); g.fill();
  return L;
}
export const ARM = { skin: SKIN, sleeve: SHIRT };

/* ---------- underwater structure: baseline is the bottom of the layer ---------- */
export function structure(kind: Cover, w: number, h: number, scale: number): Layer {
  const L = layer(w, h, scale), g = L.g, r = seeded(kind.length * 53 + 7), cx = w / 2;
  if (kind === 'log') {
    const branch = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number) => {
      const n = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / n, ny = (x1 - x0) / n; poly(g, [[x0 + nx * w0, y0 + ny * w0], [x1 + nx * w1, y1 + ny * w1], [x1 - nx * w1, y1 - ny * w1], [x0 - nx * w0, y0 - ny * w0]]);
      const q = g.createLinearGradient(x0 - nx * w0, y0 - ny * w0, x0 + nx * w0, y0 + ny * w0); q.addColorStop(ny > 0 ? 0 : 1, css(0x9b8262)); q.addColorStop(.5, css(0x5c4732)); q.addColorStop(ny > 0 ? 1 : 0, css(0x20160d)); g.fillStyle = q; g.fill();
      g.strokeStyle = css(0x1b120a, .5); g.lineWidth = .7; for (let i = -2; i <= 2; i++) { const k = i * .32; g.beginPath(); g.moveTo(x0 + nx * w0 * k, y0 + ny * w0 * k); g.quadraticCurveTo((x0 + x1) / 2 + r() * 2, (y0 + y1) / 2 + r() * 2, x1 + nx * w1 * k, y1 + ny * w1 * k); g.stroke(); }
    };
    branch(cx + 6, h - 16, cx + 22, h * .28, 3.2, 1); branch(cx - 14, h - 12, cx - 24, h * .42, 2.6, .8); branch(cx + 16, h * .5, cx + 30, h * .4, 1.6, .6);
    branch(4, h - 5, w - 6, h - 19, 8, 5);
    g.fillStyle = css(0xa48c69); g.beginPath(); g.ellipse(w - 6, h - 19, 2.4, 5, -.18, 0, 7); g.fill(); g.strokeStyle = css(0x4b3723, .8); g.lineWidth = .6; g.beginPath(); g.ellipse(w - 6, h - 19, 1.2, 2.6, -.18, 0, 7); g.stroke();
    for (let i = 0; i < 26; i++) soft(g, 8 + r() * (w - 18), h - 12 - r() * 8, 2 + r() * 4, 0x55783c, .4);
  } else if (kind === 'rock') { boulder(g, cx + w * .2, h + 1, w * .27, h * .52, 0x6f7a78, r); boulder(g, cx - w * .12, h + 1, w * .33, h * .86, 0x7d8480, r); boulder(g, cx - w * .36, h + 1, w * .13, h * .32, 0x66706c, r); for (let i = 0; i < 22; i++) soft(g, w * .2 + r() * w * .6, h * .3 + r() * h * .5, 2 + r() * 4, 0x6a8a4a, .3); }
  else if (kind === 'coral') {
    boulder(g, cx, h + 1, w * .4, h * .5, 0x8a7c70, r);
    for (let i = 0; i < 12; i++) {
      const x = w * .18 + r() * w * .64, y = h - h * .18 - Math.sin(((x / w) * .9 + .05) * Math.PI) * h * .3 * r() - 2, c = [0xd9727f, 0xe0a357, 0x9a7ac4, 0x73b59a, 0xe8d08a][i % 5]!, s = h * (.13 + r() * .13);
      if (i % 3 === 0) {
        g.lineCap = 'round'; const twig = (x0: number, y0: number, a: number, l: number, lw: number): void => { const x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l; g.lineWidth = lw; g.strokeStyle = css(mix(c, 0x20140f, .45 - (2.6 - lw) * .16)); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); if (lw > 1.1) { twig(x1, y1, a - .28 - r() * .3, l * .74, lw * .76); twig(x1, y1, a + .28 + r() * .3, l * .74, lw * .76); } else { g.fillStyle = css(mix(c, 0xffffff, .3)); g.beginPath(); g.arc(x1, y1, .8, 0, 7); g.fill(); } };
        for (let k = -2; k <= 2; k++) twig(x + k * s * .14, y + s * .5, -Math.PI / 2 + k * .32, s * .42, 2.6);
      }
      else if (i % 3 === 1) { boulder(g, x, y + s * .7, s * .95, s, c, r); g.strokeStyle = css(mix(c, 0, .5), .4); g.lineWidth = .7; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + (r() - .5) * s, y + r() * s * .5, s * .18, r() * 3, 3 + r() * 3); g.stroke(); } }
      else { g.fillStyle = vgrad(g, y - 3, y + 5, [[0, css(mix(c, 0xffffff, .3))], [1, css(mix(c, 0, .5))]]); g.beginPath(); g.ellipse(x, y, s * 1.25, s * .28, 0, 0, 7); g.fill(); g.fillRect(x - 2, y, 4, s * .6); }
    }
  } else if (kind === 'pylon') {
    for (const x of [w * .14, w * .5, w * .86]) { g.fillStyle = hgrad(g, x - 5, x + 5, [[0, css(0x3b2e22)], [.35, css(0x8d7860)], [1, css(0x2a2018)]]); g.fillRect(x - 5, 6, 10, h - 6); for (let i = 0; i < 46; i++) { g.fillStyle = css([0xcfc8b4, 0x6f7f56, 0x4a4238][i % 3]!, .6); g.beginPath(); g.arc(x - 5 + r() * 10, h * .22 + r() * h * .7, .8 + r() * 1.5, 0, 7); g.fill(); } }
    g.fillStyle = vgrad(g, 0, 9, [[0, css(0xa38d70)], [1, css(0x55432f)]]); g.fillRect(0, 0, w, 8); g.strokeStyle = css(0x2a1d12, .6); g.lineWidth = .8; for (let x = 0; x < w; x += 9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 4); g.stroke(); }
    g.strokeStyle = css(0x4a3a2a); g.lineWidth = 3; g.beginPath(); g.moveTo(w * .14, h * .16); g.lineTo(w * .5, h * .34); g.moveTo(w * .86, h * .16); g.lineTo(w * .5, h * .34); g.stroke();
  } else if (kind === 'mangrove') {
    const trunk = h * .24; g.lineCap = 'round';
    const root = (x0: number, y0: number, x1: number, y1: number, w0: number, c: number) => {
      const mx = x0 + (x1 - x0) * .72, my = y0 - Math.abs(x1 - x0) * .12, at = (t: number) => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * my + t * t * y1] as const;
      for (let i = 0; i < 14; i++) { const p = at(i / 14), q = at((i + 1) / 14), lw = w0 * (1 - i / 22); g.lineWidth = lw; g.strokeStyle = css(mix(c, 0, .5)); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.lineWidth = lw * .5; g.strokeStyle = css(mix(c, 0xd8c8a0, .12)); g.beginPath(); g.moveTo(p[0] + lw * .16, p[1]); g.lineTo(q[0] + lw * .16, q[1]); g.stroke(); }
      return at(.55);
    };
    for (let i = 0; i < 13; i++) {
      const side = i % 2 ? 1 : -1, y0 = trunk + r() * h * .24, reach = w * (.08 + r() * .36), c = mix(0x86705a, 0x3a2c20, r() * .8), m = root(cx + side * 2, y0, cx + side * reach, h, 3.2 + r() * 2.4, c);
      if (r() < .6) root(m[0], m[1], m[0] + side * w * (.02 + r() * .1), h, 2.2, c);
    }
    for (let i = 0; i < 16; i++) { const x = w * .04 + r() * w * .92; g.strokeStyle = css(0x4a3b2c); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, h); g.lineTo(x + (r() - .5) * 2, h - 5 - r() * 9); g.stroke(); }
    poly(g, [[cx - 5, h * .05], [cx + 5, h * .05], [cx + 6.5, trunk], [cx + 3, h * .55], [cx - 3, h * .55], [cx - 6.5, trunk]]); g.fillStyle = hgrad(g, cx - 6, cx + 6, [[0, css(0x3b2e22)], [.6, css(0x8b7459)], [1, css(0x4a3a2a)]]); g.fill();
    for (const [dx, dy, s] of [[-w * .2, h * .1, 17], [w * .2, h * .09, 18], [0, h * .06, 21]] as const) canopy(g, cx + dx, dy, s, s * .55, 0x3d7a3c, r);
  }
  return L;
}

/** Seabed with ripple marks, pebbles and shells. */
export function bed(loc: Location, w: number, h: number, scale: number): Layer {
  const L = layer(w, h, scale), g = L.g, r = seeded(19 + loc.level), base = loc.water === 'fresh' ? 0x9c875f : loc.scenery === 'mangroves' ? 0x7d6c4e : 0xd8c494;
  const y = (x: number) => h * .2 + Math.sin(x * .021 + loc.level) * h * .08 + Math.sin(x * .05) * h * .04;
  g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 4; x += 4) g.lineTo(x, y(x)); g.lineTo(w + 4, h); g.closePath();
  g.fillStyle = vgrad(g, 0, h, [[0, css(mix(base, 0xffffff, .12))], [.4, css(base)], [1, css(mix(base, 0x1a1208, .55))]]); g.fill(); g.save(); g.clip();
  for (let row = 0; row < 6; row++) { const yy = h * (.32 + row * .125); g.strokeStyle = css(0x2a1e10, .16); g.lineWidth = 1 + row * .25; g.beginPath(); for (let x = 0; x <= w; x += 5) { const q = yy + Math.sin(x * (.16 - row * .012) + row * 2) * (1 + row * .3) + Math.sin(x * .03 + row) * 2; if (x) g.lineTo(x, q); else g.moveTo(x, q); } g.stroke(); g.translate(0, 1.6); g.strokeStyle = css(0xffffff, .13); g.stroke(); g.translate(0, -1.6); }
  for (let i = 0; i < w / 5; i++) { const x = r() * w, yy = y(x) + 3 + r() * h * .75, s = .8 + r() * 2.6; g.fillStyle = css(0x1a1208, .3); g.beginPath(); g.ellipse(x + 1, yy + s * .5, s * 1.2, s * .5, 0, 0, 7); g.fill(); g.fillStyle = css(mix(base, [0x5b5a55, 0xf4ead2, 0x8a6a4a][i % 3]!, .6)); g.beginPath(); g.ellipse(x, yy, s, s * .65, r(), 0, 7); g.fill(); }
  g.restore();
  return L;
}

/** Two of these sliding over each other make moving caustics. */
export function causticTile(size: number, seed: number): HTMLCanvasElement {
  const L = layer(size, size), g = L.g, img = g.createImageData(size, size), T = (Math.PI * 2) / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, px = x * T, py = y * T;
    for (let i = 1; i <= 3; i++) { const nx = px + Math.sin(py * i + seed + i) * .75, ny = py + Math.sin(px * i + seed * 2 + i * 1.7) * .75; v += Math.pow(1 - Math.abs(Math.sin(nx + ny * (i % 2 ? 1 : -1) + i)), 5) / i; px = nx; py = ny; }
    const o = (y * size + x) * 4; img.data[o] = 235; img.data[o + 1] = 255; img.data[o + 2] = 235; img.data[o + 3] = Math.min(255, v * 175);
  }
  g.putImageData(img, 0, 0); return L.c;
}
/** A single soft-edged shaft of light. */
export function rayTile(): HTMLCanvasElement {
  const L = layer(64, 256), g = L.g;
  g.fillStyle = hgrad(g, 0, 64, [[0, 'rgba(255,255,255,0)'], [.35, 'rgba(255,255,255,.7)'], [.6, 'rgba(255,255,255,.85)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = vgrad(g, 0, 256, [[0, 'rgba(0,0,0,.9)'], [.5, 'rgba(0,0,0,.42)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(0, 0, 64, 256);
  return L.c;
}
