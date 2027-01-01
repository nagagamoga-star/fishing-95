/** Solid fish made from the game's own species art, bent into a swimming stroke on the graphics chip. */
import type { Species } from '../data/fish';
import { bodyOf, PH, portrait, PW } from '../render/portrait';
import { Fn, attribute, cos, cross, exp, float, max, mix, normalize, positionLocal, positionWorld, sin, texture, uv, varying, vec3, vec4, type N } from './tsl';
import type { World } from './world';

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; size: number; phase: number; amp: number; turn: number }
interface School { mesh: N; a: N; b: N; c: N; n: number; max: number }

export class Shoal {
  private readonly schools = new Map<string, School>();
  private shade!: { mesh: N; a: N; n: number };
  constructor(private readonly w: World, private readonly groundAt: (x: number, z: number) => number) { this.makeShade(); }

  private body(sp: Species): N {
    const { THREE } = this.w, o = bodyOf(sp), U = 28, V = 9, pos: number[] = [], uvs: number[] = [], nor: number[] = [], idx: number[] = [], sc = 1 / 760;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= U; i++) {
        const px = 40 + 810 * (i / U), t = (o.snout - px) / (o.snout - o.tail), inside = t >= 0 && t <= 1, a = inside ? o.top(t) : 244, b = inside ? o.bot(t) : 244;
        for (let j = 0; j <= V; j++) {
          const v = j / V, py = v < .22 ? 10 + (a - 10) * (v / .22) : v > .78 ? b + (470 - b) * ((v - .78) / .22) : a + (b - a) * ((v - .22) / .56), q = (v - .22) / .56;
          const fat = inside && q > 0 && q < 1 ? Math.sqrt(1 - (q * 2 - 1) ** 2) * o.H * .25 * Math.min(1, Math.sin(Math.min(1, t * 1.05 + .06) * Math.PI) ** .6 + .05) : 0, ny = q > 0 && q < 1 ? 1 - q * 2 : 0;
          pos.push((px - 420) * sc, (244 - py) * sc, side * (fat + .6) * sc); uvs.push(px / PW, 1 - py / PH); nor.push(0, ny * .9, side * Math.sqrt(1 - Math.min(.98, ny * ny * .81)));
        }
      }
      for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = base + i * (V + 1) + j, b = a + V + 1; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
  }
  private school(sp: Species): School {
    const hit = this.schools.get(sp.name); if (hit) return hit;
    const { THREE, sun, sunCol, wet, shineOf } = this.w, max_ = sp.role === 'bait' ? 260 : 60, g = this.body(sp), slot = () => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max_ * 4), 4); b.setUsage(THREE.DynamicDrawUsage); return b; }, a = slot(), b = slot(), c = slot(); g.setAttribute('iA', a); g.setAttribute('iB', b); g.setAttribute('iC', c); g.instanceCount = 0;
    const tex = new THREE.CanvasTexture(portrait(sp)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m: N = new THREE.NodeMaterial(), nOut: N = varying(vec3(0)), A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4');
    /* A: place and length. B: yaw, pitch, stroke phase, stroke size. C: turn, roll. */
    m.positionNode = Fn(() => {
      const cp = cos(B.y), f = vec3(sin(B.x).mul(cp), sin(B.y), cos(B.x).negate().mul(cp)), s0 = normalize(cross(f, vec3(0, 1, 0))), u0 = cross(s0, f), cr = cos(C.y), sr = sin(C.y), s = s0.mul(cr).add(u0.mul(sr)), u = u0.mul(cr).sub(s0.mul(sr));
      const along = float(.52).sub(positionLocal.x), amp = along.mul(along).mul(.13).add(.01).mul(B.w), ph = B.z.sub(along.mul(5.2)), swing = sin(ph).mul(amp).sub(along.mul(along).mul(C.x)), nn = attribute('normal', 'vec3');
      nOut.assign(normalize(s.mul(nn.z).add(u.mul(nn.y)).add(f.mul(cos(ph).mul(amp).mul(4).mul(nn.z))))); return A.xyz.add(f.mul(positionLocal.x).add(u.mul(positionLocal.y)).add(s.mul(positionLocal.z.add(swing))).mul(A.w));
    })();
    const skin: N = texture(tex, uv()), n = normalize(nOut); m.fragmentNode = Fn(() => { skin.a.lessThan(.45).discard(); return vec4(wet(skin.rgb.mul(1.1), n).add(sunCol.mul(shineOf(n, 38, .5))), 1); })(); m.side = THREE.DoubleSide; void sun;
    const mesh = this.w.still(new THREE.Mesh(g, m)); mesh.visible = false; const s: School = { mesh, a, b, c, n: 0, max: max_ }; this.schools.set(sp.name, s); return s;
  }
  /** Build a species ahead of time, so nothing stalls when it first swims in. */
  ready(sp: Species): void { this.school(sp).mesh.visible = true; }

  /* a soft shadow on the bed under each fish, slid away from the sun */
  private makeShade(): void {
    const { THREE, sun, premul, still, gleam, tone } = this.w, g = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(90 * 4), 4); a.setUsage(THREE.DynamicDrawUsage); void tone;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]); g.setAttribute('iA', a); g.instanceCount = 0;
    const m: N = premul(new THREE.NodeMaterial(), THREE.OneMinusSrcAlphaFactor), A = attribute('iA', 'vec4'), at = A.xyz; m.side = THREE.DoubleSide; m.positionNode = at.add(positionLocal.mul(A.w)); void sun;
    const d = uv().sub(.5).length().mul(2), dim = exp(positionWorld.y.mul(.12)); m.fragmentNode = vec4(0, 0, 0, max(float(1).sub(d), 0).mul(mix(.1, .5, gleam.min(1))).mul(dim)); this.shade = { mesh: still(new THREE.Mesh(g, m), 1), a, n: 0 };
  }

  begin(): void { for (const s of this.schools.values()) s.n = 0; this.shade.n = 0; }
  put(sp: Species, p: Pose): void {
    const s = this.school(sp); if (s.n >= s.max) return; const i = s.n++;
    s.a.setXYZW(i, p.x, p.y, p.z, p.size); s.b.setXYZW(i, p.yaw, p.pitch, p.phase, p.amp); s.c.setXYZW(i, p.turn, p.roll, 0, 0);
    if (p.size > .2 && p.y < 0 && this.shade.n < 90) { const L = this.w.sun.value, h = p.y - this.groundAt(p.x, p.z), x = p.x - (L.x / Math.max(.3, L.y)) * h * .75, z = p.z - (L.z / Math.max(.3, L.y)) * h * .75; this.shade.a.setXYZW(this.shade.n++, x, this.groundAt(x, z) + .06, z, p.size * (.9 + h * .16)); }
  }
  end(): void {
    for (const s of this.schools.values()) { s.mesh.geometry.instanceCount = s.n; s.mesh.visible = s.n > 0; if (s.n) s.a.needsUpdate = s.b.needsUpdate = s.c.needsUpdate = true; }
    this.shade.mesh.geometry.instanceCount = this.shade.n; this.shade.mesh.visible = this.shade.n > 0; this.shade.a.needsUpdate = true;
  }
}
