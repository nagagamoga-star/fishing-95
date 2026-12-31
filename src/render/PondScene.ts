/** The realistic Pond.exe scene. Canvas 2D only. Reads the Game, never changes it. */
import type { Game } from '../sim/game';
import { species, type Species } from '../data/fish';
import { RODS, TECH } from '../data/tackle';
import { clamp } from '../core/rng';
import { bed, boat, BODY_H, BODY_W, causticTile, cloud, dock, FEET_X, FEET_Y, fisher, ARM, rayTile, shore, SHOULDER, structure } from './props';
import { drawFish, fishSprite } from './fishArt';
import { auraOf, backdrop, portrait } from './portrait';
import { css, glow, layer, lerp, mix, relight, seeded, smooth, soft, vgrad, type G, type Layer } from './paint';

/* sky colour by hour: zenith, middle, horizon */
const SKY: [number, number, number, number][] = [
  [0, 0x040a1a, 0x0a1530, 0x16274a], [4.6, 0x081026, 0x172244, 0x3a3a5e], [5.6, 0x24386c, 0x8a6a86, 0xf0a070], [6.5, 0x4a7ab4, 0xecbf96, 0xffdc9c],
  [8, 0x3c8ad2, 0x98cbec, 0xe6f1ee], [12, 0x2377c9, 0x74b8ea, 0xd8edf5], [15.6, 0x3080ca, 0x8cc3e8, 0xeaeedd], [17.2, 0x4272ae, 0xd9b492, 0xffd085],
  [18.2, 0x34487f, 0xd97a56, 0xffa04a], [19, 0x1a2550, 0x74456a, 0xd06a4a], [20, 0x081026, 0x172244, 0x2c3458], [24, 0x040a1a, 0x0a1530, 0x16274a],
];
interface Drop { x: number; y: number; vx: number; vy: number; r: number; life: number; mist: boolean }
interface Ring { x: number; y: number; t: number; size: number; soft: boolean }
interface Seen { x: number; y: number; face: number; rot: number; phase: number; ox: number; oy: number; id: number; alpha: number }
interface Leap { t: number; sp: Species; len: number; x: number; drip: number }
const LEAP = 1.5;

export class PondScene {
  private readonly canvas = document.createElement('canvas');
  private readonly g: G;
  private W = 0; private H = 0; private dpr = 1; private u = 1;
  private hy = 0; private S = 0; private bedY = 0; private x0 = 0;
  private ph = 0; private quality = 1; private slow = 0;
  private art!: { clouds: Layer[]; shore: Layer; dock: Layer | null; boat: Layer | null; man: Layer; bed: Layer; props: Map<string, Layer> };
  private lit!: { sky: Layer; clouds: Layer[]; shore: Layer; mirror: Layer; dock: Layer | null; boat: Layer | null; man: Layer; bed: Layer; props: Map<string, Layer>; vignette: Layer };
  private artKey = ''; private litKey = '';
  private readonly caustics = [causticTile(128, 3), causticTile(128, 11)];
  private readonly ray = rayTile();
  private tone = { night: 0, warm: 0, cloudy: .3, wet: 0, wind: 8, murk: .3, sun: 1, waterTop: 0, waterLow: 0, sheet: 0, haze: 0, tint: 0, amount: 0, skyLow: 0 };
  private started = false;
  private sunAt = { x: 0, y: 0, day: true };
  private drops: Drop[] = []; private rings: Ring[] = [];
  private seen = new Map<number, Seen>();
  private snow: { x: number; y: number; z: number }[] = [];
  private rod = { angle: 1.1, bend: 0, tip: { x: 0, y: 0 }, spin: 0 };
  private hook = { x: 0, y: 0, rot: 0, face: 1, ready: false }; private jump = 0;
  private leap: Leap | null = null;
  private banner = ''; private bannerT = 0;
  private card: { c: HTMLCanvasElement; g: G; s: HTMLCanvasElement; aura?: number; t: number; drops: Drop[]; wet: number } | null = null;

  constructor(private readonly host: HTMLElement, private readonly game: () => Game, private readonly reduced: () => boolean) {
    this.canvas.id = 'scene'; this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', 'Fishing scene');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    host.prepend(this.canvas); this.g = this.canvas.getContext('2d', { alpha: false })!;
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
  }

  /* ---------- outside events ---------- */
  say(text: string, secs = 1.8): void { this.banner = text; this.bannerT = secs; }
  effect(type: string): void {
    const at = this.lineEntry();
    if (type === 'splash') { this.splash(at.x, .8); }
    else if (type === 'boof') this.splash(at.x, 1.3);
    else if (type === 'strike' || type === 'nibble') this.splash(at.x, type === 'strike' ? .45 : .12);
    else if (type === 'boil') { const x = this.x0 + 40 + Math.random() * (this.W - this.x0 - 80); this.splash(x, .3); }
    else if (type === 'hooked') this.splash(at.x, .9);
    else if (type === 'fight:jump') { this.jump = 1.1; this.splash(this.hook.x, 1.2); }
    else if (type === 'fight:surge') this.splash(this.hook.x, .5);
  }
  /** Seconds the landing leap runs before the catch card should appear. */
  startLeap(): number {
    const c = this.game().lastCatch;
    if (!c || this.reduced()) return 0;
    const len = clamp(c.fish.cm * .9, 34, this.W * .3) * this.u ** .5;
    this.leap = { t: 0, sp: species(c.fish.name), len, x: clamp(this.W * .5, this.x0 + len * .75, this.W - len * .62), drip: 0 };
    this.splash(this.leap.x - len * .3, 1.6);
    return LEAP;
  }
  showCard(c: HTMLCanvasElement, name: string): void {
    const d = Math.min(2, window.devicePixelRatio || 1); c.width = 360 * d; c.height = 192 * d;
    const g = c.getContext('2d')!; g.scale(d, d);
    this.card = { c, g, s: portrait(species(name)), aura: auraOf(species(name)), t: 0, drops: [], wet: 1 };
    this.drawCard(0);
  }

