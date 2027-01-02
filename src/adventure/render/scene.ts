/** Rich estuary view. Reads the game; never writes rules. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { AdventureGame } from '../sim/game';
import { Feedback } from '../sim/feedback';
import { LANDMARKS, WORLD, depthAt, ground, waterY } from '../sim/terrain';
import { clamp, fbm } from '../sim/math';
import { lightingFor } from './lighting';
import { QUALITY, defaultQuality, parseQuality, type Quality, type QualityName } from './quality';
import { fisherPoseFor, type FisherPose } from './fisherPose';

const asset = (p: string) => `./assets/${p}`;

const WATER_VERT = `
uniform float uTime; uniform float uChop; uniform float uFlow;
varying vec3 vWorld; varying vec3 vN; varying float vFoam; varying float vCrest;
void main() {
  vec3 p = position;
  float t = uTime;
  float w1 = sin(p.x * .22 + p.z * .08 + t * 1.15) * .16;
  float w2 = sin(p.z * .31 - p.x * .06 - t * 0.92) * .10;
  float w3 = sin((p.x + p.z) * .74 + t * 1.7) * .05;
  float w4 = sin(p.x * 1.35 - t * 2.4) * .018 * uChop;
  float w = (w1 + w2 + w3 + w4) * uChop;
  p.y += w;
  vCrest = w;
  vFoam = smoothstep(.05, .14, w);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  float dx = cos(p.x * .22 + p.z * .08 + t * 1.15) * .12 * .22 + cos((p.x + p.z) * .74 + t * 1.7) * .04 * .74;
  float dz = cos(p.z * .31 - p.x * .06 - t * 0.92) * .08 * .31 + cos((p.x + p.z) * .74 + t * 1.7) * .04 * .74;
  vN = normalize(vec3(-dx * uChop, 1.0, -dz * uChop));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WATER_FRAG = `
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSunDir; uniform vec3 uSky; uniform vec3 uHorizon;
uniform float uLight; uniform float uRain; uniform float uUnder; uniform float uNight; uniform float uWarm;
uniform float uTime; uniform float uTide; uniform float uFlow; uniform float uHasEnv;
uniform sampler2D uNrm; uniform sampler2D uGround; uniform sampler2D uSand; uniform sampler2D uMud; uniform sampler2D uEnv;
uniform vec4 uRipple[8];
varying vec3 vWorld; varying vec3 vN; varying float vFoam; varying float vCrest;
vec2 envUv(vec3 d) {
  return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float flow = uFlow;
  vec2 drift = vec2(uTime * (0.018 + flow * 0.03), -uTime * 0.012);
  vec2 uv = vWorld.xz * .085 + drift;
  vec3 n1 = texture2D(uNrm, uv).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNrm, uv * 2.4 + vec2(-uTime * .035, uTime * .02)).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uNrm, vWorld.xz * 0.55 + vec2(uTime * .06, uTime * .01)).xyz * 2.0 - 1.0;
  // Current lines: stretched ripples running with the tide.
  float current = sin(vWorld.x * 0.55 + vWorld.z * 0.18 + uTime * (0.7 + flow)) * 0.5 + 0.5;
  vec3 n = normalize(vN + vec3(n1.x, 0.0, n1.y) * 0.46 + vec3(n2.x, 0.0, n2.y) * 0.24 + vec3(n3.x, 0.0, n3.y) * 0.12);
  n.x += (current - 0.5) * 0.10;
  n = normalize(n);
  float rippleN = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 rp = uRipple[i];
    if (rp.w < 0.01) continue;
    float d = length(vWorld.xz - rp.xy);
    float ring = sin(d * 18.0 - rp.z * 9.0) * exp(-d * 1.4) * rp.w * max(0.0, 1.0 - rp.z * 0.35);
    rippleN += ring;
  }
  n = normalize(n + vec3(rippleN * 0.35, 0.0, rippleN * 0.22));
  vec3 view = normalize(cameraPosition - vWorld);
  float ndv = max(dot(view, n), 0.0);
  float fres = pow(1.0 - ndv, 2.4);
  vec2 guv = vec2((vWorld.x + 58.0) / 116.0, (vWorld.z + 46.0) / 88.0);
  float bed = texture2D(uGround, guv).r * 5.0 - 3.0;
  float depth = max(0.0, uTide - bed);
  float clarity = mix(1.15, 0.55, uRain) * mix(1.0, 0.72, smoothstep(0.2, 1.6, depth));
  float deepMix = smoothstep(0.18, 2.4, depth);
  vec3 absorb = exp(-depth * vec3(0.22, 0.10, 0.16) / clarity);
  vec2 refrUv = vWorld.xz + n.xz * (0.34 + depth * 0.06);
  vec3 sand = texture2D(uSand, refrUv * 0.18).rgb;
  vec3 mud = texture2D(uMud, refrUv * 0.14).rgb;
  float mudMix = smoothstep(0.35, 1.25, depth);
  vec3 bedCol = mix(sand * vec3(0.92, 0.80, 0.52), mud * vec3(0.52, 0.44, 0.26), mudMix);
  float caustic = sin((refrUv.x + n.x) * 3.4 + uTime * 1.2) * sin((refrUv.y - n.y) * 2.8 - uTime * 0.9);
  bedCol *= 0.94 + max(caustic, 0.0) * 0.22 * uLight;
  // Sandy shallows, olive mid-water, then a darker channel. Depth has to read from the spit.
  vec3 mid = mix(uShallow, uDeep, 0.45);
  vec3 col = mix(uShallow, mid, smoothstep(0.08, 0.85, depth));
  col = mix(col, uDeep, smoothstep(0.9, 2.6, depth));
  col *= mix(vec3(1.0), absorb, 0.12 + deepMix * 0.22);
  float seeBed = (1.0 - smoothstep(0.04, 1.55, depth)) * clarity;
  col = mix(col, bedCol * (0.98 + caustic * 0.05), seeBed * 0.92);
  col += vec3(0.10, 0.12, 0.05) * max(caustic, 0.0) * seeBed * uLight * 0.45;
  col += vec3(0.05, 0.06, 0.03) * (current - 0.5) * (0.4 + deepMix * 0.3);
  vec3 R = reflect(-view, n);
  vec3 skyRefl = mix(uHorizon, uSky, clamp(R.y * 0.85 + 0.1, 0.0, 1.0));
  vec3 refl = skyRefl;
  if (uHasEnv > 0.5) {
    vec3 hdr = texture2D(uEnv, envUv(R)).rgb;
    vec3 mapped = (hdr * 0.48) / (vec3(1.0) + hdr * 0.48);
    refl = mix(skyRefl, mapped, 0.78);
  }
  vec3 warmSun = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.62, 0.28), uWarm);
  refl = mix(refl, warmSun, pow(max(dot(R, normalize(uSunDir)), 0.0), 36.0) * (0.45 + uWarm * 0.4));
  float reflAmt = fres * (uNight > 0.5 ? 0.34 : 0.62) * (1.0 - seeBed * 0.45);
  col = mix(col, refl, reflAmt);
  float spec = pow(max(dot(reflect(-normalize(uSunDir), n), view), 0.0), 140.0) * uLight * (1.0 - uRain * .6);
  col += warmSun * spec * (uNight > 0.5 ? 0.28 : 1.05);
  col *= mix(1.0, 0.34, uNight);
  float shore = smoothstep(0.85, 0.0, depth) * smoothstep(-0.16, 0.05, depth);
  float foamNoise = texture2D(uNrm, vWorld.xz * 0.7 + vec2(uTime * 0.04, -uTime * 0.025)).r;
  float broken = smoothstep(0.38, 0.74, foamNoise + vFoam * 0.4);
  float foam = max(vFoam * 0.28 * (1.0 - deepMix), shore * broken);
  foam = max(foam, abs(rippleN) * 0.55);
  col = mix(col, vec3(0.88, 0.90, 0.82), clamp(foam, 0.0, 0.9));
  float alpha = mix(0.10, 0.88, smoothstep(0.02, 1.9, depth));
  alpha = mix(alpha, 0.28, seeBed * 0.78);
  alpha = mix(alpha, 0.94, foam * 0.45);
  if (uUnder > .5) {
    float shimmer = 0.45 + 0.55 * max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0);
    col = mix(vec3(0.04, 0.12, 0.10), vec3(0.22, 0.38, 0.28), shimmer);
    alpha = 0.42;
  }
  gl_FragColor = vec4(col, alpha);
}`;

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uNight: { value: 0 }, uWarm: { value: 0.08 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uNight; uniform float uWarm; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = mix(c.rgb, c.rgb * vec3(1.18, 0.92, 0.68) + vec3(0.04, 0.01, 0.0), uWarm);
      c.rgb = mix(c.rgb, c.rgb * vec3(0.72, 0.8, 1.05), uNight);
      float vig = smoothstep(0.95, 0.35, length(vUv - 0.5));
      c.rgb *= mix(0.82, 1.0, vig);
      gl_FragColor = c;
    }`,
};

function scaleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2ebe3';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 6) for (let x = 0; x < 128; x += 8) {
    const ox = (y / 6) % 2 ? 4 : 0;
    g.strokeStyle = 'rgba(90, 60, 40, 0.16)';
    g.beginPath();
    g.ellipse(x + ox, y, 2.1, 1.4, 0, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(3, 2);
  return t;
}

function waterNormal(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const n = fbm(x * .11, y * .11);
    const n2 = fbm(x * .23 + 4, y * .19);
    const i = (y * 256 + x) * 4;
    img.data[i] = 128 + (n - .5) * 108 + (n2 - .5) * 28;
    img.data[i + 1] = 128 + (fbm(x * .11 + 9, y * .11) - .5) * 108;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class EstuaryScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly feedback = new Feedback();
  readonly ready: Promise<void>;
  quality: Quality;
  fps = 60;
  under = false;
  storm = false;
  moving = false;
  loadMs = 0;
  private gumBark: THREE.Texture | null = null;
  private grade: ShaderPass | null = null;
  private readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffe2b0, 1.2);
  private readonly hemi = new THREE.HemisphereLight(0xb9d8ef, 0x3a4a32, .55);
  private water!: THREE.Mesh;
  private waterMat!: THREE.ShaderMaterial;
  private composer: EffectComposer | null = null;
  private fisher: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private maraMixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClip = '';
  private twitchUntil = 0;
  private lastTwitch = 0;
  private talkUntil = 0;
  private lastSpoke = 0;
  private rightHand: THREE.Object3D | null = null;
  private leftHand: THREE.Object3D | null = null;
  private fisherBones = new Map<string, THREE.Object3D>();
  private rodParts = new Map<string, THREE.Object3D>();
  private fisherPose: FisherPose | null = null;
  private kayak: THREE.Group | null = null;
  private paddle: THREE.Group | null = null;
  private paddleHome: { parent: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];
  private rod: THREE.Group | null = null;
  private mara: THREE.Group | null = null;
  private readonly fish = new Map<number, THREE.Object3D>();
  private readonly models = new Map<string, THREE.Object3D>();
  private lure = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe8c14a, roughness: .35 }));
  private line: THREE.Line | null = null;
  private rain: THREE.LineSegments | null = null;
  private fishShadows: THREE.InstancedMesh | null = null;
  private scaleMap: THREE.CanvasTexture | null = null;
  private birds: THREE.Group | null = null;
  private debris: THREE.Group | null = null;
  private landedFish: THREE.Object3D | null = null;
  private skyDome: THREE.Mesh | null = null;
  private prints: THREE.InstancedMesh | null = null;
  private rings: THREE.Mesh[] = [];
  private lookYaw = 0; private lookPitch = .22;
  private lastPhase = '';
  private lastMode = '';
  private kayakEnterUntil = 0;
  private lastFpsAt = 0;
  private hdri: Partial<Record<string, THREE.Texture>> = {};
  private envReady = false;
  private built = false;
  private mangroves: THREE.Object3D[] = [];
  /** Screenshot hold. Gameplay leaves this null. */
  hold: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null;

  constructor(private readonly host: HTMLElement, private readonly game: () => AdventureGame) {
    const qname = parseQuality(new URLSearchParams(location.search).get('q')) ?? defaultQuality(host.clientWidth, matchMedia('(pointer: coarse)').matches);
    this.quality = QUALITY[qname];
    const t0 = performance.now();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality.name !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(host.clientWidth, host.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(this.renderer.domElement);
    this.renderer.domElement.id = 'estuary';
    this.camera = new THREE.PerspectiveCamera(55, host.clientWidth / Math.max(1, host.clientHeight), .08, 260);
    this.scene.add(this.hemi, this.sun);
    this.sun.castShadow = this.quality.shadows;
    this.sun.shadow.intensity = 0.75;
    this.sun.shadow.mapSize.set(this.quality.shadowSize, this.quality.shadowSize);
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 90;
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -28;
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = 28;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun.target);
    this.ready = this.build().then(() => { this.loadMs = performance.now() - t0; document.body.dataset.ready = '1'; });
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(name: QualityName): void {
    this.quality = QUALITY[name];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.sun.castShadow = this.quality.shadows;
    this.setupComposer();
  }

  private async build(): Promise<void> {
    const loader = new THREE.TextureLoader();
    const phone = this.quality.name === 'low' || this.host.clientWidth < 700;
    const loadTex = async (name: string) => {
      const webp = phone ? `tex/phone/${name}.webp` : `tex/${name}.webp`;
      return (await loader.loadAsync(asset(webp)).catch(() => null))
        ?? (await loader.loadAsync(asset(`tex/${name}.webp`)).catch(() => null))
        ?? (await loader.loadAsync(asset(`tex/${name}.jpg`)).catch(() => null))
        ?? (await loader.loadAsync(asset(`tex/${name}.png`)).catch(() => null));
    };
    const [sandD, sandN, sandR, mudD, mudN, grassD, barkD, dampD, gumD] = await Promise.all([
      loadTex('sand_diff'), loadTex('sand_nor'), loadTex('sand_rough'),
      loadTex('mud_diff'), loadTex('mud_nor'), loadTex('grass_diff'), loadTex('bark_diff'),
      loadTex('damp_diff'), loadTex('gum_diff'),
    ]);
    for (const t of [sandD, sandN, sandR, mudD, mudN, grassD, barkD, dampD, gumD]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
    this.gumBark = gumD;
    this.scaleMap = scaleTexture();
    this.scene.add(this.terrain(sandD, sandN, sandR, mudD, mudN, grassD, dampD));
    this.makeSky();
    this.makeWater(sandD, mudD);
    await this.loadModels();
    this.placeMangroves(barkD);
    this.makeWildlife();
    this.setupComposer();
    this.built = true;
    // First playable screen is up. Heavy scanned props and HDRIs stream in after.
    void this.streamDetail();
    this.lure.visible = false; this.scene.add(this.lure);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8efe8 }));
    this.scene.add(this.line);
  }

  private terrain(sandD: THREE.Texture | null, sandN: THREE.Texture | null, sandR: THREE.Texture | null, mudD: THREE.Texture | null, mudN: THREE.Texture | null, grassD: THREE.Texture | null, dampD: THREE.Texture | null = null): THREE.Mesh {
    const w = WORLD.maxX - WORLD.minX, d = WORLD.maxZ - WORLD.minZ;
    const seg = this.quality.name === 'low' ? 70 : 110;
    const geo = new THREE.PlaneGeometry(w, d, seg, Math.round(seg * .8));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position!;
    const col = new Float32Array(pos.count * 3);
    const uv = geo.attributes.uv!;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (WORLD.minX + WORLD.maxX) / 2;
      const z = pos.getZ(i) + (WORLD.minZ + WORLD.maxZ) / 2;
      const y = ground(x, z) + fbm(x * .2, z * .2) * .04;
      pos.setXYZ(i, x, y, z);
      uv.setXY(i, x * .08, z * .08);
      const wet = y < .42 && y > -.08;
      if (y < -.35) { col[i * 3] = .42; col[i * 3 + 1] = .36; col[i * 3 + 2] = .24; }
      else if (y < -.05) { col[i * 3] = .32; col[i * 3 + 1] = .26; col[i * 3 + 2] = .16; }
      else if (wet) { col[i * 3] = .46; col[i * 3 + 1] = .34; col[i * 3 + 2] = .2; }
      else if (z > 14) { col[i * 3] = .78; col[i * 3 + 1] = .66; col[i * 3 + 2] = .42; }
      else if (z < -10) { col[i * 3] = .58; col[i * 3 + 1] = .48; col[i * 3 + 2] = .3; }
      else { col[i * 3] = .72; col[i * 3 + 1] = .76; col[i * 3 + 2] = .46; }
      const ripple = 0.92 + fbm(x * .7, z * .7) * 0.16;
      col[i * 3] *= ripple; col[i * 3 + 1] *= ripple; col[i * 3 + 2] *= ripple;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      map: sandD ?? undefined, normalMap: sandN ?? undefined, roughnessMap: sandR ?? undefined,
      vertexColors: true, roughness: .92, metalness: 0,
    });
    if (mudD) mat.userData.mud = mudD;
    if (grassD) mat.userData.grass = grassD;
    if (mudN) mat.normalScale = new THREE.Vector2(1.15, 1.15);
    else if (sandN) mat.normalScale = new THREE.Vector2(1.05, 1.05);
    if (sandD && (mudD || grassD || dampD)) {
      const mudTex = mudD ?? sandD;
      const grassTex = grassD ?? sandD;
      const dampTex = dampD ?? sandD;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uMud = { value: mudTex };
        shader.uniforms.uGrass = { value: grassTex };
        shader.uniforms.uDamp = { value: dampTex };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform sampler2D uMud; uniform sampler2D uGrass; uniform sampler2D uDamp;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            float wetBand = smoothstep(0.95, 0.08, vWPos.y) * smoothstep(-0.22, 0.02, vWPos.y);
            float mudBand = smoothstep(0.04, -0.55, vWPos.y);
            float grassBand = smoothstep(20.0, 24.5, vWPos.z) * smoothstep(0.35, 0.85, vWPos.y);
            vec3 mudC = texture2D(uMud, vMapUv * 1.4).rgb;
            vec3 grassC = texture2D(uGrass, vMapUv * 1.8).rgb;
            vec3 dampC = texture2D(uDamp, vMapUv * 1.15).rgb;
            diffuseColor.rgb = mix(diffuseColor.rgb, mudC * 0.62, mudBand * 0.86);
            diffuseColor.rgb = mix(diffuseColor.rgb, dampC * vec3(0.34, 0.28, 0.18), wetBand * 0.95);
            diffuseColor.rgb = mix(diffuseColor.rgb, grassC * vec3(0.72, 0.86, 0.55), grassBand * 0.62);`);
      };
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private groundMap(): THREE.DataTexture {
    const w = 128, h = 96;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const wx = -58 + (x / (w - 1)) * 116;
      const wz = -46 + (y / (h - 1)) * 88;
      const v = Math.round(clamp((ground(wx, wz) + 3) / 5, 0, 1) * 255);
      const i = (y * w + x) * 4;
      data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.needsUpdate = true;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  private makeSky(): void {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color(0x2f6eae) }, uHorizon: { value: new THREE.Color(0xd7c4a4) }, uSun: { value: new THREE.Vector3(0.3, 0.6, 0.2) }, uTime: { value: 0 }, uCloud: { value: 0.35 }, uNight: { value: 0 } },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform float uTime; uniform float uCloud; uniform float uNight; varying vec3 vP;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p);
          float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }
        void main(){
          vec3 dir = normalize(vP);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.72));
          float sun = pow(max(dot(dir, normalize(uSun)), 0.0), 280.0);
          float glow = pow(max(dot(dir, normalize(uSun)), 0.0), 10.0);
          col += vec3(1.0, .84, .5) * sun * 2.2 * (1.0 - uNight);
          col += vec3(1.0, .72, .38) * glow * 0.22 * (1.0 - uNight);
          float moon = pow(max(dot(dir, normalize(vec3(-uSun.x, abs(uSun.y) * 0.4 + 0.35, -uSun.z))), 0.0), 420.0);
          col += vec3(0.75, 0.82, 0.95) * moon * uNight * 1.4;
          vec2 starUv = dir.xz / max(0.2, dir.y + 0.15);
          vec2 starCell = floor(starUv * 90.0);
          vec2 starF = fract(starUv * 90.0) - 0.5;
          float star = step(0.985, hash(starCell)) * smoothstep(0.18, 0.02, length(starF)) * smoothstep(0.12, 0.45, dir.y);
          col += vec3(0.82, 0.88, 1.0) * star * uNight * 0.85;
          vec2 cuv = dir.xz / max(0.12, dir.y + 0.28) * 1.8 + vec2(uTime * 0.006, 0.0);
          float n = noise(cuv) * 0.55 + noise(cuv * 2.3) * 0.3 + noise(cuv * 5.1) * 0.15;
          float clouds = smoothstep(0.48, 0.7, n) * smoothstep(0.02, 0.22, dir.y) * uCloud;
          vec3 cloudCol = mix(vec3(0.93, 0.94, 0.95), uHorizon, 0.25);
          col = mix(col, cloudCol, clouds * 0.72);
          col = mix(col, col * vec3(0.78, 0.82, 0.86), clouds * 0.2);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), mat);
    this.scene.add(this.skyDome);
  }

  private makeWater(sandD: THREE.Texture | null, mudD: THREE.Texture | null = null): void {
    const nrm = waterNormal();
    const sand = sandD ?? nrm;
    const mud = mudD ?? sand;
    const ripples = Array.from({ length: 8 }, () => new THREE.Vector4());
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uChop: { value: 1 }, uTide: { value: 0 }, uFlow: { value: 0 },
        uDeep: { value: new THREE.Color(0x0c3a3c) }, uShallow: { value: new THREE.Color(0xb7c878) },
        uSunDir: { value: new THREE.Vector3(.3, .8, .4) }, uSky: { value: new THREE.Color(0x6f93b0) },
        uHorizon: { value: new THREE.Color(0xc4b496) },
        uLight: { value: 1 }, uRain: { value: 0 }, uUnder: { value: 0 }, uNight: { value: 0 }, uWarm: { value: 0 },
        uNrm: { value: nrm },
        uGround: { value: this.groundMap() }, uSand: { value: sand }, uMud: { value: mud },
        uEnv: { value: nrm }, uHasEnv: { value: 0 },
        uRipple: { value: ripples },
      },
      vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(150, 130, this.quality.waterDetail, Math.round(this.quality.waterDetail * .8)), this.waterMat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
  }

  private async loadModels(): Promise<void> {
    const gltf = new GLTFLoader();
    gltf.setMeshoptDecoder(MeshoptDecoder);
    // First playable screen: the fisher, kayak, mangroves, jack, jetty and rod. Other fish stream in after.
    const names = ['fisher', 'kayak', 'mangrove_0', 'mangrove_1', 'mangrove_2', 'mangrove_3', 'jack', 'jetty', 'rod', 'rocks', 'crab'];
    await Promise.all(names.map(async (n) => {
      try {
        const g = await gltf.loadAsync(asset(`models/${n}.glb`));
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
        this.models.set(n, g.scene);
        if (n === 'fisher') {
          this.fisher = g.scene;
          this.tintFisher(g.scene);
          this.mixer = new THREE.AnimationMixer(g.scene);
          for (const clip of g.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
          g.scene.traverse((o) => {
            if (o.name === 'handR' || o.name === 'hand.R') this.rightHand = o;
            if (o.name === 'handL' || o.name === 'hand.L') this.leftHand = o;
            if (o.name) this.fisherBones.set(o.name, o);
          });
          this.play('idle', false);
          this.mixer.update(0);
          this.scene.add(g.scene);
        } else if (n === 'kayak') {
          this.kayak = g.scene;
          g.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat?.name === 'hull' || mat?.name === 'wet') { mat.roughness = 0.22; mat.metalness = 0.08; }
          });
          this.scene.add(g.scene);
          this.bindPaddle(g.scene);
        }
        else if (n === 'rod') { this.rod = g.scene; }
        else if (n === 'jetty') {
          g.scene.position.set(LANDMARKS.jetty.x, 0, 6);
          this.scene.add(g.scene);
        }
      } catch { /* fallback meshes below */ }
    }));
    if (!this.fisher) this.fallbackFisher();
    if (!this.kayak) this.fallbackKayak();
    if (this.fisher) {
      this.mara = cloneSkinned(this.fisher) as THREE.Group;
      this.mara.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tint = (raw: THREE.Material) => {
          const m = (raw as THREE.MeshStandardMaterial).clone();
          if (m.name === 'shirt') m.color.set(0x8a3d4a);
          if (m.name === 'hat') m.color.set(0x6a4030);
          return m;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
      });
    } else this.mara = this.makePerson(0x8a3d4a);
    this.mara.position.set(LANDMARKS.mara.x, ground(LANDMARKS.mara.x, LANDMARKS.mara.z), LANDMARKS.mara.z);
    this.mara.rotation.y = 0.6;
    this.scene.add(this.mara);
    const maraIdle = this.models.get('fisher');
    if (maraIdle && this.fisher) {
      this.maraMixer = new THREE.AnimationMixer(this.mara);
      const idleClip = this.actions.get('idle')?.getClip();
      if (idleClip) {
        this.maraMixer.clipAction(idleClip).play();
        this.maraMixer.update(0);
      }
    }
    this.attachRod();
  }

  private attachRod(): void {
    if (!this.rod) return;
    if (!this.rightHand && this.fisher) {
      this.rightHand = this.fisher.getObjectByName('handR') ?? this.fisher.getObjectByName('hand.R') ?? null;
    }
    if (!this.leftHand && this.fisher) {
      this.leftHand = this.fisher.getObjectByName('handL') ?? this.fisher.getObjectByName('hand.L') ?? null;
    }
    this.rod.traverse((o) => { if (o.name) this.rodParts.set(o.name, o); });
    // Parent to the scene and follow the right hand, so the blank can rise
    // independently of the hand bone's local axes.
    this.scene.add(this.rod);
    this.rod.scale.setScalar(1.05);
  }

  private bindPaddle(kayak: THREE.Object3D): void {
    this.paddle = new THREE.Group();
    this.paddleHome = [];
    for (const name of ['shaft', 'bladeA', 'bladeB']) {
      const bit = kayak.getObjectByName(name);
      if (!bit || !bit.parent) continue;
      this.paddleHome.push({ parent: bit.parent, pos: bit.position.clone(), quat: bit.quaternion.clone() });
      this.paddle.add(bit);
    }
    // Recenter so the shaft middle sits on the paddle origin and can follow the hands.
    const shaft = this.paddle.getObjectByName('shaft');
    const bladeA = this.paddle.getObjectByName('bladeA');
    const bladeB = this.paddle.getObjectByName('bladeB');
    if (shaft) shaft.position.set(0, 0, 0);
    if (bladeA) bladeA.position.set(1.12, 0, 0);
    if (bladeB) bladeB.position.set(-1.12, 0, 0);
    this.scene.add(this.paddle);
  }

  private posePaddle(g: AdventureGame): void {
    if (!this.paddle || !this.kayak) return;
    if (g.mode !== 'kayak' || !this.leftHand || !this.rightHand) {
      // Beached paddle stays laid across the cockpit.
      const home = this.paddleHome.find((h) => h.parent)?.pos;
      const local = home ? home.clone() : new THREE.Vector3(0, 0.34, -0.22);
      this.kayak.localToWorld(local);
      this.paddle.position.copy(local);
      this.paddle.quaternion.copy(this.kayak.quaternion);
      this.paddle.visible = true;
      return;
    }
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    this.leftHand.getWorldPosition(left);
    this.rightHand.getWorldPosition(right);
    const mid = left.clone().add(right).multiplyScalar(0.5);
    // Keep the shaft level across the lap. A steep hand-to-hand tilt throws a blade through the hat.
    const dir = right.clone().sub(left);
    dir.y = 0;
    if (dir.lengthSq() < 0.01) dir.set(Math.cos(g.yaw), 0, -Math.sin(g.yaw));
    dir.normalize();
    this.paddle.position.copy(mid);
    this.paddle.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    this.paddle.visible = true;
  }

  private tintFisher(root: THREE.Object3D): void {
    const colors: Record<string, number> = {
      skin: 0x8d5a3c, shirt: 0x3d6d7c, shorts: 0x6a5a3c, hat: 0x8a6a38,
      vest: 0x4a5530, shoe: 0x2a2118, hair: 0x1c120c, bag: 0x4a3420,
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const paint = (raw: THREE.Material) => {
        const m = raw as THREE.MeshStandardMaterial;
        if (!m?.color) return raw;
        const hex = colors[m.name];
        if (hex) m.color.set(hex);
        m.roughness = m.name === 'skin' ? 0.58 : Math.max(m.roughness ?? 0.6, 0.55);
        m.envMapIntensity = 0.55;
        return m;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(paint) : paint(mesh.material);
      mesh.castShadow = this.quality.shadows;
      mesh.receiveShadow = true;
    });
  }

  private fallbackFisher(): void {
    this.fisher = this.makePerson(0x2c4a6e);
    this.scene.add(this.fisher);
  }
  private fallbackKayak(): void {
    this.kayak = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(.5, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc45c26, roughness: .35 }));
    hull.scale.set(.7, .28, 2.1); this.kayak.add(hull); this.scene.add(this.kayak);
  }
  private makePerson(color: number): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.18, .7, 4, 8), new THREE.MeshStandardMaterial({ color, roughness: .7 }));
    body.position.y = .85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc9956c, roughness: .5 }));
    head.position.y = 1.45;
    g.add(body, head); return g;
  }

  private placeMangroves(bark: THREE.Texture | null): void {
    const proto = [this.models.get('mangrove_0'), this.models.get('mangrove_1'), this.models.get('mangrove_2'), this.models.get('mangrove_3')];
    let n = 0;
    for (let i = 0; n < this.quality.mangroveCount && i < 280; i++) {
      const hx = Math.sin(i * 12.9898) * 43758.5453;
      const hz = Math.sin(i * 78.233) * 23421.631;
      const x = -52 + (hx - Math.floor(hx)) * 104;
      const z = -42 + (hz - Math.floor(hz)) * 30;
      if (ground(x, z) < .02) continue;
      // Foreground fringe uses the leaning and prop-root forms; inland uses grey mangrove and saplings.
      const kind = z > -16 ? (i % 5 === 0 ? 3 : i % 4) : (i % 4);
      const src = proto[kind] ?? proto[i % 3];
      const tree = src ? src.clone(true) : this.fallbackMangrove();
      tree.position.set(x, ground(x, z), z);
      tree.rotation.y = i * 1.7 + (i % 5) * 0.31;
      tree.rotation.z = ((i % 7) - 3) * 0.035;
      const tall = kind === 3 ? 0.62 + (i % 5) * 0.07 : 0.74 + ((i * 17) % 12) * 0.07;
      tree.scale.set(tall * (0.82 + (i % 4) * 0.09), tall * (kind === 2 ? 0.86 : 0.94 + (i % 3) * 0.06), tall * (0.84 + (i % 5) * 0.05));
      this.dressMangrove(tree, bark, i);
      this.scene.add(tree); this.mangroves.push(tree); n++;
    }
    for (let i = 0; i < 12; i++) {
      const src = proto[i % 4];
      const tree = src ? src.clone(true) : this.fallbackMangrove();
      tree.position.set(16 + (i % 6) * 2.2, ground(16, -16), -15 - Math.floor(i / 6) * 2.4);
      tree.scale.setScalar(1.05 + (i % 3) * 0.08);
      this.dressMangrove(tree, bark, i + 3);
      this.scene.add(tree); this.mangroves.push(tree);
    }
    const fringe = this.quality.name === 'low' ? 10 : 18;
    for (let i = 0; i < fringe; i++) {
      const x = -36 + i * 4.1;
      const z = -11.5 - (i % 3) * 1.4;
      if (ground(x, z) < -0.2) continue;
      const src = proto[i % 4];
      const tree = src ? src.clone(true) : this.fallbackMangrove();
      tree.position.set(x, ground(x, z), z);
      tree.rotation.y = i * 0.9;
      tree.scale.setScalar(1.05 + (i % 4) * 0.07);
      this.dressMangrove(tree, bark, i + 1);
      this.scene.add(tree); this.mangroves.push(tree);
    }
    // Roots and snags in the shallows, visible from Look Under.
    for (let i = 0; i < 10; i++) {
      const src = proto[i % 4];
      if (!src) continue;
      const tree = src.clone(true);
      const x = -16 + i * 3.2, z = 11.2 - (i % 3) * 0.8;
      tree.position.set(x, Math.min(ground(x, z), -0.2), z);
      tree.rotation.y = i * 0.8;
      tree.scale.setScalar(0.55);
      this.dressMangrove(tree, bark, i + 4);
      this.scene.add(tree);
    }
  }
  private dressMangrove(tree: THREE.Object3D, bark: THREE.Texture | null, i: number): void {
    tree.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material;
      const mats = (Array.isArray(src) ? src : [src]).map((raw) => {
        const m = (raw as THREE.MeshStandardMaterial).clone();
        const barkMap = this.gumBark ?? bark;
        if (barkMap && m.name === 'bark') { m.map = barkMap; m.color.set(0x9a7450); m.roughness = 0.86; }
        if (m.name === 'leaf' || m.name === 'leaf2' || m.name === 'leaf3') {
          const greens = [0xd7efc4, 0xc5e6b0, 0xe4f2cc, 0xb7dc9a, 0xcfe8b4];
          m.color.set(greens[(i + m.name.length) % greens.length]!);
          m.roughness = .62; m.side = THREE.DoubleSide;
          m.metalness = 0;
          m.transparent = true;
          m.alphaTest = 0.35;
          m.depthWrite = true;
        }
        return m;
      });
      mesh.material = Array.isArray(src) ? mats : mats[0]!;
      mesh.castShadow = this.quality.shadows;
    });
  }
  private fallbackMangrove(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.1, .16, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x4a3424 }));
    trunk.position.y = 1.3;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0x1f5c33 }));
    crown.position.y = 2.8; crown.scale.y = .65;
    g.add(trunk, crown); return g;
  }

  private async scatterProps(): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: .9 });
    const rock = new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: .85 });
    let trunk: THREE.Object3D | null = null;
    let grass: THREE.Object3D | null = null;
    let grassAlpha: THREE.Texture | null = null;
    try { trunk = (await loader.loadAsync(asset('models/trunk/dead_tree_trunk_1k.glb'))).scene; } catch { trunk = null; }
    try {
      grass = (await loader.loadAsync(asset('models/grass/grass_medium_01_1k.glb'))).scene;
      const keep = grass.children.find((c) => c.name.includes('small_a')) ?? grass.children[0];
      for (const child of [...grass.children]) if (child !== keep) grass.remove(child);
      if (keep) keep.position.set(0, 0, 0);
    } catch { grass = null; }
    try { grassAlpha = await new THREE.TextureLoader().loadAsync(asset('models/grass/textures/grass_alpha_1k.webp')); } catch { grassAlpha = null; }
    if (trunk) {
      trunk.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
      for (let i = 0; i < 6; i++) {
        const log = trunk.clone(true);
        const x = -18 + i * 1.6, z = 16.4 + (i % 3) * .55;
        log.rotation.y = i * .8;
        log.scale.setScalar(.55 + (i % 3) * .1);
        const box = new THREE.Box3().setFromObject(log);
        log.position.set(x, ground(x, z) - box.min.y, z);
        this.scene.add(log);
      }
    } else {
      for (let i = 0; i < 8; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(.08, .12, 1.6, 8), wood);
        log.rotation.z = Math.PI / 2; log.rotation.y = i;
        const x = -8 + i * 2.4, z = 16.4;
        log.position.set(x, ground(x, z) + .08, z);
        this.scene.add(log);
      }
    }
    let scannedRock: THREE.Object3D | null = null;
    try { scannedRock = (await loader.loadAsync(asset('models/rock_07/rock_07_1k.glb'))).scene; } catch { scannedRock = null; }
    const rockSrc = scannedRock ?? this.models.get('rocks');
    for (let i = 0; i < 10; i++) {
      const x = -16 + i * 2.8, z = 17.2 + (i % 2) * .6;
      if (rockSrc) {
        const r = rockSrc.clone(true);
        const pick = r.children[i % Math.max(1, r.children.length)];
        for (const child of [...r.children]) if (child !== pick) r.remove(child);
        if (pick) pick.position.set(0, 0, 0);
        r.position.set(x, ground(x, z) - .02, z);
        r.rotation.y = i * 0.7;
        r.scale.setScalar(scannedRock ? 0.55 + (i % 3) * 0.12 : .55 + (i % 3) * .12);
        r.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = this.quality.shadows; m.receiveShadow = true;
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat?.color) mat.color.multiplyScalar(0.82);
        });
        this.scene.add(r);
      } else {
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(.18 + (i % 3) * .08, 1), rock);
        r.scale.y = .55;
        r.position.set(x, ground(x, z) + .06, z); r.rotation.y = i; this.scene.add(r);
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = -8 + (i * 2.3) % 20, z = 19.2 + (i % 4) * 0.45;
      if (grass) {
        const gclump = grass.clone(true);
        gclump.position.set(x, ground(x, z), z);
        gclump.rotation.y = i * 0.8;
        gclump.scale.setScalar(1.05 + (i % 3) * 0.12);
        gclump.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { const mat = mesh.material as THREE.MeshStandardMaterial; if (mat) { mat.side = THREE.DoubleSide; if (grassAlpha) { mat.alphaMap = grassAlpha; mat.transparent = true; mat.alphaTest = .4; } } } });
        this.scene.add(gclump);
      }
    }
    const reedMats = [
      new THREE.MeshStandardMaterial({ color: 0x6a7a32, roughness: .8, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x4e6230, roughness: .84, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x7a6a38, roughness: .78, side: THREE.DoubleSide }),
    ];
    const grassN = this.quality.name === 'low' ? 22 : 48;
    for (let i = 0; i < grassN; i++) {
      const x = -28 + (i * 1.55) % 56, z = 12.4 + (i % 8) * .42;
      if (depthAt(x, z, 0) > .42) continue;
      if (grass && i % 3 !== 0) {
        const g = grass.clone(true);
        g.position.set(x, ground(x, z), z);
        g.rotation.y = i * 0.7;
        g.scale.set(0.9 + (i % 4) * 0.18, 0.85 + (i % 5) * 0.16, 0.9 + (i % 3) * 0.14);
        g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { const mat = mesh.material as THREE.MeshStandardMaterial; if (mat) { mat.side = THREE.DoubleSide; if (grassAlpha) { mat.alphaMap = grassAlpha; mat.transparent = true; mat.alphaTest = .4; } } } });
        this.scene.add(g);
      }
      const reed = new THREE.Mesh(new THREE.PlaneGeometry(.06 + (i % 3) * 0.02, .55 + (i % 5) * .16), reedMats[i % 3]!);
      reed.position.set(x + 0.12, ground(x, z) + .32 + (i % 4) * 0.04, z);
      reed.rotation.y = i * 0.9;
      this.scene.add(reed);
    }
    const mudPatch = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: .95 });
    for (let i = 0; i < 10; i++) {
      const x = -20 + i * 4.2, z = 14.6 + (i % 3) * 0.5;
      const patch = new THREE.Mesh(new THREE.CircleGeometry(0.55 + (i % 3) * 0.2, 8), mudPatch);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, ground(x, z) + 0.02, z);
      this.scene.add(patch);
    }
    /* distant hills */
    if (this.quality.name !== 'low') {
      try {
        const shrub = (await loader.loadAsync(asset('models/shrub_02/shrub_02_1k.glb'))).scene;
        const fern = (await loader.loadAsync(asset('models/fern_02/fern_02_1k.glb'))).scene;
        for (let i = 0; i < 8; i++) {
          const plant = (i % 2 ? shrub : fern).clone(true);
          const x = (i < 4 ? -16 : 12) + (i % 4) * 1.8, z = 21.6 + (i % 3) * 0.5;
          plant.position.set(x, ground(x, z), z);
          plant.rotation.y = i * 0.7;
          plant.scale.setScalar(i % 2 ? 0.38 : 0.45);
          plant.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; } });
          this.scene.add(plant);
        }
      } catch { /* shrubs stay optional */ }
    }
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xe6d7c0, roughness: .55 });
    for (let i = 0; i < 16; i++) {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(.045, 6, 4), shellMat);
      shell.scale.set(1.4, 0.35, 1);
      const x = -6 + (i * 1.7) % 14, z = 16.6 + (i % 5) * 0.35;
      shell.position.set(x, ground(x, z) + .02, z);
      shell.rotation.y = i;
      this.scene.add(shell);
    }
    try {
      const branches = (await loader.loadAsync(asset('models/dry_branches/dry_branches_medium_01_1k.glb'))).scene;
      for (let i = 0; i < 5; i++) {
        const piece = branches.clone(true);
        const x = -10 + i * 3.4, z = 16.8 + (i % 2) * 0.7;
        piece.position.set(x, ground(x, z), z);
        piece.rotation.y = i * 0.9;
        piece.scale.setScalar(0.55 + (i % 3) * 0.08);
        piece.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
        this.scene.add(piece);
      }
    } catch { /* driftwood stays optional */ }
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x4a5c42, roughness: 1 });
    const hill = new THREE.Mesh(new THREE.SphereGeometry(22, 16, 10), hillMat);
    hill.scale.set(2.8, .42, 1.1); hill.position.set(4, 1.2, -78); this.scene.add(hill);
    const hill2 = hill.clone(); hill2.position.set(-34, 0.8, -72); hill2.scale.set(1.9, .32, .9); this.scene.add(hill2);
    const hill3 = hill.clone(); hill3.position.set(36, 0.6, -74); hill3.scale.set(1.5, .26, .7); this.scene.add(hill3);
    // Fog carries the distant haze. A separate card left a hard band across the sky.
  }

  private makeWildlife(): void {
    this.birds = new THREE.Group();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x1c1814 });
    for (let i = 0; i < 9; i++) {
      const bird = new THREE.Mesh(new THREE.SphereGeometry(.07, 5, 4), birdMat);
      bird.scale.set(1.6, .45, .7);
      bird.position.set((i - 4) * 4.5, 11 + (i % 3), -28 - (i % 4) * 2);
      this.birds.add(bird);
    }
    this.scene.add(this.birds);
    this.debris = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x6a7a32, roughness: 0.72, side: THREE.DoubleSide });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x8a6a28, roughness: 0.78, side: THREE.DoubleSide });
    const stickMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.88 });
    const debrisN = this.quality.name === 'low' ? 22 : 40;
    for (let i = 0; i < debrisN; i++) {
      const leaf = i % 3 !== 0;
      const bit = leaf
        ? new THREE.Mesh(new THREE.CircleGeometry(0.16 + (i % 3) * 0.05, 6), i % 2 ? leafMat : leafMat2)
        : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.55 + (i % 4) * 0.12, 5), stickMat);
      bit.rotation.x = Math.PI / 2;
      // Drift along the near shore and the channel edge, where debris collects.
      const x = -28 + (i * 3.1) % 56;
      const z = 10.4 + (i % 5) * 0.85 + (i % 2) * 2.4;
      bit.position.set(x, 0.03, z);
      this.debris.add(bit);
    }
    this.scene.add(this.debris);
    this.plantReeds();
    const rainCount = this.quality.name === 'low' ? 700 : 1400;
    const rainGeo = new THREE.BufferGeometry();
    const rp = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - .5) * 36, y = Math.random() * 14, z = (Math.random() - .5) * 36;
      rp[i * 6] = x; rp[i * 6 + 1] = y; rp[i * 6 + 2] = z;
      rp[i * 6 + 3] = x + 0.04; rp[i * 6 + 4] = y - 0.55; rp[i * 6 + 5] = z;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xd5e4ea, transparent: true, opacity: .55, depthWrite: false }));
    this.rain.visible = false; this.scene.add(this.rain);
    this.fishShadows = new THREE.InstancedMesh(new THREE.CircleGeometry(.28, 10), new THREE.MeshBasicMaterial({ color: 0x102018, transparent: true, opacity: .28, depthWrite: false }), 48);
    this.fishShadows.count = 0;
    this.scene.add(this.fishShadows);
    const crabSrc = this.models.get('crab');
    const crabMat = new THREE.MeshStandardMaterial({ color: 0x8a3a22, roughness: .55 });
    for (let i = 0; i < 7; i++) {
      const crab = crabSrc ? crabSrc.clone(true) : new THREE.Group();
      if (!crabSrc) {
        const body = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), crabMat);
        body.scale.set(1.3, .45, 1);
        crab.add(body);
      }
      const x = -4 + i * 1.7, z = 15.6 + (i % 3) * .25;
      crab.position.set(x, ground(x, z) + .02, z);
      crab.rotation.y = i * 0.7;
      crab.scale.setScalar(1.15);
      crab.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = this.quality.shadows; });
      this.scene.add(crab);
    }
    const printGeo = new THREE.CircleGeometry(.11, 8);
    this.prints = new THREE.InstancedMesh(printGeo, new THREE.MeshStandardMaterial({ color: 0x6a5438, roughness: 1 }), 40);
    this.prints.count = 0;
    this.prints.rotation.x = 0; this.scene.add(this.prints);
    for (let i = 0; i < 8; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.2, .28, 20), new THREE.MeshBasicMaterial({ color: 0xddeee8, transparent: true, opacity: .45, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.visible = false; this.rings.push(ring); this.scene.add(ring);
    }
  }

  private plantReeds(): void {
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x6d7a38, roughness: 0.8 });
    const reedDark = new THREE.MeshStandardMaterial({ color: 0x4a5a28, roughness: 0.84 });
    const count = this.quality.name === 'low' ? 28 : 56;
    for (let i = 0; i < count; i++) {
      const x = -40 + (i * 2.7) % 80;
      const z = 11.6 + (i % 4) * 0.55;
      if (ground(x, z) > 0.35) continue;
      const h = 0.55 + (i % 5) * 0.12;
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, h, 4), i % 2 ? reedMat : reedDark);
      reed.position.set(x, ground(x, z) + h * 0.45, z);
      reed.rotation.z = ((i % 5) - 2) * 0.08;
      reed.rotation.x = ((i % 3) - 1) * 0.06;
      this.scene.add(reed);
    }
    const mudMat = new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const x = -24 + i * 3.4;
      const z = 13.4 + (i % 3) * 0.4;
      const patch = new THREE.Mesh(new THREE.CircleGeometry(0.7 + (i % 3) * 0.25, 8), mudMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, ground(x, z) + 0.02, z);
      this.scene.add(patch);
    }
  }

  private async streamDetail(): Promise<void> {
    await this.loadLateFish();
    await this.scatterProps();
    if (this.quality.hdri) {
      const first = lightingFor(this.game().clock.hour, this.game().clock.weather).hdri;
      await this.loadHdri(first);
      void this.loadHdri();
    }
  }

  private async loadHdri(only?: 'day' | 'sunset' | 'night' | 'overcast'): Promise<void> {
    const loader = new RGBELoader();
    const names = only ? [only] : (['day', 'sunset', 'night', 'overcast'] as const);
    for (const name of names) {
      if (this.hdri[name]) continue;
      try {
        const tex = await loader.loadAsync(asset(`hdri/${name}.hdr`));
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.hdri[name] = tex;
      } catch { /* procedural sky remains */ }
    }
    this.envReady = !!(this.hdri.day || this.hdri.sunset || this.hdri.night || this.hdri.overcast);
  }

  private setupComposer(): void {
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(this.host.clientWidth, this.host.clientHeight), .045, .22, 1.15));
    this.grade = new ShaderPass(GRADE);
    c.addPass(this.grade);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  private poseRod(g: AdventureGame, gy: number): void {
    if (!this.rod) return;
    this.rod.visible = g.mode === 'foot';
    if (!this.rod.visible) return;
    const pitch = this.fisherPose?.rodPitch ?? 0.58;
    // Spin the reel handle/knob with the winding hand; rest them otherwise.
    const handle = this.rodParts.get('handle');
    const knob = this.rodParts.get('knob');
    const spool = this.rodParts.get('spool');
    const reelAngle = this.fisherPose?.reelAngle;
    if (handle && knob) {
      if (reelAngle === null || reelAngle === undefined) {
        handle.position.set(0.12, 0.3, 0);
        knob.position.set(0.155, 0.3, 0);
      } else {
        const y = 0.3 + Math.sin(reelAngle) * 0.045;
        const z = Math.cos(reelAngle) * 0.045;
        handle.position.set(0.12, y, z);
        knob.position.set(0.155, y, z);
      }
    }
    if (spool) spool.rotation.x = reelAngle ?? 0;
    if (this.rightHand) {
      const hand = new THREE.Vector3();
      this.rightHand.getWorldPosition(hand);
      this.rod.position.copy(hand);
      // Blank is local +Y. Yaw with the fisher, then pitch the tip up past the shoulder.
      this.rod.rotation.set(0, g.yaw, 0);
      // Positive pitch sends the blank forward of the fisher; the cast load
      // uses a negative pitch so the tip rises back behind the shoulder.
      this.rod.rotateX(pitch);
      this.rod.rotateZ(-0.12);
      this.rod.translateY(-0.16);
      this.rod.scale.setScalar(1.05);
    } else {
      this.rod.position.set(g.x + Math.sin(g.yaw) * .22 + Math.cos(g.yaw) * .28, gy + 0.78, g.z + Math.cos(g.yaw) * .22 - Math.sin(g.yaw) * .28);
      this.rod.rotation.set(pitch - 1.13, g.yaw + .18, .08);
      this.rod.scale.setScalar(1.45);
    }
  }

  private async loadLateFish(): Promise<void> {
    const gltf = new GLTFLoader();
    gltf.setMeshoptDecoder(MeshoptDecoder);
    for (const n of ['barra', 'bream', 'minnow', 'flathead']) {
      if (this.models.has(n)) continue;
      try {
        const g = await gltf.loadAsync(asset(`models/${n}.glb`));
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
        this.models.set(n, g.scene);
      } catch { /* sphere fallback remains */ }
    }
    // Replace any fallback spheres that spawned before the models arrived.
    for (const [id, mesh] of this.fish) {
      const live = this.game().fish.find((f) => f.id === id);
      if (!live) continue;
      this.scene.remove(mesh);
      const next = this.fishModel(live.kind.name);
      this.fish.set(id, next);
      this.scene.add(next);
    }
  }

  private play(name: string, fade = true): void {
    const next = this.actions.get(name) ?? this.actions.get('idle');
    if (!next) return;
    if (this.currentClip === name && next.isRunning()) return;
    const fadeSeconds = name === 'cast' || name === 'reel' ? .08 : .18;
    for (const a of this.actions.values()) if (a !== next) a.fadeOut(fade ? fadeSeconds : 0);
    if (name === 'kayak_enter' || name === 'twitch' || name === 'talk') {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }
    next.reset();
    next.paused = false;
    next.setEffectiveTimeScale(1);
    if (fade) next.fadeIn(fadeSeconds).play();
    else next.setEffectiveWeight(1).play();
    this.currentClip = name;
  }

  private applyFisherPose(): void {
    if (!this.fisherPose) return;
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [name, offset] of Object.entries(this.fisherPose.offsets)) {
      const bone = this.fisherBones.get(name);
      if (!bone || !offset) continue;
      e.set(offset[0], offset[1], offset[2]);
      q.setFromEuler(e);
      bone.quaternion.multiply(q);
    }
  }

  private fishModel(name: string): THREE.Object3D {
    const key = name === 'Mangrove Jack' ? 'jack' : name === 'Barramundi' ? 'barra' : name === 'Bream' ? 'bream' : name === 'Flathead' ? 'flathead' : 'minnow';
    const src = this.models.get(key);
    if (src) {
      const cloned = src.clone(true);
      cloned.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const raw = mesh.material as THREE.MeshStandardMaterial;
        if (!raw?.isMeshStandardMaterial) return;
        const mat = raw.clone();
        if (mat.name === 'fin') { mat.transparent = true; mat.opacity = 0.82; mat.side = THREE.DoubleSide; mat.depthWrite = false; }
        if (mat.name === 'body') {
          mat.vertexColors = true;
          mat.color.set(0xffffff);
          // The scale sheet reads as a checker on the jack. Keep it for the other species.
          if (this.scaleMap) {
            mat.map = this.scaleMap;
            mat.map.repeat.set(key === 'jack' ? 7 : 4, key === 'jack' ? 3 : 2);
          }
        }
        mat.roughness = Math.min(mat.roughness, .32);
        mat.metalness = 0.06;
        if (mat.name === 'body' || mat.name === 'fin') {
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uSwim = { value: 0 };
            mat.userData.swim = shader.uniforms.uSwim;
            shader.vertexShader = `uniform float uSwim;\n${shader.vertexShader}`.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
               float tail = smoothstep(0.16, -0.22, transformed.z);
               transformed.x += sin(transformed.z * 14.0 + uSwim) * 0.028 * tail;`,
            );
          };
        }
        mesh.material = mat;
      });
      return cloned;
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb4513a })));
    return g;
  }

  resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  addLook(dx: number, dy: number): void {
    this.lookYaw -= dx * .005;
    this.lookPitch = clamp(this.lookPitch + dy * .004, -.15, 1.05);
  }

  frame(dt: number): void {
    if (!this.waterMat || !this.built) return;
    const g = this.game();
    const weather = this.storm ? 'storm' : g.clock.weather;
    const light = lightingFor(g.clock.hour, weather);
    const tide = waterY(g.clock.tide);
    this.water.position.y = tide;
    this.waterMat.uniforms.uTide.value = tide;
    this.waterMat.uniforms.uTime.value = g.time;
    this.waterMat.uniforms.uFlow.value = g.clock.flow;
    this.waterMat.uniforms.uChop.value = 1 + g.clock.rain * .7 + (this.storm ? .6 : 0) + Math.abs(g.clock.flow) * 0.25;
    const rippleSlots = this.waterMat.uniforms.uRipple.value as THREE.Vector4[];
    for (let i = 0; i < 8; i++) {
      const r = this.feedback.ripples[i];
      if (r) rippleSlots[i]!.set(r.x, r.z, r.age, r.strength);
      else rippleSlots[i]!.set(0, 0, 0, 0);
    }
    this.waterMat.uniforms.uLight.value = g.clock.light;
    this.waterMat.uniforms.uRain.value = g.clock.rain;
    this.waterMat.uniforms.uUnder.value = this.under || g.under ? 1 : 0;
    this.waterMat.uniforms.uNight.value = light.label === 'night' ? 1 : 0;
    this.waterMat.uniforms.uWarm.value = light.label === 'golden hour' || light.label === 'sunset' || light.label === 'dawn' ? 1 : 0;
    this.waterMat.uniforms.uSky.value.setRGB(...light.sky);
    this.waterMat.uniforms.uHorizon.value.setRGB(
      light.label === 'night' ? 0.06 : light.label === 'sunset' || light.label === 'golden hour' ? 0.86 : 0.62,
      light.label === 'night' ? 0.08 : light.label === 'sunset' || light.label === 'golden hour' ? 0.48 : 0.58,
      light.label === 'night' ? 0.12 : light.label === 'sunset' || light.label === 'golden hour' ? 0.28 : 0.52,
    );

    const ang = light.sunAzimuth;
    const elev = light.label === 'night' ? 0.42 : Math.max(0.08, light.sunElevation);
    const sunH = light.label === 'night' ? 8 : Math.max(4.5, elev * 32);
    this.sun.position.set(g.x + Math.cos(ang) * 36, sunH, g.z + Math.sin(ang) * 22);
    this.sun.target.position.set(g.x, 0, g.z);
    this.sun.color.setRGB(...light.sunColor);
    this.sun.intensity = light.sunIntensity;
    this.hemi.intensity = light.label === 'night' ? 0.52 : light.label === 'storm' ? 0.32 : light.label === 'rain' ? 0.42 : 0.48 + g.clock.light * 0.28;
    this.hemi.groundColor.set(light.label === 'night' ? 0x1a2218 : 0x6a5a3a);
    if (this.grade) {
      this.grade.uniforms.uNight.value = light.label === 'night' ? 0.42 : 0;
    }
    this.waterMat.uniforms.uSunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();

    if (this.quality.hdri && !this.hdri[light.hdri]) void this.loadHdri(light.hdri);
    const hdri = this.hdri[light.hdri];
    const useHdri = !!(hdri && this.envReady);
    // The HDRI sun is fixed in the panorama, so the visible sky is the procedural dome,
    // whose sun and horizon follow the clock. HDRI still lights the scene and the water.
    this.scene.background = null;
    this.scene.backgroundIntensity = 1;
    this.scene.environmentIntensity = light.label === 'night' ? 0.16 : light.label === 'storm' || light.label === 'rain' ? 0.22 : 0.26;
    if (this.grade) {
      const warm = light.label === 'golden hour' || light.label === 'sunset' || light.label === 'dawn';
      this.grade.uniforms.uWarm.value = warm ? 0.28 : light.label === 'rain' || light.label === 'storm' ? 0.0 : 0.04;
    }
    if (this.skyDome) {
      this.skyDome.visible = true;
      const sky = this.skyDome.material as THREE.ShaderMaterial;
      const warm = light.label === 'golden hour' || light.label === 'sunset' || light.label === 'dawn';
      if (light.label === 'night') sky.uniforms.uTop.value.setRGB(0.015, 0.025, 0.06);
      else if (light.label === 'storm') sky.uniforms.uTop.value.setRGB(0.12, 0.14, 0.16);
      else if (light.label === 'rain') sky.uniforms.uTop.value.setRGB(0.28, 0.32, 0.36);
      else if (warm) sky.uniforms.uTop.value.setRGB(0.18, 0.28, 0.48);
      else sky.uniforms.uTop.value.setRGB(0.16, 0.40, 0.72);
      if (light.label === 'night') sky.uniforms.uHorizon.value.setRGB(0.05, 0.07, 0.12);
      else if (light.label === 'storm') sky.uniforms.uHorizon.value.setRGB(0.22, 0.24, 0.26);
      else if (light.label === 'rain') sky.uniforms.uHorizon.value.setRGB(0.42, 0.46, 0.48);
      else if (light.label === 'sunset') sky.uniforms.uHorizon.value.setRGB(0.96, 0.42, 0.16);
      else if (warm) sky.uniforms.uHorizon.value.setRGB(0.98, 0.62, 0.28);
      else sky.uniforms.uHorizon.value.setRGB(0.72, 0.82, 0.88);
      sky.uniforms.uSun.value.copy(this.sun.position).sub(this.camera.position);
      sky.uniforms.uTime.value = g.time;
      sky.uniforms.uCloud.value = this.storm ? 0.96 : g.clock.rain > 0 ? 0.9 : light.label === 'night' ? 0.28 : 0.55;
      sky.uniforms.uNight.value = light.label === 'night' ? 1 : 0;
      this.skyDome.position.copy(this.camera.position);
    }
    if (hdri && this.envReady) this.scene.environment = hdri;
    if (this.waterMat) {
      this.waterMat.uniforms.uHasEnv.value = useHdri ? 1 : 0;
      if (useHdri) this.waterMat.uniforms.uEnv.value = hdri;
    }
    const warmHaze = light.label === 'golden hour' || light.label === 'sunset' || light.label === 'dawn';
    const haze = new THREE.Color().setRGB(
      Math.min(1, light.sky[0] * (warmHaze ? 0.7 : 0.55) + (warmHaze ? 0.22 : 0.28)),
      Math.min(1, light.sky[1] * (warmHaze ? 0.45 : 0.55) + (warmHaze ? 0.16 : 0.26)),
      Math.min(1, light.sky[2] * (warmHaze ? 0.28 : 0.5) + (warmHaze ? 0.08 : 0.22)),
    );
    this.scene.fog = new THREE.Fog(haze, light.fogNear + 8, light.fogFar + 20);
    this.hemi.color.copy(haze);
    this.mangroves.forEach((tree, i) => { tree.rotation.z = Math.sin(g.time * 0.7 + i) * 0.015; });
    this.renderer.toneMappingExposure = light.exposure * (this.quality.name === 'low' ? 1.0 : 0.96);

    if (g.mode !== this.lastMode) {
      this.feedback.splash(g.x, g.z, .7);
      if (g.mode === 'kayak') this.kayakEnterUntil = g.time + 0.85;
      this.lastMode = g.mode;
    }

    const kx = g.mode === 'kayak' ? g.x : LANDMARKS.kayak.x;
    const kz = g.mode === 'kayak' ? g.z : LANDMARKS.kayak.z;
    // Hull sits on the sand when beached and on the tide when afloat.
    const kayakY = Math.max(ground(kx, kz) + 0.06, tide + 0.03);
    const standingY = ground(g.x, g.z);
    // Hips sit about 0.89 m above the fisher origin. Drop the origin so the hips
    // meet the seat and the bent knees stay inside the cockpit.
    let gy = standingY;
    if (g.mode === 'kayak') {
      const seatedY = kayakY - 0.56;
      if (g.time < this.kayakEnterUntil) {
        const enter = 1 - (this.kayakEnterUntil - g.time) / 0.85;
        const settle = Math.min(1, Math.max(0, (enter - 0.15) / 0.45));
        gy = standingY + (seatedY - standingY) * settle;
      } else gy = seatedY;
    }
    if (this.fisher) {
      this.fisher.position.set(g.x, gy, g.z);
      this.fisher.rotation.y = g.yaw;
      this.fisher.visible = true;
    }
    if (this.kayak) {
      this.kayak.position.set(kx, kayakY, kz);
      // The kayak bow faces the opposite way from the fisher rig, so turn the hull
      // to put the foot braces in front of the seated legs.
      this.kayak.rotation.y = g.mode === 'kayak' ? g.yaw + Math.PI : .5 + Math.PI;
      this.kayak.rotation.z = g.mode === 'kayak' ? Math.sin(g.time * 2) * .03 : 0;
    }

    if (g.spoke !== this.lastSpoke) { this.talkUntil = g.time + 1.1; this.lastSpoke = g.spoke; }
    if (g.twitchSeq !== this.lastTwitch) {
      this.lastTwitch = g.twitchSeq;
      if (g.lure) this.feedback.splash(g.lure.x, g.lure.z, .35);
      this.twitchUntil = g.time + 0.45;
    }
    if (g.phase !== this.lastPhase) {
      if (g.phase === 'flying' && g.lure) this.feedback.splash(g.lure.x, g.lure.z, .9);
      if (g.phase === 'bite' && g.lure) this.feedback.splash(g.lure.x, g.lure.z, 1.1);
      this.lastPhase = g.phase;
    }
    if (g.mode === 'kayak') this.play(g.time < this.kayakEnterUntil ? 'kayak_enter' : 'kayak');
    else if (g.time < this.talkUntil) this.play('talk');
    else if (g.phase === 'charging' || g.phase === 'flying') this.play('cast');
    else if (g.time < this.twitchUntil) this.play('twitch');
    else if (g.phase === 'fight' || (g.phase === 'present' && g.reel)) this.play('reel');
    else if (this.moving && (g.phase === 'roam' || g.phase === 'present')) this.play('walk');
    else this.play('idle');
    this.fisherPose = fisherPoseFor({
      phase: g.phase,
      reel: g.reel,
      time: g.time,
      chargeT: g.chargeT,
      flyT: g.flyT,
      castDuration: this.actions.get('cast')?.getClip().duration ?? 1,
      twitching: g.time < this.twitchUntil,
    });
    const castAction = this.actions.get('cast');
    if (castAction && this.currentClip === 'cast' && this.fisherPose.castClipTime !== null) {
      // Scrub the authored throw instead of looping through release/idle
      // while the player is still holding Cast.
      castAction.paused = true;
      castAction.time = this.fisherPose.castClipTime;
    }
    const reelAction = this.actions.get('reel');
    if (reelAction && this.currentClip === 'reel') {
      reelAction.paused = false;
      reelAction.setEffectiveTimeScale(this.fisherPose.reelTimeScale);
    }
    this.feedback.stepAll(dt);
    this.mixer?.update(dt);
    this.applyFisherPose();
    this.maraMixer?.update(dt);
    if (this.fisher) this.fisher.updateMatrixWorld(true);
    this.poseRod(g, gy);
    this.posePaddle(g);

    const live = new Set<number>();
    for (const f of g.fish) {
      if (!f.alive) continue;
      live.add(f.id);
      let m = this.fish.get(f.id);
      if (!m) { m = this.fishModel(f.kind.name); this.fish.set(f.id, m); this.scene.add(m); }
      m.position.set(f.x, f.y, f.z);
      m.rotation.y = f.yaw + Math.PI + Math.sin(g.time * 6 + f.id) * 0.08;
      m.rotation.z = Math.sin(g.time * 9 + f.id) * .12;
      m.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
        const swim = mat?.userData?.swim as { value: number } | undefined;
        if (swim) swim.value = g.time * 9 + f.id;
      });
      const scale = f.kind.name === 'Minnow' ? 1.6 : f.kind.name === 'Mangrove Jack' ? 1.25 : f.kind.name === 'Barramundi' ? 1.2 : 1.15;
      m.scale.setScalar(scale);
    }
    if (this.fishShadows) {
      const dummy = new THREE.Object3D();
      let n = 0;
      for (const f of g.fish) {
        if (!f.alive || n >= 48) continue;
        dummy.position.set(f.x, ground(f.x, f.z) + .04, f.z);
        dummy.rotation.x = -Math.PI / 2;
        dummy.scale.setScalar(f.kind.name === 'Minnow' ? .45 : 1.1);
        dummy.updateMatrix();
        this.fishShadows.setMatrixAt(n++, dummy.matrix);
      }
      this.fishShadows.count = n;
      this.fishShadows.instanceMatrix.needsUpdate = true;
    }
    for (const [id, m] of this.fish) if (!live.has(id)) { this.scene.remove(m); this.fish.delete(id); }
    if (g.phase === 'landed') {
      if (!this.landedFish) { this.landedFish = this.fishModel(g.lastCatch?.name ?? 'Mangrove Jack'); this.scene.add(this.landedFish); }
      this.landedFish.visible = true;
      let lx = g.x + 0.85;
      let lz = g.z + 0.35;
      for (let s = 0; s < 10; s++) {
        const tx = g.x + 0.7 + s * 0.15;
        const tz = g.z + 1.1 + s * 0.18;
        if (ground(tx, tz) > tide + 0.04) { lx = tx; lz = tz; break; }
      }
      this.landedFish.position.set(lx, ground(lx, lz) + 0.09, lz);
      this.landedFish.rotation.set(0.08, g.yaw + Math.PI * 0.5, 0.22 + Math.sin(g.time * 14) * 0.08);
      this.landedFish.scale.setScalar(0.92);
      this.landedFish.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat?.isMeshStandardMaterial) { mat.roughness = 0.18; mat.metalness = 0.12; }
      });
    } else if (this.landedFish) this.landedFish.visible = false;

    if (g.lure) { this.lure.visible = true; this.lure.position.set(g.lure.x, tide - g.lure.depth * .35, g.lure.z); }
    else this.lure.visible = false;
    if (this.line && this.rod) {
      const a = new THREE.Vector3(0, 1.85, 0); this.rod.localToWorld(a);
      const b = g.lure ? new THREE.Vector3(g.lure.x, tide - .1, g.lure.z) : a.clone();
      this.line.geometry.setFromPoints([a, b]);
      this.line.visible = !!(g.lure || g.phase === 'fight');
    }

    if (this.rain) {
      this.rain.visible = (g.clock.rain > 0 || this.storm) && !(this.under || g.under);
      if (this.rain.visible) {
        const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
        const fall = dt * (this.storm ? 26 : 16);
        for (let i = 0; i < p.count; i += 2) {
          let y = p.getY(i) - fall;
          if (y < 0) y = 15;
          p.setY(i, y);
          p.setY(i + 1, y - (this.storm ? .85 : .55));
        }
        p.needsUpdate = true; this.rain.position.set(g.x, 0, g.z);
      }
    }
    if (this.birds) {
      this.birds.position.x = Math.sin(g.time * .15) * 8;
      this.birds.children.forEach((b, i) => { b.position.y = 7 + Math.sin(g.time * 1.4 + i) * .4; });
    }
    if (this.debris) {
      this.debris.children.forEach((bit, i) => {
        bit.position.x += Math.sin(g.time * 0.3 + i) * 0.004 + g.clock.flow * 0.01;
        bit.position.z += Math.cos(g.time * 0.22 + i) * 0.003;
        bit.position.y = tide + 0.015 + Math.sin(g.time * 1.4 + i) * 0.012;
        bit.rotation.z = g.time * 0.15 + i;
      });
    }

    if (this.prints) {
      const dummy = new THREE.Object3D();
      this.feedback.marks.forEach((m, i) => {
        dummy.position.set(m.x, ground(m.x, m.z) + .03, m.z);
        dummy.rotation.x = -Math.PI / 2;
        dummy.scale.set(0.7, 1.35, 1);
        dummy.updateMatrix();
        this.prints!.setMatrixAt(i, dummy.matrix);
      });
      this.prints.count = this.feedback.marks.length;
      this.prints.instanceMatrix.needsUpdate = true;
    }
    this.rings.forEach((ring, i) => {
      const r = this.feedback.ripples[i];
      // Walk ripples stay in the water shader. The pale mesh ring sat under the
      // fisher's feet and read as a grey disc on the sand.
      const show = !!r && r.strength >= .7;
      ring.visible = show;
      if (!r || !show) return;
      ring.position.set(r.x, tide + .03, r.z);
      const s = .4 + r.age * 1.6 * r.strength;
      ring.scale.setScalar(s);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, .5 - r.age * .15);
    });

    if (this.hold) {
      this.camera.position.set(this.hold.x, this.hold.y, this.hold.z);
      this.camera.lookAt(this.hold.lx, this.hold.ly, this.hold.lz);
      if (this.skyDome) this.skyDome.position.copy(this.camera.position);
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
      this.noteFps();
      return;
    }

    const under = this.under || g.under;
    const yaw = g.yaw + this.lookYaw;
    let eyeY = gy + (g.mode === 'kayak' ? 1.85 : 1.7);
    let back = this.host.clientWidth < 700 ? 7.2 : 5.2, lookY = gy + .9, tx = g.x, tz = g.z;
    if (under) {
      let ux = g.x, uz = g.z;
      for (let s = 0; s < 8; s++) {
        const nx = g.x + Math.sin(g.yaw) * s, nz = g.z + Math.cos(g.yaw) * s;
        if (depthAt(nx, nz, g.clock.tide) > .7) { ux = nx; uz = nz; break; }
      }
      tx = ux + Math.sin(yaw) * 6; tz = uz + Math.cos(yaw) * 6;
      eyeY = Math.min(tide - .35, Math.max(ground(ux, uz) + .28, tide - 0.85));
      back = 0; lookY = Math.max(ground(tx, tz) + .2, tide - .55);
      this.camera.position.set(ux, eyeY, uz);
      this.camera.lookAt(tx, lookY, tz);
    } else {
      let cx = tx - Math.sin(yaw) * back, cz = tz - Math.cos(yaw) * back;
      if (ground(cx, cz) > eyeY - .3) { cx = tx - Math.sin(yaw) * 2.1; cz = tz - Math.cos(yaw) * 2.1; eyeY += 1; }
      const dest = new THREE.Vector3(cx, eyeY + this.lookPitch, cz);
      if (this.camera.position.distanceTo(dest) > 8) this.camera.position.copy(dest);
      else this.camera.position.lerp(dest, 1 - Math.exp(-dt * 6));
      this.camera.lookAt(tx + Math.sin(yaw) * 5, lookY, tz + Math.cos(yaw) * 5);
    }
    if (under) {
      this.scene.background = new THREE.Color(0x163e42);
      this.scene.fog = new THREE.Fog(0x1a5552, 3.2, 22);
      if (this.skyDome) this.skyDome.visible = false;
    } else {
      this.scene.background = null;
      if (this.skyDome) this.skyDome.visible = true;
    }

    if (this.skyDome && this.skyDome.visible) this.skyDome.position.copy(this.camera.position);
    if (this.composer && !under) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.noteFps();
  }

  private noteFps(): void {
    const now = performance.now();
    if (this.lastFpsAt) {
      const instant = 1000 / Math.max(1, now - this.lastFpsAt);
      this.fps += (instant - this.fps) * 0.12;
    }
    this.lastFpsAt = now;
  }
}
