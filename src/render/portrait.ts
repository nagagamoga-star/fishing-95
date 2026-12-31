/** Field-guide style fish portraits. One painter, one row of anatomy and colour per species. */
import type { Species } from '../data/fish';
import { css, curve, glow, hgrad, layer, lerp, mix, poly, seeded, soft, vgrad, type G, type Layer } from './paint';

type P = [number, number];
type Prof = readonly (readonly [number, number])[];
/** Fin along the back or belly: t0..t1 from snout to tail, heights as a share of body depth. */
interface Fin { a: number; b: number; h: number[]; lean?: number; spiny?: boolean; c?: number }
interface Look {
  d: number; top: Prof; bot: Prof; back: number; side: number; belly: number; fin: number;
  tail: ['round' | 'square' | 'fork' | 'lunate', number, number, number?];
  dorsal: Fin[]; anal: Fin[]; pelvic?: number; pect?: [number, number, number?];
  eye?: number; eyeR?: number; eyeY?: number; eyeT?: number; scales?: [number, number]; mouth?: [number, number]; gill?: number;
  marks?: (g: G, b: Body) => void; over?: (g: G, b: Body) => void; aura?: number;
}
interface Body { L: number; H: number; X: (t: number) => number; T: (t: number) => number; B: (t: number) => number; /** point at t along the body, v 0 back to 1 belly */ at: (t: number, v: number) => P }

export const PW = 900, PH = 480;
const MID = 244, PED = 214;

/* ---------- body outlines, snout to tail root ---------- */
const deep: Prof = [[0, .02], [.05, .34], [.12, .66], [.22, .93], [.34, 1], [.5, .95], [.68, .7], [.84, .36], [.94, .23], [1, .23]];
const deepB: Prof = [[0, .06], [.08, .34], [.2, .68], [.36, .86], [.54, .84], [.7, .6], [.85, .32], [1, .22]];
const bass: Prof = [[0, .02], [.07, .3], [.16, .62], [.28, .92], [.4, 1], [.55, .93], [.72, .68], [.87, .36], [1, .27]];
const bassB: Prof = [[0, .1], [.1, .46], [.22, .76], [.38, .92], [.55, .86], [.72, .58], [.87, .32], [1, .26]];
const barraT: Prof = [[0, 0], [.07, .13], [.14, .25], [.2, .42], [.27, .75], [.36, .97], [.46, 1], [.6, .85], [.76, .56], [.9, .34], [1, .31]];
const barraB: Prof = [[0, .16], [.08, .42], [.18, .66], [.34, .86], [.5, .86], [.66, .68], [.8, .44], [.92, .3], [1, .29]];
const slim: Prof = [[0, .02], [.08, .4], [.2, .8], [.36, 1], [.55, .9], [.75, .58], [.9, .28], [1, .22]];
const slimB: Prof = [[0, .06], [.1, .44], [.24, .78], [.42, .9], [.6, .78], [.78, .48], [.9, .26], [1, .2]];
const gtT: Prof = [[0, .12], [.03, .42], [.08, .72], [.17, .95], [.28, 1], [.46, .9], [.68, .56], [.86, .2], [1, .07]];
const gtB: Prof = [[0, .2], [.06, .46], [.18, .72], [.34, .86], [.5, .8], [.7, .5], [.87, .17], [1, .07]];
const queenT: Prof = [[0, .04], [.08, .42], [.2, .8], [.36, 1], [.54, .92], [.76, .5], [.92, .16], [1, .1]];
const mackT: Prof = [[0, .02], [.08, .4], [.2, .76], [.38, 1], [.56, .9], [.76, .5], [.9, .2], [1, .1]];
const marlT: Prof = [[0, .16], [.05, .46], [.13, .84], [.22, 1], [.4, .9], [.64, .6], [.86, .24], [1, .12]];
const marlB: Prof = [[0, .12], [.08, .44], [.22, .8], [.4, .86], [.62, .62], [.86, .22], [1, .12]];
const flatT: Prof = [[0, .1], [.08, .42], [.18, .74], [.28, .94], [.4, 1], [.6, .82], [.82, .48], [1, .33]];
const flatB: Prof = [[0, .16], [.1, .42], [.28, .6], [.5, .56], [.78, .36], [1, .3]];
const catT: Prof = [[0, .2], [.05, .46], [.14, .72], [.27, 1], [.4, .96], [.6, .7], [.82, .38], [1, .3]];
const catB: Prof = [[0, .22], [.07, .5], [.2, .78], [.36, .9], [.55, .74], [.78, .42], [1, .28]];
const levT: Prof = [[0, .3], [.05, .56], [.14, .82], [.26, 1], [.42, .96], [.62, .74], [.82, .44], [1, .3]];

/* ---------- markings ---------- */
const spots = (n: number, c: number, r: number, v0: number, v1: number, ring?: number, t0 = .04, t1 = .98) => (g: G, b: Body) => {
  const rnd = seeded(29), put: P[] = [];
  for (let i = 0; i < n * 9 && put.length < n; i++) {
    const p = b.at(t0 + rnd() * (t1 - t0), v0 + rnd() * (v1 - v0)); if (put.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < r * 3.1)) continue;
    put.push(p); const s = r * (.75 + rnd() * .5);
    if (ring !== undefined) { g.fillStyle = css(ring, .75); g.beginPath(); g.arc(p[0], p[1], s * 1.55, 0, 7); g.fill(); }
    g.fillStyle = css(c, .95); g.beginPath(); g.arc(p[0], p[1], s, 0, 7); g.fill();
  }
};
const bars = (list: [number, number][], c: number, a: number, v1 = .8, slant = 0) => (g: G, b: Body) => {
  for (const [t, w] of list) {
    const [x, y] = b.at(t, 0), [x2, y2] = b.at(t + slant, v1), k = w * b.L, q = g.createLinearGradient(x - k, 0, x + k, 0);
    q.addColorStop(0, css(c, 0)); q.addColorStop(.35, css(c, a)); q.addColorStop(.65, css(c, a)); q.addColorStop(1, css(c, 0));
    g.fillStyle = q; g.beginPath(); g.moveTo(x - k, y - 6); g.lineTo(x + k, y - 6); g.quadraticCurveTo(x + k * .9, (y + y2) / 2, x2 + k * .35, y2); g.lineTo(x2 - k * .35, y2); g.quadraticCurveTo(x - k * .9, (y + y2) / 2, x - k, y - 6); g.fill();
  }
};
const mottle = (n: number, c: number, a: number, r: number, v0 = 0, v1 = .7) => (g: G, b: Body) => { const rnd = seeded(83); for (let i = 0; i < n; i++) { const p = b.at(.04 + rnd() * .94, v0 + rnd() * (v1 - v0)); soft(g, p[0], p[1], r * (.5 + rnd()), c, a); } };
const stripe = (v: number, w: number, c: number, a: number, t0 = .2) => (g: G, b: Body) => { g.strokeStyle = css(c, a); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 20; i++) { const p = b.at(lerp(t0, 1, i / 20), v); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); };
const all = (...f: ((g: G, b: Body) => void)[]) => (g: G, b: Body) => f.forEach((x) => x(g, b));

