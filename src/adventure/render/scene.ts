/** Three.js view of Saltwake Estuary. Reads the game; never writes rules. */
import * as THREE from 'three';
import type { AdventureGame } from '../sim/game';
import { LANDMARKS, WORLD, depthAt, ground, waterY } from '../sim/terrain';
import { clamp } from '../sim/math';

const WATER_VERT = `
uniform float uTime; uniform float uTide; uniform float uChop;
varying vec3 vWorld; varying vec3 vN;
void main() {
  vec3 p = position;
  float w = sin(p.x * .18 + uTime * 1.1) * .11 + sin(p.z * .23 - uTime * .9) * .08 + sin((p.x + p.z) * .41 + uTime * 1.6) * .04;
  p.y += w * uChop;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  float dx = cos(p.x * .18 + uTime * 1.1) * .07 * .18;
  float dz = cos(p.z * .23 - uTime * .9) * .05 * .23;
  vN = normalize(vec3(-dx, 1.0, -dz));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WATER_FRAG = `
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSun; uniform vec3 uSky;
uniform float uLight; uniform float uRain; uniform float uUnder;
varying vec3 vWorld; varying vec3 vN;
void main() {
  vec3 n = normalize(vN);
  vec3 view = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(view, n), 0.0), 3.0);
  float depth = clamp((-vWorld.y + 1.8) * .22, 0.0, 1.0);
  vec3 col = mix(uShallow, uDeep, depth);
  col = mix(col, uSky, fres * .72);
  float spec = pow(max(dot(reflect(-uSun, n), view), 0.0), 80.0) * uLight * (1.0 - uRain * .5);
  col += vec3(1.0, .95, .8) * spec * 1.4;
  if (uUnder > .5) col = mix(col, uDeep * .7, .35);
  gl_FragColor = vec4(col, .94);
}`;

function terrainMesh(): THREE.Mesh {
  const w = WORLD.maxX - WORLD.minX, d = WORLD.maxZ - WORLD.minZ;
  const geo = new THREE.PlaneGeometry(w, d, 90, 72);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position!;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (WORLD.minX + WORLD.maxX) / 2;
    const z = pos.getZ(i) + (WORLD.minZ + WORLD.maxZ) / 2;
    const y = ground(x, z);
    pos.setXYZ(i, x, y, z);
    const sand = y > -.15 && z > 12;
    const mud = y > .15 && z < -8;
    if (y < -.2) { col[i * 3] = .16; col[i * 3 + 1] = .28; col[i * 3 + 2] = .22; }
    else if (sand) { col[i * 3] = .78; col[i * 3 + 1] = .68; col[i * 3 + 2] = .42; }
    else if (mud) { col[i * 3] = .28; col[i * 3 + 1] = .32; col[i * 3 + 2] = .18; }
    else { col[i * 3] = .34; col[i * 3 + 1] = .46; col[i * 3 + 2] = .22; }
    if (y > 1.1 && z < 8) { col[i * 3] = .16; col[i * 3 + 1] = .36; col[i * 3 + 2] = .14; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function mangrove(x: number, z: number, s: number): THREE.Group {
  const g = new THREE.Group();
  const bark = new THREE.MeshLambertMaterial({ color: 0x4a3424 });
  const leaf = new THREE.MeshLambertMaterial({ color: 0x1f5c33 });
  const leaf2 = new THREE.MeshLambertMaterial({ color: 0x3d7a3a });
  for (let t = 0; t < 3; t++) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.08 * s, .16 * s, (2.1 + t * .25) * s, 5), bark);
    trunk.position.set((t - 1) * .28 * s, 1.05 * s, (t % 2) * .18 * s);
    trunk.rotation.z = (t - 1) * .12;
    g.add(trunk);
  }
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35 * s, 8, 6), leaf);
  crown.position.y = 2.55 * s; crown.scale.set(1.15, .62, 1.05);
  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(.85 * s, 7, 5), leaf2);
  crown2.position.set(.4 * s, 2.2 * s, -.2 * s); crown2.scale.y = .7;
  g.add(crown, crown2);
  for (let i = 0; i < 6; i++) {
    const root = new THREE.Mesh(new THREE.CylinderGeometry(.035 * s, .08 * s, 1.5 * s, 4), bark);
    const a = i * 1.05; root.position.set(Math.sin(a) * .55 * s, .35 * s, Math.cos(a) * .55 * s); root.rotation.z = Math.sin(a) * .55; root.rotation.x = Math.cos(a) * .35;
    g.add(root);
  }
  g.position.set(x, Math.max(ground(x, z), -.05), z);
  return g;
}

function fishMesh(colour: number, size: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: colour });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), mat);
  body.scale.set(.42, .26, 1.05);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(.32, .55, 5), mat);
  tail.rotation.x = Math.PI / 2; tail.position.z = -.95; tail.name = 'tail';
  const fin = new THREE.Mesh(new THREE.ConeGeometry(.12, .35, 4), mat);
  fin.position.set(0, .28, .1); fin.rotation.x = -.4;
  g.add(body, tail, fin); g.scale.setScalar(size * 1.35); return g;
}

export class EstuaryScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffe2b0, 1.2);
  private readonly hemi = new THREE.HemisphereLight(0xb9d8ef, 0x3a4a32, .7);
  private readonly water: THREE.Mesh;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly fish = new Map<number, THREE.Group>();
  private readonly player: THREE.Group;
  private readonly kayak: THREE.Group;
  private readonly lure: THREE.Mesh;
  private readonly rain: THREE.Points;
  private readonly mara: THREE.Group;
  private lookYaw = 0; private lookPitch = .28;
  under = false;
  fps = 60;

  constructor(private readonly host: HTMLElement, private readonly game: () => AdventureGame) {
    this.renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 1.6, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(host.clientWidth, host.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.prepend(this.renderer.domElement);
    this.renderer.domElement.id = 'estuary';
    this.camera = new THREE.PerspectiveCamera(58, host.clientWidth / Math.max(1, host.clientHeight), .08, 220);
    this.scene.fog = new THREE.Fog(0x8fb7c4, 28, 110);
    this.scene.add(this.hemi, this.sun);
    this.sun.position.set(20, 28, 10);
    this.scene.add(terrainMesh());

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uTide: { value: 0 }, uChop: { value: 1 },
        uDeep: { value: new THREE.Color(0x0e3d48) }, uShallow: { value: new THREE.Color(0x3d7a62) },
        uSun: { value: new THREE.Vector3(.3, .8, .4) }, uSky: { value: new THREE.Color(0x9ec4d4) },
        uLight: { value: 1 }, uRain: { value: 0 }, uUnder: { value: 0 },
      },
      vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(140, 120, 72, 60), this.waterMat);
    this.water.rotation.x = -Math.PI / 2; this.scene.add(this.water);

    for (let i = 0; i < 70; i++) {
      const x = -52 + (i * 13) % 104, z = -42 + (i * 7) % 30;
      if (ground(x, z) > .05) this.scene.add(mangrove(x, z, .85 + (i % 5) * .14));
    }
    for (let i = 0; i < 16; i++) this.scene.add(mangrove(16 + (i % 6) * 2.1, -15 - Math.floor(i / 6) * 2.6, 1.05 + (i % 3) * .12));
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
    sunDisc.name = 'sunDisc'; this.scene.add(sunDisc);

    const jetty = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.2, .12, .7), new THREE.MeshLambertMaterial({ color: 0x6b4a2e }));
      plank.position.set(LANDMARKS.jetty.x, .55, 14 - i * .85); jetty.add(plank);
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, 1.4, 5), new THREE.MeshLambertMaterial({ color: 0x3d2a1c }));
      pile.position.set(LANDMARKS.jetty.x - .9, 0, 14 - i * .85); jetty.add(pile);
    }
    this.scene.add(jetty);

    this.kayak = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(.55, 10, 8), new THREE.MeshLambertMaterial({ color: 0xc45c26 }));
    hull.scale.set(.7, .28, 2.1); this.kayak.add(hull);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.35, .08, .4), new THREE.MeshLambertMaterial({ color: 0x3a2a1c }));
    seat.position.y = .08; this.kayak.add(seat);
    this.scene.add(this.kayak);

    this.player = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.22, .7, 4, 8), new THREE.MeshLambertMaterial({ color: 0x2c4a6e }));
    body.position.y = .7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), new THREE.MeshLambertMaterial({ color: 0xe0b089 }));
    head.position.y = 1.28;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .08, 8), new THREE.MeshLambertMaterial({ color: 0xc9b27a }));
    hat.position.y = 1.42;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.015, .02, 1.6, 5), new THREE.MeshLambertMaterial({ color: 0x2a2118 }));
    rod.position.set(.22, 1.05, .35); rod.rotation.x = -.7;
    this.player.add(body, head, hat, rod); this.scene.add(this.player);

    this.mara = new THREE.Group();
    const mb = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .65, 4, 8), new THREE.MeshLambertMaterial({ color: 0x8a3d4a }));
    mb.position.y = .65;
    const mh = new THREE.Mesh(new THREE.SphereGeometry(.15, 8, 6), new THREE.MeshLambertMaterial({ color: 0xc9956c }));
    mh.position.y = 1.2; this.mara.add(mb, mh);
    this.mara.position.set(LANDMARKS.mara.x, ground(LANDMARKS.mara.x, LANDMARKS.mara.z), LANDMARKS.mara.z);
    this.scene.add(this.mara);

    this.lure = new THREE.Mesh(new THREE.SphereGeometry(.08, 6, 5), new THREE.MeshLambertMaterial({ color: 0xf0d060 }));
    this.lure.visible = false; this.scene.add(this.lure);

    const rainGeo = new THREE.BufferGeometry();
    const rp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { rp[i * 3] = (Math.random() - .5) * 70; rp[i * 3 + 1] = Math.random() * 18; rp[i * 3 + 2] = (Math.random() - .5) * 70; }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xc5d6e0, size: .08, transparent: true, opacity: .55 }));
    this.rain.visible = false; this.scene.add(this.rain);

    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  addLook(dx: number, dy: number): void {
    this.lookYaw -= dx * .005;
    this.lookPitch = clamp(this.lookPitch + dy * .004, -.2, 1.1);
  }

  frame(dt: number): void {
    const g = this.game();
    const t = g.time;
    const tide = waterY(g.clock.tide);
    this.water.position.y = tide;
    this.waterMat.uniforms.uTime.value = t;
    this.waterMat.uniforms.uTide.value = g.clock.tide;
    this.waterMat.uniforms.uChop.value = 1 + g.clock.rain * .6;
    this.waterMat.uniforms.uLight.value = g.clock.light;
    this.waterMat.uniforms.uRain.value = g.clock.rain;
    this.waterMat.uniforms.uUnder.value = this.under || g.under ? 1 : 0;

    const hour = g.clock.hour;
    const ang = ((hour - 6) / 12) * Math.PI;
    const sy = Math.sin(ang), sx = Math.cos(ang);
    this.sun.position.set(sx * 40, Math.max(2, sy * 36), 12);
    this.sun.intensity = .25 + g.clock.light * 1.15;
    this.hemi.intensity = .25 + g.clock.light * .55;
    const dusk = hour > 17 && hour < 19.2;
    const night = hour < 5.5 || hour > 19.2;
    const sky = night ? 0x0c1424 : dusk ? 0xd4895a : g.clock.weather === 'rain' ? 0x6d7f88 : 0x8fb7c4;
    this.scene.background = new THREE.Color(sky);
    (this.scene.fog as THREE.Fog).color.set(sky);
    this.waterMat.uniforms.uSky.value.set(sky);
    this.sun.color.set(dusk ? 0xffb070 : 0xffe2b0);

    const gy = Math.max(ground(g.x, g.z), tide) + (g.mode === 'kayak' ? .15 : 0);
    this.player.position.set(g.x, gy, g.z);
    this.player.rotation.y = g.yaw;
    this.player.visible = g.mode === 'foot';
    this.kayak.position.set(g.mode === 'kayak' ? g.x : LANDMARKS.kayak.x, g.mode === 'kayak' ? tide + .05 : ground(LANDMARKS.kayak.x, LANDMARKS.kayak.z) + .2, g.mode === 'kayak' ? g.z : LANDMARKS.kayak.z);
    this.kayak.rotation.y = g.mode === 'kayak' ? g.yaw : .4;

    const live = new Set<number>();
    for (const f of g.fish) {
      if (!f.alive) continue;
      live.add(f.id);
      let m = this.fish.get(f.id);
      if (!m) { m = fishMesh(f.kind.colour, f.kind.size); this.fish.set(f.id, m); this.scene.add(m); }
      m.position.set(f.x, f.y, f.z); m.rotation.y = f.yaw;
      const tail = m.getObjectByName('tail'); if (tail) tail.rotation.y = Math.sin(t * 10 + f.id) * .45;
    }
    for (const [id, m] of this.fish) if (!live.has(id)) { this.scene.remove(m); this.fish.delete(id); }

    if (g.lure) { this.lure.visible = true; this.lure.position.set(g.lure.x, tide - g.lure.depth * .4, g.lure.z); }
    else this.lure.visible = false;

    this.rain.visible = g.clock.rain > 0;
    if (this.rain.visible) {
      const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * 14; if (y < 0) y = 16;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      this.rain.position.set(g.x, 0, g.z);
    }

    const under = this.under || g.under;
    const yaw = g.yaw + this.lookYaw;
    const sunMesh = this.scene.getObjectByName('sunDisc');
    if (sunMesh) sunMesh.position.copy(this.sun.position).multiplyScalar(1.6);
    let eyeY = gy + (g.mode === 'kayak' ? 1.25 : 1.85);
    let back = 5.4;
    let lookY = gy + .85;
    let tx = g.x, tz = g.z;
    if (under) {
      tx = g.x + Math.sin(g.yaw) * 7; tz = g.z + Math.cos(g.yaw) * 7;
      eyeY = tide - .7; back = 1.4; lookY = tide - 1.15;
    }
    let cx = tx - Math.sin(yaw) * back;
    let cz = tz - Math.cos(yaw) * back;
    if (!under && ground(cx, cz) > eyeY - .4) { cx = tx - Math.sin(yaw) * 2.2; cz = tz - Math.cos(yaw) * 2.2; eyeY += 1.1; }
    if (under && depthAt(tx, tz, g.clock.tide) < .35) { tx = g.x; tz = g.z - 6; }
    this.camera.position.lerp(new THREE.Vector3(cx, eyeY + (under ? 0 : this.lookPitch * 1.2), cz), 1 - Math.exp(-dt * 4));
    this.camera.lookAt(tx + Math.sin(yaw) * 5, lookY, tz + Math.cos(yaw) * 5);
    if (under) {
      this.scene.fog = new THREE.Fog(0x0e3d48, 2, 22);
      this.renderer.setClearColor(0x0e3d48);
    } else {
      this.scene.fog = new THREE.Fog(sky, 28, 110);
    }

    this.renderer.render(this.scene, this.camera);
    this.fps += (1 / Math.max(dt, .001) - this.fps) * .08;
  }
}