  /* ---------- layout and caches ---------- */
  private resize(): void {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    if (!W || !H) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1) * this.quality;
    this.W = W; this.H = H; this.u = clamp(Math.min(W / 366, H / 368), .72, 1.3);
    this.canvas.width = Math.round(W * this.dpr); this.canvas.height = Math.round(H * this.dpr);
    this.hy = Math.round(H * .305); this.S = Math.round(H * .405); this.bedY = Math.round(H * .9); this.x0 = 84 * this.u;
    const r = seeded(9); this.snow = Array.from({ length: Math.min(70, Math.round((W * H) / 3400)) }, () => ({ x: r() * W, y: r(), z: .4 + r() * .6 }));
    this.artKey = this.litKey = '';
  }
  private paintArt(): void {
    const { W, H, u, S, hy } = this, loc = this.game().loc, k = `${loc.id}|${W}|${H}|${this.dpr}`;
    if (k === this.artKey) return;
    this.artKey = k; this.litKey = ''; const d = this.dpr, shoreLoc = loc.vessel === 'shore';
    this.seen.clear();
    const props = new Map<string, Layer>();
    for (const s of loc.structures) {
      if (s.kind === 'weed' || s.kind === 'bait') continue;
      const depth = this.bedY - S, [w, h] = s.kind === 'log' ? [96, depth * .36] : s.kind === 'rock' ? [96, depth * .34] : s.kind === 'coral' ? [104, depth * .42] : s.kind === 'pylon' ? [84, depth + 26] : [120, depth + 44];
      props.set(s.id, structure(s.kind, w * u, h + 8, d));
    }
    this.art = {
      clouds: [0, 1, 2, 3].map((i) => cloud(31 + i * 17, (120 + i * 26) * u, (50 + i * 7) * u, Math.min(1.5, d))),
      shore: shore(loc, W, Math.min(hy * .56, 74 * u), d),
      dock: shoreLoc ? dock(72 * u, S - 13 * u, S, this.bedY + 10, d) : null,
      boat: shoreLoc ? null : boat(loc.vessel, 98 * u, 60 * u, 40 * u, d),
      man: fisher(d * u * 1.02), bed: bed(loc, W, H - this.bedY + 16, d), props,
    };
  }
  private readTone(dt: number): void {
    const e = this.game().env, t = this.tone, ease = this.started ? 1 - Math.exp(-dt * .5) : 1; this.started = true;
    t.cloudy += ({ clear: .12, cloudy: .42, overcast: .85, rain: .92, storm: 1 }[e.weather] - t.cloudy) * ease;
    t.wet += ({ clear: 0, cloudy: 0, overcast: 0, rain: .55, storm: 1 }[e.weather] - t.wet) * ease;
    t.wind += (e.wind.speed - t.wind) * ease; t.murk += (e.turbidity - t.murk) * ease;
    t.night = 1 - smooth(-.2, .22, Math.sin(((e.hour - 6) / 12.2) * Math.PI));
    t.warm = Math.max(0, 1 - Math.abs(e.hour - 6.2) / 1.5, 1 - Math.abs(e.hour - 18) / 1.6) * (1 - t.cloudy * .7);
    t.sun = (1 - t.night) * (1 - t.cloudy * .72);
  }
  private light(): void {
    const { W, H, S, hy, tone: t } = this, e = this.game().env, loc = this.game().loc;
    const k = `${this.artKey}|${Math.floor(e.hour * 6)}|${Math.round(t.cloudy * 10)}|${Math.round(t.murk * 8)}`;
    if (k === this.litKey) return;
    const first = this.litKey === ''; this.litKey = k; const d = this.dpr, old = first ? null : this.lit;
    let i = 1; while (i < SKY.length - 1 && SKY[i]![0] < e.hour) i++;
    const a = SKY[i - 1]!, b = SKY[i]!, q = clamp((e.hour - a[0]) / (b[0] - a[0]), 0, 1), day = 1 - t.night, grey = Math.max(0, t.cloudy - .35) / .65;
    const pick = (n: 1 | 2 | 3, wash: number) => mix(mix(mix(a[n], b[n], q), loc.sky, .16 * day), mix(0x0a0f1a, wash, day), grey * .8);
    const top = pick(1, 0x66727e), midc = pick(2, 0x8f9aa2), low = pick(3, 0xbcc4c6);
    t.skyLow = low;

    /* sky, stars, sun or moon */
    const sky = old?.sky ?? layer(W, hy + 2, d), g = sky.g;
    g.globalCompositeOperation = 'source-over'; g.fillStyle = vgrad(g, 0, hy, [[0, css(top)], [.58, css(midc)], [.92, css(low)], [1, css(mix(low, 0xffffff, .12 * day))]]); g.fillRect(0, 0, W, hy + 2);
    const isDay = e.hour >= 5.9 && e.hour < 18.4, f = isDay ? (e.hour - 5.9) / 12.5 : ((e.hour + 5.6) % 24) / 11.5, rad = (isDay ? 12 : 9.5) * this.u;
    const sx = lerp(W * .34, W - rad * 3.2, f), rise = 42 * this.u, sy = hy - rise - Math.sin(f * Math.PI) * (hy - rad * 2.2 - rise); this.sunAt = { x: sx, y: sy, day: isDay };
    const clear = 1 - grey * .92;
    if (t.night > .4) { const r = seeded(77); for (let n = 0; n < 90; n++) { const x = r() * W, y = r() * hy * .9, s = r(); g.fillStyle = css(mix(0xffffff, [0xbfd4ff, 0xffe6c0][n % 2]!, .5), (t.night - .4) * 1.6 * clear * (.25 + s * .75)); g.beginPath(); g.arc(x, y, .4 + s * s * .8, 0, 7); g.fill(); } }
    if (isDay) {
      const c = mix(0xfff6dc, 0xffa54a, t.warm); g.globalCompositeOperation = 'lighter';
      glow(g, sx, sy, hy * 1.7, mix(0xffd68a, 0xff7a30, t.warm), .3 * clear);
      g.globalCompositeOperation = 'source-over'; glow(g, sx, sy, rad * 7.5, c, .85 * clear);
      const cx = W * .5, cy = hy * .8; g.globalCompositeOperation = 'lighter';
      for (const [m, r, col] of [[.42, 5, 0x9fd8b0], [.72, 9, 0x88a8e0], [1.12, 4, 0xe0a078]] as const) glow(g, lerp(sx, cx, m), lerp(sy, cy, m), r * 1.6 * this.u, col, .16 * clear);
      g.globalCompositeOperation = 'source-over';
    } else {
      soft(g, sx, sy, rad * 5, 0xb8ccf0, .3 * clear * t.night);
      const M = layer(rad * 2 + 2, rad * 2 + 2, d), m = M.g, r = rad, c = rad + 1; m.fillStyle = css(0xf0ecd8); m.beginPath(); m.arc(c, c, r, 0, 7); m.fill();
      m.globalCompositeOperation = 'source-atop'; for (const [x, y, s] of [[-.3, -.25, .34], [.25, .1, .28], [-.1, .45, .22], [.38, -.4, .16]] as const) soft(m, c + x * r, c + y * r, s * r, 0x8f8c84, .55);
      /* terminator: a half disc plus or minus an ellipse */
      const p = e.moon, k2 = Math.cos(p * Math.PI * 2), wax = p < .5; m.fillStyle = css(top, .93); m.beginPath(); m.arc(c, c, r + 1, -Math.PI / 2, Math.PI / 2, wax); m.ellipse(c, c, Math.abs(k2) * (r + 1), r + 1, 0, Math.PI / 2, -Math.PI / 2, wax ? k2 > 0 : k2 < 0); m.fill();
      g.globalAlpha = clear * smooth(0, .5, t.night) ; g.drawImage(M.c, sx - c, sy - c, M.w, M.h); g.globalAlpha = 1;
    }

    /* one tint relights every painted prop */
    t.tint = mix(mix(0x5a6670, 0xff7a34, t.warm * (1 - t.night)), 0x070f26, t.night); t.amount = Math.max(t.night * .68, t.warm * .27, grey * .26);
    const dry = Math.max(t.night * .56, t.warm * .2, grey * .2), relit = (n: Layer | null, amt: number, into?: Layer | null) => (n ? relight(n, t.tint, amt, into ?? undefined) : null);
    t.waterTop = mix(mix(mix(loc.sea[0], 0x9be0d8, .24 * day), 0x7a7446, t.murk * .42), 0x04101f, t.night * .74 + grey * .12);
    t.waterLow = mix(mix(mix(loc.sea[1], 0x04262e, .42), 0x2f301b, t.murk * .4), 0x01050c, t.night * .7);
    t.sheet = mix(mix(loc.sea[0], 0x0f4a5c, .4), 0x030a18, t.night * .82); t.haze = mix(t.waterTop, t.waterLow, .45);
    const under = (n: Layer, into?: Layer) => relight(n, t.haze, clamp(.2 + t.murk * .34 + t.night * .34, 0, .8), into);
    const sh = relit(this.art.shore, t.amount, old?.shore)!;
    /* squashed, darkened mirror of sky and shore for the water sheet */
    const mh = S - hy + 14, mir = old?.mirror ?? layer(W, mh, d), m = mir.g;
    m.globalCompositeOperation = 'source-over'; m.fillStyle = vgrad(m, 0, mh, [[0, css(low)], [.45, css(mix(midc, t.sheet, .45))], [1, css(mix(top, t.sheet, .72))]]); m.fillRect(0, 0, W, mh);
    m.save(); m.translate(0, mh * .8); m.scale(1, -1); m.globalAlpha = .62; m.drawImage(sh.c, 0, 0, W, mh * .8); m.restore(); m.globalAlpha = 1;
    m.fillStyle = vgrad(m, 0, mh, [[0, css(t.sheet, .1)], [1, css(t.sheet, .5)]]); m.fillRect(0, 0, W, mh);
    const vg = old?.vignette ?? layer(W, H - S, .5), v = vg.g; v.clearRect(0, 0, W, H - S);
    const vq = v.createRadialGradient(W * .5, (H - S) * .4, Math.min(W, H) * .3, W * .5, (H - S) * .45, Math.max(W, H) * .68); vq.addColorStop(0, 'rgba(0,10,16,0)'); vq.addColorStop(1, 'rgba(0,10,16,.52)'); v.fillStyle = vq; v.fillRect(0, 0, W, H - S);
    const hull = relit(this.art.boat, dry, old?.boat);
    if (hull) { const w = 40 * this.u + 1; hull.g.globalCompositeOperation = 'source-atop'; hull.g.fillStyle = css(t.waterTop, .6); hull.g.fillRect(0, w, hull.w, hull.h - w); hull.g.globalCompositeOperation = 'source-over'; }
    const jetty = relit(this.art.dock, dry, old?.dock);
    if (jetty) { jetty.g.globalCompositeOperation = 'source-atop'; jetty.g.fillStyle = vgrad(jetty.g, S, this.bedY, [[0, css(t.waterTop, .12)], [.25, css(t.haze, .3)], [1, css(t.haze, clamp(.42 + t.murk * .25, 0, .75))]]); jetty.g.fillRect(0, S + 2, jetty.w, jetty.h - S); jetty.g.globalCompositeOperation = 'source-over'; }
    this.lit = {
      sky, mirror: mir, shore: sh, vignette: vg, clouds: this.art.clouds.map((c, n) => relight(c, mix(mix(0x59636f, 0xff9458, t.warm), 0x0a1228, t.night), Math.max(t.night * .84, t.warm * .4, grey * .5), old?.clouds[n])),
      dock: jetty, boat: hull, man: relit(this.art.man, dry * .85, old?.man)!, bed: under(this.art.bed, old?.bed),
      props: new Map([...this.art.props].map(([id, l]) => [id, under(l, old?.props.get(id))])),
    };
  }

  /* ---------- geometry ---------- */
  private far(): number { const f = this.game().fight; return Math.max(62, f ? f.dist * 1.15 : 0); }
  private X(d: number): number { return this.x0 + (d / this.far()) * (this.W - this.x0 - 26 * this.u); }
  private Y(d: number): number { return this.S + 13 + d * (this.bedY - this.S - 18); }
  private wave(x: number): number {
    if (this.reduced()) return this.S;
    const a = .7 + this.tone.wind * .075, p = this.ph;
    return this.S + (Math.sin(x * .034 + p * 1.5) * .9 + Math.sin(x * .071 - p * 2.1) * .5 + Math.sin(x * .017 + p * .8) * .8 + Math.sin(x * .16 + p * 3.4) * .1 * a) * a * .62;
  }
  private lineEntry(): { x: number } {
    const g = this.game(); if (g.fight) return { x: this.hook.x }; if (g.lure) return { x: this.X(g.lure.dist) }; return { x: g.landing ? this.X(g.landing.dist) : this.x0 + 20 };
  }

  /* ---------- particles ---------- */
  private splash(x: number, power: number): void {
    if (this.reduced()) return;
    const n = Math.round((8 + power * 22) * this.quality), y = this.wave(x);
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (Math.random() - .5) * 1.5, v = (60 + Math.random() * 150) * (.55 + power * .42); this.add({ x: x + (Math.random() - .5) * 12 * power, y, vx: Math.cos(a) * v * .8, vy: Math.sin(a) * v, r: .6 + Math.random() * 1.5, life: 1.6, mist: false }); }
    for (let i = 0; i < 4 * power; i++) this.add({ x: x + (Math.random() - .5) * 16 * power, y: y - 3, vx: (Math.random() - .5) * 24, vy: -22 - Math.random() * 34 * power, r: 5 + Math.random() * 8 * power, life: .6, mist: true });
    this.ring(x, 1 + power, false); this.ring(x, .5 + power * .6, false);
  }
  private add(d: Drop): void { if (this.drops.length < 150 * this.quality) this.drops.push(d); }
  private ring(x: number, size: number, isSoft: boolean, y = this.S - 2): void { if (this.rings.length < 26) this.rings.push({ x, y, t: 0, size, soft: isSoft }); }
  private stepDrops(list: Drop[], dt: number, floor: (x: number) => number, onHit?: (x: number) => void): Drop[] {
    return list.filter((p) => {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.mist ? 60 : 430) * dt; if (p.mist) p.r += dt * 16;
      if (!p.mist && p.vy > 0 && p.y > floor(p.x)) { if (Math.random() < .12) onHit?.(p.x); return false; }
      return p.life > 0;
    });
  }
  private paintDrops(g: G, list: Drop[]): void {
    const bright = mix(0xffffff, 0x8fa6c4, this.tone.night * .6);
    for (const p of list) {
      if (p.mist) { soft(g, p.x, p.y, p.r, bright, .3 * clamp(p.life / .6, 0, 1)); continue; }
      const v = Math.hypot(p.vx, p.vy) || 1, s = Math.min(5, v * .018); g.strokeStyle = css(bright, .85); g.lineWidth = p.r * 1.3; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - (p.vx / v) * s, p.y - (p.vy / v) * s); g.stroke();
    }
  }

  /* ---------- frame ---------- */
  frame(real: number): void {
    if (!this.W || document.hidden) return;
    const still = this.reduced(), game = this.game(), lp = this.leap;
    /* the landing plays at about a third speed around the top of the leap */
    const rate = lp ? lerp(1, .32, smooth(.12, .3, lp.t / LEAP) * (1 - smooth(.72, .95, lp.t / LEAP))) : 1, dt = Math.min(.05, real) * rate;
    if (!still) this.ph += dt;
    this.tune(real); this.readTone(real); this.paintArt(); this.light();
    const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.lineCap = 'round'; g.lineJoin = 'round';
    this.drawSky(g, still); this.drawSheet(g, still);
    if (!still) this.stepWeather(dt);
    this.drawUnder(g, game, dt, still);
    this.solveRod(game, dt); this.solveHook(game, dt, still);
    this.drawSurface(g, still);
    this.drawAngler(g, game);
    this.drawLine(g, game, still);
    if (lp) this.drawLeap(g, lp, Math.min(.05, real), dt);
    this.drops = this.stepDrops(this.drops, dt, (x) => this.wave(x), (x) => this.ring(x, .22, true)); this.paintDrops(g, this.drops);
    if (this.tone.wet > .03 && !still) this.drawRain(g);
    this.drawHud(g, game, real);
    if (this.card) this.drawCard(still ? 0 : Math.min(.05, real));
  }
  /** Drop resolution, then effects, if a phone cannot keep up. */
  private tune(real: number): void {
    if (real <= 0 || real > .2) return;
    this.slow = this.slow * .97 + real * .03;
    if (this.slow > .024 && this.quality > .7 && this.ph > 3) { this.quality = Math.max(.62, this.quality - .19); this.slow = .012; this.resize(); }
  }

  private drawSky(g: G, still: boolean): void {
    const { W, hy, lit, tone: t } = this; g.drawImage(lit.sky.c, 0, 0, W, hy + 2);
    const n = Math.round(2 + t.cloudy * 7);
    for (let i = 0; i < n; i++) {
      const c = lit.clouds[i % lit.clouds.length]!, k = .62 + ((i * 37) % 50) / 100, w = c.w * k * (1 + t.cloudy * .3), h = c.h * k, span = W + w + 40;
      const x = ((((i * 149 + (still ? 0 : this.ph) * (1.4 + t.wind * .16) * k) % span) + span) % span) - w - 10, y = 2 + ((i * 31) % 100) / 100 * (hy * .5) - (i % 3 === 2 ? 8 : 0);
      g.globalAlpha = .55 + t.cloudy * .4; g.drawImage(c.c, x, y, w, h);
    }
    /* the sun burns through thin cloud */
    if (this.sunAt.day) { const s = this.sunAt, r = 12 * this.u, a = clamp(1.05 - t.cloudy * .95, .08, 1); g.globalAlpha = 1; glow(g, s.x, s.y, r * 4.2, mix(0xfff3cf, 0xffa95a, t.warm), .85 * a); soft(g, s.x, s.y, r * 1.3, mix(0xfffdf2, 0xffdc9a, t.warm), a, .6); }
    g.globalAlpha = 1; g.fillStyle = vgrad(g, hy * .62, hy, [[0, css(t.skyLow, 0)], [1, css(t.skyLow, .5)]]); g.fillRect(0, hy * .62, W, hy * .4);
    g.drawImage(lit.shore.c, 0, hy - lit.shore.h + 1, W, lit.shore.h);
  }
  /** The water sheet between the far bank and the glass: moving reflections and glitter. */
  private drawSheet(g: G, still: boolean): void {
    const { W, hy, S, lit, tone: t, dpr } = this, mh = S - hy + 14, m = lit.mirror, chop = .5 + t.wind * .07, rows = Math.ceil(mh / 2), p = this.ph;
    for (let i = 0; i < rows; i++) {
      const y = i * 2, near = i / rows, dx = still ? 0 : (Math.sin(y * .9 + p * 1.9) + Math.sin(y * .37 - p * 1.2)) * chop * (.4 + near * 2.4);
      g.drawImage(m.c, 0, y * dpr, m.c.width, 2 * dpr, dx - 8, hy + y, W + 16, 2.2);
    }
    /* wavelets */
    const lightc = mix(t.skyLow, 0xffffff, .25), darkc = mix(t.sheet, 0, .35), count = Math.round((26 + t.wind * 1.4) * this.quality);
    for (let i = 0; i < count; i++) {
      const q = ((i * 53) % 97) / 97, near = q * q, y = hy + 2 + near * (S - hy - 3), w = 5 + near * 24, x = ((((i * 71.7 + (still ? 0 : p) * (4 + near * 13)) % (W + 60)) + W + 60) % (W + 60)) - 30, a = .1 + .18 * Math.abs(Math.sin(p * 1.3 + i));
      g.strokeStyle = css(i % 2 ? lightc : darkc, a); g.lineWidth = .5 + near * .9; g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(x, y - 1 - near * 1.4, x + w / 2, y); g.stroke();
    }
    /* glitter path under the sun or moon */
    const s = this.sunAt, power = s.day ? t.sun : t.night * .42 * (1 - t.cloudy), col = s.day ? mix(0xfffbe8, 0xffb869, t.warm) : 0xd8e4ff;
    if (power > .04) {
      g.globalCompositeOperation = 'lighter'; const q = g.createLinearGradient(0, hy, 0, S); q.addColorStop(0, css(col, .34 * power)); q.addColorStop(1, css(col, .08 * power)); g.fillStyle = q;
      for (let k = 1; k <= 5; k++) { g.globalAlpha = .3; g.beginPath(); g.moveTo(s.x - k * 2, hy); g.lineTo(s.x + k * 2, hy); g.lineTo(s.x + k * 9, S + 2); g.lineTo(s.x - k * 9, S + 2); g.fill(); } g.globalAlpha = 1;
      const n = Math.round(90 * this.quality);
      for (let i = 0; i < n; i++) { const k = ((i * 61) % 101) / 101, tw = still ? .6 : Math.sin(p * (2.6 + (i % 5) * .7) + i * 2.4); if (tw < .1) continue; const y = hy + 1 + k * (S - hy - 2), sp = 4 + k * 40, x = s.x + Math.sin(i * 12.9) * sp, w = (.7 + k * 2.9) * tw; g.fillStyle = css(col, .85 * tw * power); g.beginPath(); g.ellipse(x, y, w, .35 + k * .4, 0, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'source-over';
    }
    /* rings lie flat on the sheet */
    this.rings = this.rings.filter((r) => (r.t += still ? 1 : .016 * (r.soft ? 1.7 : 1)) < 1.5);
    for (const r of this.rings) for (let k = 0; k < (r.soft ? 1 : 3); k++) { const q = r.t - k * .16; if (q <= 0) continue; const rx = q * 26 * r.size + 1, a = (1 - r.t / 1.5) * (r.soft ? .5 : .62) / (1 + k * .5); g.strokeStyle = css(lightc, a); g.lineWidth = 1.1; g.beginPath(); g.ellipse(r.x, r.y, rx, rx * .2, 0, 0, 7); g.stroke(); g.strokeStyle = css(darkc, a * .7); g.beginPath(); g.ellipse(r.x, r.y + .9, rx * .96, rx * .19, 0, 0, 7); g.stroke(); }
  }

  private drawUnder(g: G, game: Game, dt: number, still: boolean): void {
    const { W, H, S, bedY, lit, tone: t } = this, p = this.ph, e = game.env, loc = game.loc;
    /* body of water, cut along the live surface */
    g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 5; x += 5) g.lineTo(x, this.wave(x)); g.lineTo(W + 5, H); g.closePath();
    g.fillStyle = vgrad(g, S, H, [[0, css(mix(t.waterTop, 0xffffff, .13 * (1 - t.night)))], [.16, css(t.waterTop)], [.62, css(mix(t.waterTop, t.waterLow, .72))], [1, css(t.waterLow)]]); g.fill();
    g.drawImage(lit.bed.c, 0, bedY - 16 + (H - bedY + 16 - lit.bed.h), W, lit.bed.h);
    /* caustics on the bed */
    const glow = (t.sun * .8 + .05 * t.night) * (1 - t.murk * .75);
    if (glow > .03) {
      g.save(); g.beginPath(); g.rect(0, bedY - 5, W, H - bedY + 5); g.clip(); g.globalCompositeOperation = 'lighter';
      this.caustics.forEach((c, n) => { const s = 92 + n * 34, ox = ((p * (n ? -5 : 7)) % s + s) % s, oy = ((p * (n ? 2.4 : -1.7)) % 26 + 26) % 26; g.globalAlpha = glow * .3; for (let x = -ox; x < W; x += s) for (let y = bedY - 5 - oy; y < H; y += 26) g.drawImage(c, x, y, s, 26.5); });
      g.restore();
    }
    /* cover */
    for (const s of loc.structures) {
      if (s.hidden && !game.save.secrets.includes(loc.id + ':' + s.id)) continue;
      const x = this.X(s.dist), l = lit.props.get(s.id);
      if (l) { const y = bedY + 6 - l.h; soft(g, x, bedY + 5, l.w * .5, 0x000a0c, .28); g.drawImage(l.c, x - l.w / 2, y, l.w, l.h); if (s.kind !== 'pylon' && s.kind !== 'mangrove') { const c = mix(loc.water === 'fresh' ? 0x9c875f : 0xd8c494, t.haze, clamp(.3 + t.murk * .3 + t.night * .34, 0, .85)); for (let i = -3; i <= 3; i++) soft(g, x + i * l.w * .15, bedY + 10 + (i & 1) * 2, l.w * .13, c, .85, .2); } }
      else if (s.kind === 'weed') for (let i = -9; i <= 9; i++) { const h = 20 + ((i * 7 + 70) % 13) * 1.7, b = bedY + 4 + (i & 1) * 4, sw = (still ? 0 : Math.sin(p * 1.1 + i * .7) * 5) + e.flow * 9; g.strokeStyle = css(mix(mix(0x3f8a4c, 0x9fb04e, ((i + 9) % 4) / 6), t.haze, .3 + t.night * .3), .92); g.lineWidth = 2.1 - (i & 1) * .6; g.beginPath(); g.moveTo(x + i * 4, b); g.bezierCurveTo(x + i * 4 - sw * .2, b - h * .4, x + i * 4 + sw * .4, b - h * .7, x + i * 4 + sw, b - h); g.stroke(); }
      else { const sp = fishSprite(species('Minnow'), this.waterTint()); for (let i = 0; i < 22; i++) { const a = i * .9 + p * .5; drawFish(g, sp, { x: x + Math.cos(a) * (12 + (i % 5) * 5), y: this.Y(.32) + Math.sin(a * 1.3) * (8 + (i % 4) * 4), len: 9, dir: Math.sin(a) > 0 ? -1 : 1, rot: 0, phase: p * 14 + i, wag: 1, alpha: .75 }, this.dpr); } }
    }
    this.drawSchool(g, game, dt, still);
    /* shafts of light */
    const shaft = (t.sun * .5 + t.night * (1 - t.cloudy) * .07) * (1 - t.murk * .6);
    if (shaft > .02) {
      g.globalCompositeOperation = 'lighter'; const slant = clamp((W * .5 - this.sunAt.x) / W, -.5, .5);
      for (let i = 0; i < 7; i++) { const b = ((i * .163 + .04 + Math.sin((still ? 0 : p) * .09 + i * 2) * .035) % 1) * W, w = 20 + ((i * 29) % 34), a = .5 + .5 * Math.sin((still ? 1 : p) * .5 + i * 1.9), hgt = (H - S) * (.72 + (i % 3) * .14); g.save(); g.globalAlpha = shaft * (.16 + a * .34); g.transform(1, 0, slant + .16 + i * .012, 1, b, S + 1); g.drawImage(this.ray, 0, 0, w, hgt); g.restore(); }
      g.globalCompositeOperation = 'source-over';
    }
    /* marine snow */
    const count = Math.round(this.snow.length * this.quality);
    for (let i = 0; i < count; i++) { const s = this.snow[i]!; if (!still) { s.x += (e.flow * 9 + Math.sin(p * .6 + i) * 2.4) * dt * s.z; s.y += dt * .009 * s.z; if (s.y > 1) s.y = 0; if (s.x < -4) s.x = W + 4; if (s.x > W + 4) s.x = -4; } g.fillStyle = css(mix(0xf4ffee, 0x8f8a5e, t.murk * .5), (.14 + .3 * s.z) * (1 - t.night * .6)); g.beginPath(); g.arc(s.x, S + 10 + s.y * (bedY - S - 6), .45 + s.z * .75, 0, 7); g.fill(); }
    g.drawImage(lit.vignette.c, 0, S + 3, W, H - S - 3);
  }
  private waterTint(v = 0): { key: string; colour: number; amount: number } {
    const t = this.tone, amount = Math.round(clamp(.2 + t.murk * .32 + t.night * .24, 0, .7) * 10) / 10, k = `${this.game().loc.id}${amount}${Math.round(t.night * 4)}`;
    return { key: `${v}|${k}`, colour: v === 1 ? mix(t.haze, 0x02080c, .5) : v === 2 ? mix(t.haze, 0xe8dcae, .34) : t.haze, amount: clamp(amount + (v === 1 ? .1 : v === 2 ? .02 : 0), 0, .8) };
  }

  /** Smooths simulation positions into swimming, spreads schools, and keeps wary fish off the lure. */
  private drawSchool(g: G, game: Game, dt: number, still: boolean): void {
    const tints = [0, 1, 2].map((v) => this.waterTint(v)), t = this.tone, L = game.lure, bite = game.bite?.agent, ease = 1 - Math.exp(-dt * 5), right = this.W - 3;
    const lx = L ? this.X(L.dist) : 0, ly = L ? this.lureY(L.depth) : 0;
    const list = game.eco.agents.filter((a) => a.alive).sort((a, b) => a.kg - b.kg);
    for (const a of list) {
      const v1 = (a.id * .6180339) % 1, v2 = (a.id * .7548776) % 1, len = clamp(Math.cbrt(a.kg) * 26, 13, 104) * this.u ** .6 * (.8 + v1 * .4); let s = this.seen.get(a.id);
      let tx = this.X(a.x) + Math.sin(a.id * 12.9) * (15 + len * .55), ty = this.Y(a.d) + Math.sin(a.id * 78.2) * ((a.sp.school ? 17 : 11) + len * .3);
      let ox = 0, oy = 0; const keen = a.interest > .25 || a === bite;
      if (a === bite && L) { tx = lx - (a.vx >= 0 ? 1 : -1) * len * .48; ty = ly; }
      else if (keen && L) { const k = clamp(a.interest, 0, 1); tx = lerp(tx, this.X(a.x), k); ty = lerp(ty, this.Y(a.d), k); }
      else if (L) { const dx = tx - lx, dy = ty - ly, gap = Math.hypot(dx, dy) || 1, keep = 30 + len * .55; if (gap < keep) { ox = (dx / gap) * (keep - gap); oy = (dy / gap) * (keep - gap) * .8; } }
      ty = clamp(ty + oy, this.S + 9 + len * a.sp.body * .5, this.bedY - len * a.sp.body * .32); tx += ox;
      if (!s) { s = { x: tx, y: ty, face: a.vx >= 0 ? 1 : -1, rot: 0, phase: a.id * 2.399, ox: 0, oy: 0, id: a.id, alpha: 0 }; this.seen.set(a.id, s); }
      const k = a === bite ? 1 - Math.exp(-dt * 11) : ease, px = s.x, py = s.y; s.x += (tx - s.x) * k; s.y += (ty - s.y) * k;
      const vx = (s.x - px) / Math.max(dt, .004), vy = (s.y - py) / Math.max(dt, .004), want = keen && L ? (lx >= s.x ? 1 : -1) : Math.abs(vx) > 1.2 ? Math.sign(vx) : Math.sign(s.face) || 1;
      s.face += clamp(want - s.face, -dt * 5, dt * 5); s.rot += (clamp(vy / (Math.abs(vx) + 16), -.5, .5) - s.rot) * ease;
      const pace = Math.min(1, Math.hypot(vx, vy) / 46), quick = a.mind === 'flee' || a.mind === 'hunt' || a === bite; if (!still) s.phase += dt * (3.2 + pace * 9 + (quick ? 8 : 0)) * (len < 18 ? 1.8 : 1) * (.72 + v2 * .56);
      /* never show part of a fish: fade out before the edges */
      const half = len * .56, edge = clamp((right - s.x - half) / 12, 0, 1) * clamp((s.x - half - 2) / 12, 0, 1), deep = (s.y - this.S) / (this.bedY - this.S);
      s.alpha += ((a === bite ? 1 : clamp(1 - deep * t.murk * .16 - t.murk * .14, .72, 1)) - s.alpha) * ease; const alpha = s.alpha * edge;
      if (alpha > .03) { const f = Math.abs(s.face) < .2 ? (s.face < 0 ? -.2 : .2) : s.face; drawFish(g, fishSprite(a.sp, tints[a.id % 3]!), { deep: .9 + v2 * .22, x: s.x, y: s.y, len, dir: f, rot: s.rot * Math.sign(f), phase: s.phase, wag: still ? 0 : .55 + pace * .5 + (quick ? .35 : 0), alpha }, this.dpr); }
    }
    if (this.seen.size > 120) { const live = new Set(list.map((a) => a.id)); for (const id of this.seen.keys()) if (!live.has(id)) this.seen.delete(id); }
  }

  private drawSurface(g: G, still: boolean): void {
    const { W, tone: t } = this, line = (dy: number) => { g.beginPath(); for (let x = 0; x <= W + 5; x += 5) { const y = this.wave(x) + dy; if (x) g.lineTo(x, y); else g.moveTo(x, y); } };
    line(4.5); g.strokeStyle = css(mix(t.waterTop, 0xffffff, .35), .2); g.lineWidth = 7; g.stroke();
    line(1.5); g.strokeStyle = css(mix(t.sheet, 0, .4), .42); g.lineWidth = 2; g.stroke();
    line(0); g.strokeStyle = css(mix(t.skyLow, 0xffffff, .55), .82); g.lineWidth = 1.2; g.stroke();
    if (t.sun > .15 && !still) for (let i = 0; i < 9; i++) { const x = (i * 83 + this.ph * 9) % W, a = Math.max(0, Math.sin(this.ph * 2 + i * 1.7)); g.strokeStyle = css(0xffffff, a * t.sun * .85); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, this.wave(x)); g.lineTo(x + 8, this.wave(x + 8)); g.stroke(); }
  }

  /* ---------- fisher, rod, line ---------- */
  private deck(): number { const v = this.game().loc.vessel; if (v === 'shore') return this.S - 13 * this.u; return this.wave(30) - (v === 'kayak' ? -13 : v === 'offshore' ? 13 : 7) * this.u; }
  private lean(): number { return this.rod.bend * -.1 + (this.game().phase === 'charging' ? -this.game().power * .06 : 0); }
  private at(x: number, y: number): { x: number; y: number } { const u = this.u * 1.02, a = this.lean(), dx = (x - FEET_X) * u, dy = (y - FEET_Y) * u, c = Math.cos(a), s = Math.sin(a); return { x: 33 * this.u + dx * c - dy * s, y: this.deck() + dx * s + dy * c }; }
  private solveRod(game: Game, dt: number): void {
    const r = this.rod, f = game.fight, p = game.phase, k = 1 - Math.exp(-dt * (p === 'flying' ? 16 : 8));
    let a = 1.06, b = .03;
    if (p === 'charging') { a = 1.06 + game.power * .92; b = -.12 * game.power; }
    else if (p === 'flying') { a = game.flight < .22 ? .5 : .74; b = game.flight < .16 ? .3 : .05; }
    else if (p === 'present') { a = .74; b = .06 + (game.controls.wind ? .06 : 0) + (game.lure && game.lure.sinceTwitch < .22 ? .16 : 0); if (game.lure && game.lure.sinceTwitch < .22) a = .95; }
    else if (p === 'bite') { const nib = game.bite && game.bite.t < game.bite.nib; a = .7; b = nib ? .1 + .08 * Math.sin(this.ph * 26) : .44 + .05 * Math.sin(this.ph * 30); }
    else if (f) { a = game.controls.rod === 'low' ? .22 : game.controls.rod === 'left' ? 1.32 : game.controls.rod === 'right' ? .8 : 1.12; b = Math.min(1.05, (f.tension / f.limit) * (1.45 - RODS[game.save.rig.rod].flex * .6) + .12); }
    else if (this.leap) { a = 1.25; b = .7; }
    r.angle += (a - r.angle) * k; r.bend += (b - r.bend) * k; if (game.controls.wind) r.spin += dt * 13;
  }
  private rodCurve(): { x: number; y: number }[] {
    const b = this.at(56, 58), L = 84 * this.u, a = this.rod.angle, dx = Math.cos(a), dy = -Math.sin(a), out: { x: number; y: number }[] = [], n = 18, bend = this.rod.bend;
    const load = this.leap ? { x: 1, y: .2 } : this.game().lure || this.game().fight ? { x: this.hook.x - (b.x + dx * L), y: this.hook.y - (b.y + dy * L) } : { x: .3, y: 1 }, m = Math.hypot(load.x, load.y) || 1;
    for (let i = 0; i <= n; i++) { const t = i / n, c = bend * L * .62 * t ** 2.5; out.push({ x: b.x + dx * L * t * (1 - Math.abs(bend) * .13 * t) + (load.x / m) * c, y: Math.max(5, b.y + dy * L * t * (1 - Math.abs(bend) * .13 * t) + (load.y / m) * c) }); }
    this.rod.tip = out[n]!; return out;
  }
  private solveHook(game: Game, dt: number, still: boolean): void {
    const h = this.hook, f = game.fight, L = game.lure, E = game.landing;
    if (game.phase === 'flying' && E) { const q = clamp(game.flight / .8, 0, 1), t = this.rod.tip, tx = this.X(E.dist); h.x = lerp(t.x, tx, q); h.y = Math.max(12, lerp(t.y, this.S, q * q) - Math.sin(q * Math.PI) * (12 + game.controls.angle * .5)); h.ready = false; return; }
    if (f) {
      const len = this.hookLen(), depth = f.inSnag || f.beh === 'structure' ? .86 : f.beh === 'jump' || f.beh === 'shake' ? .1 : .24 + .48 * f.base.depth * f.stamina;
      const tx = clamp(this.X(f.dist) + len * .3, this.x0 + len * .62, this.W - len * .6), ty = clamp(this.Y(depth), this.S + 12 + len * f.base.body * .5, this.bedY - len * f.base.body * .4), k = h.ready ? 1 - Math.exp(-dt * 3.4) : 1, py = h.y, px = h.x;
      h.x += (tx - h.x) * k; h.y += (ty - h.y) * k; h.ready = true;
      const face = f.beh === 'run' || f.beh === 'surge' || f.beh === 'structure' ? 1 : -1; /* bolts away, otherwise led by the mouth */ h.face += clamp(face - h.face, -dt * 4, dt * 4);
      h.rot += (clamp((h.y - py) / Math.max(dt, .004) / 90, -.6, .6) + clamp((h.x - px) * .01, -.1, .1) - h.rot) * Math.min(1, dt * 6);
      if (this.jump > 0) { this.jump = Math.max(0, this.jump - (still ? 1 : dt)); if (this.jump === 0) this.splash(h.x, 1.3); }
      return;
    }
    h.ready = false;
    if (L) { const jig = game.phase === 'bite' ? Math.sin(this.ph * 28) * (game.bite && game.bite.t < game.bite.nib ? 1.4 : 4) : 0; h.x = this.X(L.dist); h.y = this.lureY(L.depth) + jig; }
  }
  private hookLen(): number { const f = this.game().fight!; return clamp(f.fish.cm * .9, 34, this.W * .3) * this.u ** .5; }
  private lureY(d: number): number { const g = this.game(); return g.save.rig.tech === 'surface' ? this.wave(g.lure ? this.X(g.lure.dist) : 0) - 1 : this.Y(d); }

  private drawAngler(g: G, game: Game): void {
    const { lit, u, S, tone: t } = this, deck = this.deck(), nightAmt = Math.max(t.night * .48, t.warm * .16), sh = (c: number) => mix(c, t.tint, nightAmt);
    if (lit.dock) {
      /* the dock's broken reflection and shade on the sheet */
      g.fillStyle = css(mix(t.sheet, 0x0a0806, .6), .42); for (let i = 0; i < 6; i++) { const y = S - 11 + i * 1.9, o = this.reduced() ? 0 : Math.sin(this.ph * 2 + i * 1.4) * 2; g.fillRect(0, y, 66 * u + o - i * 1.4, 1.3); }
      g.drawImage(lit.dock.c, 0, 0, lit.dock.w, lit.dock.h);
      /* posts throw wavering shadows through the water */
      g.fillStyle = vgrad(g, S, this.bedY, [[0, css(0x000c10, .2)], [1, css(0x000c10, 0)]]); for (const w of [62, 68, 74, 80]) { g.globalAlpha = .3; g.fillRect(0, S + 4, w * u, this.bedY - S); } g.globalAlpha = 1;
    }
    if (t.night > .35 && lit.dock) { const a = (t.night - .35) * 1.5, x = 12 * u, y = deck - 9 * u; g.fillStyle = css(0x2b2622); g.fillRect(x - 3, y - 5, 6, 12); g.globalCompositeOperation = 'lighter'; soft(g, x, y, 46 * u, 0xffa040, .3 * a); soft(g, x, y, 7, 0xffe2a0, .95 * a); g.globalCompositeOperation = 'source-over'; }
    const rod = this.rodCurve(), a = this.lean();
    const limb = (s: { x: number; y: number }, h: { x: number; y: number }, back: boolean) => {
      const l1 = 15.5 * u, l2 = 15 * u, d = Math.min(l1 + l2 - .5, Math.hypot(h.x - s.x, h.y - s.y)), base = Math.atan2(h.y - s.y, h.x - s.x), k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), e = { x: s.x + Math.cos(base + k) * l1, y: s.y + Math.sin(base + k) * l1 }, dim = back ? .38 : 0;
      const bone = (p: typeof s, q: typeof s, w0: number, w1: number, c: number) => { const n = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2, cx = Math.cos(n), sy = Math.sin(n); const path = (s0: number, s1: number, o: number) => { g.beginPath(); g.arc(p.x + cx * o, p.y + sy * o, s0, n, n + Math.PI); g.arc(q.x + cx * o, q.y + sy * o, s1, n + Math.PI, n + Math.PI * 2); g.closePath(); g.fill(); }; g.fillStyle = css(sh(mix(c, 0, .42 + dim * .5))); path(w0, w1, 0); g.fillStyle = css(sh(mix(c, 0, dim))); path(w0 * .72, w1 * .72, -w0 * .22); g.fillStyle = css(sh(mix(c, 0xffffff, .3 - dim * .7)), .7); path(w0 * .24, w1 * .24, -w0 * .5); };
      const m = { x: lerp(s.x, e.x, .72), y: lerp(s.y, e.y, .72) }; bone(m, e, 2.4 * u, 2.2 * u, ARM.skin); bone(e, h, 2.3 * u, 1.6 * u, ARM.skin); bone(s, m, 3.9 * u, 3.5 * u, ARM.sleeve);
      return h;
    };
    const fist = (h: { x: number; y: number }, back: boolean) => { g.fillStyle = css(sh(mix(ARM.skin, 0, back ? .4 : .16))); g.beginPath(); g.ellipse(h.x, h.y, 2.7 * u, 2.3 * u, -this.rod.angle, 0, 7); g.fill(); g.strokeStyle = css(sh(0x5a3522), .7); g.lineWidth = .6; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(h.x + i * 1.3 * u, h.y - 1.7 * u); g.lineTo(h.x + i * 1.3 * u, h.y + 1.2 * u); g.stroke(); } };
    const ang = this.rod.angle, dir = { x: Math.cos(ang), y: -Math.sin(ang) }, r0 = rod[0]!, rear = { x: r0.x - dir.x * 4 * u, y: r0.y - dir.y * 4 * u }, fore = { x: r0.x + dir.x * 7 * u, y: r0.y + dir.y * 7 * u };
    limb(this.at(SHOULDER.x + 5, SHOULDER.y - .5), fore, true);
    g.save(); g.translate(33 * u, deck); g.rotate(a); const k = u * 1.02;
    if (lit.boat) { g.beginPath(); g.rect(-60 * u, -130 * u, 160 * u, this.wave(33 * u) - deck + 130 * u - 3 * u); g.clip(); } else soft(g, 3, 1, 17 * u, 0x000000, .24);
    g.drawImage(lit.man.c, -FEET_X * k, -FEET_Y * k, BODY_W * k, BODY_H * k); g.restore();
    /* rod: cork, reel, tapered blank, guides */
    const butt = { x: r0.x - dir.x * 13 * u, y: r0.y - dir.y * 13 * u }, seg = (p: { x: number; y: number }, q: { x: number; y: number }, w: number, c: number) => { g.strokeStyle = css(c); g.lineWidth = w; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); };
    seg(butt, fore, 3.4 * u, sh(0x6f5436)); seg(butt, fore, 1.7 * u, sh(0xc9a678)); seg(butt, { x: butt.x + dir.x * 2.5, y: butt.y + dir.y * 2.5 }, 4 * u, sh(0x1d1c1e));
    for (let i = 1; i < rod.length; i++) { const p = rod[i - 1]!, q = rod[i]!, w = lerp(2.5, .75, i / rod.length) * u; seg(p, q, w, sh(0x23211f)); g.strokeStyle = css(sh(0xb9c6cc), .55); g.lineWidth = w * .32; g.beginPath(); g.moveTo(p.x - .3, p.y - .4); g.lineTo(q.x - .3, q.y - .4); g.stroke(); }
    for (const i of [5, 9, 12, 15, 18]) { const p = rod[i]!; g.strokeStyle = css(sh(0xcfd6d8)); g.lineWidth = .8; g.beginPath(); g.arc(p.x + dir.y * -1.4, p.y + dir.x * 1.4, 1.3 * u, 0, 7); g.stroke(); }
    const rl = { x: r0.x + dir.x * 1.5 * u - dir.y * 5 * u, y: r0.y + dir.y * 1.5 * u + dir.x * 5 * u }; seg(r0, rl, 1.6 * u, sh(0x3a3d42));
    g.fillStyle = css(sh(0x2b2f35)); g.beginPath(); g.arc(rl.x, rl.y, 4 * u, 0, 7); g.fill(); g.fillStyle = css(sh(0xb9a45e)); g.beginPath(); g.arc(rl.x, rl.y, 2.6 * u, 0, 7); g.fill(); g.fillStyle = css(0xffffff, .5 * (1 - t.night)); g.beginPath(); g.arc(rl.x - u, rl.y - u, .9 * u, 0, 7); g.fill();
    const hx = rl.x + Math.cos(this.rod.spin) * 4.6 * u, hy = rl.y + Math.sin(this.rod.spin) * 4.6 * u; seg(rl, { x: hx, y: hy }, 1.1 * u, sh(0x9aa2a8)); g.fillStyle = css(sh(0x17181a)); g.beginPath(); g.arc(hx, hy, 1.5 * u, 0, 7); g.fill();
    fist(fore, true); limb(this.at(SHOULDER.x - 4, SHOULDER.y + 1), rear, false); fist(rear, false);
    if (lit.boat) { const b = lit.boat, y = this.wave(40) - 40 * u; g.drawImage(b.c, 0, y, b.w, b.h); }
  }

  private drawLine(g: G, game: Game, still: boolean): void {
    const p = game.phase, f = game.fight, tip = this.rod.tip, h = this.hook, t = this.tone;
    if (p === 'ready' || p === 'charging' || (p === 'landed' && !this.leap)) { const s = still ? 0 : Math.sin(this.ph * 1.8) * 2.5, y = Math.min(tip.y + 15 * this.u, this.S - 6); g.strokeStyle = css(0xffffff, .55); g.lineWidth = .7; g.beginPath(); g.moveTo(tip.x, tip.y); g.quadraticCurveTo(tip.x + s * .4, (tip.y + y) / 2, tip.x + s, y); g.stroke(); this.drawLure(g, game, tip.x + s, y, .4); return; }
    if (this.leap) return;
    const airborne = p === 'flying' || (f && this.jump > 0), len = f ? this.hookLen() : 0, dir = f && this.jump > 0 ? -1 : h.face < 0 ? Math.min(-.2, h.face) : Math.max(.2, h.face);
    let mx = h.x, my = h.y, rot = h.rot;
    if (f) { if (this.jump > 0) { const q = 1 - this.jump / 1.1; my = this.S - Math.sin(q * Math.PI) * Math.min(this.S - len * .42 - 14, this.S * .5 + len * .1); rot = .95 - q * 1.9; if (!still && Math.random() < .6) this.add({ x: mx + (Math.random() - .5) * len * .7, y: my + len * .1, vx: (Math.random() - .5) * 40, vy: 10, r: .7 + Math.random(), life: 1.2, mist: false }); } else if (f.beh === 'shake') rot += Math.sin(this.ph * 24) * .3; }
    const mouth = f ? { x: mx + Math.cos(rot) * len * .49 * dir, y: my + Math.sin(rot) * len * .49 * Math.sign(dir) } : { x: mx, y: my };
    const taut = f ? clamp(f.tension / f.limit, 0, 1) : p === 'bite' ? .55 : game.controls.wind ? .35 : .08, under = !airborne && mouth.y > this.S + 3;
    const ex = under ? lerp(mouth.x, tip.x, clamp((mouth.y - this.S) / Math.max(1, mouth.y - tip.y), 0, 1) * (f ? 1 : .35)) : mouth.x, ey = under ? this.wave(ex) : mouth.y;
    const col = f ? (taut > .85 ? 0xff4a34 : taut > .6 ? 0xffc040 : 0xffffff) : 0xffffff, sag = (1 - taut) ** 2 * Math.min(52, Math.abs(ex - tip.x) * .2) * (p === 'flying' ? .35 : 1), hum = f && taut > .8 && !still ? 1 : 0;
    const pt = (q: number) => { const y = lerp(tip.y, ey, q) + sag * 4 * q * (1 - q), x = lerp(tip.x, ex, q); return { x, y: Math.min(y, under || !airborne ? this.S + 1 : 9999) + (hum ? Math.sin(this.ph * 70 + q * 20) * hum : 0) }; };
    g.strokeStyle = css(mix(col, 0x6f86a8, t.night * .4), .82); g.lineWidth = .95; g.beginPath(); g.moveTo(tip.x, tip.y); for (let i = 1; i <= 18; i++) { const q = pt(i / 18); g.lineTo(q.x, q.y); } g.stroke();
    if (!still && (t.sun > .1 || t.night > .5)) for (let i = 0; i < 3; i++) { const q = (this.ph * .16 + i / 3) % 1, a = pt(q), b = pt(Math.min(1, q + .035)); g.strokeStyle = css(0xffffff, .95 * Math.sin(q * Math.PI)); g.lineWidth = 1.7; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    if (under) { g.strokeStyle = css(mix(col, t.haze, .35), .6); g.lineWidth = .8; g.beginPath(); g.moveTo(ex, ey); g.lineTo(mouth.x, mouth.y); g.stroke(); if (!still && Math.random() < (f ? .07 : .018)) this.ring(ex, f ? .7 : .4, false); }
    if (f) { drawFish(g, fishSprite(f.base), { x: mx, y: my, len, dir, rot, phase: this.ph * (this.jump > 0 ? 16 : f.beh === 'rest' ? 5 : 12), wag: still ? 0 : this.jump > 0 || f.beh === 'shake' ? 1.4 : 1, alpha: 1 }, this.dpr); return; }
    if (p !== 'flying' && TECH[game.save.rig.tech].mode === 'wait' && game.save.rig.tech !== 'bottom') this.drawFloat(g, ex, ey + (p === 'bite' ? (game.bite && game.bite.t < game.bite.nib ? 2 + Math.sin(this.ph * 26) * 2 : 9) : 0), still);
    this.drawLure(g, game, mx, my, p === 'flying' ? .42 : .52);
    if (p !== 'flying') this.glint(g, mx + 2.5 * this.u, my, still);
  }
  /** Light catching the lure: small, but the eye finds it. */
  private glint(g: G, x: number, y: number, still: boolean): void {
    const k = still ? .5 : Math.max(0, Math.sin(this.ph * 2.6)) ** 6, a = 1 - this.tone.night * .35, r = (2 + k * 3.6) * this.u;
    g.globalCompositeOperation = 'lighter'; glow(g, x, y, 9 * this.u, 0xeafcff, (.16 + k * .34) * a);
    if (k > .05) { g.strokeStyle = css(0xffffff, k * .95 * a); g.lineWidth = .9; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); }
    g.globalCompositeOperation = 'source-over';
  }
  private drawFloat(g: G, x: number, y: number, still: boolean): void {
    const a = still ? 0 : Math.sin(this.ph * 2.2) * .1; g.fillStyle = css(0xd8432e, .22); g.beginPath(); g.ellipse(x, y + 6, 3, 4.5, 0, 0, 7); g.fill();
    g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#e8e2d0'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -12); g.stroke();
    const q = g.createRadialGradient(-1.6, -3.4, .4, 0, -1, 5.4); q.addColorStop(0, '#ffb09a'); q.addColorStop(.4, '#d8432e'); q.addColorStop(1, '#6f1a10'); g.fillStyle = q; g.beginPath(); g.arc(0, -1, 4.6, 0, 7); g.fill(); g.fillStyle = 'rgba(248,244,232,.92)'; g.beginPath(); g.arc(0, -1, 4.6, .25, Math.PI - .25); g.fill(); g.restore();
    if (!still && Math.random() < .02) this.ring(x, .55, false);
  }
  private drawLure(g: G, game: Game, x: number, y: number, k: number): void {
    const tech = game.save.rig.tech, s = k * this.u * ({ small: .85, standard: 1.05, large: 1.3 } as Record<string, number>)[game.save.rig.size]! || k * this.u, wob = game.controls.wind && !this.reduced() ? Math.sin(this.ph * 22) * .16 : 0;
    g.save(); g.translate(x, y); g.scale(s, s); g.rotate(wob);
    const hookAt = (hx: number, hy: number) => { g.strokeStyle = '#d5dadd'; g.lineWidth = .9; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx, hy + 3); g.arc(hx + 1.7, hy + 3, 1.7, Math.PI, .2, true); g.stroke(); };
    const body = (w: number, h: number, a: string, b: string, c: string) => { const q = g.createLinearGradient(0, -h, 0, h); q.addColorStop(0, a); q.addColorStop(.5, b); q.addColorStop(1, c); g.fillStyle = q; g.beginPath(); g.ellipse(w * .9, 0, w, h, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(w * .8, -h * .4, w * .6, h * .18, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(w * .3, -h * .1, 1, 0, 7); g.fill(); g.fillStyle = '#000'; g.beginPath(); g.arc(w * .3, -h * .1, .55, 0, 7); g.fill(); };
    if (tech === 'soft') { hookAt(6, 1); body(6.5, 2.3, '#4c4a2c', '#8d8356', '#d9d0b0'); g.fillStyle = '#8d8356'; g.beginPath(); g.moveTo(11, -1); g.quadraticCurveTo(15, wob * 12, 17, -3 + wob * 14); g.lineTo(17, 3 + wob * 14); g.quadraticCurveTo(14, 1, 11, 1); g.fill(); }
    else if (tech === 'jig' || tech === 'bottom') { hookAt(tech === 'jig' ? 13 : 4, 0); if (tech === 'jig') body(7.5, 1.9, '#3d5f7c', '#c9d3d9', '#8b979e'); else { body(3.6, 2.4, '#c98a6a', '#e8b89a', '#a8644a'); g.fillStyle = '#6d7276'; g.beginPath(); g.arc(-4, 2, 2.6, 0, 7); g.fill(); } }
    else if (tech === 'live' || tech === 'dead') { hookAt(3, 1); body(5, 1.9, '#5f7a84', '#dfe9ec', '#ffffff'); g.fillStyle = '#9fb0b4'; g.beginPath(); g.moveTo(9, 0); g.lineTo(13, -2.4); g.lineTo(12, 0); g.lineTo(13, 2.4); g.fill(); }
    else { hookAt(4, 1.6); hookAt(10, 1.4); const hue = ({ hard: ['#3f5245', '#aab5a8', '#e9e6d6'], surface: ['#5b4a34', '#c9b88e', '#efe6cd'], vib: ['#4a4030', '#a8925a', '#d8c79a'], troll: ['#23405f', '#9db4c4', '#eef1ef'] } as Record<string, [string, string, string]>)[tech]!; body(tech === 'vib' ? 5.4 : 7, tech === 'vib' ? 3 : 2.3, ...hue); if (tech === 'hard' || tech === 'troll') { g.fillStyle = 'rgba(230,240,245,.75)'; g.beginPath(); g.moveTo(0, .6); g.lineTo(-4, 4.4); g.lineTo(1.4, 2.4); g.fill(); } }
    g.restore();
  }

  private drawLeap(g: G, l: Leap, real: number, dt: number): void {
    l.t += real; const q = clamp(l.t / LEAP, 0, 1), e = q < .5 ? .5 - .5 * (1 - 2 * q) ** 1.6 : .5 + .5 * (2 * q - 1) ** 1.6, arc = Math.sin(e * Math.PI), peak = Math.min(this.S - l.len * .5 - 14, this.S * .52 + l.len * .12);
    const x = l.x - (e - .5) * l.len * .5, y = this.S + l.len * .24 - arc * (peak + l.len * .24), rot = .95 - e * 1.75;
    /* below the surface the fish is hidden by the splash, so clip to the air */
    g.save(); g.beginPath(); g.rect(0, 0, this.W, this.S + 3); g.clip(); drawFish(g, fishSprite(l.sp), { x, y, len: l.len, dir: -1, rot, phase: this.ph * 15, wag: 1.5, alpha: 1 }, this.dpr); g.restore();
    const tip = this.rod.tip, mx = x - Math.cos(rot) * l.len * .48, my = Math.min(this.S, y - Math.sin(rot) * l.len * .48); g.strokeStyle = css(0xffffff, .85); g.lineWidth = .95; g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(mx, my); g.stroke();
    l.drip += dt * 95 * arc; while (l.drip > 1) { l.drip--; const o = (Math.random() - .5) * l.len * .85; this.add({ x: x + o * Math.cos(rot), y: y + o * Math.sin(rot) + l.len * .08, vx: (Math.random() - .5) * 46, vy: -18 + Math.random() * 30, r: .7 + Math.random() * 1.2, life: 1.4, mist: false }); }
    if (l.t >= LEAP) { this.splash(l.x - l.len * .25, 1.4); this.leap = null; }
  }

  /* ---------- weather ---------- */
  private stepWeather(dt: number): void { if (this.tone.wet > .05 && Math.random() < dt * 60 * this.tone.wet * .8) this.ring(Math.random() * this.W, .16 + Math.random() * .2, true, this.hy + 4 + Math.random() ** .6 * (this.S - this.hy - 5)); }
  private drawRain(g: G): void {
    const { W, S, tone: t } = this, n = Math.round((36 + 70 * t.wet) * this.quality), slant = 2 + t.wind * .16; g.fillStyle = css(mix(0xaab6be, 0x0a1020, t.night), .13 * t.wet); g.fillRect(0, 0, W, S);
    for (let b = 0; b < 2; b++) { g.strokeStyle = css(0xdfeaf2, (b ? .42 : .22) * (.5 + t.wet * .5)); g.lineWidth = b ? 1 : .6; g.beginPath(); for (let i = b; i < n; i += 2) { const v = 330 + (i % 5) * 46, y = (i * 67.3 + this.ph * v) % (S + 20) - 14, x = (((i * 47.9 - this.ph * v * slant * .06) % (W + 30)) + W + 30) % (W + 30), l = b ? 13 : 8; if (y + l < S) { g.moveTo(x, y); g.lineTo(x - slant * l * .06, y + l); } } g.stroke(); }
  }

  /* ---------- on-scene readouts, unchanged from v2 ---------- */
  private drawHud(g: G, game: Game, real: number): void {
    const { W, H } = this;
    if (game.phase === 'charging') { g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(8, H - 34, 144, 14); g.fillStyle = game.power > .92 ? '#d00' : '#2ecc40'; g.fillRect(10, H - 32, 140 * game.power, 10); }
    if ((this.bannerT -= real) <= 0 || !this.banner) return;
    g.font = 'bold 14px Tahoma, "MS Sans Serif", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines: string[] = []; let cur = ''; for (const w of this.banner.split(' ')) { const n = cur ? cur + ' ' + w : w; if (g.measureText(n).width > W - 46 && cur) { lines.push(cur); cur = w; } else cur = n; } lines.push(cur);
    const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 16, bh = lines.length * 17 + 10, y = H - 12 - bh; g.fillStyle = '#000080'; g.fillRect((W - bw) / 2, y, bw, bh); g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, W / 2, y + 14 + i * 17));
  }
  /** Keeps the catch card moving when another scene is on show. */
  tickCard(dt: number): void { if (this.card) this.drawCard(dt); }
  /** Catch card portrait: the fish, still wet. */
  private drawCard(dt: number): void {
    const k = this.card!; if (!k.c.isConnected && k.t > 0) { this.card = null; return; }
    const g = k.g; k.t += dt || .001; k.wet = Math.max(.12, k.wet - dt * .16);
    backdrop(g, 360, 192, k.t, k.aura); g.imageSmoothingQuality = 'high';
    g.save(); g.translate(180, 96 + Math.sin(k.t * 1.3) * 1.6); g.rotate(Math.sin(k.t * .9) * .012); g.drawImage(k.s, -180, -96, 360, 192); g.restore();
    if (dt && Math.random() < k.wet * .6 && k.drops.length < 30) { const o = (Math.random() - .5) * 190; k.drops.push({ x: 190 + o, y: 126 - Math.abs(o) * .16, vx: 0, vy: 6, r: 1 + Math.random() * 1.2, life: 2, mist: false }); }
    k.drops = this.stepDrops(k.drops, dt, () => 188); g.lineCap = 'round';
    for (const p of k.drops) { g.fillStyle = 'rgba(40,90,110,.55)'; g.beginPath(); g.ellipse(p.x, p.y, p.r, p.r * 1.5, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(p.x - p.r * .3, p.y - p.r * .4, p.r * .4, 0, 7); g.fill(); }
  }
}