/* ---------- species ---------- */
const spiny = [.1, .3, .34, .31, .27, .24, .2], hump = [.18, .25, .28, .28, .25, .2, .06], snapper: Fin[] = [{ a: .27, b: .6, h: [.1, .2, .25, .25, .23, .2, .17], spiny: true }, { a: .6, b: .86, h: [.17, .22, .25, .26, .24, .18, .04] }], softAnal: Fin[] = [{ a: .66, b: .84, h: [.1, .26, .28, .25, .2, .13, .03], lean: .55 }];
const grouper: Fin[] = [{ a: .27, b: .58, h: [.1, .16, .18, .18, .17, .17, .17], spiny: true }, { a: .58, b: .86, h: [.17, .23, .28, .3, .29, .23, .06] }];
const barra: Look = { d: .335, top: barraT, bot: barraB, back: 0x4d5f47, side: 0xb4beb0, belly: 0xf3f4ea, fin: 0x5b5340, tail: ['round', .62, 128], dorsal: [{ a: .36, b: .58, h: [.14, .3, .42, .38, .3, .2, .06], spiny: true }, { a: .6, b: .83, h: [.14, .27, .31, .3, .27, .2, .05] }], anal: [{ a: .7, b: .85, h: [.08, .24, .28, .27, .22, .15, .04], lean: .5 }], pelvic: .24, pect: [82, 24], eye: 0xe0a83c, eyeR: 14, eyeY: .3, eyeT: .13, scales: [21, 1], mouth: [.165, .15], gill: .27, marks: all(stripe(.42, 3, 0x3f4a3c, .5, .28), mottle(14, 0xd8c878, .16, 60, .1, .5)) };
const jack: Look = { d: .4, top: bass, bot: bassB, back: 0x5a2216, side: 0xa8452a, belly: 0xdc9a74, fin: 0x7a2a1c, tail: ['square', .74, 106], dorsal: snapper, anal: softAnal, pelvic: .27, pect: [104, 26, 0xc06a48], eye: 0xe0b050, eyeR: 14, scales: [15, .9], mouth: [.135, .13], marks: all(bars([.3, .39, .48, .57, .66, .75, .84].map((t) => [t, .028] as [number, number]), 0x4a160c, .26, .75), mottle(18, 0xe08a4a, .16, 50, .2, .8)) };
const gt: Look = { d: .43, top: gtT, bot: gtB, back: 0x39464f, side: 0x9babb2, belly: 0xeef2f0, fin: 0x35424a, tail: ['lunate', 1, 150, .6], dorsal: [{ a: .31, b: .44, h: [.05, .11, .13, .12, .1, .06, .01], spiny: true, lean: .8 }, { a: .47, b: .95, h: [.06, .42, .2, .1, .08, .07, .02], lean: .95 }], anal: [{ a: .54, b: .95, h: [.05, .4, .18, .1, .08, .06, .02], lean: .95 }], pelvic: .14, pect: [176, 26, 0x55646c], eye: 0xc9b46a, eyeR: 15, eyeY: .3, eyeT: .12, scales: [8, .35], mouth: [.12, .12], gill: .25, marks: mottle(40, 0x20303a, .16, 9, .1, .75), over: scutes };
const marlin: Look = { d: .27, top: marlT, bot: marlB, back: 0x0c2446, side: 0x2f5f92, belly: 0xeaf0f2, fin: 0x0d2144, tail: ['lunate', 1.45, 140, .7], dorsal: [{ a: .13, b: .74, h: [.16, .74, .42, .26, .2, .16, .03], lean: .5 }, { a: .84, b: .91, h: [.04, .13, .12, .1, .07, .04, .01], lean: .9 }], anal: [{ a: .56, b: .72, h: [.05, .44, .24, .14, .09, .06, .01], lean: .75 }], pelvic: .34, pect: [140, 20], eye: 0x9fb6c6, eyeR: 16, eyeY: .1, eyeT: .1, mouth: [.15, .1], gill: .24, marks: all(bars(Array.from({ length: 12 }, (_, i) => [.24 + i * .058, .012] as [number, number]), 0x7fd0ff, .3, .62), stripe(.46, 10, 0x5cb4e8, .18)) };

