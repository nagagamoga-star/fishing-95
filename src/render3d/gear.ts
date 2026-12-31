/** What the player holds and sits on: kayak, rod, line, lure, float, and the spray they kick up. */
import type { Technique } from '../data/fish';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, exp, float, length, mix, normalWorld, positionLocal, positionWorld, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4, type N } from './tsl';
import type { World } from './world';

export interface P3 { x: number; y: number; z: number }
const sub = (a: P3, b: P3): P3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), unit = (a: P3): P3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; }, crossv = (a: P3, b: P3): P3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** A strip through moving points that always turns its face to the eye. */
class Strip {
  readonly mesh: N; private readonly pos: N;
  constructor(w: World, private readonly n: number, material: N, order = 6) { const { THREE } = w, g = new THREE.BufferGeometry(), idx: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.pos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(idx); this.mesh = w.still(new THREE.Mesh(g, material), order); }
  set(pts: P3[], eye: P3, width: (i: number, far: number) => number): void { for (let i = 0; i < this.n; i++) { const p = pts[Math.min(i, pts.length - 1)]!, a = pts[Math.max(0, Math.min(i, pts.length - 1) - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, v = sub(eye, p), s = unit(crossv(sub(b, a), v)), k = width(i, Math.hypot(v.x, v.y, v.z)); this.pos.setXYZ(i * 2, p.x + s.x * k, p.y + s.y * k, p.z + s.z * k); this.pos.setXYZ(i * 2 + 1, p.x - s.x * k, p.y - s.y * k, p.z - s.z * k); } this.pos.needsUpdate = true; }
}
/** The rod: a round, tapered tube re-bent every frame. */
class Tube {
  private readonly pos: N; private readonly nor: N;
  constructor(w: World, private readonly n: number, private readonly k: number, material: N) { const { THREE } = w, g = new THREE.BufferGeometry(), idx: number[] = [], al: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(n * k * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(n * k * 3), 3); g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { al.push(i / (n - 1)); if (i < n - 1) { const a = i * k + j, b = i * k + (j + 1) % k; idx.push(a, b, a + k, a + k, b, b + k); } } g.setAttribute('along', new THREE.Float32BufferAttribute(al, 1)); g.setIndex(idx); w.still(new THREE.Mesh(g, material)); }
  set(pts: P3[], r: (t: number) => number): void { for (let i = 0; i < this.n; i++) { const t = unit(sub(pts[Math.min(this.n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)), a = unit(crossv(t, { x: 1, y: 0, z: .01 })), b = crossv(t, a), R = r(i / (this.n - 1)), p = pts[i]!; for (let j = 0; j < this.k; j++) { const q = (j / this.k) * 6.2832, c = Math.cos(q), s = Math.sin(q), nx = a.x * c + b.x * s, ny = a.y * c + b.y * s, nz = a.z * c + b.z * s, m = i * this.k + j; this.pos.setXYZ(m, p.x + nx * R, p.y + ny * R, p.z + nz * R); this.nor.setXYZ(m, nx, ny, nz); } } this.pos.needsUpdate = this.nor.needsUpdate = true; }
}
const N_ROD = 22, N_LINE = 34;

export class Gear {
  readonly boat: N; private readonly rod: Tube; private readonly guides: N[] = []; private readonly air: Strip; private readonly deep: Strip; private readonly lures = new Map<string, N>(); private readonly bobber: N;
  private readonly strain = uniform(0);
  tip: P3 = { x: .3, y: 2, z: -2 };

  constructor(private readonly w: World) {
    const { THREE, mat, still, scene } = w, y = positionLocal.y;
    this.boat = new THREE.Group(); scene.add(this.boat);
    /* hull: ring sections swept from stern to bow */
    const S = 40, R = 22, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= S; i++) { const s = i / S, z = 1.1 - s * 4.35, open = Math.max(.012, (1 - Math.abs(s * 2 - 1) ** 2.7)) ** .78, hw = .39 * open, rise = Math.max(0, s - .55) ** 2 * .62, top = .2 + rise, low = -.15 + Math.max(0, s - .8) ** 1.6 * 3.4; for (let j = 0; j < R; j++) { const a = (j / R) * 6.2832, c = Math.cos(a), n = Math.sin(a), px = Math.sign(c) * Math.abs(c) ** .72 * hw; pos.push(px, n > 0 ? .06 + rise * .7 + (top - .06 - rise * .7) * n ** .6 : .06 + rise * .7 + (low - .06 - rise * .7) * -Math.sign(n) * Math.abs(n) ** .8, z); if (i < S) { const p = i * R + j, q = i * R + (j + 1) % R; idx.push(p, q, p + R, p + R, q, q + R); } } }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setIndex(idx); hg.computeVertexNormals();
    const stripe = smoothstep(.075, .085, y.sub(positionLocal.z.negate().sub(1.3).max(0).pow(2).mul(.03))).mul(smoothstep(.115, .105, y.sub(positionLocal.z.negate().sub(1.3).max(0).pow(2).mul(.03)))), hull = mix(vec3(.7, .15, .012), vec3(.86, .84, .78), stripe), add = (g: N, m: N, x = 0, yy = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, yy, z); this.boat.add(o); return o; };
    add(hg, mat(hull, normalWorld, THREE.DoubleSide, .55)); const black = mat(vec3(.035, .037, .04), normalWorld, THREE.FrontSide, .25), cord = mat(vec3(.06, .065, .07)), alloy = mat(vec3(.55, .57, .58), normalWorld, THREE.FrontSide, .9);
    const hatch = add(new THREE.CylinderGeometry(.17, .18, .035, 28), black, 0, .272, -1.92); hatch.rotation.x = .13; const lid = add(new THREE.TorusGeometry(.125, .012, 8, 28), cord, 0, .293, -1.92); lid.rotation.x = Math.PI / 2 + .13;
    const deck = (z: number) => .2 + Math.max(0, (1.1 - z) / 4.35 - .55) ** 2 * .62, rope = (a: [number, number], b: [number, number]) => { const c = new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map((t) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return new THREE.Vector3(x, deck(z) - Math.abs(x) ** 2 * .42 + .008, z); })); add(new THREE.TubeGeometry(c, 14, .0065, 6), cord); };
    rope([-.25, -1.28], [.25, -1.62]); rope([.25, -1.28], [-.25, -1.62]); for (const z of [-1.28, -1.62]) rope([-.25, z], [.25, z]);
    const grab = add(new THREE.TorusGeometry(.055, .012, 8, 18, Math.PI), black, 0, .318, -2.8); grab.rotation.y = 0;
    /* rod: cork grip, dark blank, bright wraps */
    const al = attribute('along', 'float'), wraps = [0.36, .52, .66, .78, .88, .95].reduce((s: N, t) => s.add(step(al.sub(t).abs(), .006)), float(0)), cork = step(al, .24), blank = mix(vec3(.028, .03, .036), vec3(.7, .12, .04), wraps.min(1)); this.rod = new Tube(w, N_ROD, 9, mat(mix(blank, vec3(.62, .43, .25), cork), normalWorld, THREE.FrontSide, .8));
    for (let i = 0; i < 6; i++) { const g = new THREE.Mesh(new THREE.TorusGeometry(.021 - i * .0026, .0026, 6, 16), alloy); still(g); this.guides.push(g); }
    /* line: pale in the air, warmer as it strains, fading with depth */
    const colour = mix(vec3(.92, .96, 1), vec3(1, .24, .1), smoothstep(.55, .95, this.strain)), lineMat = (a: N) => { const m: N = w.premul(new THREE.NodeMaterial(), THREE.OneMinusSrcAlphaFactor); m.fragmentNode = vec4(colour.mul(w.gleam.min(1).mul(.8).add(.2)).mul(a), a); m.side = THREE.DoubleSide; return m; };
    this.air = new Strip(w, N_LINE, lineMat(float(.8)), 7); this.deep = new Strip(w, 8, lineMat(exp(positionWorld.y.mul(.16)).mul(.6)), 4);
    const b = new THREE.Group(), ball = new THREE.SphereGeometry(.075, 22, 16); b.add(new THREE.Mesh(ball, mat(mix(vec3(.93, .92, .86), vec3(.88, .09, .05), step(0, positionLocal.y)), normalWorld, THREE.FrontSide, .9))); const stem = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .16, 8), mat(vec3(.95, .93, .2))); stem.position.y = .12; b.add(stem); scene.add(b); this.bobber = b; b.visible = false;
  }

  /** Bent rod from the grip; the tip follows the pull. */
  solveRod(yaw: number, lift: number, bend: number, pull: P3, sway: number): void {
    const L = 2.5, base = { x: .27, y: .67 + sway, z: -.12 }, d = { x: Math.sin(yaw) * Math.cos(lift), y: Math.sin(lift), z: -Math.cos(yaw) * Math.cos(lift) }, end = { x: base.x + d.x * L, y: base.y + d.y * L, z: base.z + d.z * L }, to = unit(sub(pull, end)), pts: P3[] = [];
    for (let i = 0; i < N_ROD; i++) { const t = i / (N_ROD - 1), c = bend * L * .6 * t ** 2.4, k = L * t * (1 - Math.abs(bend) * .15 * t); pts.push({ x: base.x + d.x * k + to.x * c, y: base.y + d.y * k + to.y * c, z: base.z + d.z * k + to.z * c }); }
    this.tip = pts[N_ROD - 1]!; this.rod.set(pts, (t) => (t < .24 ? .0165 : .0105 * (1 - t) + .0021));
    [.36, .52, .66, .78, .88, .985].forEach((t, i) => { const f = t * (N_ROD - 1), a = pts[Math.floor(f)]!, q = pts[Math.min(N_ROD - 1, Math.floor(f) + 1)]!, u = f - Math.floor(f), g = this.guides[i]!, r = .021 - i * .0026; g.position.set(a.x + (q.x - a.x) * u, a.y + (q.y - a.y) * u - r - .004, a.z + (q.z - a.z) * u); g.lookAt(g.position.x + q.x - a.x, g.position.y + q.y - a.y, g.position.z + q.z - a.z); });
  }
  /** Line from the rod tip to where it meets the water, then down to the lure or the fish's mouth. */
  solveLine(entry: P3, end: P3 | null, tight: number, eye: P3): void {
    this.strain.value = tight; const t = this.tip, far = Math.hypot(entry.x - t.x, entry.z - t.z), sag = (1 - tight) ** 2 * Math.min(1.1, far * .05), pts: P3[] = [];
    for (let i = 0; i < N_LINE; i++) { const q = i / (N_LINE - 1); const x = t.x + (entry.x - t.x) * q, z = t.z + (entry.z - t.z) * q; pts.push({ x, y: Math.max(end ? this.w.waveAt(x, z) + .012 : -99, t.y + (entry.y - t.y) * q - sag * 4 * q * (1 - q)), z }); }
    const wide = (_: number, d: number) => .0009 + d * .00065; this.air.set(pts, eye, wide); this.air.mesh.visible = true; this.deep.mesh.visible = !!end;
    if (end) this.deep.set(Array.from({ length: 8 }, (_, i) => ({ x: entry.x + (end.x - entry.x) * (i / 7), y: entry.y + (end.y - entry.y) * (i / 7), z: entry.z + (end.z - entry.z) * (i / 7) })), eye, wide);
  }

  private model(tech: Technique): N {
    const hit = this.lures.get(tech); if (hit) return hit;
    const { THREE, mat, scene } = this.w, g = new THREE.Group(), steel = mat(vec3(.6, .62, .64), normalWorld, THREE.FrontSide, 1.4), put = (geo: N, m: N, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    const paint: Record<Technique, [number, number, number][]> = { soft: [[.22, .19, .09], [.86, .78, .5]], hard: [[.1, .24, .34], [.92, .86, .72]], surface: [[.75, .12, .05], [.95, .92, .84]], vib: [[.62, .4, .06], [.95, .8, .35]], jig: [[.12, .3, .5], [.9, .94, .96]], troll: [[.06, .2, .42], [.9, .92, .9]], live: [[.24, .34, .36], [.95, .97, .97]], dead: [[.3, .34, .36], [.85, .86, .84]], bottom: [[.6, .3, .2], [.86, .62, .5]] }, c = paint[tech];
    const eye = smoothstep(.13, .1, length(vec2(positionLocal.z.add(.62), positionLocal.y.sub(.18)))), body = mix(mix(vec3(...c[1]!), vec3(...c[0]!), smoothstep(-.1, .35, positionLocal.y)), vec3(.01), eye), slim = { soft: .17, hard: .2, surface: .26, vib: .36, jig: .15, troll: .2, live: .24, dead: .24, bottom: .2 }[tech];
    const b = put(new THREE.SphereGeometry(1, 22, 16), mat(body, normalWorld, THREE.FrontSide, 1.3), 0, 0, 0); b.scale.set(.1 * slim * 1.5, .1 * slim * 1.9, .1); const tail = put(new THREE.SphereGeometry(1, 12, 8), mat(vec3(...c[1]!), normalWorld, THREE.DoubleSide, .4), 0, 0, .115); tail.scale.set(.004, .024, .03); tail.name = 'tail';
    if (tech === 'hard' || tech === 'troll') { const bib = put(new THREE.CircleGeometry(.028, 16), mat(vec3(.7, .85, .9), normalWorld, THREE.DoubleSide, 2), 0, -.02, -.1); bib.rotation.x = 1.0; }
    for (const z of tech === 'soft' || tech === 'live' || tech === 'dead' || tech === 'bottom' ? [.02] : [-.03, .07]) for (let i = 0; i < (tech === 'soft' ? 1 : 3); i++) { const h = put(new THREE.TorusGeometry(.017, .0022, 6, 14, 4.1), steel, 0, tech === 'soft' ? .03 : -.045, z); h.rotation.set(tech === 'soft' ? Math.PI : 0, i * 2.09 + Math.PI / 2, 0); }
    if (tech === 'bottom') put(new THREE.SphereGeometry(.028, 14, 10), mat(vec3(.2, .21, .23), normalWorld, THREE.FrontSide, .6), 0, .02, -.16);
    scene.add(g); this.lures.set(tech, g); return g;
  }
  lure(tech: Technique, p: P3 | null, yaw: number, pitch: number, size: number, wag: number): void { for (const [k, g] of this.lures) if (k !== tech || !p) g.visible = false; if (!p) return; const g = this.model(tech); g.visible = true; g.position.set(p.x, p.y, p.z); g.rotation.set(pitch, yaw, wag * .25, 'YXZ'); g.scale.setScalar(size); g.getObjectByName('tail').rotation.y = wag * .9; }
  float(p: P3 | null, tilt = 0): void { this.bobber.visible = !!p; if (p) { this.bobber.position.set(p.x, p.y, p.z); this.bobber.rotation.set(tilt, 0, tilt * .6); } }
}

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; life: number; full: number; kind: 0 | 1 | 2 }
/** Splash drops, mist and bubbles. */
export class Spray {
  private drops: Drop[] = []; private readonly a: N; private readonly b: N; private readonly mesh: N; private static readonly MAX = 320;
  constructor(private readonly w: World) {
    const { THREE, premul, still, sunCol, gleam } = w, g = new THREE.InstancedBufferGeometry(), slot = () => { const q = new THREE.InstancedBufferAttribute(new Float32Array(Spray.MAX * 4), 4); q.setUsage(THREE.DynamicDrawUsage); return q; }; this.a = slot(); this.b = slot();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0;
    const m: N = premul(new THREE.NodeMaterial(), THREE.OneMinusSrcAlphaFactor), A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), v = cameraViewMatrix.mul(vec4(A.xyz, 1)); m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xy.add(positionLocal.xy.mul(vec2(A.w, A.w.mul(B.y)))), v.zw));
    const d = length(uv().sub(.5)).mul(2), al = varying(B.x), ring = varying(B.z), solid = smoothstep(1, mix(.7, .05, varying(B.w)), d).mul(float(1).sub(ring)).add(smoothstep(1, .86, d).mul(smoothstep(.55, .9, d).mul(.8).add(.12)).mul(ring)).mul(al); m.fragmentNode = vec4(mix(vec3(.75, .86, .92), sunCol.min(vec3(1.2)), .45).mul(gleam.min(1).mul(.85).add(.15)).mul(solid), solid.mul(.85)); this.mesh = still(new THREE.Mesh(g, m), 7);
  }
  private add(d: Omit<Drop, 'full'>): void { if (this.drops.length < Spray.MAX) this.drops.push({ ...d, full: d.life }); }
  splash(p: P3, power: number): void {
    this.w.ring(p.x, p.z, .6 + power * 1.3); const n = Math.round(20 + power * 62), y = this.w.waveAt(p.x, p.z), k = .5 + power * .75;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = Math.random() ** .6 * (.5 + power * .8); this.add({ x: p.x + Math.cos(a) * .08 * k, y, z: p.z + Math.sin(a) * .08 * k, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (1.2 + Math.random() * 2.2) * k, r: .005 + Math.random() ** 2 * .01 * k, life: 1.6, kind: 0 }); }
    for (let i = 0; i < 5 * power + 1; i++) this.add({ x: p.x + (Math.random() - .5) * .3 * k, y: y + .05, z: p.z + (Math.random() - .5) * .3 * k, vx: (Math.random() - .5) * .5, vz: (Math.random() - .5) * .5, vy: .5 + Math.random() * .6 * k, r: .1 * k + Math.random() * .16 * k, life: .6, kind: 1 });
  }
  bubbles(p: P3, n: number, wide = .15): void { for (let i = 0; i < n; i++) this.add({ x: p.x + (Math.random() - .5) * wide, y: p.y + (Math.random() - .5) * wide, z: p.z + (Math.random() - .5) * wide, vx: (Math.random() - .5) * .3, vz: (Math.random() - .5) * .3, vy: .5 + Math.random() * .6, r: .012 + Math.random() * .03, life: 3, kind: 2 }); }
  drip(p: P3): void { this.add({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - .5) * .5, vz: (Math.random() - .5) * .5, vy: Math.random() * .4, r: .004 + Math.random() * .008, life: 1.3, kind: 0 }); }
  frame(dt: number): void {
    let i = 0; this.drops = this.drops.filter((d) => {
      d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.kind === 2) { d.x += Math.sin(d.life * 9 + d.r * 900) * dt * .12; if (d.y > -.05) return false; } else { d.vy -= (d.kind ? 2.2 : 7.5) * dt; if (d.kind) d.r += dt * .5; else if (d.vy < 0 && d.y < this.w.waveAt(d.x, d.z)) return false; }
      if (d.life <= 0) return false; const q = d.life / d.full; this.a.setXYZW(i, d.x, d.y, d.z, d.r * 2); this.b.setXYZW(i, d.kind === 1 ? .2 * q : d.kind === 2 ? .75 : .9, d.kind ? 1 : 1 + Math.min(1.6, Math.abs(d.vy) * .5), d.kind === 2 ? 1 : 0, d.kind === 1 ? 1 : 0); i++; return true;
    });
    this.mesh.geometry.instanceCount = i; this.mesh.visible = i > 0; if (i) this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
