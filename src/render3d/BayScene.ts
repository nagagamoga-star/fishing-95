/** Island Bay in 3D. Reads the Game every frame, never changes it: same contract as the classic scene. */
import type { Game } from '../sim/game';
import { lengthCm, species, type Species } from '../data/fish';
import { RODS, TECH } from '../data/tackle';
import { clamp } from '../core/rng';
import { lerp, smooth } from '../render/paint';
import { BOMMIE, coral, floorAt, ground, place, rnd, SCALE } from './ground';
import { Gear, Spray, type P3 } from './gear';
import { Shoal, type Pose } from './shoal';
import { createWorld, type World } from './world';

interface Seen extends Pose { vx: number; vy: number; vz: number; lat: number; full: number; grow: number; gone: number; sp: Species; id: number; roam: number }
const LEAP = 1.7, EYE = 1.3, BOMMIE_TOP = coral(BOMMIE.x, BOMMIE.z);
const near = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const turnTo = (a: number, b: number) => { let d = (b - a) % 6.28318; if (d > Math.PI) d -= 6.28318; if (d < -Math.PI) d += 6.28318; return d; };
/** Drawn a little larger than life, or a whiting 15 m away would be a speck. */
const drawn = (sp: Species, kg: number) => clamp((lengthCm(sp.name, kg) / 100) * 1.35, .15, 1.7);