const LOOK: Record<string, Look> = {
  Minnow: { d: .235, top: slim, bot: slimB, back: 0x5a7a72, side: 0xc7d8dc, belly: 0xffffff, fin: 0xb9c8c0, tail: ['fork', 1.15, 118, .55], dorsal: [{ a: .46, b: .6, h: [.12, .5, .54, .46, .36, .24, .04], lean: .7 }], anal: [{ a: .64, b: .8, h: [.08, .36, .32, .26, .2, .13, .03], lean: .7 }], pelvic: .3, pect: [70, 18, 0xd4e0dc], eye: 0xf0ead0, eyeR: 19, eyeT: .1, eyeY: .14, scales: [15, .6], mouth: [.05, .03], marks: all(stripe(.42, 13, 0x2c5a78, .55, .12), stripe(.35, 5, 0xa8f0e8, .7, .16)) },
  Perch: { d: .37, top: bass, bot: bassB, back: 0x4c5420, side: 0xa39a48, belly: 0xf0e6b4, fin: 0xb07a34, tail: ['fork', .82, 104, .22], dorsal: [{ a: .27, b: .57, h: spiny, spiny: true }, { a: .59, b: .84, h: hump }], anal: softAnal, pelvic: .26, pect: [84, 24, 0xd8a858], eye: 0xe08a34, eyeR: 15, scales: [15, .8], mouth: [.11, .1], marks: bars([.24, .36, .48, .6, .72, .85].map((t) => [t, .04] as [number, number]), 0x2a3010, .6, .74) },
  'Sooty Grunter': { d: .385, top: bass, bot: bassB, back: 0x191714, side: 0x45403a, belly: 0x857a6a, fin: 0x1c1a18, tail: ['square', .8, 104], dorsal: [{ a: .29, b: .6, h: [.09, .2, .24, .24, .22, .2, .17], spiny: true }, { a: .6, b: .84, h: [.17, .24, .28, .28, .25, .18, .04] }], anal: softAnal, pelvic: .25, pect: [84, 24, 0x38332e], eye: 0xb98a3a, eyeR: 12, scales: [13, 1], mouth: [.085, .06], marks: mottle(22, 0x0c0b0a, .26, 40) },
  Bream: { d: .46, top: deep, bot: deepB, back: 0x5a6250, side: 0xc4c6b4, belly: 0xfafaf0, fin: 0xcfb23e, tail: ['fork', .74, 116, .42, ], dorsal: [{ a: .27, b: .6, h: [.09, .2, .23, .22, .2, .17, .14], spiny: true, c: 0x7c8068 }, { a: .6, b: .86, h: [.14, .16, .17, .16, .15, .12, .03], c: 0x7c8068 }], anal: [{ a: .64, b: .85, h: [.1, .2, .18, .16, .14, .1, .03], lean: .5 }], pelvic: .24, pect: [132, 22, 0xdcc65a], eye: 0xd9c27a, eyeR: 15, scales: [15, .85], mouth: [.08, .055], marks: all(stripe(.32, 2.5, 0x4a4e3c, .5, .26), (g, b) => { const p = b.at(.27, .3); soft(g, p[0], p[1], 16, 0x2b2d22, .4); }) },
  Catfish: { d: .3, top: catT, bot: catB, back: 0x2f2c34, side: 0x69636c, belly: 0xe0dad4, fin: 0x35313a, tail: ['fork', 1.15, 128, .55], dorsal: [{ a: .29, b: .41, h: [.1, .56, .5, .4, .3, .2, .03], lean: .55 }, { a: .7, b: .82, h: [.03, .13, .18, .19, .17, .1, .02], lean: 1 }], anal: [{ a: .64, b: .8, h: [.08, .28, .32, .3, .24, .16, .03], lean: .6 }], pelvic: .26, pect: [96, 22, 0x3c3842], eye: 0xc9b98a, eyeR: 9, eyeT: .12, eyeY: .2, mouth: [.09, .04], gill: .24, marks: mottle(26, 0x17151b, .2, 30, 0, .5), over: whiskers },
  Barramundi: barra,
  'Mangrove Jack': jack,
  'Sand Whiting': { d: .205, top: slim, bot: slimB, back: 0xa89c74, side: 0xe2ddc6, belly: 0xffffff, fin: 0xe2c25a, tail: ['fork', 1.1, 104, .3], dorsal: [{ a: .33, b: .5, h: [.12, .52, .56, .44, .3, .18, .03], spiny: true, c: 0xcfc6a0, lean: .5 }, { a: .53, b: .88, h: [.1, .3, .3, .27, .24, .2, .05], c: 0xcfc6a0, lean: .5 }], anal: [{ a: .55, b: .88, h: [.08, .28, .28, .25, .22, .18, .04], lean: .5 }], pelvic: .36, pect: [84, 18, 0xeed98a], eye: 0xe6dcae, eyeR: 14, eyeT: .17, eyeY: .3, scales: [9, .5], mouth: [.05, .03], gill: .29, marks: all(stripe(.42, 12, 0xffffff, .55, .3), (g, b) => { const p = b.at(.31, .56); soft(g, p[0], p[1], 14, 0x3a4668, .55); }) },
  Flathead: { d: .185, top: flatT, bot: flatB, back: 0x5d4a2a, side: 0x9c8558, belly: 0xf3ecd6, fin: 0xa68c5c, tail: ['round', 1.05, 100], dorsal: [{ a: .33, b: .5, h: [.2, .78, .82, .66, .46, .26, .03], spiny: true, lean: .35 }, { a: .53, b: .9, h: [.2, .52, .54, .5, .46, .38, .06], lean: .4 }], anal: [{ a: .52, b: .9, h: [.1, .3, .3, .28, .26, .2, .04], lean: .5 }], pelvic: .5, pect: [92, 34, 0xb09868], eye: 0xd8b24a, eyeR: 12, eyeT: .155, eyeY: .86, scales: [8, .4], mouth: [.15, .1], gill: .3, marks: all(mottle(30, 0x33260f, .3, 26, 0, .55), spots(70, 0x3a2b12, 3.2, .02, .55), spots(26, 0xe8dcb4, 2.6, .1, .6)), over: flatTail },
  'Giant Queenfish': { d: .27, top: queenT, bot: gtB, back: 0x3f6660, side: 0xc3d2cb, belly: 0xffffff, fin: 0x8a9476, tail: ['lunate', 1.35, 148, .6], dorsal: [{ a: .33, b: .47, h: [.03, .09, .1, .1, .09, .06, .01], spiny: true, lean: .9 }, { a: .5, b: .96, h: [.08, .52, .26, .12, .1, .08, .02], lean: .9 }], anal: [{ a: .52, b: .96, h: [.08, .5, .24, .12, .1, .08, .02], lean: .9 }], pelvic: .22, pect: [84, 20], eye: 0xe0cf7a, eyeR: 14, eyeT: .12, eyeY: .22, scales: [7, .3], mouth: [.17, .13], gill: .24, marks: (g, b) => { for (let i = 0; i < 7; i++) { const p = b.at(.31 + i * .075, .4 - (i > 3 ? 0 : .02)); g.fillStyle = css(0x3a4c48, .55); g.beginPath(); g.ellipse(p[0], p[1], 9, 16 - i, .1, 0, 7); g.fill(); } } },
  'Coral Trout': { d: .37, top: bass, bot: bassB, back: 0xa82a18, side: 0xe0563a, belly: 0xf6b49a, fin: 0xc23c26, tail: ['square', .8, 104], dorsal: grouper, anal: [{ a: .67, b: .85, h: [.1, .22, .29, .3, .25, .16, .04], lean: .5 }], pelvic: .26, pect: [100, 28, 0xe07a58], eye: 0xe8743a, eyeR: 14, scales: [7, .3], mouth: [.17, .15], gill: .28, marks: spots(230, 0x5cc4ff, 3.6, .02, .72, 0x12307c), over: troutExtras },
  'Red Emperor': { d: .5, top: deep, bot: deepB, back: 0xb0242a, side: 0xec6a5c, belly: 0xffe0d6, fin: 0xc22c30, tail: ['fork', .72, 110, .24], dorsal: snapper, anal: [{ a: .64, b: .84, h: [.1, .28, .34, .3, .22, .13, .03], lean: .6 }], pelvic: .3, pect: [130, 26, 0xee8a7c], eye: 0xe87030, eyeR: 15, eyeY: .36, scales: [15, .7], mouth: [.11, .09], marks: (g, b) => {
    /* the "broad arrow": head band, body band and tail-root band */
    const band = (p: [number, number][], w0: number, w1: number) => { const a = b.at(...p[0]!), m = b.at(...p[1]!), z = b.at(...p[2]!); g.strokeStyle = css(0x74101a, .62); g.lineCap = 'round'; for (let i = 0; i < 24; i++) { const f = (k: number, n: 0 | 1) => (1 - k) ** 2 * a[n] + 2 * k * (1 - k) * m[n] + k * k * z[n], t = i / 24; g.lineWidth = lerp(w0, w1, t); g.globalAlpha = .55; g.beginPath(); g.moveTo(f(t, 0), f(t, 1)); g.lineTo(f(t + .05, 0), f(t + .05, 1)); g.stroke(); } g.globalAlpha = 1; };
    band([[.27, 0], [.15, .3], [.08, .72]], 40, 20); band([[.42, 0], [.4, .4], [.42, .98]], 46, 30); band([[.6, 0], [.78, .22], [.99, .62]], 38, 36);
  } },
  'Spanish Mackerel': { d: .19, top: mackT, bot: slimB, back: 0x23506e, side: 0xa6c0cc, belly: 0xffffff, fin: 0x31485c, tail: ['lunate', 1.75, 134, .72], dorsal: [{ a: .27, b: .57, h: [.1, .34, .32, .28, .24, .17, .03], spiny: true, lean: .5 }, { a: .58, b: .72, h: [.08, .56, .34, .2, .12, .07, .01], lean: .85 }], anal: [{ a: .6, b: .74, h: [.08, .54, .32, .18, .12, .06, .01], lean: .85 }], pelvic: .14, pect: [92, 18], eye: 0xd9d6b0, eyeR: 13, eyeT: .115, eyeY: .16, mouth: [.13, .09], gill: .23, marks: bars(Array.from({ length: 24 }, (_, i) => [.25 + i * .031, .009] as [number, number]), 0x24485e, .62, .86, .012), over: finlets },
  'Golden Snapper': { d: .42, top: bass, bot: deepB, back: 0x8a5c1c, side: 0xdca640, belly: 0xffeeb6, fin: 0xc08a2c, tail: ['square', .74, 108], dorsal: [{ a: .27, b: .6, h: [.12, .22, .28, .28, .25, .21, .17], spiny: true }, { a: .6, b: .84, h: [.17, .21, .24, .24, .22, .16, .04] }], anal: softAnal, pelvic: .27, pect: [118, 26, 0xe6bc62], eye: 0xf0d468, eyeR: 18, scales: [15, .8], mouth: [.13, .11], marks: all(...[.24, .33, .42, .51, .6, .69].map((v) => stripe(v, 3, 0x9a6416, .3, .27)), (g: G, b: Body) => { const p = b.at(.64, .26); soft(g, p[0], p[1], 32, 0x2c1a08, .85, .35); }) },
  'Giant Trevally': gt,
  'Black Marlin': marlin,
  'Pond Leviathan': { d: .4, top: levT, bot: catB, back: 0x0c2a22, side: 0x2f7a5c, belly: 0xb8d890, fin: 0x155040, tail: ['fork', 1.1, 150, .5], dorsal: [{ a: .16, b: .9, h: [.2, .46, .5, .42, .36, .3, .1], spiny: true, lean: .5 }], anal: [{ a: .58, b: .88, h: [.1, .34, .32, .26, .22, .16, .04], spiny: true, lean: .6 }], pelvic: .36, pect: [168, 44, 0x1f7058], eye: 0xffc21a, eyeR: 19, eyeT: .13, eyeY: .3, scales: [24, 1.3], mouth: [.2, .2], gill: .29, aura: 0x6affb0, marks: all(mottle(20, 0x04140e, .4, 50), spots(46, 0xb6ff8a, 4.4, .1, .62, 0x1a5a40)), over: leviathan },
  'Old Ironjaw': { ...barra, d: .38, back: 0x3a3018, side: 0x9c8850, belly: 0xe8dcae, fin: 0x352a18, eye: 0xff9a2a, scales: [24, 1.5], aura: 0xffc860, marks: all(stripe(.42, 3, 0x2c2410, .5, .28), mottle(30, 0x2a2010, .3, 34, .05, .7)), over: ironjaw },
  'The Mangrove Ghost': { ...jack, back: 0xbcaea8, side: 0xeee4de, belly: 0xffffff, fin: 0xd6c6c0, pect: [104, 26, 0xf2e8e4], eye: 0xe02a24, aura: 0xd8f4ff, marks: all(bars([.3, .42, .54, .66, .78].map((t) => [t, .03] as [number, number]), 0xa89aa8, .3, .75), mottle(16, 0xbfe6f4, .3, 46)) },
  'Sunset King': { ...gt, back: 0x7a3a10, side: 0xe09a34, belly: 0xffeaa8, fin: 0x74300e, pect: [176, 26, 0xc06a20], eye: 0xff5a1a, aura: 0xffa030, marks: all(mottle(26, 0xff5a20, .22, 46, 0, .6), mottle(40, 0x5a2408, .2, 9, .1, .75)) },
  'Storm Marlin': { ...marlin, back: 0x140a34, side: 0x5a48ac, belly: 0xe2dcf6, fin: 0x1c1048, eye: 0xb8f0ff, aura: 0x8a7cff, over: lightning },
};

