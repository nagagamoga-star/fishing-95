/** Draws the world. Reads the Game, never changes it. */
import Phaser from 'phaser';
import type { Game } from '../sim/game';
import type { Agent } from '../sim/ecosystem';
import { RODS } from '../data/tackle';
import { clamp } from '../core/rng';

const mix = (a: number, b: number, t: number): number => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};
export class WaterScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private ph = 0; private jump = 0; private fishY = 0;
  private rings: { x: number; y: number; t: number }[] = [];
  private banner!: Phaser.GameObjects.Text; private bannerT = 0;
  constructor(private readonly game_: () => Game, private readonly reduced: () => boolean) { super('water'); }

  create(): void {
    this.g = this.add.graphics();
    this.banner = this.add.text(0, 0, '', { fontFamily: 'Tahoma, sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#000080', padding: { x: 8, y: 5 }, align: 'center' }).setOrigin(.5);
  }
  say(text: string, secs = 1.8): void { if (this.banner) { this.banner.setText(text); this.bannerT = secs; } }
  effect(type: string): void {
    if (type === 'fight:jump') this.jump = 1.1;
    if (['splash', 'boof', 'boil', 'fight:jump', 'fight:surge', 'hooked'].includes(type)) this.rings.push({ x: -1, y: 0, t: 0 });
  }

  private fish(x: number, y: number, len: number, a: Pick<Agent['sp'], 'colour' | 'mark' | 'body'>, dir: number, rot: number, alpha: number, wag: number): void {
    const g = this.g, c = Math.cos(rot), s = Math.sin(rot), h = len * a.body;
    const P = (px: number, py: number) => new Phaser.Math.Vector2(x + px * dir * c - py * s, y + px * dir * s + py * c);
    const tail = Math.sin(this.ph * wag + x * .1) * h * .35;
    g.fillStyle(a.colour, alpha);
    const body = [0, .1, .25, .4, .55, .7, .85, 1].map((t) => [len * (.5 - t), -(Math.sin(t * Math.PI) ** .7) * h * .5 * (1 - t * .35)] as const);
    g.fillPoints([...body.map(([px, py]) => P(px, py + tail * Math.max(0, .5 - px / len) * .3)), ...body.slice().reverse().map(([px, py]) => P(px, -py + tail * Math.max(0, .5 - px / len) * .3))], true);
    g.fillPoints([P(-len * .42, tail * .3), P(-len * .66, -h * .42 + tail), P(-len * .58, tail), P(-len * .66, h * .42 + tail)], true);
    if (a.mark === 'bill') g.fillPoints([P(len * .45, -h * .08), P(len * .8, 0), P(len * .45, h * .02)], true);
    g.fillPoints([P(len * .08, -h * .42), P(-len * .14, -h * .75), P(-len * .2, -h * .34)], true);
    if (len > 14) {
      g.fillStyle(0x001020, alpha * .45);
      if (a.mark === 'bars' || a.mark === 'stripes') for (let i = -1; i <= 1; i++) g.fillPoints([P(i * len * .16, -h * .38), P(i * len * .16 + len * .05, -h * .36), P(i * len * .16, h * .22)], true);
      if (a.mark === 'spots') for (let i = 0; i < 7; i++) { const p = P(len * (.22 - i * .09), h * ((i % 3) - 1) * .2); g.fillCircle(p.x, p.y, Math.max(1, len / 45)); }
      const eye = P(len * .34, -h * .1); g.fillStyle(0xffffff, alpha); g.fillCircle(eye.x, eye.y, Math.max(1.5, len / 28)); g.fillStyle(0, alpha); g.fillCircle(eye.x, eye.y, Math.max(.7, len / 55));
    }
  }

  override update(_t: number, ms: number): void {
    const game = this.game_(), dt = Math.min(.05, ms / 1000), still = this.reduced();
    if (!still) this.ph += dt;
    const g = this.g, W = this.scale.width, H = this.scale.height, S = Math.round(H * .34), e = game.env, loc = game.loc, f = game.fight;
    g.clear();
    const far = Math.max(62, f ? f.dist * 1.15 : 0);
    const X = (d: number) => 52 + (d / far) * (W - 66), Y = (d: number) => S + 8 + d * (H - S - 30);

    /* sky: time of day, cloud, sun or moon */
    const night = 1 - e.light, dusk = clamp(1 - Math.min(Math.abs(e.hour - 6), Math.abs(e.hour - 18.3)) / 1.3, 0, 1);
    const grey = e.weather === 'storm' ? .75 : e.weather === 'rain' ? .55 : e.weather === 'overcast' ? .4 : 0;
    const top = mix(mix(loc.sky, 0x5b6670, grey), 0x07102a, night), low = mix(mix(mix(0xe8f7ff, 0x9aa4aa, grey), 0x17264a, night), 0xff9a52, dusk * (1 - grey));
    g.fillGradientStyle(top, top, low, low, 1); g.fillRect(0, 0, W, S);
    const day = e.hour >= 6 && e.hour < 18.5, k = day ? (e.hour - 6) / 12.5 : ((e.hour + 5.5) % 24) / 11.5;
    const ox = 20 + k * (W - 40), oy = S - 12 - Math.sin(k * Math.PI) * (S - 30);
    g.fillStyle(day ? 0xffdd55 : 0xf2f0dc, 1 - grey); g.fillCircle(ox, oy, day ? 13 : 9);
    if (!day) { const off = Math.sin(e.moon * Math.PI * 2) * 7; g.fillStyle(top, (1 - grey)); if (Math.abs(e.moon - .5) > .08) g.fillCircle(ox + (e.moon < .5 ? -1 : 1) * (9 - Math.abs(off)) - (e.moon < .5 ? 2 : -2), oy, 9); }
    if (night > .7 && !grey) { g.fillStyle(0xffffff, .8); for (let i = 0; i < 24; i++) g.fillRect((i * 97) % W, (i * 53) % (S - 20), 1.5, 1.5); }
    const clouds = e.weather === 'clear' ? 2 : e.weather === 'cloudy' ? 5 : 9;
    for (let i = 0; i < clouds; i++) {
      const cx = ((i * 131 + this.ph * (3 + e.wind.speed * .3)) % (W + 120)) - 60, cy = 12 + (i * 29) % (S * .5);
      g.fillStyle(mix(mix(0xffffff, 0x6d7781, grey), 0x1c2740, night), .8);
      g.fillEllipse(cx, cy, 56, 15); g.fillEllipse(cx + 16, cy - 6, 34, 16); g.fillEllipse(cx - 18, cy + 2, 30, 12);
    }

    /* parallax land */
    const shade = (c: number) => mix(c, 0x081426, night * .75);
    const ridge = (amp: number, base: number, col: number, freq: number, off: number) => {
      const pts = [new Phaser.Math.Vector2(0, S)];
      for (let x = 0; x <= W + 12; x += 12) pts.push(new Phaser.Math.Vector2(x, S - base - Math.abs(Math.sin(x * freq + off)) * amp));
      pts.push(new Phaser.Math.Vector2(W, S)); g.fillStyle(shade(col), 1); g.fillPoints(pts, true);
    };
    if (loc.scenery !== 'ocean') {
      ridge(loc.scenery === 'island' ? 46 : loc.scenery === 'cliffs' ? 34 : 24, 8, mix(loc.land, 0xbfd8e8, .45), .011, 1.3);
      ridge(14, 2, loc.land, .027, 4);
      for (let i = 0; i < 6; i++) {
        const x = W * .42 + i * (W * .11), sway = Math.sin(this.ph * 1.4 + i) * (1 + e.wind.speed * .12);
        if (loc.scenery === 'palms' || loc.scenery === 'island') { g.lineStyle(3, shade(0x6b4a2a), 1); g.lineBetween(x, S, x + sway, S - 26 - (i % 3) * 6); g.fillStyle(shade(0x2f7d34), 1); for (let a = 0; a < 5; a++) g.fillTriangle(x + sway, S - 26 - (i % 3) * 6, x + sway + Math.cos(a * 1.4 - 2.8) * 16, S - 24 - (i % 3) * 6 + Math.sin(a * 1.4 - 2.8) * 9, x + sway + 3, S - 22 - (i % 3) * 6); }
        else if (loc.scenery === 'trees' || loc.scenery === 'mangroves') { g.fillStyle(shade(mix(loc.land, 0x0b2b12, .3)), 1); g.fillEllipse(x + sway * .4, S - 16 - (i % 2) * 6, 34, 24); if (loc.scenery === 'mangroves') { g.lineStyle(2, shade(0x4a3420), 1); for (let r = -2; r <= 2; r++) g.lineBetween(x, S - 9, x + r * 7, S + 3); } }
        else if (loc.scenery === 'cliffs') { g.fillStyle(shade(0x8a7a66), 1); g.fillTriangle(x - 18, S + 2, x, S - 20 - (i % 3) * 8, x + 20, S + 2); }
      }
    }

    /* water, light rays, particles */
    const murk = e.turbidity;
    const wtop = mix(mix(loc.sea[0], 0x6f6a45, murk * .5), 0x041022, night * .7), wbot = mix(mix(loc.sea[1], 0x3a3a22, murk * .5), 0x01060f, night * .7);
    g.fillGradientStyle(wtop, wtop, wbot, wbot, 1); g.fillRect(0, S, W, H - S);
    if (e.light > .4 && !still) for (let i = 0; i < 5; i++) {
      const x = ((i * 173 + this.ph * 6) % (W + 60)) - 30;
      g.fillStyle(0xffffff, .06 * e.light * (1 - murk)); g.fillTriangle(x, S, x + 16, S, x - 24 + Math.sin(this.ph + i) * 12, H - 14);
    }
    g.fillStyle(0xffffff, .12 + murk * .15);
    for (let i = 0; i < 40; i++) g.fillRect((i * 89 + this.ph * e.flow * 30 + W * 4) % W, S + 8 + ((i * 47 + Math.sin(this.ph + i) * 4) % (H - S - 22)), 1.5, 1.5);
    g.fillStyle(shade(loc.water === 'fresh' ? 0x8a7450 : 0xc2a878), 1); g.fillRect(0, H - 14, W, 14);

    /* structure */
    for (const s of loc.structures) {
      if (s.hidden && !game.save.secrets.includes(loc.id + ':' + s.id)) continue;
      const x = X(s.dist), b = H - 12;
      if (s.kind === 'log') { g.lineStyle(9, shade(0x4a3420), 1); g.lineBetween(x - 26, b - 4, x + 24, b - 18); g.lineStyle(4, shade(0x4a3420), 1); g.lineBetween(x, b - 11, x + 12, b - 40); }
      else if (s.kind === 'mangrove') { g.lineStyle(3, shade(0x3d2a14), 1); for (let r = -3; r <= 3; r++) g.lineBetween(x + r * 3, S - 4, x + r * 11, b); }
      else if (s.kind === 'pylon') { g.fillStyle(shade(0x5a3d22), 1); for (let r = -1; r <= 1; r++) g.fillRect(x + r * 14 - 3, S - 12, 6, b - S + 12); g.fillRect(x - 24, S - 14, 48, 5); }
      else if (s.kind === 'rock') { g.fillStyle(shade(0x55606a), 1); g.fillEllipse(x, b, 56, 34); g.fillEllipse(x + 26, b + 3, 34, 24); }
      else if (s.kind === 'coral') { for (let i = -3; i <= 3; i++) { g.fillStyle(shade([0xd9667a, 0xe0a050, 0x8a6ac0][(i + 3) % 3]!), 1); g.fillEllipse(x + i * 8, b - 6 - (3 - Math.abs(i)) * 5, 11, 16 + (3 - Math.abs(i)) * 7); } }
      else if (s.kind === 'weed') { g.lineStyle(2.5, shade(0x2f7d4a), 1); for (let i = -5; i <= 5; i++) g.lineBetween(x + i * 6, b, x + i * 6 + Math.sin(this.ph * 2 + i) * 6 + e.flow * 8, b - 22 - (i & 1) * 10); }
      else { for (let i = 0; i < 16; i++) this.fish(x + Math.sin(this.ph + i) * 18, Y(.35) + Math.cos(this.ph * 1.3 + i * 2) * 14, 7, { colour: 0xcfe8ff, mark: 'none', body: .25 }, 1, 0, .7, 14); }
    }

    /* the living fish: visibility falls with murk, darkness and depth */
    for (const a of game.eco.agents) {
      if (!a.alive) continue;
      const alpha = clamp((.92 - a.d * .25 - murk * .65) * (.45 + e.light * .55), .12, .85);
      const len = clamp(Math.cbrt(a.kg) * 17, 6, 72);
      this.fish(X(a.x), Y(a.d), len, a.sp, a.vx >= 0 ? 1 : -1, 0, alpha, a.mind === 'flee' || a.mind === 'hunt' ? 18 : a.mind === 'rest' ? 2 : 7);
    }

    /* surface */
    const amp = still ? 0 : 1 + e.wind.speed / 12;
    g.lineStyle(1.5, 0xffffff, .5); g.beginPath();
    for (let x = 0; x <= W; x += 6) { const y = S + Math.sin(x / 15 + this.ph * 3) * amp; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokePath();

    /* angler, or the boat they are in */
    const boat = game.loc.vessel !== 'shore';
    if (boat) { g.fillStyle(shade(game.loc.vessel === 'kayak' ? 0xe8a020 : 0xd8dde2), 1); g.fillPoints([[2, S - 6], [54, S - 6], [44, S + 8], [8, S + 8]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true); }
    else { g.fillStyle(shade(0x8a5a2b), 1); g.fillRect(0, S - 6, 44, 8); g.fillRect(10, S, 6, 28); g.fillRect(32, S, 6, 28); }
    g.fillStyle(shade(0x0057c8), 1); g.fillRect(16, S - 32, 13, 22); g.fillStyle(shade(0xf2c188), 1); g.fillCircle(22, S - 39, 7); g.fillStyle(shade(0xc8005a), 1); g.fillRect(14, S - 48, 18, 5);

    let lx = X(0), ly = S;
    const L = game.lure, land = game.landing;
    if (game.phase === 'flying' && land) { const q = game.flight / .8; lx = X(land.dist * q); ly = S - 26 - Math.sin(q * Math.PI) * (20 + game.controls.angle) + 26 * q; }
    else if (f) {
      const depth = f.inSnag || f.beh === 'structure' ? .9 : f.beh === 'jump' || f.beh === 'shake' ? .1 : .25 + .5 * f.base.depth * f.stamina;
      this.fishY = this.fishY ? this.fishY + (Y(depth) - this.fishY) * .08 : Y(depth);
      lx = X(f.dist) + Math.sin(this.ph * 2.3) * 4; ly = this.fishY;
      if (this.jump > 0) { this.jump -= dt; ly = S - Math.sin((1 - this.jump / 1.1) * Math.PI) * (S * .7); }
    } else if (L) { lx = X(L.dist); ly = Y(L.depth); if (game.phase === 'bite') ly += Math.sin(this.ph * 30) * (game.bite && game.bite.t < game.bite.nib ? 2 : 7); }
    if (!f) this.fishY = 0;

    const bend = f ? Math.min(1.2, f.tension / f.limit) * (1.3 - RODS[game.save.rig.rod].flex * .5) : game.phase === 'bite' ? .35 : 0;
    const lowRod = !!f && game.controls.rod === 'low', lift = game.phase === 'charging' ? game.power : 0;
    const tip = { x: 70 - lift * 76 - bend * 6, y: (lowRod ? S - 30 : S - 66) + bend * 30 };
    g.lineStyle(2.5, shade(0x2b1a08), 1); g.beginPath(); g.moveTo(27, S - 24);
    for (let i = 1; i <= 8; i++) { const t = i / 8, mx = 52, my = tip.y - 4 - bend * 10; g.lineTo((1 - t) ** 2 * 27 + 2 * (1 - t) * t * mx + t * t * tip.x, (1 - t) ** 2 * (S - 24) + 2 * (1 - t) * t * my + t * t * tip.y); }
    g.strokePath();
    if (game.phase !== 'ready' && game.phase !== 'charging' && game.phase !== 'landed') {
      const tn = f ? f.tension / f.limit : .15;
      g.lineStyle(1.2, tn > .85 ? 0xff3020 : tn > .6 ? 0xffb000 : 0xffffff, .95); g.beginPath(); g.moveTo(tip.x, tip.y);
      for (let i = 1; i <= 10; i++) { const t = i / 10; g.lineTo(tip.x + (lx - tip.x) * t, tip.y + (ly - tip.y) * t + Math.sin(t * Math.PI) * (tn < .2 ? 22 : 0) + (tn > .8 && !still ? Math.sin(this.ph * 60 + i) : 0)); }
      g.strokePath();
      if (f) this.fish(lx + (this.jump > 0 ? 0 : 14), ly, clamp(f.fish.cm * .6, 16, 100), f.base, f.beh === 'charge' ? -1 : 1, this.jump > 0 ? -1.1 + 2.2 * (1 - this.jump / 1.1) : Math.sin(this.ph * (f.beh === 'shake' ? 22 : 4)) * (f.beh === 'shake' ? .35 : .07), 1, 14);
      else { g.fillStyle(0xff3b30, 1); g.fillCircle(lx, ly, 3.5); g.lineStyle(1, 0xffffff, .8); g.strokeCircle(lx, ly, 6); }
    }
    for (const r of this.rings) { if (r.x < 0) { r.x = lx; r.y = S + 2; } r.t += dt; g.lineStyle(1.5, 0xffffff, Math.max(0, 1 - r.t)); if (!still) g.strokeEllipse(r.x, r.y, 10 + r.t * 80, 4 + r.t * 16); }
    this.rings = this.rings.filter((r) => r.t < 1);

    /* weather in front of everything */
    if ((e.weather === 'rain' || e.weather === 'storm') && !still) { g.lineStyle(1, 0xcfe4ff, .45); for (let i = 0; i < (e.weather === 'storm' ? 110 : 60); i++) { const x = (i * 61 + this.ph * 90) % W, y = (i * 37 + this.ph * 420) % S; g.lineBetween(x, y, x - 3, y + 9); } }
    if (game.phase === 'charging') { g.fillStyle(0x000000, .8); g.fillRect(8, H - 34, 144, 14); g.fillStyle(game.power > .92 ? 0xdd0000 : 0x2ecc40, 1); g.fillRect(10, H - 32, 140 * game.power, 10); }
    this.bannerT -= dt;
    this.banner.setVisible(this.bannerT > 0).setPosition(W / 2, H - 34).setWordWrapWidth(W - 30);
  }
}