export class BayScene {
  under = false; private readonly shoal: Shoal; private readonly gear: Gear; private readonly spray: Spray;
  private readonly seen = new Map<number, Seen>(); private t = 0;
  private rod = { yaw: 0, lift: .56, bend: .04 };
  private hook: P3 = { x: .5, y: 0, z: -3 }; private fish: Pose & { on: boolean } = { on: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, size: .5, phase: 0, amp: 1, turn: 0 };
  private readonly motes: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, size: .2, phase: 0, amp: 1.1, turn: .12 };
  private lat = 0; private from = 30; private jump = 0; private leap: { t: number; sp: Species; size: number; drip: number; out: boolean } | null = null;
  private eye: P3 = { x: 0, y: EYE, z: .35 }; private look: P3 = { x: 0, y: .4, z: -12 }; private fov = 56; private readonly drag = { yaw: 0, pitch: 0, t: 0 };
  private lureYaw = 0; private lureLast: P3 = { x: 0, y: 0, z: 0 }; private slow = 0; private started = 0;

  static async create(host: HTMLElement, game: () => Game, still: () => boolean): Promise<BayScene> {
    const world = await createWorld(host), s = new BayScene(world, host, game, still);
    for (const n of Object.keys(game().loc.fish)) s.shoal.ready(species(n));
    world.setAir(game().env, 1); await world.warm(); return s;
  }
  private constructor(readonly w: World, private readonly host: HTMLElement, private readonly game: () => Game, private readonly still: () => boolean) {
    this.shoal = new Shoal(w, ground); this.gear = new Gear(w); this.spray = new Spray(w); w.renderer.domElement.id = 'scene3d'; w.renderer.domElement.setAttribute('role', 'img'); w.renderer.domElement.setAttribute('aria-label', 'Island Bay in 3D');
    let at: [number, number, number, number] | null = null; const c = w.renderer.domElement;
    c.addEventListener('pointerdown', (e: PointerEvent) => { try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } at = [e.clientX, e.clientY, this.drag.yaw, this.drag.pitch]; });
    c.addEventListener('pointermove', (e: PointerEvent) => { if (!at) return; const k = this.fov / 56 * .0045; this.drag.yaw = clamp(at[2] + (e.clientX - at[0]) * k, -1.3, 1.3); this.drag.pitch = clamp(at[3] + (e.clientY - at[1]) * k, -.55, .6); this.drag.t = 5; });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => (at = null));
  }

  /* ---------- outside events ---------- */
  effect(type: string): void {
    if (this.still()) return; const h = this.hook, top: P3 = { x: h.x, y: 0, z: h.z }, sp = (p: number, at = top) => this.spray.splash(at, p);
    if (type === 'splash') sp(.55); else if (type === 'boof') sp(1.1); else if (type === 'strike') { sp(h.y > -1 ? .4 : .05); this.spray.bubbles(h, 14); } else if (type === 'nibble') this.w.ring(h.x, h.z, .5);
    else if (type === 'boil') { const d = 12 + Math.random() * 34, x = (Math.random() - .5) * d * .5; sp(.35, { x, y: 0, z: -(2.2 + d * SCALE) }); }
    else if (type === 'hooked') { sp(h.y > -1.2 ? .8 : .2); this.spray.bubbles(h, 30, .4); } else if (type === 'fight:jump') { this.jump = 1.15; sp(1.1); } else if (type === 'fight:surge') { this.spray.bubbles(h, 26, .5); sp(h.y > -.9 ? .5 : .1); }
  }
  startLeap(): number {
    const c = this.game().lastCatch; if (!c || this.still()) return 0; const sp = species(c.fish.name);
    this.leap = { t: 0, sp, size: clamp(c.fish.cm / 100 * 1.2, .34, 1.15), drip: 0, out: false }; this.fish.on = false; return LEAP;
  }

  /* ---------- fish going about their business ---------- */
  private swim(game: Game, dt: number): void {
    const L = game.lure, bite = game.bite?.agent, list = [...this.seen.values()], live = new Set<number>(), p: P3 = { x: 0, y: 0, z: 0 };
    for (const a of game.eco.agents) {
      if (!a.alive && a !== bite) continue; live.add(a.id); let s = this.seen.get(a.id); const bait = a.sp.role === 'bait';
      /* the rules only know distance and depth, so each fish keeps its own lane from side to side; schools share one */
      if (!s) { const r = rnd(a.id * 1.37), school = a.sp.school ? rnd(a.sp.name.length * 7.1 + Math.floor(a.home / 18)) : r, lane = (school * 2 - 1) * (3.2 + a.x * SCALE * .3) + (a.sp.school ? (r - .5) * 2.6 : 0); place(a.x, 0, a.d, p); s = { x: lane, y: p.y, z: p.z, yaw: r * 6.28, pitch: 0, roll: 0, size: 0, full: drawn(a.sp, a.kg), phase: r * 40, amp: 1, turn: 0, vx: 0, vy: 0, vz: 0, lat: lane, grow: this.started < 1 ? 1 : 0, gone: 0, sp: a.sp, id: a.id, roam: .05 + r * .06 }; this.seen.set(a.id, s); }
      const w = this.t * s.roam * 6.28, r2 = rnd(a.id * 3.1), keen = L && (a.interest > .25 || a === bite) ? clamp(a.interest * 1.1, .3, 1) : 0, len = s.full;
      place(a.x + Math.cos(w + s.id) * (a.sp.school ? 3 : 5) * (.6 + r2), 0, a.d, p); let tx = s.lat + Math.sin(w * .8 + s.id * 2) * (2 + r2 * 2.4) , ty = p.y + Math.sin(w * 2.3 + s.id) * .16, tz = p.z, quick = a.mind === 'flee' || a.mind === 'hunt';
      if (a === bite && L) { const k = near(9, dt); const ax = this.hook.x - Math.sin(s.yaw) * len * .47, az = this.hook.z + Math.cos(s.yaw) * len * .47; s.x += (ax - s.x) * k; s.y += (this.hook.y - s.y) * k; s.z += (az - s.z) * k; s.phase += dt * 22; s.amp += (1.5 - s.amp) * k; s.grow = Math.min(1, s.grow + dt); s.size = len * s.grow; continue; }
      if (keen) { /* close in behind the lure, nose towards it, then shadow it */ const back = len * .5 + .28 + (1 - keen) * 2.2, side = (r2 - .5) * 2.2 * (1 - keen); tx = lerp(tx, this.hook.x + (this.hook.x - 0) * .02 + side, .35 + keen * .65); tz = lerp(tz, this.hook.z - back, .35 + keen * .65); ty = lerp(ty, this.hook.y - .06, keen); quick = keen > .8; }
      else if (L) { const dx = s.x - this.hook.x, dz = s.z - this.hook.z, g = Math.hypot(dx, s.y - this.hook.y, dz), room = .7 + len; if (g < room) { tx += (dx / (g || 1)) * room * 2; tz += (dz / (g || 1)) * room * 2; } }
      /* keep a body length apart: this is what stops them bunching up */
      let px = 0, py = 0, pz = 0; for (const o of list) { if (o === s || o.gone) continue; const dx = s.x - o.x, dy = (s.y - o.y) * 1.5, dz = s.z - o.z, room = (len + o.full) * (a.sp.school && o.sp === a.sp ? .62 : .95) + .1, g = dx * dx + dy * dy + dz * dz; if (g < room * room) { const d = Math.sqrt(g) || .01, k = (room - d) / d; px += dx * k; py += dy * k * .7; pz += dz * k; } }
      const top = (.35 + len * .75) * (quick ? 2.3 : 1) * (keen ? 1.35 : 1), ex = tx - s.x, ey = ty - s.y, ez = tz - s.z, d = Math.hypot(ex, ey, ez) || 1, v = Math.min(top, d * .75), k = near(quick ? 4 : 1.7, dt);
      s.vx += ((ex / d) * v + px * 1.6 - s.vx) * k; s.vy += ((ey / d) * v * .6 + py - s.vy) * k; s.vz += ((ez / d) * v + pz * 1.6 - s.vz) * k;
      this.drive(s, dt, keen ? Math.atan2(this.hook.x - s.x, -(this.hook.z - s.z)) : null, quick); s.amp += ((bait ? 1.15 : 1) * (quick ? 1.35 : 1) - s.amp) * k;
    }
    for (const s of list) if (!live.has(s.id)) { /* moved on: swim off and out of sight */ if (!s.gone) { s.gone = 3; const a = Math.atan2(s.x || .1, 1); s.vx = Math.sin(a) * 1.6 + Math.sign(s.x || 1); s.vz = -1.2; } s.gone -= dt; this.drive(s, dt, null, true); if (s.gone < 1.2) s.grow = Math.min(s.grow, s.gone / 1.2); s.size = s.full * Math.max(0, s.grow); if (s.gone <= 0) this.seen.delete(s.id); }
  }
  private drive(s: Seen, dt: number, face: number | null, quick: boolean): void {
    const sp = Math.hypot(s.vx, s.vz), want = face ?? (sp > .04 ? Math.atan2(s.vx, -s.vz) : s.yaw), dy = turnTo(s.yaw, want), rate = clamp(dy * 2.6, -2.6, 2.6) * (quick ? 1.8 : 1); s.yaw += rate * dt; s.turn += (clamp(rate * .32, -.55, .55) - s.turn) * near(5, dt);
    s.pitch += (clamp(Math.atan2(s.vy, sp + .25), -.5, .5) - s.pitch) * near(4, dt); s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const floor = floorAt(s.x, s.z) + .1 + s.full * .17; s.y = clamp(s.y, floor, Math.max(floor, -.2 - s.full * .22)); s.z = Math.min(s.z, -1.9);
    s.phase += dt * (3.5 + (sp / (s.full + .25)) * 9) * (s.sp.role === 'bait' ? 1.7 : 1); s.grow = s.gone ? s.grow : Math.min(1, s.grow + dt * .8); s.size = s.full * s.grow;
  }
  private drawFish(): void {
    this.shoal.begin();
    for (const s of this.seen.values()) {
      this.shoal.put(s.sp, s); if (s.sp.role !== 'bait') continue;
      /* each bait fish in the rules stands for a small ball of them */
      for (let i = 1; i < 7; i++) { const a = i * 2.4 + s.id, r = .16 + i * .055, w = this.t * .7 + i * 1.9 + s.id; this.shoal.put(s.sp, { ...s, x: s.x + Math.cos(a) * r + Math.sin(w) * .05, y: Math.min(-.08, s.y + Math.sin(a * 1.7) * r * .55 + Math.cos(w * 1.3) * .03), z: s.z + Math.sin(a) * r + Math.cos(w) * .05, yaw: s.yaw + Math.sin(w) * .22, phase: s.phase + i * 1.7, size: s.size * (.8 + rnd(i + s.id) * .4) }); }
    }
    /* scenery, not catchable: a cloud of bait fish circling the bommie */
    const bait = species('Minnow'), c = this.motes; for (let i = 0; i < 46; i++) { const a = this.t * (.16 + rnd(i) * .07) + i * .137, r = 1.7 + rnd(i + .3) * 1.5, y = BOMMIE_TOP + .15 + rnd(i + .6) * 1.15 + Math.sin(this.t * .5 + i) * .09; Object.assign(c, { x: BOMMIE.x + Math.cos(a) * r, y: Math.min(-.3, y), z: BOMMIE.z + Math.sin(a) * r * .85, yaw: Math.atan2(-Math.sin(a), -Math.cos(a) * .85), pitch: Math.cos(this.t * .5 + i) * .07, phase: this.t * 14 + i, size: .15 + rnd(i + .8) * .09 }); this.shoal.put(bait, c); }
    if (this.fish.on) this.shoal.put(this.game().fight?.base ?? this.leap?.sp ?? species('Minnow'), this.fish); if (this.leap) this.shoal.put(this.leap.sp, this.fish); this.shoal.end();
  }

  /* ---------- lure and hooked fish ---------- */
  private solveHook(game: Game, dt: number): void {
    const h = this.hook, L = game.lure, E = game.landing, f = game.fight, p: P3 = { x: 0, y: 0, z: 0 }; if (E) { this.lat = E.x; this.from = Math.max(4, E.dist); }
    if (game.phase === 'flying' && E) { const q = clamp(game.flight / .8, 0, 1), t = this.gear.tip; place(E.dist, E.x, 0, p); h.x = lerp(t.x, p.x, q); h.z = lerp(t.z, p.z, q); h.y = lerp(t.y, this.w.waveAt(p.x, p.z), q * q) + Math.sin(q * Math.PI) * (1.2 + game.controls.angle * .045); return; }
    if (f) {
      const o = this.fish, len = drawn(f.base, f.fish.kg), way = f.beh === 'run' || f.beh === 'surge' || f.beh === 'structure', depth = f.inSnag || f.beh === 'structure' ? .9 : f.beh === 'jump' ? .02 : f.beh === 'shake' ? .16 : clamp(.12 + .6 * f.base.depth * f.stamina, 0, .92);
      place(f.dist, this.lat * clamp(f.dist / this.from, 0, 1.3), depth, p); p.x += f.side * (way ? 1.7 : .7) * clamp(f.dist / 14, .25, 1.4); p.y = clamp(p.y, floorAt(p.x, p.z) + .15 + len * .15, -.14 - len * .16);
      if (!o.on) { o.on = true; o.size = len; o.x = h.x; o.y = h.y; o.z = h.z; o.yaw = Math.atan2(h.x, -h.z); o.phase = 0; } const k = near(way ? 2.6 : 2, dt), ox = o.x, oy = o.y, oz = o.z;
      o.x += (p.x - o.x) * k; o.z += (p.z - o.z) * k; const wy = this.w.waveAt(o.x, o.z);
      if (this.jump > 0) { this.jump = Math.max(0, this.jump - dt); const q = 1 - this.jump / 1.15; o.y = wy - .2 + Math.sin(q * Math.PI) * (.9 + len * .55); o.pitch = .95 - q * 1.9; o.roll = Math.sin(q * 5) * .7; o.amp = 2; if (Math.random() < .8) this.spray.drip(o); if (this.jump === 0) { this.spray.splash({ x: o.x, y: 0, z: o.z }, 1.3); this.spray.bubbles({ x: o.x, y: -.4, z: o.z }, 24, .5); } }
      else { o.y = Math.min(o.y + (p.y - o.y) * k, wy - .1 - len * .1); o.roll *= 1 - near(4, dt); o.pitch += (clamp(Math.atan2((o.y - oy) / Math.max(dt, .004), 1.2), -.7, .7) - o.pitch) * near(5, dt); o.amp += ((f.beh === 'rest' ? .7 : way ? 1.6 : 1.1) - o.amp) * near(5, dt); }
      const vx = (o.x - ox) / Math.max(dt, .004), vz = (o.z - oz) / Math.max(dt, .004), home = Math.atan2(-o.x, o.z), want = way ? Math.atan2(o.x + vx * .4, -o.z - Math.max(0, vz) * .1) : home + f.side * .45, r = clamp(turnTo(o.yaw, want) * 3.4, -4, 4); o.yaw += r * dt + (f.beh === 'shake' ? Math.sin(this.t * 24) * dt * 7 : 0); o.turn += (clamp(r * .3, -.6, .6) - o.turn) * near(6, dt); o.phase += dt * (f.beh === 'rest' ? 6 : way ? 21 : 13);
      const cp = Math.cos(o.pitch), m = o.size * .49; h.x = o.x + Math.sin(o.yaw) * cp * m; h.y = o.y + Math.sin(o.pitch) * m; h.z = o.z - Math.cos(o.yaw) * cp * m; return;
    }
    if (!this.leap) this.fish.on = false;
    if (L) {
      place(L.dist, this.lat * clamp(L.dist / this.from, 0, 1), L.depth, p); const wy = this.w.waveAt(p.x, p.z); if (game.save.rig.tech === 'surface') p.y = wy + .02; else p.y = Math.min(p.y, wy - .06); const b = game.phase === 'bite', nib = b && game.bite!.t < game.bite!.nib; if (b) { p.y += Math.sin(this.t * 27) * (nib ? .02 : .05) - (nib ? 0 : .12); p.x += Math.sin(this.t * 19) * (nib ? .02 : .08); }
      const kick = L.sinceTwitch < .3 ? Math.sin((L.sinceTwitch / .3) * Math.PI) * .16 : 0, k = near(12, dt); h.x += (p.x + Math.sin(L.sinceTwitch * 9) * kick - h.x) * k; h.y += (p.y + (game.save.rig.tech === 'surface' ? 0 : kick) - h.y) * k; h.z += (p.z - h.z) * k;
    }
  }
  private solveLeap(real: number, dt: number): void {
    const l = this.leap; if (!l) return; l.t += real; const q = clamp(l.t / LEAP, 0, 1), e = q < .5 ? .5 - .5 * (1 - 2 * q) ** 1.5 : .5 + .5 * (2 * q - 1) ** 1.5, o = this.fish, x = .1, z = -3.15; if (!l.out) { l.out = true; this.spray.splash({ x: x + .4, y: 0, z }, 1.5); }
    o.size = l.size; o.x = x + .5 - e * 1.0; o.z = z; o.y = -.45 + Math.sin(e * Math.PI) * (1.35 + l.size * .2); o.yaw = -Math.PI / 2; o.pitch = .85 - e * 1.7; o.roll = Math.sin(e * 3) * .25; o.turn = Math.sin(this.t * 9) * .3; o.amp = 1.5; o.phase += dt * 17; this.hook = { x: o.x - Math.cos(o.pitch) * o.size * .48, y: o.y + Math.sin(o.pitch) * o.size * .48, z: o.z };
    l.drip += dt * 60; while (l.drip > 1) { l.drip--; if (o.y > .1) this.spray.drip({ x: o.x + (Math.random() - .5) * o.size * .8, y: o.y, z: o.z }); } if (l.t >= LEAP) { this.spray.splash({ x: o.x, y: 0, z }, 1.3); this.leap = null; o.on = false; }
  }
  private solveRod(game: Game, dt: number): void {
    const r = this.rod, p = game.phase, f = game.fight, c = game.controls, aim = clamp(Math.atan2(this.hook.x - .24, -this.hook.z), -.6, .6); let lift = .56, bend = .04, yaw = c.aim * .3, k = near(p === 'flying' ? 15 : 7, dt);
    if (p === 'charging') { lift = .56 + game.power * 1.2; bend = -.14 * game.power; } else if (p === 'flying') { lift = game.flight < .2 ? .2 : .42; bend = game.flight < .16 ? .34 : .05; yaw = aim; }
    else if (p === 'present') { const tw = game.lure && game.lure.sinceTwitch < .22; lift = tw ? .6 : .4; bend = .07 + (c.wind ? .06 : 0) + (tw ? .16 : 0); yaw = aim * .7; }
    else if (p === 'bite') { const nib = game.bite && game.bite.t < game.bite.nib; lift = .42; bend = nib ? .1 + .07 * Math.sin(this.t * 26) : .42 + .05 * Math.sin(this.t * 30); yaw = aim * .7; }
    else if (f) { lift = c.rod === 'low' ? .1 : c.rod === 'up' ? .68 : .42; yaw = aim * .5 + (c.rod === 'left' ? -.62 : c.rod === 'right' ? .5 : 0); bend = Math.min(.95, (f.tension / f.limit) * (1.35 - RODS[game.save.rig.rod].flex * .55) + .1) + (f.beh === 'shake' ? Math.sin(this.t * 24) * .05 : 0); }
    else if (this.leap) { lift = .8; bend = .55; yaw = -.1; }
    r.lift += (lift - r.lift) * k; r.bend += (bend - r.bend) * near(9, dt); r.yaw += (yaw - r.yaw) * k;
    const busy = game.lure || f || this.leap || p === 'flying', pull = busy ? this.hook : { x: this.gear.tip.x, y: -5, z: this.gear.tip.z }; this.gear.solveRod(r.yaw, r.lift, r.bend, pull, this.w.waveAt(0, 0) * .5);
  }
  private drawTackle(game: Game, dt: number): void {
    const g = this.gear, h = this.hook, f = game.fight, p = game.phase, t = g.tip, tech = game.save.rig.tech, size = { small: .85, std: 1.1, big: 1.45 }[game.save.rig.size];
    if ((p === 'ready' || p === 'charging' || p === 'landed') && !this.leap) { const s = Math.sin(this.t * 1.8) * .05, at = { x: t.x + s, y: t.y - .42, z: t.z + s * .5 }; g.solveLine(at, null, .9, this.eye); g.lure(tech, at, .6 + s * 3, -1.2, size * .8, s * 4); g.float(null); return; }
    const wy = this.w.waveAt(h.x, h.z), wet = h.y < wy - .05 && p !== 'flying', tight = f ? clamp(f.tension / f.limit, .15, 1) : this.leap ? .8 : p === 'bite' ? .6 : game.controls.wind ? .6 : p === 'flying' ? .4 : .42, d = Math.hypot(t.x - h.x, t.z - h.z) || 1, lead = wet ? Math.min(d * .3, (wy - h.y) * (f || game.controls.wind ? 1.3 : .35)) : 0, entry = { x: h.x + ((t.x - h.x) / d) * lead, y: wet ? this.w.waveAt(h.x, h.z) : h.y, z: h.z + ((t.z - h.z) / d) * lead };
    g.solveLine(entry, wet ? h : null, tight, this.eye); if (wet && Math.random() < dt * (f ? 2.2 : .5)) this.w.ring(entry.x, entry.z, f ? .7 : .3);
    const vx = h.x - this.lureLast.x, vz = h.z - this.lureLast.z, vy = h.y - this.lureLast.y, moving = Math.hypot(vx, vz) > .002; if (moving) this.lureYaw += turnTo(this.lureYaw, Math.atan2(-vx, -vz)) * near(6, dt); this.lureLast = { ...h };
    g.lure(tech, f || this.leap ? null : h, this.lureYaw, clamp(vy * 6, -.7, .7) + (p === 'present' && !game.controls.wind && tech !== 'surface' ? -.3 : 0), size * (p === 'flying' ? 1.6 : this.under ? .85 : 1.25), Math.sin(this.t * (game.controls.wind ? 26 : 8)) * (game.controls.wind ? 1 : .35));
    const floats = !f && (p === 'present' || p === 'bite') && TECH[tech].mode === 'wait' && tech !== 'bottom'; g.float(floats ? { x: entry.x, y: this.w.waveAt(entry.x, entry.z) + (p === 'bite' ? (game.bite && game.bite.t < game.bite.nib ? -.03 + Math.sin(this.t * 26) * .025 : -.2) : 0), z: entry.z } : null, Math.sin(this.t * 2.1) * .16);
  }

  /* ---------- where you look from ---------- */
  private solveEye(game: Game, dt: number): void {
    const p = game.phase, f = game.fight, h = this.hook, out = !!(f || game.lure), dive = this.under && p !== 'charging' && p !== 'flying' && p !== 'landed', D = this.drag, cam = this.w.camera, rock = this.still() ? 0 : this.w.waveAt(0, 0);
    D.t -= dt; if (D.t < 0) { const k = near(1.2, dt); D.yaw -= D.yaw * k; D.pitch -= D.pitch * k; }
    let e: P3, l: P3, fov = 56, rate = 3.2;
    if (dive) {
      const c = out ? h : { x: BOMMIE.x + 1.2, y: -2.7, z: BOMMIE.z + 1 }, back = out ? 2.1 + (f ? this.fish.size * 1.3 : 0) : 5.6, a = Math.atan2(-c.x, -c.z) + Math.PI + .62 + D.yaw * 1.6, y = clamp(c.y + .35 - D.pitch * 2.2, floorAt(c.x, c.z) + .3, -.45);
      e = { x: c.x + Math.sin(a) * -back, y, z: c.z + Math.cos(a) * back }; e.y = clamp(e.y, Math.min(-.5, floorAt(e.x, e.z) + .5), -.4); l = { x: c.x, y: c.y + D.pitch * .8, z: c.z - (out ? .3 : 0) }; fov = 62; rate = 2.6;
    } else {
      e = { x: 0, y: EYE + rock * .6, z: .35 }; const c = out || p === 'flying' ? h : null, far = c ? Math.hypot(c.x, c.z) : 14; let yaw = c ? Math.atan2(c.x, -c.z) * .92 : game.controls.aim * .3, pitch = c ? -Math.atan2(EYE - clamp(c.y * .35, -1, 2), far) + .015 : -.1; fov = c && p !== 'flying' ? clamp((2 * Math.atan(3.7 / far) * 180) / Math.PI, 34, 56) : 56; if (this.leap || p === 'landed') { yaw = 0; pitch = -.17; }
      yaw -= D.yaw; pitch += D.pitch; l = { x: e.x + Math.sin(yaw) * Math.cos(pitch) * 10, y: e.y + Math.sin(pitch) * 10, z: e.z - Math.cos(yaw) * Math.cos(pitch) * 10 };
    }
    const k = this.started < .2 ? 1 : near(rate, dt), kl = this.started < .2 ? 1 : near(rate * 1.25, dt), E = this.eye, K = this.look, was = E.y; E.x += (e.x - E.x) * k; E.y += (e.y - E.y) * k; E.z += (e.z - E.z) * k; K.x += (l.x - K.x) * kl; K.y += (l.y - K.y) * kl; K.z += (l.z - K.z) * kl;
    if (Math.sign(was) !== Math.sign(E.y) && !this.still()) this.spray.bubbles({ x: E.x + (K.x - E.x) * .08, y: -.35, z: E.z + (K.z - E.z) * .08 }, 40, .9); const y = Math.abs(E.y) < .1 ? Math.sign(E.y || 1) * .1 : E.y; this.fov += (fov - this.fov) * near(2.4, dt);
    cam.position.set(E.x, y, E.z); cam.lookAt(K.x, K.y, K.z); if (!this.still() && !dive) cam.rotateZ((this.w.waveAt(-.8, 0) - this.w.waveAt(.8, 0)) * .09); if (Math.abs(cam.fov - this.fov) > .01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  /* ---------- frame ---------- */
  frame(real: number): void {
    if (document.hidden || !this.host.clientWidth) return; const game = this.game(), l = this.leap, q = l ? l.t / LEAP : 0, rate = l ? lerp(1, .4, smooth(.12, .3, q) * (1 - smooth(.72, .95, q))) : 1, dt = Math.min(.05, real) * rate; this.t += dt; this.started += Math.min(.05, real); this.tune(real);
    this.w.setAir(game.env, real); this.solveHook(game, dt); this.solveLeap(Math.min(.05, real), dt); this.swim(game, dt); this.solveRod(game, dt); this.solveEye(game, Math.min(.05, real));
    const b = this.gear.boat, a = this.w.waveAt(0, -1.6), c = this.w.waveAt(0, 1), s = this.still() ? 0 : 1; b.position.y = this.w.waveAt(0, 0) * .5 * s; b.rotation.set((a - c) * .12 * s, 0, (this.w.waveAt(-.8, 0) - this.w.waveAt(.8, 0)) * -.2 * s);
    this.drawTackle(game, dt); this.drawFish(); this.spray.frame(dt); this.w.render(this.still() ? 0 : dt);
  }
  /** Give up sharpness before smoothness if a phone cannot keep up. */
  private tune(real: number): void { if (real <= 0 || real > .2 || this.started < 4) return; this.slow = this.slow * .97 + real * .03; if (this.slow > .0215 && this.w.scale > .62) { this.w.setScale(this.w.scale - .13); this.slow = .012; this.started = 1; } }
}