/* ---------- species extras, drawn over the finished body ---------- */
function scutes(g: G, b: Body): void { for (let i = 0; i < 17; i++) { const p = b.at(.66 + i * .02, .49), s = 9 - Math.abs(i - 11) * .35; poly(g, [[p[0] + s * .8, p[1]], [p[0], p[1] - s], [p[0] - s * .8, p[1]], [p[0], p[1] + s]]); g.fillStyle = css(0x5c6c74, .7); g.fill(); g.strokeStyle = css(0xffffff, .5); g.lineWidth = 1; g.stroke(); } }
function whiskers(g: G, b: Body): void {
  const x = b.X(.02), y = b.at(.03, .62)[1]; g.lineCap = 'round';
  for (const [dx, dy, ex, ey, w] of [[28, -46, 74, -22, 5], [40, 22, 66, 86, 5], [8, 40, 28, 104, 4], [-14, 40, -14, 96, 4]] as const) { g.strokeStyle = css(0x1c1a20); g.lineWidth = w; g.beginPath(); g.moveTo(x - 12, y); g.quadraticCurveTo(x + dx, y + dy, x + ex, y + ey); g.stroke(); g.strokeStyle = css(0x8d8792, .7); g.lineWidth = w * .35; g.stroke(); }
}
function finlets(g: G, b: Body): void { for (let i = 0; i < 9; i++) for (const v of [0, 1]) { const p = b.at(.75 + i * .026, v), s = v ? 1 : -1; poly(g, [[p[0] + 5, p[1] - s * 2], [p[0] - 13, p[1] + s * 13], [p[0] - 9, p[1] - s * 2]]); g.fillStyle = css(0x3c566a); g.fill(); } }
function troutExtras(g: G, b: Body): void {
  const [x, y] = eyeAt(LOOK['Coral Trout']!, b); g.strokeStyle = css(0x4fb8ff, .95); g.lineWidth = 3; g.setLineDash([11, 5]); g.beginPath(); g.arc(x, y, 21, 0, 7); g.stroke(); g.setLineDash([]);
  g.strokeStyle = css(0xffffff, .85); g.lineWidth = 3.5; g.beginPath(); g.moveTo(PED - 97, MID - 34); g.quadraticCurveTo(PED - 90, MID, PED - 97, MID + 34); g.stroke();
}
function flatTail(g: G, b: Body): void {
  const rnd = seeded(5); g.save(); g.globalCompositeOperation = 'source-atop'; soft(g, PED - 62, MID + 36, 52, 0x7a98b4, .85, .3);
  for (let i = 0; i < 16; i++) { g.fillStyle = css(0x4a3512, .85); g.beginPath(); g.arc(PED - 24 - rnd() * 66, MID - 8 - rnd() * 34, 3.4, 0, 7); g.fill(); }
  g.fillStyle = css(0x15110c, .92); g.beginPath(); g.ellipse(PED - 78, MID - 12, 13, 11, 0, 0, 7); g.fill(); g.restore();
  const p = b.at(.26, .4); g.strokeStyle = css(0x3a2b12, .8); g.lineWidth = 4; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] - 22, p[1] + 3); g.stroke();
}
function ironjaw(g: G, b: Body): void {
  /* scars, a steel-plated lower jaw and an old lure */
  g.lineCap = 'round'; for (const [t, v, dx, dy] of [[.4, .2, 40, 34], [.45, .2, 36, 32], [.62, .5, 34, -26]] as const) { const p = b.at(t, v); g.strokeStyle = css(0xf2dcc0, .75); g.lineWidth = 4; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] - dx, p[1] + dy); g.stroke(); }
  g.beginPath(); const n = 12; for (let i = 0; i <= n; i++) { const p = b.at(.004 + i * .013, 1); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } for (let i = n; i >= 0; i--) { const p = b.at(.004 + i * .013, .74 - i * .003); g.lineTo(p[0], p[1]); } g.closePath();
  g.fillStyle = vgrad(g, MID, MID + 80, [[0, '#dfe6ea'], [.4, '#8a969e'], [1, '#3c464e']]); g.fill(); g.strokeStyle = css(0x20282e, .8); g.lineWidth = 2; g.stroke();
  for (let i = 1; i < 6; i++) { const p = b.at(.015 + i * .026, .87); g.fillStyle = '#4a555d'; g.beginPath(); g.arc(p[0], p[1], 3, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p[0] - 1, p[1] - 1, 1, 0, 7); g.fill(); }
  const q = b.at(.12, .8); g.save(); g.translate(q[0], q[1] + 12); g.rotate(1.1); g.fillStyle = '#c8402e'; g.beginPath(); g.ellipse(20, 0, 21, 6, 0, 0, 7); g.fill(); g.fillStyle = '#f0d060'; g.beginPath(); g.ellipse(20, 3, 17, 3, 0, 0, 7); g.fill(); g.restore();
}
function lightning(g: G, b: Body): void { const r = seeded(12); g.lineJoin = 'round'; for (let k = 0; k < 5; k++) { let p = b.at(.28 + k * .13, .12); const pts: P[] = [p]; for (let i = 0; i < 5; i++) { p = [p[0] - 10 - r() * 14, p[1] + (i % 2 ? -4 : 15) + r() * 5]; pts.push(p); } for (const [w, c, a] of [[9, 0x8adfff, .25], [2.6, 0xeafcff, .95]] as const) { poly(g, pts, false); g.strokeStyle = css(c, a); g.lineWidth = w; g.stroke(); } } }
function leviathan(g: G, b: Body): void {
  /* teeth, horns, beard and glowing gill slits */
  for (let i = 0; i < 8; i++) { const p = b.at(.02 + i * .021, .57 + i * .012); for (const s of [1, -1]) { poly(g, [[p[0] - 5, p[1]], [p[0] + 5, p[1]], [p[0] + s, p[1] + s * (17 - i)]]); g.fillStyle = '#fbf6df'; g.fill(); g.strokeStyle = css(0x2a3a2a, .6); g.lineWidth = 1; g.stroke(); } }
  for (const t of [.17, .23]) { const p = b.at(t, .02); g.beginPath(); g.moveTo(p[0] + 14, p[1] + 8); g.quadraticCurveTo(p[0] - 4, p[1] - 34, p[0] - 52, p[1] - 56); g.quadraticCurveTo(p[0] - 26, p[1] - 22, p[0] - 16, p[1] + 10); g.closePath(); g.fillStyle = vgrad(g, p[1] - 56, p[1] + 8, [[0, '#fff3c4'], [1, '#8a7440']]); g.fill(); g.strokeStyle = css(0x3a2c10, .7); g.lineWidth = 1.5; g.stroke(); }
  g.lineCap = 'round'; for (let i = 0; i < 5; i++) { const p = b.at(.05 + i * .03, .97); g.strokeStyle = css(0x4fbf8a); g.lineWidth = 5 - i * .4; g.beginPath(); g.moveTo(p[0], p[1] - 4); g.bezierCurveTo(p[0] + 8, p[1] + 26, p[0] - 26, p[1] + 34, p[0] - 14 - i * 6, p[1] + 62 - i * 6); g.stroke(); }
  for (let i = 0; i < 3; i++) { const p = b.at(.31 + i * .025, .38), q = b.at(.31 + i * .025, .74); for (const [w, a] of [[11, .3], [3.5, 1]] as const) { g.strokeStyle = css(0xaaff9a, a); g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[0] - 14, (p[1] + q[1]) / 2, q[0], q[1]); g.stroke(); } }
  const [x, y] = eyeAt(LOOK['Pond Leviathan']!, b); glow(g, x, y, 60, 0xffd040, .7);
}

