/** Island Bay itself: light, water, seabed, island, plants and coral. Knows nothing about the game rules. */
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { causticTile } from '../render/props';
import { clamp as lim } from '../core/rng';
import type { Env } from '../sim/environment';
import { BOMMIE, coral, fbm, ground, LUMPS, place, rnd } from './ground';
import { Fn, Loop, abs, attribute, bloom, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, fract, hash, instanceIndex, length, max, min, mix, normalWorld, normalize, pass, positionLocal, positionWorld, pow, reflect, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4, type N } from './tsl';

/* direction x, z, wave length in metres, height in metres */
const WAVES: [number, number, number, number][] = [[1, .25, 17, .12], [.8, -.6, 11, .07], [.35, .95, 6.3, .042], [-.4, .9, 3.9, .023], [.95, .5, 2.3, .012]];
type V3 = [number, number, number];
/* hour: sun or moon colour, top of the sky, horizon, brightness of the water */
const DAY: [number, V3, V3, V3, number][] = [
  [0, [.15, .2, .34], [.006, .012, .036], [.018, .034, .07], .14], [4.7, [.13, .17, .3], [.007, .014, .042], [.03, .045, .085], .15], [5.4, [.05, .04, .05], [.05, .07, .18], [.42, .24, .24], .3],
  [6.3, [1.5, .92, .52], [.17, .32, .58], [.98, .66, .42], .7], [8.2, [1.4, 1.16, .9], [.035, .17, .56], [.4, .62, .82], 1], [12, [1.3, 1.24, 1.08], [.025, .14, .54], [.33, .58, .84], 1.08],
  [15.8, [1.4, 1.16, .88], [.035, .16, .52], [.42, .62, .8], 1], [17.7, [1.6, .74, .36], [.12, .18, .42], [.96, .52, .3], .68], [18.7, [.12, .06, .06], [.045, .06, .17], [.5, .21, .19], .3], [19.5, [.12, .16, .28], [.008, .016, .046], [.035, .05, .1], .16], [24, [.15, .2, .34], [.006, .012, .036], [.018, .034, .07], .14],
];
const dataTex = (size: number, fn: (x: number, y: number) => V3) => { const d = new Uint8Array(size * size * 4); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) d.set([...fn(x, y), 255], (y * size + x) * 4); const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
/** Tiling wave normals built from whole-number sine waves, so there is no image file. */
function waveNormals(): THREE.DataTexture {
  const r = (i: number) => { const s = Math.sin(i * 91.7) * 4373.1; return s - Math.floor(s); }, w = Array.from({ length: 34 }, (_, i) => { const k = 2 + Math.floor(r(i) * 17), a = r(i + 50) * 6.283; return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r(i + 99) * 6.283, 1 / k ** 1.12] as const; });
  return dataTex(256, (x, y) => { let dx = 0, dy = 0; const u = (x / 256) * 6.2832, v = (y / 256) * 6.2832; for (const [a, b, p, h] of w) { const c = Math.cos(u * a + v * b + p) * h; dx += c * a; dy += c * b; } const l = Math.hypot(dx * .16, dy * .16, 1); return [128 - (dx * .16 / l) * 127, 128 - (dy * .16 / l) * 127, (1 / l) * 255]; });
}
const cloudTex = () => dataTex(256, (x, y) => { const u = x / 256, v = y / 256, f = (a: number, b: number) => fbm(a * 6 + 40, b * 6 + 40), c = (f(u, v) * (1 - u) * (1 - v) + f(u - 1, v) * u * (1 - v) + f(u, v - 1) * (1 - u) * v + f(u - 1, v - 1) * u * v) * 255; return [c, c, c]; });
/** Four trees painted side by side: two hoop pines, a gum and a palm. */
function treeTex(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = S * 4; c.height = S; const g = c.getContext('2d')!; let q = 1; const r = () => rnd(q++);
  const leaf = (x: number, y: number, s: number, dark: number, hue: V3) => { const k = .55 + dark * .75; g.fillStyle = `rgb(${hue.map((v) => Math.min(255, v * k * (.85 + r() * .3))).join()})`; g.beginPath(); g.ellipse(x, y, s, s * .55, (r() - .5) * 1.4, 0, 7); g.fill(); };
  for (let n = 0; n < 2; n++) { const cx = S * (n + .5); g.strokeStyle = '#4a3d30'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx, S); g.lineTo(cx, 26); g.stroke(); for (let y = 240; y > 14; y -= 7) { const t = 1 - y / 250, w = (n ? 46 : 58) * (1 - t) ** .75 * (.65 + r() * .5) + 5; if (y > 205 - n * 20) continue; for (const s of [-1, 1]) for (let i = 0; i < 1; i += .16) leaf(cx + s * w * i, y - w * i * .16 + (r() - .5) * 5, 9, s > 0 ? .75 - i * .1 : .35 + i * .2, [66, 92, 48]); } }
  { const cx = S * 2.5; g.strokeStyle = '#b9ab98'; g.lineCap = 'round'; const br = (x: number, y: number, a: number, l: number, w: number) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (w > 2.4) { br(X, Y, a - .35 - r() * .3, l * .74, w * .64); br(X, Y, a + .3 + r() * .35, l * .74, w * .64); } else for (let i = 0; i < 26; i++) { const u = r() * 6.3, d = r() ** .5 * 26; leaf(X + Math.cos(u) * d * 1.25, Y + Math.sin(u) * d * .7, 5.5, .5 - Math.sin(u) * d / 60, [98, 116, 62]); } }; br(cx, S, -1.6, 74, 9); }
  { const cx = S * 3.5; g.strokeStyle = '#8b7a63'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 8, S); g.quadraticCurveTo(cx - 14, 150, cx, 72); g.stroke(); for (let i = 0; i < 15; i++) { const a = -2.9 + i * .2 * 1.05 + r() * .12, L = 74 + r() * 22; for (let t = 0; t < 1; t += .03) { const x = cx + Math.cos(a) * L * t, y = 72 + Math.sin(a) * L * t * .75 + t * t * 66, s = 10 * (1 - t * .6); g.strokeStyle = `rgb(${[74, 104, 44].map((v) => v * (.6 + r() * .7)).join()})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + .9) * s, y + Math.abs(Math.sin(a + .9)) * s + 3); g.moveTo(x, y); g.lineTo(x + Math.cos(a - .9) * s, y + 5); g.stroke(); } } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t;
}
/** Joins baked pieces into one mesh, so a hundred boulders cost one draw. */
class Baker {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = [];
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, c: V3, shade = 0): void {
    const p = g.attributes.position!, n = g.attributes.normal!, base = this.pos.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); g.computeBoundingBox(); const lo = g.boundingBox!.min.y, hi = g.boundingBox!.max.y;
    for (let i = 0; i < p.count; i++) { const k = 1 - shade * (1 - (p.getY(i) - lo) / Math.max(.001, hi - lo)); v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z); this.col.push(c[0] * k, c[1] * k, c[2] * k); }
    const ix = g.index; for (let i = 0; i < (ix ? ix.count : p.count); i++) this.idx.push(base + (ix ? ix.getX(i) : i));
  }
  done(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx); return g; }
}
/** A smooth, weathered boulder: rounded, with a few flattened faces. */
function boulder(seed: number, detail: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.attributes.position!, v = new THREE.Vector3(), cuts = [0, 1, 2, 3].map((i) => ({ n: new THREE.Vector3(rnd(seed + i * 3.1) - .5, rnd(seed + i * 5.3) - .35, rnd(seed + i * 7.7) - .5).normalize(), d: .72 + rnd(seed + i) * .22 }));
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let k = .9 + (fbm(v.x * 1.1 + seed, v.y * 1.1 + v.z * .8 + 7) - .5) * .42; for (const c of cuts) { const over = v.dot(c.n) * k - c.d; if (over > 0) k -= over * .85; } k += (fbm(v.x * 5 + seed, v.y * 5 + v.z * 4) - .5) * .05; p.setXYZ(i, v.x * k, v.y * k * .8, v.z * k); }
  g.computeVertexNormals(); return g;
}

export let placedRocks = 0;
export type Material = (colour: N, normal?: N, side?: THREE.Side, shine?: number) => N;
export type World = Awaited<ReturnType<typeof createWorld>>;

export async function createWorld(host: HTMLElement) {
  const renderer = new THREE.WebGPURenderer({ antialias: (window.devicePixelRatio || 1) < 1.5, forceWebGL: true, powerPreference: 'high-performance' } as N);
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04; host.prepend(renderer.domElement);
  const health = { lost: false }; renderer.domElement.addEventListener('webglcontextlost', () => { health.lost = true; });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .08, 420);

  /* ---------- shared values ---------- */
  const T = uniform(0), sun = uniform(new THREE.Vector3(.3, .5, -.8).normalize()), sunCol = uniform(new THREE.Color()), zenith = uniform(new THREE.Color()), horizon = uniform(new THREE.Color()), chop = uniform(1), clarity = uniform(1), under = uniform(0), cover = uniform(0), gleam = uniform(1), wetness = uniform(0);
  const rings = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)), uRings = uniformArray(rings);
  const sigma: N = vec3(.19, .062, .047).div(clarity), scatter: N = mix(vec3(.03, .075, .055), vec3(.008, .135, .175), clamp(clarity.sub(.35).mul(1.7), 0, 1)).mul(gleam);
  const nTex = waveNormals(), cTex = new THREE.CanvasTexture(causticTile(256, 3)), cloudT = cloudTex(); cTex.wrapS = cTex.wrapT = THREE.RepeatWrapping;
  const cloudAt = (p: N): N => texture(cloudT, p).r;

  /* swell: the same sums on the graphics chip and here, so floating things sit on the drawn wave */
  const swell = (p: N) => { let h: N = float(0), s: N = vec2(0); for (const [dx, dz, L, A] of WAVES) { const k = 6.2832 / L, l = Math.hypot(dx, dz), d = [dx / l, dz / l] as const, ph = p.x.mul(d[0] * k).add(p.y.mul(d[1] * k)).add(T.mul(Math.sqrt(9.81 * k))), e = exp(sin(ph).sub(1)); h = h.add(e.mul(2 * A).sub(A * .92)); s = s.add(vec2(d[0], d[1]).mul(e.mul(cos(ph)).mul(2 * A * k))); } return { h: h.mul(chop), s: s.mul(chop) }; };
  const waveAt = (x: number, z: number): number => { let h = 0; for (const [dx, dz, L, A] of WAVES) { const k = 6.2832 / L, l = Math.hypot(dx, dz), e = Math.exp(Math.sin((x * dx / l + z * dz / l) * k + T.value * Math.sqrt(9.81 * k)) - 1); h += 2 * A * e - A * .92; } return h * chop.value; };
  const ripples = (p: N) => { let s: N = vec2(0); for (let i = 0; i < 6; i++) { const r: N = uRings.element(i), d = p.sub(r.xy), l = length(d).add(.001), age = T.sub(r.z), front = l.sub(age.mul(1.15)), a = sin(front.mul(13)).mul(exp(front.mul(front).mul(-5))).mul(exp(age.mul(-.95))).mul(step(0, age)).mul(r.w); s = s.add(d.div(l).mul(a)); } return s; };

  const clouds = (d: N) => { const p = d.xz.div(max(d.y, .06)).mul(.045).add(T.mul(.0011)), a = cloudAt(p), b = cloudAt(p.mul(2.7).add(.3)); return smoothstep(float(.58).sub(cover.mul(.42)), float(.86).sub(cover.mul(.3)), a.mul(.72).add(b.mul(.34))).mul(smoothstep(.02, .2, d.y)); };
  const sky: N = Fn(([d]: N[]) => {
    const up = clamp(d.y, 0, 1), c: N = mix(horizon, zenith, pow(up, .48)).toVar(), s = max(dot(d, sun), 0);
    c.addAssign(sunCol.mul(pow(s, 6).mul(.13).add(pow(s, 70).mul(.36))).mul(cover.mul(-.7).add(1)));
    const cl = clouds(d); c.assign(mix(c, mix(horizon.mul(.86), sunCol.mul(1.02).add(horizon.mul(.12)), pow(s, 2).mul(.4).add(.5)).mul(cover.mul(-.34).add(1)), cl.mul(.88)));
    c.addAssign(sunCol.mul(smoothstep(.99935, .9997, s)).mul(16).mul(float(1).sub(cl.mul(.94)))); return c;
  });

  /* ---------- light under water ---------- */
  const web = (p: N) => { const a = texture(cTex, p.mul(.19).add(vec2(T.mul(.021), T.mul(.013)))).a, b = texture(cTex, p.mul(.163).add(vec2(T.mul(-.017), T.mul(.019)))).a; return pow(min(a, b).mul(1.9), 1.7).mul(1.5); };
  /** Bends and dims light with depth, adds caustics, then fades to water colour along the line of sight. */
  const wet: N = Fn(([col, n]: N[]) => {
    const p = positionWorld, depth = max(p.y.negate(), 0), view = p.sub(cameraPosition), dist = length(view);
    const seen = select(cameraPosition.y.greaterThan(0), dist.mul(depth.div(max(cameraPosition.y.sub(p.y), .01))), dist);
    const down = exp(sigma.mul(depth).mul(-.62)), facing = clamp(dot(n, sun).mul(.68).add(.32), .1, 1);
    const at = p.xz.add(sun.xz.div(max(sun.y, .25)).mul(depth.mul(.75))), focus = smoothstep(0, .8, depth).mul(exp(depth.mul(-.1))).mul(cover.mul(-.75).add(1));
    const light = down.mul(sunCol).mul(facing).mul(mix(float(1), web(at).mul(2.1).add(.42), focus)).add(scatter.mul(1.3));
    const air = facing.mul(sunCol).mul(1.05).add(mix(horizon, zenith, n.y.mul(.5).add(.5)).mul(.5)), lit = col.mul(mix(air, light.mul(1.02), step(p.y, .02))), t = exp(sigma.mul(seen.mul(step(p.y, .02).max(under))).negate());
    const haze = mix(lit, horizon.mul(.92), float(1).sub(exp(dist.mul(-.0014))).mul(float(1).sub(under)));
    return mix(lit.mul(t).add(scatter.mul(float(1).sub(t))), haze, step(.02, p.y).mul(float(1).sub(under)));
  });
  const shineOf = (n: N, power: number, amount: number) => pow(max(dot(n, normalize(sun.add(normalize(cameraPosition.sub(positionWorld))))), 0), power).mul(amount).mul(exp(max(positionWorld.y.negate(), 0).mul(-.25)));
  const mat: Material = (colour, normal = normalWorld, side = THREE.FrontSide, shine = 0) => { const m: N = new THREE.NodeMaterial(); m.fragmentNode = vec4(shine ? wet(colour, normal).add(sunCol.mul(shineOf(normal, 60, shine))) : wet(colour, normal), 1); m.side = side; return m; };
  const still = (o: THREE.Object3D, order = 0) => { o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };

  /* sky dome */
  const dm: N = new THREE.NodeMaterial(); dm.fragmentNode = Fn(() => { const d = normalize(positionWorld.sub(cameraPosition)); return vec4(mix(sky(d), scatter, under), 1); })(); dm.side = THREE.BackSide; dm.depthWrite = false; const dome = still(new THREE.Mesh(new THREE.SphereGeometry(380, 32, 20), dm), -5);

  /* ---------- ground: sand, wet sand, rock and scrub by height and slope ---------- */
  const tg = new THREE.PlaneGeometry(300, 200, 250, 190).rotateX(-Math.PI / 2).translate(0, 0, -70), tp = tg.attributes.position!; for (let i = 0; i < tp.count; i++) tp.setY(i, ground(tp.getX(i), tp.getZ(i))); tg.computeVertexNormals();
  const tn: N = varying(attribute('normal', 'vec3')), grain = cloudAt(positionWorld.xz.mul(.31)), coarse = cloudAt(positionWorld.xz.mul(.021)), hgt = positionWorld.y;
  const ripple = sin(positionWorld.x.mul(5.2).add(grain.mul(7))).mul(.5).add(.5), dry = mix(vec3(.52, .42, .27), vec3(.74, .64, .46), grain).mul(ripple.mul(.12).add(.9)), stone = mix(vec3(.24, .2, .165), vec3(.5, .43, .35), grain), scrub = mix(vec3(.012, .034, .01), vec3(.1, .155, .04), pow(grain.mul(.8).add(coarse.mul(.35)), 1.7));
  const weed = smoothstep(.5, .66, cloudAt(positionWorld.xz.mul(.043).add(.37)).add(grain.mul(.12))), bed = mix(dry, vec3(.17, .2, .08), weed.mul(.6)), soil: N = mix(mix(dry.mul(mix(.5, 1, smoothstep(.05, .6, hgt))), scrub, smoothstep(1.1, 2.3, hgt.add(coarse.mul(1.8)))), stone, smoothstep(.62, .42, tn.y.add(coarse.mul(.3)).sub(.12)).mul(smoothstep(.2, 1.2, hgt)));
  still(new THREE.Mesh(tg, mat(select(hgt.lessThan(.02), bed, soil), normalize(tn))));

  /* ---------- granite, bedded into the sand; none on the steep hillside, where they looked as if they floated ---------- */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E3 = new THREE.Euler(), at = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) => M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E3.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const slope = (x: number, z: number) => Math.hypot(ground(x + 1, z) - ground(x - 1, z), ground(x, z + 1) - ground(x, z - 1)) / 2;
  const kinds = [1, 2, 3, 4, 5].map((s) => boulder(s * 11.3, 7)), rocks = new Baker(); let placed = 0;
  for (let i = 0; placed < 90 && i < 9000; i++) {
    const x = (rnd(i) - .5) * (i % 3 ? 80 : 150), z = i % 3 ? -46 - rnd(i + .5) * 14 : -rnd(i + .5) * 72, h = ground(x, z), shore = h > -1.6 && h < 1.7; if (slope(x, z) > 1 || (!shore && (h > 0 || rnd(i + .2) > .012)) || (shore && fbm(x * .09 + 3, z * .05) < .46)) continue; if (Math.hypot(x, z + 3) < 5.5) continue;
    const s = shore ? .5 + rnd(i + .3) ** 2.4 * 2.7 : .25 + rnd(i + .3) ** 2 * .9, low = Math.min(h, ground(x + s * .7, z), ground(x - s * .7, z), ground(x, z + s * .7), ground(x, z - s * .7)), g = .8 + rnd(i + .7) * .35;
    rocks.add(kinds[i % 5]!, at(x, low + s * .22, z, (rnd(i) - .5) * .5, rnd(i + .1) * 6.3, (rnd(i + .4) - .5) * .5, s * (.9 + rnd(i + .8) * .4), s * (.75 + rnd(i + .6) * .4), s), [.5 * g, .43 * g, .35 * g], .3); placed++;
  }
  const speck = cloudAt(positionWorld.xy.add(positionWorld.zy).mul(.4)), streak = cloudAt(vec2(positionWorld.x.add(positionWorld.z).mul(.23), positionWorld.y.mul(.05))), tint = attribute('tint', 'vec3');
  placedRocks = placed; const granite = tint.mul(mix(.62, 1.35, speck)).mul(mix(.72, 1.1, streak)).mul(mix(vec3(.3, .3, .24), vec3(1), smoothstep(-.15, .4, hgt).add(step(hgt, -.4).mul(.7)).min(1)));
  still(new THREE.Mesh(rocks.done(), mat(granite)));

  /* ---------- trees: painted cut-outs that always face you ---------- */
  { const tex = treeTex(), pos: number[] = [], kind: number[] = [];
    for (let i = 0; pos.length < 640 * 4 && i < 9000; i++) { const x = (rnd(i + .21) - .5) * 190, z = -40 - rnd(i + .63) * 88, h = ground(x, z); if (h < 1.15 || slope(x, z) > 1.15 || ground(x, z + 6) > h + 2.5) continue; const beach = h < 1.9, k = beach ? (rnd(i + .4) < .45 ? 3 : 2) : rnd(i + .4) < .42 ? (rnd(i + .9) < .5 ? 0 : 1) : 2, s = (k < 2 ? 3.4 : k === 3 ? 2.9 : 2.3) * (.75 + rnd(i + .8) * .6); pos.push(x, h - .12, z, s); kind.push(k + (rnd(i + .33) < .5 ? .5 : 0), .7 + rnd(i + .77) * .5); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4)); g.setAttribute('iKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 2)); g.instanceCount = pos.length / 4;
    const m: N = new THREE.NodeMaterial(), ip = attribute('iPos', 'vec4'), ik = attribute('iKind', 'vec2'); m.positionNode = Fn(() => { const to = normalize(cameraPosition.xz.sub(ip.xz)), sway = sin(T.mul(1.1).add(ip.x)).mul(positionLocal.y).mul(.012).mul(chop); return vec3(ip.x.add(to.y.mul(positionLocal.x.add(sway)).mul(ip.w)), ip.y.add(positionLocal.y.mul(ip.w)), ip.z.sub(to.x.mul(positionLocal.x.add(sway)).mul(ip.w))); })();
    const cellNo = varying(ik.x), shade = varying(ik.y), u = select(fract(cellNo).greaterThan(.25), float(1).sub(uv().x), uv().x), skin: N = texture(tex, vec2(cellNo.sub(fract(cellNo)).add(clamp(u, .01, .99)).mul(.25), uv().y));
    m.fragmentNode = Fn(() => { skin.a.lessThan(.5).discard(); return vec4(wet(skin.rgb.mul(shade).mul(uv().y.mul(.5).add(.62)), normalize(vec3(uv().x.sub(.5).mul(1.2), .75, .45))), 1); })(); m.side = THREE.DoubleSide; still(new THREE.Mesh(g, m)); }

  /* ---------- seagrass: thickest along the seagrass edge ---------- */
  { const gg = new THREE.PlaneGeometry(.05, 1, 1, 5).translate(0, .5, 0), COUNT = 5600, m: N = new THREE.NodeMaterial(), grass = new THREE.InstancedMesh(gg, m, COUNT), edge = place(18, 7, 1, { x: 0, y: 0, z: 0 }); let n = 0;
    for (let i = 0; n < COUNT && i < COUNT * 8; i++) { const x = (rnd(i + .13) - .5) * 46, z = 4 - rnd(i + .77) * 38, h = ground(x, z), near = Math.max(0, 1 - Math.hypot((x - edge.x) / 6, (z - edge.z) / 4)); if (h > -2 || fbm(x * .22 + 2, z * .22) + near * .4 < .5) continue; M.compose(new THREE.Vector3(x, h - .03, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd(i) * 6.3), new THREE.Vector3(1, .3 + rnd(i + .4) * .6 + near * .4, 1)); grass.setMatrixAt(n++, M); } grass.count = n;
    const k = uv().y, ph = hash(instanceIndex).mul(6.28); m.positionNode = Fn(() => { const p = positionLocal.toVar(), b = k.mul(k); p.x.addAssign(sin(T.mul(1.3).add(ph)).mul(.16).add(.12).mul(b)); p.z.addAssign(cos(T.mul(1.05).add(ph)).mul(.13).mul(b)); return p; })(); m.fragmentNode = vec4(wet(mix(vec3(.05, .12, .04), vec3(.28, .42, .13), k), vec3(0, 1, 0)), 1); m.side = THREE.DoubleSide; still(grass); }

  /* ---------- the coral bommie: a rock mound under plates, branches, domes and fans ---------- */
  { const c = BOMMIE, k = new Baker(), base = ground(c.x, c.z), cone = new THREE.ConeGeometry(1, .32, 18, 2).rotateX(Math.PI), rod = new THREE.CylinderGeometry(.5, 1, 1, 6).translate(0, .5, 0), dome2 = kinds[1]!, up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(); let q = 500; const r = () => rnd(q++);
    for (const [x, y, z, s] of LUMPS) k.add(kinds[Math.floor(r() * 5)]!, at(c.x + x, base + y + s * .35, c.z + z, 0, r() * 6, 0, s, s * .95, s), [.3, .27, .23], .45);
    const top = (x: number, z: number) => Math.max(base, coral(c.x + x, c.z + z));
    const hues: V3[] = [[.62, .3, .36], [.66, .5, .2], [.42, .26, .5], [.7, .42, .28], [.36, .46, .3], [.75, .66, .5]];
    for (let i = 0; i < 120; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 2.9, x = Math.cos(a) * d, z = Math.sin(a) * d * .85, y = top(x, z), X = c.x + x, Z = c.z + z, h = hues[Math.floor(r() * 6)]!, t = r(); if (y < base + .1 && r() < .6) continue;
      if (t < .3) { const s = .22 + r() * .5; k.add(cone, at(X, y + s * .22, Z, (r() - .5) * .5, r() * 6, (r() - .5) * .5, s, s * .7, s), h, .5); }
      else if (t < .72) { const n = 7 + Math.floor(r() * 7), s = .18 + r() * .2; for (let j = 0; j < n; j++) { dir.set((r() - .5) * 1.6, .8 + r() * .5, (r() - .5) * 1.6).normalize(); const l = s * (1 + r()); M.compose(new THREE.Vector3(X, y - .05, Z), Q.setFromUnitVectors(up, dir), new THREE.Vector3(.032, l, .032)); k.add(rod, M, h, .4); const e = dir.clone().multiplyScalar(l * .6); for (let b = 0; b < 2; b++) { const d2 = dir.clone().add(new THREE.Vector3((r() - .5) * 1.3, .3, (r() - .5) * 1.3)).normalize(); M.compose(new THREE.Vector3(X + e.x, y - .05 + e.y, Z + e.z), Q.setFromUnitVectors(up, d2), new THREE.Vector3(.022, l * .5, .022)); k.add(rod, M, [h[0] * 1.25, h[1] * 1.25, h[2] * 1.25], .2); } } }
      else { const s = .14 + r() * .3; k.add(dome2, at(X, y + s * .3, Z, 0, r() * 6, 0, s, s * .85, s), h, .4); } }
    still(new THREE.Mesh(k.done(), mat(tint.mul(mix(.6, 1.4, cloudAt(positionWorld.xz.add(positionWorld.yx).mul(2.1)))), normalWorld, THREE.DoubleSide))); }

  /* ---------- the surface: Fresnel, sky reflection, sun glitter, foam, and the bright window from below ---------- */
  const wg = new THREE.PlaneGeometry(1, 1, 210, 210).rotateX(-Math.PI / 2), wp = wg.attributes.position!; for (let i = 0; i < wp.count; i++) { const w = (v: number) => Math.sign(v) * (Math.abs(v) * 14 + Math.abs(v) ** 4 * 330); wp.setXYZ(i, w(wp.getX(i) * 2), 0, w(wp.getZ(i) * 2)); }
  const wm: N = new THREE.NodeMaterial(), centre = uniform(new THREE.Vector2());
  wm.positionNode = Fn(() => { const p = positionLocal.toVar(), q = p.xz.add(centre), far = exp(length(p.xz).mul(-.018)); p.x.assign(q.x); p.z.assign(q.y); p.y.assign(swell(q).h.mul(far)); return p; })();
  wm.fragmentNode = Fn(() => {
    const p = positionWorld, view = p.sub(cameraPosition), dist = length(view), V = view.div(dist), q = p.xz, w = swell(q), fade = exp(dist.mul(-.02));
    const d1 = texture(nTex, q.mul(.115).add(vec2(T.mul(.016), T.mul(.011)))).xy.sub(.5), d2 = texture(nTex, q.mul(.31).add(vec2(T.mul(-.027), T.mul(.021)))).xy.sub(.5), d3 = texture(nTex, q.mul(.027).sub(T.mul(.004))).xy.sub(.5), pits = texture(nTex, q.mul(1.7).add(vec2(T.mul(.9), T.mul(-.7)))).xy.sub(.5).mul(wetness);
    const micro = d1.mul(.42).add(d2.mul(.3)).mul(fade.mul(.8).add(.2)).add(d3.mul(.3)).mul(chop.mul(.7).add(.3)).add(pits.mul(.5).mul(fade)), slopeN = w.s.mul(fade).sub(micro).add(ripples(q).mul(.55)), Nn = normalize(vec3(slopeN.x.negate(), 1, slopeN.y.negate()));
    const nv = clamp(dot(Nn, V.negate()), .02, 1), F = float(.02).add(float(.98).mul(pow(float(1).sub(nv), 5))), R = reflect(V, Nn), Ru = normalize(vec3(R.x, abs(R.y).add(.015), R.z)), H = normalize(sun.sub(V)), nh = max(dot(Nn, H), 0), a2 = mix(float(.0011), .008, clamp(dist.div(90), 0, 1)), dd = nh.mul(nh).mul(a2.sub(1)).add(1), glint = min(a2.div(dd.mul(dd).mul(3.14)), 46).mul(F.mul(1.4).add(.02)).mul(cover.mul(-.8).add(1));
    const crest = smoothstep(.16, .36, w.h).mul(smoothstep(.42, .7, cloudAt(q.mul(.5).add(T.mul(.02))))).mul(chop).mul(.5), back = pow(max(dot(V, sun), 0), 3).mul(max(w.h, 0)).mul(1.7), glow = vec3(.02, .3, .27).mul(sunCol).mul(back);
    /* polarised sunglasses: trims glare close by so fish show from above */
    const calm = mix(.5, 1, smoothstep(5, 34, dist)), top: N = sky(Ru).mul(F).mul(calm).add(sunCol.mul(glint)).add(glow), alpha = clamp(F.mul(calm).add(crest), 0, 1), haze = float(1).sub(exp(dist.mul(-.003))), above = vec4(mix(top.add(crest.mul(.85).mul(gleam)), horizon.mul(.92), haze), mix(alpha, 1, haze));
    const Nd = Nn.negate(), eta = 1.333, cosi = clamp(dot(V, Nn), 0, 1), k = float(1).sub(float(1).sub(cosi.mul(cosi)).mul(eta * eta)), out = normalize(V.mul(eta).add(Nd.mul(float(eta).mul(cosi).sub(sqrt(max(k, 0)))))), pass1 = smoothstep(0, .12, k), trans = exp(sigma.mul(dist).negate());
    const skyIn = sky(normalize(vec3(out.x, abs(out.y).add(.02), out.z))).mul(1.05), mirror = scatter.mul(1.35).add(web(q).mul(.02).mul(gleam)), belowC = mix(mirror, skyIn, pass1.mul(.95)).mul(trans).add(scatter.mul(float(1).sub(trans)));
    return select(cameraPosition.y.greaterThan(0), above, vec4(belowC, 1));
  })();
  const premul = (m: N, dst: THREE.BlendingDstFactor) => { m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = dst; m.blendEquation = THREE.AddEquation; /* colours here are already multiplied: asking Three.js to do it again blanks anything drawn as pure light */ m.premultipliedAlpha = false; return m; };
  premul(wm, THREE.OneMinusSrcAlphaFactor); wm.side = THREE.DoubleSide; still(new THREE.Mesh(wg, wm), 5);

  /* ---------- shafts of light ---------- */
  const rm: N = premul(new THREE.NodeMaterial(), THREE.OneFactor), shafts = still(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rm), 9), inv = uniform(new THREE.Matrix4()); rm.vertexNode = vec4(positionLocal.xy, 0, 1); rm.depthTest = false; const ndc: N = varying(positionLocal.xy);
  rm.fragmentNode = Fn(() => {
    const e: N = inv.mul(vec4(ndc, 1, 1)), dir = normalize(e.xyz.div(e.w).sub(cameraPosition)), sum = float(0).toVar(), jitter = fract(fract(dot(screenCoordinate.xy, vec2(.06711056, .00583715))).mul(52.9829189));
    Loop(10, ({ i }: N) => { const t = i.toFloat().add(jitter).mul(.95).add(.5), p = cameraPosition.add(dir.mul(t)), d = max(p.y.negate(), 0), q = p.xz.add(sun.xz.div(max(sun.y, .25)).mul(d.mul(.75))), a = texture(cTex, q.mul(.062).add(vec2(T.mul(.011), T.mul(.007)))).level(0).a; sum.addAssign(smoothstep(.42, .95, a).mul(exp(d.mul(-.2).sub(t.mul(.13)))).mul(step(p.y, 0))); });
    const toward = pow(max(dot(dir, sun), 0), 2).mul(1.5).add(.45); return vec4(sunCol.mul(vec3(.5, .9, .86)).mul(sum.mul(.17).mul(toward)).mul(cover.mul(-.85).add(1)), 0);
  })();

  /* drifting specks under water, and rain above it: one small quad each, wrapped around the eye */
  const dust = (count: number, box: number, vertex: (w: N, a: N, b: N, c: N) => N, w: N, h: N, colour: N) => { const m: N = premul(new THREE.NodeMaterial(), THREE.OneFactor), o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, count); for (let i = 0; i < count; i++) o.setMatrixAt(i, M.identity()); const id = instanceIndex.toFloat(), a = hash(id), b = hash(id.add(500)), c = hash(id.add(900)); m.vertexNode = Fn(() => { const p = cameraPosition.add(fract(vertex(vec3(a, b, c).mul(box), a, b, c).sub(cameraPosition).div(box)).sub(.5).mul(box)), v = cameraViewMatrix.mul(vec4(p, 1)); return cameraProjectionMatrix.mul(vec4(v.xy.add(positionLocal.xy.mul(vec2(w, h))), v.zw)); })(); m.fragmentNode = vec4(colour, 0); return still(o, 8); };
  const specks = dust(420, 9, (w, a) => w.add(vec3(T.mul(.1), T.mul(-.03), sin(T.mul(.3).add(a.mul(6))).mul(.2))), .013, .013, sunCol.mul(vec3(.6, .9, .85)).mul(smoothstep(1, .1, length(uv().sub(.5)).mul(2))).mul(.34));
  const rain = dust(1500, 10, (w, a) => w.add(vec3(T.mul(-1.3), T.mul(a.mul(3).add(-11)), 0)), .009, .34, mix(horizon, vec3(1), .25).mul(smoothstep(.5, .1, abs(uv().x.sub(.5)))).mul(.5).mul(wetness).mul(gleam.min(1)));

  /* ---------- final picture ---------- */
  const post: N = new (THREE as N).RenderPipeline(renderer), beauty: N = pass(scene, camera); post.outputNode = beauty.add(bloom(beauty, .3, .5, .95));

  let ringAt = 0, scale = 1, first = true; const tone = { cloudy: .3, wet: 0, wind: 8, murk: .15 }, mixv = (a: V3, b: V3, t: number): V3 => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as V3;
  /** Follow the game's clock, weather, wind and water clarity. */
  const setAir = (e: Env, dt: number) => {
    const ease = first ? 1 : 1 - Math.exp(-dt * .5); first = false;
    tone.cloudy += ({ clear: .02, cloudy: .22, overcast: .8, rain: .92, storm: 1 }[e.weather] - tone.cloudy) * ease; tone.wet += ({ clear: 0, cloudy: 0, overcast: 0, rain: .65, storm: 1 }[e.weather] - tone.wet) * ease; tone.wind += (e.wind.speed - tone.wind) * ease; tone.murk += (e.turbidity - tone.murk) * ease;
    let i = 1; while (i < DAY.length - 1 && DAY[i]![0] < e.hour) i++; const a = DAY[i - 1]!, b = DAY[i]!, q = lim((e.hour - a[0]) / (b[0] - a[0]), 0, 1), grey = tone.cloudy ** 1.4;
    let s = mixv(a[1], b[1], q), z = mixv(a[2], b[2], q), h = mixv(a[3], b[3], q); const g = a[4] + (b[4] - a[4]) * q, lum = (c: V3) => c[0] * .3 + c[1] * .55 + c[2] * .15, gz = lum(h) * .42, gh = lum(h) * .66;
    s = s.map((v) => v * (1 - grey * .66)) as V3; z = mixv(z, [gz * .92, gz, gz * 1.08], grey * .82); h = mixv(h, [gh * .95, gh, gh * 1.04], grey * .8);
    sunCol.value.setRGB(...s); zenith.value.setRGB(...z); horizon.value.setRGB(...h); gleam.value = g * (1 - grey * .3); cover.value = tone.cloudy; wetness.value = tone.wet; chop.value = lim(.35 + tone.wind * .048, .3, 1.75); clarity.value = lim(1.28 - tone.murk * 1.15, .3, 1.2);
    const day = e.hour > 5.4 && e.hour < 18.8, f = day ? (e.hour - 5.4) / 13.4 : ((e.hour + 5.2) % 24) / 10.6, el = Math.sin(f * Math.PI) * (day ? 1.02 : .62) + .05, az = .72 - f * 1.44; sun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); rain.visible = tone.wet > .03;
  };
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * scale); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(host); resize();
  return {
    THREE, renderer, scene, camera, health, T, sun, sunCol, gleam, under, mat, wet, shineOf, premul, still, waveAt, setAir, resize, tone,
    get scale() { return scale; }, setScale: (v: number) => { scale = v; resize(); },
    ring: (x: number, z: number, s = 1) => { rings[ringAt++ % 6]!.set(x, z, T.value, s); },
    warm: () => renderer.compileAsync(scene, camera),
    render: (dt: number) => {
      T.value += dt; dome.position.copy(camera.position); under.value = camera.position.y < 0 ? 1 : 0; camera.updateMatrixWorld(); inv.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse); centre.value.set(Math.round(camera.position.x), Math.round(camera.position.z));
      shafts.visible = specks.visible = camera.position.y < 0; if (camera.position.y < 0) rain.visible = false; post.render();
    },
  };
}