/* ---------- painter ---------- */
function sample(p: Prof, t: number): number {
  /* monotone cubic, so outlines are smooth without bulging past their points */
  let i = 1; while (i < p.length - 1 && t > p[i]![0]) i++;
  const m = (k: number) => (p[k]![1] - p[k - 1]![1]) / (p[k]![0] - p[k - 1]![0]), tan = (k: number) => { if (k === 0) return m(1) * 1.3; if (k === p.length - 1) return m(k) * .5; const a = m(k), b = m(k + 1); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const a = p[i - 1]!, b = p[i]!, h = b[0] - a[0], s = (t - a[0]) / h;
  return (1 + 2 * s) * (1 - s) ** 2 * a[1] + s * (1 - s) ** 2 * h * tan(i - 1) + s * s * (3 - 2 * s) * b[1] + s * s * (s - 1) * h * tan(i);
}
const between = (pts: P[], t: number): P => { const f = Math.min(.9999, Math.max(0, t)) * (pts.length - 1), i = Math.floor(f), k = f - i; return [lerp(pts[i]![0], pts[i + 1]![0], k), lerp(pts[i]![1], pts[i + 1]![1], k)]; };
function eyeAt(k: Look, b: Body): P { const t = k.eyeT ?? .125; return [b.X(t), MID + (b.T(t) - MID) * (k.eyeY ?? .42)]; }

/** Rounds a short run of fin-tip points. */
const round = (p: P[]): P[] => { const q: P[] = [p[0]!, ...p, p[p.length - 1]!], out: P[] = []; for (let i = 1; i < q.length - 2; i++) for (let j = 0; j < 8; j++) { const t = j / 8, f = (n: 0 | 1) => .5 * (2 * q[i]![n] + (q[i + 1]![n] - q[i - 1]![n]) * t + (2 * q[i - 1]![n] - 5 * q[i]![n] + 4 * q[i + 1]![n] - q[i + 2]![n]) * t * t + (3 * q[i]![n] - q[i - 1]![n] - 3 * q[i + 1]![n] + q[i + 2]![n]) * t ** 3); out.push([f(0), f(1)]); } out.push(p[p.length - 1]!); return out; };
function membrane(g: G, base: P[], tip: P[], colour: number, spines: boolean, body: number): void {
  const n = spines ? 10 : 20, edge: P[] = [];
  g.beginPath(); g.moveTo(base[0]![0], base[0]![1]);
  for (let i = 0; i <= n; i++) {
    const p = between(tip, i / n);
    if (spines && i) { const q = edge[edge.length - 1]!, m = between(base, (i - .5) / n); g.quadraticCurveTo(lerp((q[0] + p[0]) / 2, m[0], .22), lerp((q[1] + p[1]) / 2, m[1], .22), p[0], p[1]); } else g.lineTo(p[0], p[1]);
    edge.push(p);
  }
  for (let i = base.length - 1; i >= 0; i--) g.lineTo(base[i]![0], base[i]![1]); g.closePath();
  const ys = [...base, ...tip].map((p) => p[1]), up = tip[tip.length >> 1]![1] < base[base.length >> 1]![1], lo = Math.min(...ys), hi = Math.max(...ys);
  g.fillStyle = vgrad(g, up ? hi : lo, up ? lo : hi, [[0, css(mix(colour, body, .35), .98)], [.55, css(colour, .92)], [1, css(mix(colour, 0, .3), .86)]]); g.fill();
  g.lineCap = 'round';
  for (let i = 0; i <= n; i++) { const a = between(base, i / n), z = edge[i]!; g.strokeStyle = css(mix(colour, 0, .55), .62); g.lineWidth = spines ? 2.6 : 1.4; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.stroke(); g.strokeStyle = css(mix(colour, 0xffffff, .55), .4); g.lineWidth = .9; g.beginPath(); g.moveTo(a[0] + 1.4, a[1]); g.lineTo(z[0] + 1, z[1]); g.stroke(); }
}

function paint(sp: Species): Layer {
  const k = LOOK[sp.name] ?? barra, L = layer(PW, PH), g = L.g, bill = sp.mark === 'bill', snout = bill ? 716 : k === LOOK.Catfish ? 770 : 806, len = snout - PED, H = k.d * len;
  const T = (t: number) => MID - sample(k.top, t) * H * .53, B = (t: number) => MID + sample(k.bot, t) * H * .53, X = (t: number) => snout - t * len;
  const b: Body = { L: len, H, X, T, B, at: (t, v) => [X(t), lerp(T(t), B(t), v)] };
  g.lineJoin = 'round';

  /* tail: outline, rays, shading */
  const [kind, sz, tl, fork = 0] = k.tail, half = H * .5 * sz, tx = PED - tl, py0 = T(1), py1 = B(1), notch = tx + tl * fork;
  g.beginPath(); g.moveTo(PED + 26, T(.96)); g.lineTo(PED, py0);
  if (kind === 'round') { g.bezierCurveTo(PED - tl * .3, MID - half * .78, tx + tl * .06, MID - half * 1.5, tx, MID); g.bezierCurveTo(tx + tl * .06, MID + half * 1.5, PED - tl * .3, MID + half * .78, PED, py1); }
  else if (kind === 'square') { g.quadraticCurveTo(PED - tl * .4, MID - half * .92, tx, MID - half); g.quadraticCurveTo(tx + tl * .13, MID, tx, MID + half); g.quadraticCurveTo(PED - tl * .4, MID + half * .92, PED, py1); }
  else { const c = kind === 'lunate' ? .5 : .75; g.quadraticCurveTo(PED - tl * .3, MID - half * c, tx, MID - half); g.quadraticCurveTo(notch - tl * .06, MID - half * .34, notch, MID); g.quadraticCurveTo(notch - tl * .06, MID + half * .34, tx, MID + half); g.quadraticCurveTo(PED - tl * .3, MID + half * c, PED, py1); }
  g.lineTo(PED + 26, B(.96)); g.closePath();
  g.fillStyle = hgrad(g, tx, PED + 26, [[0, css(mix(k.fin, 0, .3))], [.35, css(k.fin)], [.8, css(mix(k.fin, k.side, .4))], [1, css(k.side)]]); g.fill();
  g.save(); g.clip(); for (let i = -13; i <= 13; i++) { const e = i / 13; g.strokeStyle = css(mix(k.fin, 0, .6), .5); g.lineWidth = 2; g.beginPath(); g.moveTo(PED + 14, MID + e * (py1 - MID)); g.quadraticCurveTo(PED - tl * .35, MID + e * half * .62, tx - 6, MID + e * half * 1.05); g.stroke(); g.strokeStyle = css(0xffffff, .13); g.lineWidth = 1.2; g.translate(0, 2); g.stroke(); g.translate(0, -2); } g.restore();

  /* fins behind the body */
  const along = (f: Fin, up: boolean) => { const base: P[] = [], tip: P[] = [], s = up ? -1 : 1; for (let i = 0; i < 7; i++) { const t = lerp(f.a, f.b, i / 6), y = up ? T(t) : B(t), h = f.h[i]! * H; base.push([X(t), y - s * 7]); tip.push([X(t) - h * (f.lean ?? .42), y + s * h]); } /* smooth the free edge */ const fine: P[] = []; for (let i = 0; i <= 24; i++) { const u = (i / 24) * 6, j = Math.min(5, Math.floor(u)), q = u - j, w = q * q * (3 - 2 * q); fine.push([lerp(tip[j]![0], tip[j + 1]![0], q), lerp(tip[j]![1], tip[j + 1]![1], lerp(q, w, .6))]); } membrane(g, base, fine, f.c ?? k.fin, !!f.spiny, up ? k.back : k.belly); };
  k.dorsal.slice().reverse().forEach((f) => along(f, true)); k.anal.forEach((f) => along(f, false));
  if (k.pelvic) { const h = k.pelvic * H, x = X(.36), y = B(.36) - 8; membrane(g, [[x + 14, y], [x + 4, y + 2], [x - 8, y + 2]], round([[x - h * .3, y + h * .9], [x - h * .62, y + h * .98], [x - h * .84, y + h * .74], [x - h * .8, y + h * .3]]), k.fin, false, k.belly); }
  if (bill) { g.beginPath(); g.moveTo(snout - 40, T(.05) + 6); g.quadraticCurveTo(snout + 30, MID - 12, 884, MID - 6); g.quadraticCurveTo(snout + 40, MID + 3, snout - 34, MID + 12); g.closePath(); g.fillStyle = vgrad(g, MID - 30, MID + 10, [[0, css(mix(k.back, 0x8090a0, .3))], [1, css(mix(k.back, 0, .4))]]); g.fill(); }

  /* body */
  const N = 60, top: P[] = [], bot: P[] = []; for (let i = 0; i <= N; i++) { top.push([X(i / N), T(i / N)]); bot.push([X(i / N), B(i / N)]); }
  const outline = () => { curve(g, top); curve(g, bot.slice().reverse(), false); g.closePath(); }, y0 = MID - H * .53, y1 = MID + H * .53;
  outline(); g.fillStyle = css(k.side); g.fill(); g.save(); g.clip();
  /* shading follows the body's own curve, column by column */
  for (let x = PED - 2; x < snout + 2; x += 3) { const t = Math.min(1, Math.max(0, (snout - x) / len)), a = T(t), z = B(t); g.fillStyle = vgrad(g, a, z, [[0, css(mix(k.back, 0, .3))], [.1, css(k.back)], [.36, css(mix(k.back, k.side, .82))], [.55, css(k.side)], [.78, css(mix(k.side, k.belly, .75))], [.93, css(k.belly)], [1, css(mix(k.belly, 0x3a4a50, .35))]]); g.fillRect(x, a - 2, 3.6, z - a + 4); }
  k.marks?.(g, b);
  if (k.scales) {
    const [s, a] = k.scales, gx = (k.gill ?? .25) + .015;
    for (let r = 0, y = y0; y < y1; y += s * .56, r++) for (let x = PED - 6 + (r % 2) * s * .5; x < X(gx); x += s) {
      const v = (y - y0) / H; g.strokeStyle = css(mix(k.back, 0, .55), .3 * a * (1.15 - v * .7)); g.lineWidth = s > 12 ? 1.7 : 1.1; g.beginPath(); g.arc(x + s * .3, y, s * .56, 2.1, 4.18); g.stroke();
      if (s > 12) { g.strokeStyle = css(0xffffff, .26 * a * (v > .15 && v < .75 ? 1 : .4)); g.lineWidth = 1.4; g.beginPath(); g.arc(x + s * .42, y, s * .5, 2.4, 3.9); g.stroke(); }
    }
  }
  /* wet light along the shoulder, shade under the belly and at the tail root */
  g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = vgrad(g, y0, y1, [[0, css(0xffffff, .1)], [.3, css(0xffffff, .7)], [.5, css(0xffffff, .1)], [.8, css(0, .1)], [1, css(0, .6)]]); g.fillRect(PED - 10, y0, len + 20, H * 1.1); g.restore();
  g.lineCap = 'round'; for (const [w, a] of [[H * .11, .1], [H * .05, .16], [H * .018, .34]] as const) { g.strokeStyle = css(0xffffff, a); g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 20; i++) { const p = b.at(.28 + i * .032, .2); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); }
  g.fillStyle = hgrad(g, PED - 6, PED + 100, [[0, css(0x04100f, .34)], [1, css(0x04100f, 0)]]); g.fillRect(PED - 8, y0, 110, H * 1.1);
  /* lateral line */
  if (sp.name !== 'Catfish') { g.strokeStyle = css(mix(k.back, 0, .4), .42); g.lineWidth = 2; g.setLineDash([7, 3]); g.beginPath(); for (let i = 0; i <= 24; i++) { const u = i / 24, p = b.at(lerp((k.gill ?? .25) + .03, 1, u), lerp(.3, .5, u ** .8)); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); g.setLineDash([]); }
  /* head: smooth cheek, gill cover with a shadowed edge */
  const gt0 = k.gill ?? .25, ga = b.at(gt0 - .02, .16), gm = b.at(gt0 + .035, .52), gz = b.at(gt0 - .05, .97);
  g.beginPath(); g.moveTo(snout + 20, y0 - 20); g.lineTo(ga[0], y0 - 20); g.lineTo(ga[0], ga[1]); g.quadraticCurveTo(gm[0] - 12, gm[1], gz[0], gz[1]); g.lineTo(snout + 20, y1 + 20); g.closePath(); g.fillStyle = hgrad(g, gm[0], snout, [[0, css(mix(k.side, k.back, .35), .1)], [.3, css(mix(k.side, k.back, .5), .34)], [1, css(k.back, .5)]]); g.fill();
  for (const [w, c, a, o] of [[16, 0x000000, .12, -7], [8, 0x000000, .2, -3], [3, mix(k.back, 0, .6), .75, 0], [2.6, 0xffffff, .42, 4]] as const) { g.strokeStyle = css(c, a); g.lineWidth = w; g.beginPath(); g.moveTo(ga[0] + o, ga[1]); g.quadraticCurveTo(gm[0] - 12 + o, gm[1], gz[0] + o, gz[1]); g.stroke(); }
  const c0 = b.at(gt0 * .72, .34), c1 = b.at(gt0 * .84, .62), c2 = b.at(gt0 * .56, .86); g.strokeStyle = css(mix(k.back, 0, .5), .36); g.lineWidth = 2.4; g.beginPath(); g.moveTo(c0[0], c0[1]); g.quadraticCurveTo(c1[0] - 6, c1[1] + 8, c2[0], c2[1]); g.stroke();
  soft(g, ...b.at(gt0 * .62, .6), H * .2, mix(k.belly, 0xffffff, .3), .3);
  g.restore();

  /* mouth with lips */
  const [mt, drop0] = k.mouth ?? [.1, .08], drop = drop0 * .55, mx = snout - 2, my = (T(0) + B(0)) / 2 + 2, ex = X(mt), ey = my + drop * H * 1.15 + 6;
  if (!bill) { g.strokeStyle = css(mix(k.belly, k.side, .4)); g.lineWidth = 8; g.beginPath(); g.moveTo(mx - 3, my + 7); g.quadraticCurveTo(lerp(mx, ex, .5), my + 13, ex + 4, ey + 3); g.stroke(); }
  g.strokeStyle = css(mix(k.back, 0, .78), .92); g.lineWidth = 3.6; g.beginPath(); g.moveTo(mx + 1, my); g.quadraticCurveTo(lerp(mx, ex, .5), my + 5, ex, ey); g.stroke();
  g.strokeStyle = css(mix(k.side, 0xffffff, .3), .5); g.lineWidth = 2; g.beginPath(); g.moveTo(mx - 4, my - 5); g.quadraticCurveTo(lerp(mx, ex, .5), my - 1, ex - 1, ey - 7); g.stroke();
  g.fillStyle = css(mix(k.back, 0, .75), .8); g.beginPath(); g.ellipse(X(.05), lerp(T(.05), my, .42), 4, 2.6, .4, 0, 7); g.fill();
  g.strokeStyle = css(mix(k.back, 0, .6), .6); g.lineWidth = 2.2; for (const e of [top, bot]) { curve(g, e); g.stroke(); }

  /* pectoral fin */
  if (k.pect) { const [pl, pw, c = k.fin] = k.pect, p = b.at((k.gill ?? .25) + .035, .62); const w = pw * .42; soft(g, p[0] - pl * .4, p[1] + pw * .9, pl * .45, 0x000000, .2);
    membrane(g, [[p[0] + 2, p[1] - w], [p[0] - 2, p[1]], [p[0] + 2, p[1] + w]], bill || pl > 120 ? round([[p[0] - pl * .6, p[1] + pw * .35], [p[0] - pl, p[1] + pw * 1.5], [p[0] - pl * .66, p[1] + pw * 1.5], [p[0] - pl * .28, p[1] + pw]]) : round([[p[0] - pl * .72, p[1] - pw * .5], [p[0] - pl * .97, p[1] + pw * .1], [p[0] - pl * .95, p[1] + pw * .85], [p[0] - pl * .64, p[1] + pw * 1.3], [p[0] - pl * .3, p[1] + pw * 1.1]]), c, false, k.side); }

  /* eye */
  const [x, y] = eyeAt(k, b), r = k.eyeR ?? 14, iris = k.eye ?? 0xd8c070;
  soft(g, x, y, r * 2, mix(k.back, 0, .5), .5, .3); g.fillStyle = css(0x0b0d0e, .9); g.beginPath(); g.arc(x, y, r + 1.8, 0, 7); g.fill();
  const q = g.createRadialGradient(x, y, r * .4, x, y, r); q.addColorStop(0, css(mix(iris, 0xffffff, .35))); q.addColorStop(.55, css(iris)); q.addColorStop(1, css(mix(iris, 0, .5))); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = css(mix(iris, 0, .6), .35); g.lineWidth = 1; for (let i = 0; i < 14; i++) { const a = i * .449; g.beginPath(); g.moveTo(x + Math.cos(a) * r * .58, y + Math.sin(a) * r * .58); g.lineTo(x + Math.cos(a) * r * .92, y + Math.sin(a) * r * .92); g.stroke(); }
  g.fillStyle = '#040506'; g.beginPath(); g.arc(x + 1, y, r * .54, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.ellipse(x + r * .28, y - r * .34, r * .24, r * .18, -.5, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.arc(x - r * .3, y + r * .4, r * .12, 0, 7); g.fill();
  k.over?.(g, b);
  if (!k.aura) return L;
  /* legends carry a halo of light */
  const out = layer(PW, PH); out.g.shadowColor = css(k.aura, .95); out.g.shadowBlur = 34; out.g.drawImage(L.c, 0, 0); out.g.shadowBlur = 12; out.g.drawImage(L.c, 0, 0); return out;
}

const kept = new Map<string, HTMLCanvasElement>();
export function portrait(sp: Species): HTMLCanvasElement {
  let c = kept.get(sp.name); if (c) return c;
  c = paint(sp).c; kept.set(sp.name, c);
  if (kept.size > 3) kept.delete(kept.keys().next().value!); /* full-size ones are large: keep the last few */
  return c;
}
/** Soft underwater backdrop for a portrait. */
export function backdrop(g: G, w: number, h: number, t = 0, aura?: number): void {
  g.fillStyle = vgrad(g, 0, h, [[0, '#d6f3f2'], [.45, '#7cc4d0'], [1, '#2b7793']]); g.fillRect(0, 0, w, h);
  if (aura) glow(g, w / 2, h / 2, w * .62, aura, .5);
  for (let i = 0; i < 5; i++) { const x = w * (.08 + i * .22) + Math.sin(t * .5 + i * 2) * w * .02, s = w * .07; g.fillStyle = vgrad(g, 0, h * .9, [[0, 'rgba(255,255,255,.075)'], [1, 'rgba(255,255,255,0)']]); for (let j = 0; j < 4; j++) { const e = j * s * .22; g.beginPath(); g.moveTo(x + e, 0); g.lineTo(x + s * 1.5 - e, 0); g.lineTo(x + s - e, h); g.lineTo(x - s * 1.5 + e, h); g.fill(); } }
  glow(g, w * .5, h * 1.02, w * .5, 0x0b3d52, .5);
}
export const auraOf = (sp: Species): number | undefined => LOOK[sp.name]?.aura;

const thumbs = new Map<string, HTMLCanvasElement>();
/** Collection picture: the portrait when caught, a dark silhouette when not. */
export function thumb(sp: Species, locked: boolean): HTMLCanvasElement {
  const key = sp.name + locked, hit = thumbs.get(key); if (hit) return hit;
  const L = layer(360, 192), g = L.g, src = paint(sp).c; g.imageSmoothingQuality = 'high';
  if (locked) { const s = layer(360, 192); s.g.imageSmoothingQuality = 'high'; s.g.drawImage(src, 0, 0, 360, 192); s.g.globalCompositeOperation = 'source-in'; s.g.fillStyle = '#16242c'; s.g.fillRect(0, 0, 360, 192); g.fillStyle = vgrad(g, 0, 192, [[0, '#93a8b0'], [1, '#5c727c']]); g.fillRect(0, 0, 360, 192); g.drawImage(s.c, 0, 0); }
  else { backdrop(g, 360, 192, 0, auraOf(sp)); g.drawImage(src, 0, 0, 360, 192); }
  thumbs.set(key, L.c); return L.c;
}
/** For 3D bodies: outline of the body in sprite pixels. */
export function bodyOf(sp: Species): { snout: number; tail: number; top: (t: number) => number; bot: (t: number) => number; H: number } { const k = LOOK[sp.name] ?? barra, snout = sp.mark === 'bill' ? 716 : 806, len = snout - PED, H = k.d * len; return { snout, tail: PED, top: (t) => MID - sample(k.top, t) * H * .53, bot: (t) => MID + sample(k.bot, t) * H * .53, H }; }
