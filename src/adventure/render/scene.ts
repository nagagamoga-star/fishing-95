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
import type { AdventureGame } from '../sim/game';
import { Feedback } from '../sim/feedback';
import { LANDMARKS, WORLD, depthAt, ground, surfaceY, waterY } from '../sim/terrain';
import { clamp, fbm } from '../sim/math';
import { lightingFor } from './lighting';
import { AdaptivePixelRatio, QUALITY, defaultQuality, parsePerfFlag, parseQuality, type Quality, type QualityName } from './quality';
import { fisherPoseFor, kayakStrokeOffsets, npcOffsets, type FisherPose } from './fisherPose';
import { advanceSwimPhase, bankAngle, fightPose, fishLod, speciesVisual, type SpeciesVisual } from './fishAnim';
import { KAYAK_CLOSEUP } from './closeup';
import type { FishingLocation } from '../sim/locations';
import { STRANGER } from '../sim/stranger';
import { PlanarReflection, RIPPLE_KIND, WATER_FRAG, WATER_VERT, waterProfileFor } from './water';
import { VegetationSystem, WIND_DIR, applyWaterline, applyWind, type MangroveTransform } from './vegetation';
import { LifeSystem, type LifeStats } from './atmosphere';
import { strangerPresent } from '../sim/stranger';
import { WETNESS, applySurface, dressObject, surfaceKindForName } from './materials';
import { FinishPass, bloomFor, composerBytes, gradeFor, postPlan, underDistortionAmount } from './postprocessing';
import { SpringScalar, SpringVec3, cameraContextFor, cameraPlan, cameraShakeOffset, obstructionDistance, resolveBoom, smoothstep01, surfaceBlendStep, type CameraBox, type CameraCylinder } from './camera';

const asset = (p: string) => `./assets/${p}`;
const X_AXIS = new THREE.Vector3(1, 0, 0);


function scaleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9dfd2';
  g.fillRect(0, 0, 128, 128);
  g.lineWidth = 1.4;
  for (let y = 0; y < 128; y += 6) for (let x = 0; x < 128; x += 8) {
    const ox = (y / 6) % 2 ? 4 : 0;
    g.strokeStyle = 'rgba(70, 35, 25, 0.34)';
    g.beginPath();
    g.ellipse(x + ox, y, 2.6, 1.7, 0, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255, 246, 230, 0.20)';
    g.beginPath();
    g.ellipse(x + ox, y - 1, 2.2, 1.3, 0, Math.PI, Math.PI * 2);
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
  fps = 0;
  under = false;
  storm = false;
  moving = false;
  loadMs = 0;
  private gumBark: THREE.Texture | null = null;
  private barkNormal: THREE.Texture | null = null;
  private finish: FinishPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  postStats = { passes: 0, samples: 0, aoSamples: 0, bloom: false, fxaa: false, dof: 0, composerBytes: 0 };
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
  private poseBase = new Map<THREE.Object3D, THREE.Quaternion>();
  private kayak: THREE.Group | null = null;
  private paddle: THREE.Group | null = null;
  private paddleHome: { parent: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];
  private rod: THREE.Group | null = null;
  private mara: THREE.Group | null = null;
  private stranger: THREE.Group | null = null;
  private strangerMixer: THREE.AnimationMixer | null = null;
  private jettyObj: THREE.Object3D | null = null;
  private variantProps = new Map<string, THREE.Group>();
  private readonly estuaryDetail = new THREE.Group();
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private appliedLocation = '';
  private readonly fish = new Map<number, THREE.Object3D>();
  private readonly models = new Map<string, THREE.Object3D>();
  private lure = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe8c14a, roughness: .28, metalness: .65 }));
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
  private lookTargetYaw = 0; private lookTargetPitch = .22;
  private reducedMotionOverride: boolean | null = null;
  private readonly systemReducedMotion = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private readonly cameraPosSpring = new SpringVec3();
  private readonly cameraLookSpring = new SpringVec3();
  private readonly cameraFovSpring = new SpringScalar(55);
  private cameraBoom = 7;
  private underBlend = 0;
  private surfacePulse = 0;
  private lastUnderTarget = false;
  private travelUntil = 0;
  private cameraInitialised = false;
  cameraStats = { context: 'roam', fov: 55, boom: 7, desiredBoom: 7, obstruction: 0, underBlend: 0, surfacePulse: 0, reducedMotion: false, shake: 0 };
  private lastPhase = '';
  private reelAngle = 0;
  private reelSpeed = 0;
  private lastNibbleSeq = 0;
  private reflection: PlanarReflection | null = null;
  private frameCount = 0;
  private wakeAmt = 0;
  private paddleTimer = 0;
  private paddleSide = 1;
  private fightRippleTimer = 0;
  private lureRippleTimer = 0;
  private lastApproachSeq = 0; private lastHookSeq = 0; private lastRunSeq = 0;
  private lastLostSeq = 0; private lastLandedSeq = 0;
  private nibblePulse = 0;
  private lastKayakTransition = '';
  private lastFpsAt = 0;
  private hdri: Partial<Record<string, THREE.Texture>> = {};
  private readonly hdriLoading = new Set<string>();
  private envReady = false;
  private built = false;
  private mangroves: THREE.Object3D[] = [];
  private contactMat: THREE.MeshBasicMaterial | null = null;
  private contactFisher: THREE.Mesh | null = null;
  private contactKayak: THREE.Mesh | null = null;
  private contactGroup = new THREE.Group();
  private leafMats: THREE.MeshStandardMaterial[] = [];
  private vegetation: VegetationSystem | null = null;
  private life: LifeSystem | null = null;
  lifeStats: LifeStats | null = null;
  private boilAmt = 0;
  private readonly windTime = { value: 0 };
  private readonly windStrength = { value: 0 };
  /** Screenshot hold. Gameplay leaves this null. */
  hold: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null;
  /** Opt-in ?perf=1 readout for real-device measurement; null in normal play. */
  readonly perfEnabled = parsePerfFlag(new URLSearchParams(location.search).get('perf'));
  perfStats = { fps: 0, frameMsAvg: 0, frameMsP95: 0, quality: '', adaptiveScale: 1, pixelRatio: 1, buffer: [0, 0] as number[], drawCalls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0 };
  private readonly adaptive = new AdaptivePixelRatio();
  private perfOverlay: HTMLDivElement | null = null;
  private perfUpdatedAt = 0;
  private readonly frameSamples: number[] = [];
  private readonly mangroveMats = new Map<string, THREE.Material>();
  private readonly fishMats = new Map<string, THREE.MeshStandardMaterial>();
  private fightFish: THREE.Object3D | null = null;
  private fightFishName = '';
  private readonly fightFishPos = new THREE.Vector3();
  private strikePulse = 0;
  private landedAt = -1;
  private maraBones = new Map<string, THREE.Object3D>();
  private strangerBones = new Map<string, THREE.Object3D>();
  private readonly npcPoseBase = new Map<THREE.Object3D, THREE.Quaternion>();
  private lantern: THREE.Group | null = null;
  private lanternFlame: THREE.MeshStandardMaterial | null = null;
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpV3 = new THREE.Vector3();
  private readonly tmpV4 = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpE = new THREE.Euler();
  private readonly tmpDummy = new THREE.Object3D();
  private readonly fogAbove = new THREE.Fog(0xc4b496, 20, 140);
  private readonly fogUnder = new THREE.Fog(0x1a5552, 4.5, 26);
  /** Eased rain/cloud display values so weather fronts do not pop in one frame. */
  private rainBlend: number | null = null;
  private cloudBlend: number | null = null;
  private readonly underBg = new THREE.Color(0x163e42);

  constructor(
    private readonly host: HTMLElement,
    private readonly game: () => AdventureGame,
    savedQuality: QualityName | null = null,
  ) {
    const qname = parseQuality(new URLSearchParams(location.search).get('q'))
      ?? savedQuality
      ?? defaultQuality(host.clientWidth, matchMedia('(pointer: coarse)').matches);
    this.quality = QUALITY[qname];
    const t0 = performance.now();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality.name !== 'low', powerPreference: 'high-performance' });
    // Accumulate across composer passes; frame() resets before rendering.
    this.renderer.info.autoReset = false;
    this.applyPixelRatio();
    this.renderer.setSize(host.clientWidth, host.clientHeight);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(this.renderer.domElement);
    this.renderer.domElement.id = 'estuary';
    this.camera = new THREE.PerspectiveCamera(55, host.clientWidth / Math.max(1, host.clientHeight), .08, 260);
    this.scene.add(this.hemi, this.sun);
    this.applyShadowQuality();
    this.scene.add(this.sun.target);
    if (this.perfEnabled) {
      this.perfOverlay = document.createElement('div');
      this.perfOverlay.id = 'perf';
      this.perfOverlay.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;padding:6px 8px;border-radius:8px;background:rgba(10,20,18,.78);color:#d8efe8;font:12px/1.45 ui-monospace,monospace;white-space:pre;pointer-events:none';
      this.perfOverlay.textContent = 'perf…';
      document.body.appendChild(this.perfOverlay);
    }
    this.ready = this.build().then(() => { this.loadMs = performance.now() - t0; document.body.dataset.ready = '1'; });
    window.addEventListener('resize', () => this.resize());
    this.systemReducedMotion?.addEventListener?.('change', () => { this.cameraStats.reducedMotion = this.reducedMotion; });
  }

  private applyPixelRatio(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio * this.adaptive.scale);
    this.renderer.setPixelRatio(ratio);
    this.composer?.setPixelRatio(ratio);
    this.perfStats.pixelRatio = ratio;
    this.perfStats.adaptiveScale = this.adaptive.scale;
  }

  /** Tight, texel-snapped shadow camera: detail where the player is,
   *  soft PCF radius, no shimmer as the sun target follows. */
  private applyShadowQuality(): void {
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.sun.castShadow = this.quality.shadows;
    this.sun.shadow.mapSize.set(this.quality.shadowSize, this.quality.shadowSize);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    const e = this.quality.shadowExtent;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 110;
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -e;
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = e;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.radius = this.quality.shadowRadius;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.03;
  }

  setQuality(name: QualityName): void {
    this.quality = QUALITY[name];
    this.adaptive.reset();
    this.applyPixelRatio();
    this.applyShadowQuality();
    this.setupComposer();
    this.setupReflection();
    this.resize();
  }

  /** Planar scene reflection on medium+; phone-low uses the analytic
   *  sky/bank reflection in the shader and pays no extra pass. */
  private setupReflection(): void {
    this.reflection?.dispose();
    this.reflection = this.quality.reflectionSize > 0 ? new PlanarReflection(this.quality.reflectionSize) : null;
    if (this.waterMat) {
      this.waterMat.uniforms.uHasReflect.value = 0;
      this.waterMat.uniforms.uReflectBlur.value = this.quality.name === 'high' || this.quality.name === 'cinematic' ? 1 : 0;
      if (this.reflection) this.waterMat.uniforms.uReflect.value = this.reflection.target.texture;
    }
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
    const [sandD, sandN, sandR, mudD, mudN, grassD, barkD, dampD, gumD, leafD, barkN, mudR, dampN, dampR, gumN] = await Promise.all([
      loadTex('sand_diff'), loadTex('sand_nor'), loadTex('sand_rough'),
      loadTex('mud_diff'), loadTex('mud_nor'), loadTex('grass_diff'), loadTex('bark_diff'),
      loadTex('damp_diff'), loadTex('gum_diff'), loadTex('mangrove_leaf'),
      loadTex('bark_nor'), loadTex('mud_rough'), loadTex('damp_nor'), loadTex('damp_rough'), phone ? Promise.resolve(null) : loadTex('gum_nor'), // phone-low: bark normal covers gum, saves ~48 KB
    ]);
    for (const t of [sandD, sandN, sandR, mudD, mudN, grassD, barkD, dampD, gumD, leafD, barkN, mudR, dampN, dampR, gumN]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.quality.name === 'low' ? 2 : 8; }
    this.barkNormal = gumN ?? barkN;
    this.gumBark = gumD;
    this.scaleMap = scaleTexture();
    this.scene.add(this.terrain(sandD, sandN, sandR, mudD, mudN, grassD, dampD, mudR, dampR));
    this.scene.add(this.estuaryDetail);
    this.makeSky();
    this.makeWater(sandD, mudD);
    await this.loadModels();
    this.appliedLocation = ''; // re-apply variant now jetty/mara/kayak exist
    this.placeMangroves(barkD);
    // Phase 3: habitat-driven instanced vegetation + shoreline detail.
    const transforms: MangroveTransform[] = this.mangroves.map((t, i) => {
      const fringe = t.position.z < -14 || t.position.x > 18;
      return {
        x: t.position.x, z: t.position.z, y: t.position.y,
        scale: t.scale.y, rot: t.rotation.y, fringe,
        // Matches applyLocation's sparse keep-fraction exactly, so
        // augmentation never shows roots/canopy for a hidden tree.
        sparseVisible: fringe && i % Math.max(2, Math.round(1 / 0.14)) === 0,
      };
    });
    this.vegetation = new VegetationSystem(this.quality, transforms, barkD, leafD);
    this.scene.add(this.vegetation.group);
    this.makeContactShadows();
    this.makeWildlife();
    this.life = new LifeSystem(this.quality);
    this.scene.add(this.life.group);
    this.makeLocationProps();
    this.setupComposer();
    this.built = true;
    // First playable screen is up. Heavy scanned props and HDRIs stream in after.
    void this.streamDetail();
    this.lure.visible = false; this.scene.add(this.lure);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 9 }, () => new THREE.Vector3()));
    applySurface(this.lure.material as THREE.MeshStandardMaterial, 'metal', this.quality.name, { keepRoughness: true, dry: true });
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8efe8, transparent: true, opacity: .85 }));
    this.scene.add(this.line);
  }

  /** Cheap radial contact grounding for every tier (phone-low has no
   *  shadow map): fisher/kayak follow, Mara/stranger/mangroves/jetty static. */
  private makeContactShadows(): void {
    if (!this.quality.contactShadows) return;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(12,16,12,0.85)');
    grad.addColorStop(0.55, 'rgba(12,16,12,0.42)');
    grad.addColorStop(1, 'rgba(12,16,12,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.contactMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .42, depthWrite: false });
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const add = (x: number, z: number, sx: number, sz: number, yOff = .03): THREE.Mesh => {
      const m = new THREE.Mesh(geo, this.contactMat!);
      m.position.set(x, Math.max(ground(x, z), -0.05) + yOff, z);
      m.scale.set(sx, 1, sz); m.renderOrder = 2;
      this.contactGroup.add(m); return m;
    };
    this.contactFisher = add(0, 0, 1.55, 1.55);
    this.contactKayak = add(0, 0, 1.5, 4.2);
    if (this.mara) add(this.mara.position.x, this.mara.position.z, 1.1, 1.1);
    for (const tree of this.mangroves) add(tree.position.x, tree.position.z, 4.6, 4.6, .02);
    if (this.jettyObj) for (let i = 0; i < 6; i++) add(LANDMARKS.jetty.x, 2 + i * 2.2, 2.6, 1.6, .02);
    this.scene.add(this.contactGroup);
  }

  private terrain(sandD: THREE.Texture | null, sandN: THREE.Texture | null, sandR: THREE.Texture | null, mudD: THREE.Texture | null, mudN: THREE.Texture | null, grassD: THREE.Texture | null, dampD: THREE.Texture | null = null, mudR: THREE.Texture | null = null, dampR: THREE.Texture | null = null): THREE.Mesh {
    const w = WORLD.maxX - WORLD.minX, d = WORLD.maxZ - WORLD.minZ;
    // About one-metre spacing on low quality: coarser facets made the
    // shoreline slope read as a stepped cliff even where ground() was smooth.
    const seg = this.quality.name === 'low' ? 116 : 160;
    const geo = new THREE.PlaneGeometry(w, d, seg, Math.round(seg * .8));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position!;
    const col = new Float32Array(pos.count * 3);
    const uv = geo.attributes.uv!;
    const smooth = (edge0: number, edge1: number, value: number): number => {
      const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const mixColour = (a: number[], b: number[], t: number): number[] => a.map((v, i) => v + (b[i]! - v) * t);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (WORLD.minX + WORLD.maxX) / 2;
      const z = pos.getZ(i) + (WORLD.minZ + WORLD.maxZ) / 2;
      const y = ground(x, z) + fbm(x * .2, z * .2) * .04;
      pos.setXYZ(i, x, y, z);
      uv.setXY(i, x * .08, z * .08);
      // Blend the vertex colours through the wet-sand band instead of
      // switching at hard height thresholds, which drew a dark wall edge.
      const dry = z > 14 ? [.78, .66, .42] : z < -10 ? [.58, .48, .3] : [.72, .76, .46];
      let colour = mixColour([.58, .46, .3], dry, smooth(.08, .55, y));
      colour = mixColour([.42, .34, .22], colour, smooth(-.22, .02, y));
      colour = mixColour([.42, .36, .24], colour, smooth(-.65, -.25, y));
      col[i * 3] = colour[0]!; col[i * 3 + 1] = colour[1]!; col[i * 3 + 2] = colour[2]!;
      // Baked vertex AO: hollows and the wet band sit darker, crests catch light.
      const lap = (ground(x + 1.6, z) + ground(x - 1.6, z) + ground(x, z + 1.6) + ground(x, z - 1.6)) / 4 - y;
      const ao = clamp(1 - lap * .55, .68, 1.06) * (y < .3 ? .9 : 1);
      colour[0] *= ao; colour[1] *= ao; colour[2] *= ao;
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
        shader.uniforms.uMudRough = { value: mudR ?? sandR ?? mudTex };
        shader.uniforms.uDampRough = { value: dampR ?? sandR ?? dampTex };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform sampler2D uMud; uniform sampler2D uGrass; uniform sampler2D uDamp; uniform sampler2D uMudRough; uniform sampler2D uDampRough;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            float wetBand = smoothstep(1.05, 0.18, vWPos.y) * smoothstep(-0.22, 0.02, vWPos.y);
            float mudBand = smoothstep(-0.08, -0.75, vWPos.y);
            float grassBand = smoothstep(20.0, 24.5, vWPos.z) * smoothstep(0.35, 0.85, vWPos.y);
            vec3 mudC = texture2D(uMud, vMapUv * 1.4).rgb;
            vec3 grassC = texture2D(uGrass, vMapUv * 1.8).rgb;
            vec3 dampC = texture2D(uDamp, vMapUv * 1.15).rgb;
            diffuseColor.rgb = mix(diffuseColor.rgb, mudC * 0.72, mudBand * 0.72);
            // Intertidal mudflat: broad damp flat between wet band and channel,
            // broken by the mud texture so it never reads as a painted stripe.
            float flatBand = smoothstep(0.55, 0.12, vWPos.y) * smoothstep(-0.55, -0.08, vWPos.y);
            float flatNoise = texture2D(uMud, vMapUv * 0.37).g;
            diffuseColor.rgb = mix(diffuseColor.rgb, mudC * vec3(0.62, 0.55, 0.42), flatBand * (0.35 + flatNoise * 0.45));
            diffuseColor.rgb = mix(diffuseColor.rgb, dampC * vec3(0.48, 0.40, 0.27), wetBand * 0.82);
            diffuseColor.rgb = mix(diffuseColor.rgb, grassC * vec3(0.72, 0.86, 0.55), grassBand * 0.62);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            {
              float wetBandR = smoothstep(1.05, 0.18, vWPos.y) * smoothstep(-0.22, 0.02, vWPos.y);
              float mudBandR = smoothstep(-0.08, -0.75, vWPos.y);
              float mudRough = texture2D(uMudRough, vMapUv * 1.4).g;
              float dampRough = texture2D(uDampRough, vMapUv * 1.15).g;
              roughnessFactor = mix(roughnessFactor, mudRough, mudBandR * 0.8);
              roughnessFactor = mix(roughnessFactor, dampRough * 0.55, wetBandR * 0.85);
            }`);
      };
    }
    // Phase 4: wetness/algae/salt + detail AO + distance normal fade
    // over the photo maps (sand albedo/normal/roughness stay primary).
    applySurface(mat, 'sand', this.quality.name, { keepRoughness: true, repeat: 90 });
    this.terrainMat = mat;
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
      uniforms: { uTop: { value: new THREE.Color(0x2f6eae) }, uHorizon: { value: new THREE.Color(0xd7c4a4) }, uSun: { value: new THREE.Vector3(0.3, 0.6, 0.2) }, uTime: { value: 0 }, uCloud: { value: 0.35 }, uNight: { value: 0 }, uCloudColor: { value: new THREE.Color(0.93, 0.94, 0.95) }, uSunColor: { value: new THREE.Color(1, .84, .5) }, uWind: { value: new THREE.Vector2(0.6, 0.8) } },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform float uTime; uniform float uCloud; uniform float uNight; uniform vec3 uCloudColor; uniform vec3 uSunColor; uniform vec2 uWind; varying vec3 vP;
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
          col += uSunColor * sun * 2.4 * (1.0 - uNight);
          col += uSunColor * glow * 0.30 * (1.0 - uNight);
          // Atmospheric haze band: distant vegetation melts into the horizon.
          col = mix(uHorizon, col, smoothstep(-0.02, 0.16, dir.y));
          float moon = pow(max(dot(dir, normalize(vec3(-uSun.x, abs(uSun.y) * 0.4 + 0.35, -uSun.z))), 0.0), 420.0);
          col += vec3(0.75, 0.82, 0.95) * moon * uNight * 1.4 * (1.0 - uCloud * 0.85);
          vec2 starUv = dir.xz / max(0.2, dir.y + 0.15);
          vec2 starCell = floor(starUv * 90.0);
          vec2 starF = fract(starUv * 90.0) - 0.5;
          float star = step(0.985, hash(starCell)) * smoothstep(0.18, 0.02, length(starF)) * smoothstep(0.12, 0.45, dir.y);
          col += vec3(0.82, 0.88, 1.0) * star * uNight * 0.85 * (1.0 - uCloud * 0.9);
          vec2 cuv = dir.xz / max(0.12, dir.y + 0.28) * 1.8 + uWind * uTime * 0.008;
          float n = noise(cuv) * 0.55 + noise(cuv * 2.3) * 0.3 + noise(cuv * 5.1) * 0.15;
          float clouds = smoothstep(0.48, 0.7, n) * smoothstep(0.02, 0.22, dir.y) * uCloud;
          vec3 cloudCol = mix(uCloudColor, uHorizon, 0.25);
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
    const rippleKinds = new Array(8).fill(0);
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uChop: { value: 1 }, uTide: { value: 0 }, uFlow: { value: 0 },
        uWindDir: { value: new THREE.Vector2(0.6, 0.8) }, uWindSpeed: { value: 0.4 },
        uDeep: { value: new THREE.Color(0x0c3a3c) }, uShallow: { value: new THREE.Color(0xb7c878) },
        uSunDir: { value: new THREE.Vector3(.3, .8, .4) }, uSky: { value: new THREE.Color(0x6f93b0) },
        uSkyTop: { value: new THREE.Color(0x2a66b8) }, uSunColor: { value: new THREE.Color(0xffe2b0) },
        uHorizon: { value: new THREE.Color(0xc4b496) }, uFogColor: { value: new THREE.Color(0xc4b496) },
        uFogNear: { value: 50 }, uFogFar: { value: 200 },
        uSunI: { value: 1 }, uCloud: { value: 0.4 },
        uTurbidity: { value: 0.55 }, uFoamAmt: { value: 0.55 }, uFlowAmt: { value: 0.7 },
        uCausticAmt: { value: 0.55 }, uBankAmt: { value: 0.75 },
        uReflect: { value: nrm }, uHasReflect: { value: 0 }, uReflectBlur: { value: 0 },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uWake: { value: new THREE.Vector4(0, 0, 0, -1) }, uWakeAmt: { value: 0 },
        uLight: { value: 1 }, uRain: { value: 0 }, uUnder: { value: 0 }, uNight: { value: 0 }, uWarm: { value: 0 },
        uNrm: { value: nrm },
        uGround: { value: this.groundMap() }, uSand: { value: sand }, uMud: { value: mud },
        uEnv: { value: nrm }, uHasEnv: { value: 0 },
        uRipple: { value: ripples }, uRippleKind: { value: rippleKinds },
      },
      vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(150, 130, this.quality.waterDetail, Math.round(this.quality.waterDetail * .8)), this.waterMat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
    this.setupReflection();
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
          // Close-up dressing: hull/deck/wetline/seat contrast so the kayak
          // does not read as a glossy orange slab (Task 5).
          const deckMat = new THREE.MeshStandardMaterial({ name: 'deckTop', color: KAYAK_CLOSEUP.deckColor, roughness: KAYAK_CLOSEUP.deckRoughness, metalness: 0.02 });
          g.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            if (mesh.name === 'deck') mesh.material = deckMat;
            if (mesh.name === 'backrest') mesh.scale.y *= KAYAK_CLOSEUP.backrestScaleY;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (!mat?.color) return;
            if (mat.name === 'hull') { mat.color.set(KAYAK_CLOSEUP.hullColor); mat.roughness = KAYAK_CLOSEUP.hullRoughness; mat.metalness = 0.02; }
            if (mat.name === 'wet') { mat.color.set(KAYAK_CLOSEUP.wetColor); mat.roughness = KAYAK_CLOSEUP.wetRoughness; mat.metalness = 0.02; }
            if (mat.name === 'seat') { mat.color.set(KAYAK_CLOSEUP.seatColor); mat.roughness = KAYAK_CLOSEUP.seatRoughness; }
            if (mat.name === 'paddle') { mat.color.set(KAYAK_CLOSEUP.paddleColor); mat.roughness = KAYAK_CLOSEUP.paddleRoughness; }
          });
          dressObject(g.scene, this.quality.name, 'plastic');
          this.scene.add(g.scene);
          this.bindPaddle(g.scene);
        }
        else if (n === 'rod') { dressObject(g.scene, this.quality.name, 'carbon'); this.rod = g.scene; }
        else if (n === 'jetty') {
          dressObject(g.scene, this.quality.name, 'timber');
          g.scene.position.set(LANDMARKS.jetty.x, 0, 6);
          this.jettyObj = g.scene;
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
          delete m.userData.surfKind; // clone loses onBeforeCompile; redress below
          if (m.name === 'shirt') m.color.set(0x8a3d4a);
          if (m.name === 'hat') m.color.set(0x6a4030);
          return m;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
      });
    } else this.mara = this.makePerson(0x8a3d4a);
    dressObject(this.mara, this.quality.name);
    this.mara.traverse((o) => { if (o.name) this.maraBones.set(o.name, o); });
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
    this.buildStranger();
    this.attachRod();
  }

  /**
   * The mysterious stranger (Task 11): the fisher rig re-dressed in a dark
   * coat and wide hat, a little taller, with a lit lantern and bucket at
   * his feet and his own rod resting toward the water. No new model or
   * texture downloads, so phone-low size/perf are unchanged. Visibility is
   * driven per frame by the sim's dusk/night + Saltwake-only rule.
   */
  private buildStranger(): void {
    if (this.fisher) {
      this.stranger = cloneSkinned(this.fisher) as THREE.Group;
      const dress: Record<string, number> = {
        shirt: 0x22392e, hat: 0x1e1a14, shorts: 0x2c2620, vest: 0x17130f,
        skin: 0x7a4e34, hair: 0x9a938a, shoe: 0x14100c, bag: 0x241a10,
      };
      this.stranger.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tint = (raw: THREE.Material) => {
          const m = (raw as THREE.MeshStandardMaterial).clone();
          delete m.userData.surfKind;
          const hex = dress[m.name];
          if (hex) m.color.set(hex);
          return m;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
      });
      const idleClip = this.actions.get('idle')?.getClip();
      if (idleClip) {
        this.strangerMixer = new THREE.AnimationMixer(this.stranger);
        const action = this.strangerMixer.clipAction(idleClip);
        action.timeScale = .7; // slower, older sway
        action.play();
        this.strangerMixer.update(0);
      }
    } else {
      this.stranger = this.makePerson(0x22392e);
    }
    dressObject(this.stranger, this.quality.name);
    const g = this.stranger;
    g.scale.setScalar(1.06);
    g.position.set(STRANGER.x, ground(STRANGER.x, STRANGER.z), STRANGER.z);
    g.rotation.y = STRANGER.yaw;
    // Long coat and grey beard: a silhouette you can pick out at dusk
    // before you ever read a prompt.
    const coat = new THREE.Mesh(
      new THREE.CylinderGeometry(.24, .36, .95, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1d2f26, roughness: .85, side: THREE.DoubleSide }),
    );
    coat.position.y = .72;
    g.add(coat);
    const beard = new THREE.Mesh(
      new THREE.ConeGeometry(.09, .34, 8),
      new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: .9 }),
    );
    beard.position.set(0, 1.28, .13);
    beard.rotation.x = Math.PI;
    g.add(beard);
    // Lantern: emissive amber core in a dark cage. No extra light source,
    // so the phone-low frame cost stays where Task 4 left it.
    const lantern = new THREE.Group();
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(.09, .11, .26, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: .6, side: THREE.DoubleSide }),
    );
    cage.position.y = .16;
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(.08, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffb84d, emissive: 0xff9a2a, emissiveIntensity: 3.2, roughness: .4 }),
    );
    flame.position.y = .16;
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(.12, .09, 8),
      new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: .6 }),
    );
    cap.position.y = .33;
    lantern.add(cage, flame, cap);
    this.lantern = lantern;
    this.lanternFlame = flame.material as THREE.MeshStandardMaterial;
    lantern.position.set(.55, 0, .38);
    lantern.scale.setScalar(1.35);
    g.add(lantern);
    // Bait bucket at his other foot.
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(.17, .13, .3, 10),
      new THREE.MeshStandardMaterial({ color: 0x3a4a52, roughness: .55 }),
    );
    bucket.position.set(-.5, .15, .22);
    g.add(bucket);
    // His rod, resting angled toward the water (clone of the player's rod
    // model when it loaded; a plain tapered cylinder otherwise).
    const rodSrc = this.models.get('rod');
    const rod = rodSrc ? rodSrc.clone(true) : new THREE.Mesh(
      new THREE.CylinderGeometry(.008, .02, 2.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: .5 }),
    );
    rod.position.set(.28, .95, .3);
    rod.rotation.set(-.85, 0, -.18);
    g.add(rod);
    g.traverse((o) => { if (o.name) this.strangerBones.set(o.name, o); });
    g.visible = false; // frame() shows him only at dusk/night at Saltwake
    this.scene.add(g);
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
    for (const name of ['shaft', 'bladeA', 'bladeB', 'ferruleA', 'ferruleB']) {
      const bit = kayak.getObjectByName(name);
      if (!bit || !bit.parent) continue;
      this.paddleHome.push({ parent: bit.parent, pos: bit.position.clone(), quat: bit.quaternion.clone() });
      this.paddle.add(bit);
    }
    // Recenter so the shaft middle sits on the paddle origin and can follow the hands.
    const shaft = this.paddle.getObjectByName('shaft');
    const bladeA = this.paddle.getObjectByName('bladeA');
    const bladeB = this.paddle.getObjectByName('bladeB');
    const ferruleA = this.paddle.getObjectByName('ferruleA');
    const ferruleB = this.paddle.getObjectByName('ferruleB');
    if (shaft) shaft.position.set(0, 0, 0);
    if (bladeA) bladeA.position.set(1.12, 0, 0);
    if (bladeB) bladeB.position.set(-1.12, 0, 0);
    if (ferruleA) ferruleA.position.set(.98, 0, 0);
    if (ferruleB) ferruleB.position.set(-.98, 0, 0);
    // The authored shaft/blades read as a hairline at play distance. Thicken
    // only the cross-section; paddle length and grip positions stay put.
    this.paddle.scale.set(1, KAYAK_CLOSEUP.paddleThickness, KAYAK_CLOSEUP.paddleThickness);
    this.scene.add(this.paddle);
  }

  private posePaddle(g: AdventureGame): void {
    if (!this.paddle || !this.kayak) return;
    // Cockpit pose: laid across the seat wherever the kayak was left.
    const home = this.paddleHome.find((h) => h.parent)?.pos;
    const cockpitPos = home ? this.tmpV.copy(home) : this.tmpV.set(0, 0.34, -0.22);
    this.kayak.localToWorld(cockpitPos);
    const cockpitQuat = this.tmpQ.copy(this.kayak.quaternion);

    // Hand pose: shaft through both hand origins, with the stroke tilt kept
    // but bounded so a blade cannot swing through the hat.
    const handPos = this.tmpV2.copy(cockpitPos);
    const handQuat = this.tmpQ2.copy(cockpitQuat);
    if (this.leftHand && this.rightHand) {
      const left = this.tmpV3;
      this.leftHand.getWorldPosition(left);
      this.rightHand.getWorldPosition(handPos); // right hand, for now
      const dir = this.tmpV4.copy(handPos).sub(left);
      if (dir.lengthSq() < 0.0025) dir.set(Math.cos(g.yaw), 0, -Math.sin(g.yaw));
      dir.normalize();
      dir.y = clamp(dir.y, -.38, .38);
      dir.normalize();
      handQuat.setFromUnitVectors(X_AXIS, dir);
      handPos.add(left).multiplyScalar(0.5); // midpoint of the hands
    }

    // Blend between cockpit and hands through entry/exit so the paddle is
    // picked up and put down instead of snapping or being left behind.
    const fishing = g.phase === 'charging' || g.phase === 'flying' || g.phase === 'present' || g.phase === 'bite' || g.phase === 'fight';
    let handWeight = g.mode === 'kayak' && !fishing ? 1 : 0;
    if (g.kayakTransition) {
      const p = g.kayakTransitionProgress;
      const blend = clamp((p - .3) / .4, 0, 1);
      const eased = blend * blend * (3 - 2 * blend);
      handWeight = g.kayakTransition.kind === 'enter' ? eased : 1 - eased;
    }
    this.paddle.position.copy(cockpitPos).lerp(handPos, handWeight);
    this.paddle.quaternion.copy(cockpitQuat).slerp(handQuat, handWeight);
    this.paddle.visible = true;
  }

  private tintFisher(root: THREE.Object3D): void {
    const colors: Record<string, number> = {
      skin: 0x8d5a3c, shirt: 0x2f7d8c, shorts: 0x7a6238, hat: 0xa87f42,
      vest: 0xd8c84a, shoe: 0x2a2118, hair: 0x1c120c, bag: 0x4a3420,
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const paint = (raw: THREE.Material) => {
        const m = raw as THREE.MeshStandardMaterial;
        if (!m?.color) return raw;
        const hex = colors[m.name];
        if (hex) m.color.set(hex);
        const kind = surfaceKindForName(m.name);
        if (kind) applySurface(m, kind, this.quality.name);
        else { m.roughness = Math.max(m.roughness ?? 0.6, 0.55); m.envMapIntensity = 0.55; }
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
      // Lean toward the channel/light gap, not a uniform planted tilt.
      const lean = 0.03 + ((i * 13) % 7) * 0.012;
      tree.rotation.z = (x < 0 ? lean : -lean) + ((i % 7) - 3) * 0.018;
      tree.rotation.x = (z < -14 ? lean * 0.7 : -lean * 0.4);
      tree.userData.baseTilt = tree.rotation.z;
      tree.userData.swayPhase = i * 1.37;
      const tall = kind === 3 ? 0.55 + (i % 5) * 0.09 : 0.68 + ((i * 17) % 13) * 0.075;
      tree.scale.set(tall * (0.76 + (i % 5) * 0.11), tall * (kind === 2 ? 0.82 : 0.9 + (i % 4) * 0.07), tall * (0.78 + (i % 6) * 0.08));
      this.dressMangrove(tree, bark, i);
      this.scene.add(tree); this.mangroves.push(tree); n++;
    }
    for (let i = 0; i < 12; i++) {
      const src = proto[i % 4];
      const tree = src ? src.clone(true) : this.fallbackMangrove();
      tree.position.set(16 + (i % 6) * 2.2, ground(16, -16), -15 - Math.floor(i / 6) * 2.4);
      tree.scale.set(0.95 + (i % 3) * 0.14, 1.0 + (i % 4) * 0.09, 0.92 + (i % 5) * 0.07); tree.rotation.y = i * 2.3; tree.userData.baseTilt = ((i % 5) - 2) * 0.02; tree.userData.swayPhase = i * 1.9;
      this.dressMangrove(tree, bark, i + 3);
      this.scene.add(tree); this.mangroves.push(tree);
    }
    const fringe = this.quality.name === 'low' ? 10 : 18;
    for (let i = 0; i < fringe; i++) {
      const x = -36 + i * 4.1 + Math.sin(i * 7.3) * 1.1;
      const z = -11.5 - (i % 3) * 1.4 + Math.cos(i * 5.1) * 0.7;
      if (ground(x, z) < -0.2) continue;
      const src = proto[i % 4];
      const tree = src ? src.clone(true) : this.fallbackMangrove();
      tree.position.set(x, ground(x, z), z);
      tree.rotation.y = i * 0.9;
      tree.scale.set(0.92 + (i % 4) * 0.13, 1.02 + (i % 3) * 0.1, 0.9 + (i % 5) * 0.08); tree.userData.baseTilt = ((i % 7) - 3) * 0.016; tree.userData.swayPhase = i * 1.53;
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
      tree.scale.set(0.5 + (i % 3) * 0.08, 0.52 + (i % 4) * 0.06, 0.5 + (i % 5) * 0.05); tree.userData.baseTilt = ((i % 5) - 2) * 0.03; tree.userData.swayPhase = i * 2.1;
      this.dressMangrove(tree, bark, i + 4);
      this.scene.add(tree); this.mangroves.push(tree);
    }
  }
  private dressMangrove(tree: THREE.Object3D, bark: THREE.Texture | null, i: number): void {
    tree.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material;
      const mats = (Array.isArray(src) ? src : [src]).map((raw) => {
        // Share dressed materials across trees: cloning per tree created
        // ~400 unique materials for 68 mangroves and thrashed GPU state.
        const greens = [0xd7efc4, 0xc5e6b0, 0xe4f2cc, 0xb7dc9a, 0xcfe8b4, 0xa9d18e, 0xe9f4d2];
        const leaf = raw.name === 'leaf' || raw.name === 'leaf2' || raw.name === 'leaf3';
        const role = mesh.name || 'bark';
        const key = raw.uuid + ':' + role + ':' + (leaf ? (i + raw.name.length) % greens.length : 0);
        const cached = this.mangroveMats.get(key);
        if (cached) return cached;
        const m = (raw as THREE.MeshStandardMaterial).clone();
        const barkMap = this.gumBark ?? bark;
        if (barkMap && m.name === 'bark') { m.map = barkMap; if (this.barkNormal) m.normalMap = this.barkNormal; m.color.set(0x9a7450); m.roughness = 0.86; }
        if (m.name === 'bark') {
          // Roots/pegs/aerial drops sit in the tide: darker, wetter,
          // waterline-stained by world height in the shader.
          if (role === 'roots' || role === 'pegs' || role === 'aerial' || role === 'stems') {
            m.color.set(0x6e5138); m.roughness = 0.94;
          }
          applyWaterline(m);
          applySurface(m, 'bark', this.quality.name, { keepRoughness: true });
        }
        if (leaf) {
          m.color.set(greens[(i + m.name.length) % greens.length]!);
          m.roughness = .62; m.side = THREE.DoubleSide;
          m.metalness = 0;
          m.transparent = true;
          m.alphaTest = 0.35;
          // Canopy translucency fake: sun through leaves glows green-gold.
          m.emissive.set(0x2e5c1e); m.emissiveIntensity = .18;
          applyWind(m, this.windTime, this.windStrength, 3.2);
          applySurface(m, 'leaf', this.quality.name, { keepRoughness: true });
          this.leafMats.push(m);
          m.depthWrite = true;
        }
        this.mangroveMats.set(key, m);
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
    const wood = applySurface(new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: .9 }), 'timber', this.quality.name);
    const rock = applySurface(new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: .85 }), 'rock', this.quality.name);
    // Phone-low tier: the scanned trunk/rock/branches are 1.87 MB of late
    // download and ~843k scene triangles for background props. Low uses the
    // existing simple fallbacks instead; medium+ keeps the scanned models.
    const scanned = this.quality.name !== 'low';
    let trunk: THREE.Object3D | null = null;
    let grass: THREE.Object3D | null = null;
    let grassAlpha: THREE.Texture | null = null;
    if (scanned) try { trunk = (await loader.loadAsync(asset('models/trunk/dead_tree_trunk_1k.glb'))).scene; } catch { trunk = null; }
    // Phone-low also skips the 526 KB grass model + alpha map; the reed
    // planes below carry the shoreline vegetation at that tier.
    if (scanned) try {
      grass = (await loader.loadAsync(asset('models/grass/grass_medium_01_1k.glb'))).scene;
      const keep = grass.children.find((c) => c.name.includes('small_a')) ?? grass.children[0];
      for (const child of [...grass.children]) if (child !== keep) grass.remove(child);
      if (keep) keep.position.set(0, 0, 0);
    } catch { grass = null; }
    if (grass) try { grassAlpha = await new THREE.TextureLoader().loadAsync(asset('models/grass/textures/grass_alpha_1k.webp')); } catch { grassAlpha = null; }
    if (trunk) {
      dressObject(trunk, this.quality.name, 'timber');
      trunk.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
      for (let i = 0; i < 6; i++) {
        const log = trunk.clone(true);
        const x = -18 + i * 1.6, z = 16.4 + (i % 3) * .55;
        log.rotation.y = i * .8;
        log.scale.setScalar(.55 + (i % 3) * .1);
        const box = new THREE.Box3().setFromObject(log);
        log.position.set(x, ground(x, z) - box.min.y, z);
        this.estuaryDetail.add(log);
      }
    } else {
      for (let i = 0; i < 8; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(.08, .12, 1.6, 8), wood);
        log.rotation.z = Math.PI / 2; log.rotation.y = i;
        const x = -8 + i * 2.4, z = 16.4;
        log.position.set(x, ground(x, z) + .08, z);
        this.estuaryDetail.add(log);
      }
    }
    let scannedRock: THREE.Object3D | null = null;
    if (scanned) try { scannedRock = (await loader.loadAsync(asset('models/rock_07/rock_07_1k.glb'))).scene; } catch { scannedRock = null; }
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
          if (mat?.isMeshStandardMaterial) applySurface(mat, 'rock', this.quality.name, { keepRoughness: true });
        });
        this.estuaryDetail.add(r);
      } else {
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(.18 + (i % 3) * .08, 1), rock);
        r.scale.y = .55;
        r.position.set(x, ground(x, z) + .06, z); r.rotation.y = i; this.estuaryDetail.add(r);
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
        this.estuaryDetail.add(gclump);
      }
    }
    // Reeds/mud/shells are instanced habitat detail now (vegetation.ts).
    const grassN = this.quality.name === 'low' ? 0 : 24;
    for (let i = 0; i < grassN; i++) {
      const x = -28 + (i * 1.55) % 56, z = 12.4 + (i % 8) * .42;
      if (depthAt(x, z, 0) > .42) continue;
      if (grass && i % 3 !== 0) {
        const g = grass.clone(true);
        g.position.set(x, ground(x, z), z);
        g.rotation.y = i * 0.7;
        g.scale.set(0.9 + (i % 4) * 0.18, 0.85 + (i % 5) * 0.16, 0.9 + (i % 3) * 0.14);
        g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { const mat = mesh.material as THREE.MeshStandardMaterial; if (mat) { mat.side = THREE.DoubleSide; if (grassAlpha) { mat.alphaMap = grassAlpha; mat.transparent = true; mat.alphaTest = .4; } } } });
        this.estuaryDetail.add(g);
      }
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
          this.estuaryDetail.add(plant);
        }
      } catch { /* shrubs stay optional */ }
    }
    try {
      if (!scanned) throw new Error('low tier: simple driftwood');
      const branches = (await loader.loadAsync(asset('models/dry_branches/dry_branches_medium_01_1k.glb'))).scene;
      for (let i = 0; i < 5; i++) {
        const piece = branches.clone(true);
        const x = -10 + i * 3.4, z = 16.8 + (i % 2) * 0.7;
        piece.position.set(x, ground(x, z), z);
        piece.rotation.y = i * 0.9;
        piece.scale.setScalar(0.55 + (i % 3) * 0.08);
        piece.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = this.quality.shadows; m.receiveShadow = true; } });
        this.estuaryDetail.add(piece);
      }
    } catch {
      // Simple driftwood sticks on low (and if the scanned model fails).
      for (let i = 0; i < 5; i++) {
        const x = -10 + i * 3.4, z = 16.8 + (i % 2) * 0.7;
        const piece = new THREE.Mesh(new THREE.CylinderGeometry(.035, .055, 1.5, 6), wood);
        piece.rotation.z = Math.PI / 2; piece.rotation.y = i * 0.9;
        piece.position.set(x, ground(x, z) + .06, z);
        this.estuaryDetail.add(piece);
      }
    }
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x4a5c42, roughness: 1 });
    const hill = new THREE.Mesh(new THREE.SphereGeometry(22, 16, 10), hillMat);
    hill.scale.set(2.8, .42, 1.1); hill.position.set(4, 1.2, -78); this.estuaryDetail.add(hill);
    const hill2 = hill.clone(); hill2.position.set(-34, 0.8, -72); hill2.scale.set(1.9, .32, .9); this.estuaryDetail.add(hill2);
    const hill3 = hill.clone(); hill3.position.set(36, 0.6, -74); hill3.scale.set(1.5, .26, .7); this.estuaryDetail.add(hill3);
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
    this.estuaryDetail.add(this.debris);
    const rainCount = this.quality.name === 'low' ? 700 : 1400;
    const rainGeo = new THREE.BufferGeometry();
    const rp = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - .5) * 36, y = Math.random() * 14, z = (Math.random() - .5) * 36;
      rp[i * 6] = x; rp[i * 6 + 1] = y; rp[i * 6 + 2] = z;
      rp[i * 6 + 3] = x + 0.09; rp[i * 6 + 4] = y - 0.48; rp[i * 6 + 5] = z;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xc7dbe6, transparent: true, opacity: .42, depthWrite: false }));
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
      this.estuaryDetail.add(crab);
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

  private async streamDetail(): Promise<void> {
    await this.loadLateFish();
    await this.scatterProps();
    if (this.quality.hdri) {
      const first = lightingFor(this.game().clock.hour, this.game().clock.weather).hdri;
      // Only the current HDRI streams in (~0.3-0.44 MB); the other three
      // (~1 MB) load lazily if the clock/weather reaches them.
      await this.loadHdri(first);
    }
  }

  private async loadHdri(only?: 'day' | 'sunset' | 'night' | 'overcast'): Promise<void> {
    const loader = new RGBELoader();
    const names = only ? [only] : (['day', 'sunset', 'night', 'overcast'] as const);
    for (const name of names) {
      if (this.hdri[name] || this.hdriLoading.has(name)) continue;
      this.hdriLoading.add(name);
      try {
        const tex = await loader.loadAsync(asset(`hdri/${name}.hdr`));
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.hdri[name] = tex;
      } catch { /* procedural sky remains */ } finally { this.hdriLoading.delete(name); }
    }
    this.envReady = !!(this.hdri.day || this.hdri.sunset || this.hdri.night || this.hdri.overcast);
  }

  private setupComposer(): void {
    // Dispose the previous chain so quality switches do not leak targets.
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
    }
    const plan = postPlan(this.quality.name);
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    const target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: plan.samples,
      depthTexture,
    });
    const c = new EffectComposer(this.renderer, target);
    c.setPixelRatio(this.renderer.getPixelRatio());
    c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.finish = new FinishPass();
    this.finish.uniforms.uAoSamples.value = plan.aoSamples;
    this.finish.uniforms.uAoIntensity.value = plan.aoIntensity;
    this.finish.uniforms.uAoRadius.value = plan.aoRadius;
    this.finish.uniforms.uNear.value = this.camera.near;
    this.finish.uniforms.uFar.value = this.camera.far;
    c.addPass(this.finish);
    this.bloom = plan.bloom
      ? new UnrealBloomPass(new THREE.Vector2(w, h), .04, .2, 1.1)
      : null;
    if (this.bloom) c.addPass(this.bloom);
    c.addPass(new OutputPass());
    // No FXAA: captures showed it softened phone-low leaves/rod more
    // than aliasing hurt. Medium+ uses MSAA on the scene target.
    this.composer = c;
    this.postStats = {
      passes: c.passes.length,
      samples: plan.samples,
      aoSamples: plan.aoSamples,
      bloom: plan.bloom,
      fxaa: plan.fxaa,
      dof: plan.dof,
      composerBytes: composerBytes(w, h, this.renderer.getPixelRatio(), plan.bloom),
    };
  }

  private poseRod(g: AdventureGame, gy: number): void {
    if (!this.rod) return;
    // Fishing from the kayak shows the rod too; it used to vanish in kayak
    // mode while the sim happily cast, fought and landed fish invisibly.
    const fishing = g.phase === 'charging' || g.phase === 'flying' || g.phase === 'present' || g.phase === 'bite' || g.phase === 'fight';
    this.rod.visible = !g.kayakTransition && (g.mode === 'foot' || fishing);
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
        const y = 0.3 + Math.sin(reelAngle) * 0.055;
        const z = Math.cos(reelAngle) * 0.055;
        handle.position.set(0.12, y, z);
        knob.position.set(0.155, y, z);
      }
    }
    if (spool) spool.rotation.x = reelAngle ?? 0;
    if (this.rightHand) {
      const hand = this.tmpV;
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
    const q = this.tmpQ;
    const e = this.tmpE;
    // Restore last frame's pre-offset quaternions first. Bones the clip
    // does not track are not reset by the mixer, so multiplying offsets
    // on every frame accumulated into a progressive hunch/twist — a big
    // part of why reeling looked unnatural the longer it was held.
    for (const [bone, base] of this.poseBase) bone.quaternion.copy(base);
    this.poseBase.clear();
    for (const [name, offset] of Object.entries(this.fisherPose.offsets)) {
      // GLTFLoader sanitises dotted bone names: upper.L arrives as upperL.
      const bone = this.fisherBones.get(name) ?? this.fisherBones.get(name.replace('.', ''));
      if (!bone || !offset) continue;
      if (!this.poseBase.has(bone)) this.poseBase.set(bone, bone.quaternion.clone());
      e.set(offset[0], offset[1], offset[2]);
      q.setFromEuler(e);
      bone.quaternion.multiply(q);
    }
  }

  private applyNpcOffsets(bones: Map<string, THREE.Object3D>, offsets: FisherPose['offsets']): void {
    // Set from the captured idle base each frame: bounded, no accumulation,
    // and no dependence on which bones the idle clip tracks.
    for (const [name, offset] of Object.entries(offsets)) {
      const bone = bones.get(name) ?? bones.get(name.replace('.', ''));
      if (!bone || !offset) continue;
      if (!this.npcPoseBase.has(bone)) this.npcPoseBase.set(bone, bone.quaternion.clone());
      bone.quaternion.copy(this.npcPoseBase.get(bone)!);
      this.tmpE.set(offset[0], offset[1], offset[2]);
      this.tmpQ.setFromEuler(this.tmpE);
      bone.quaternion.multiply(this.tmpQ);
    }
  }

  private fishModel(name: string): THREE.Object3D {
    const visual = speciesVisual(name);
    const src = this.models.get(visual.model);
    if (src) {
      const cloned = src.clone(true);
      const detail: THREE.Object3D[] = [];
      // Per-fish animation state. Materials stay shared per species; each
      // mesh's onBeforeRender writes this fish's phase/turn/gill into the
      // shared shader uniforms immediately before its draw.
      const anim = { phase: Math.random() * Math.PI * 2, gill: 0, turn: 0, effort: 0 };
      cloned.userData.visual = visual;
      cloned.userData.anim = anim;
      cloned.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const matName = (mesh.material as THREE.Material)?.name ?? '';
        if (['eye', 'iris', 'white', 'mouth', 'gill', 'gill.001', 'gillrim', 'tooth'].includes(matName)) detail.push(mesh);
        if (matName === 'eye' || matName === 'iris' || matName === 'white') mesh.scale.multiplyScalar(visual.eyeScale);
        if (mesh.name === 'dorsal') mesh.scale.y *= visual.dorsalScaleY;
        if (mesh.name === 'anal') mesh.scale.y *= visual.analScaleY;
        if (mesh.name === 'pectL' || mesh.name === 'pectR') mesh.scale.multiplyScalar(visual.pectoralScale);
        const raw = mesh.material as THREE.MeshStandardMaterial;
        if (!raw?.isMeshStandardMaterial) return;
        const cacheKey = name + ':' + raw.uuid;
        let mat = this.fishMats.get(cacheKey);
        if (!mat) {
          mat = raw.clone();
          if (mat.name === 'fin') {
            mat.transparent = true; mat.opacity = visual.finOpacity;
            mat.side = THREE.DoubleSide; mat.depthWrite = false;
            mat.color.set(visual.finColor);
          }
          if (mat.name === 'gill' || mat.name === 'gill.001') mat.color.set(visual.gillColor);
          if (mat.name === 'gillrim') mat.color.set(visual.gillRimColor);
          if (mat.name === 'iris') { mat.color.set(visual.irisColor); mat.emissive.set(0x1a1005); }
          if (mat.name === 'body') {
            mat.vertexColors = true;
            mat.color.set(visual.bodyTint);
            if (this.scaleMap) {
              mat.map = this.scaleMap.clone();
              mat.map.needsUpdate = true;
              mat.map.repeat.set(visual.scaleRepeat[0], visual.scaleRepeat[1]);
            }
          }
          mat.roughness = visual.roughness;
          mat.metalness = visual.metalness;
          if (['body', 'fin', 'gill', 'gill.001', 'gillrim'].includes(mat.name)) {
            const marking = visual.marking;
            const amp = visual.swimAmp * fishLod(this.quality.name).ampScale;
            const waves = visual.swimWaves;
            mat.onBeforeCompile = (shader) => {
              shader.uniforms.uSwimPhase = { value: 0 };
              shader.uniforms.uTurnBend = { value: 0 };
              shader.uniforms.uGill = { value: 0 };
              mat!.userData.fishUniforms = shader.uniforms;
              shader.vertexShader = `uniform float uSwimPhase; uniform float uTurnBend; uniform float uGill;\nvarying vec3 vFishLocal;\n${shader.vertexShader}`.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                 vFishLocal = position;
                 float tailW = smoothstep(0.18, -0.28, transformed.z);
                 float wave = sin(uSwimPhase - transformed.z * ${(waves * 9).toFixed(3)});
                 transformed.x += wave * ${amp.toFixed(4)} * (0.12 + tailW * tailW);
                 transformed.x -= sin(uSwimPhase) * ${amp.toFixed(4)} * 0.2 * smoothstep(0.02, 0.3, transformed.z);
                 transformed.x += uTurnBend * transformed.z * transformed.z;
                 transformed.x += sin(uSwimPhase * 1.7 + transformed.y * 18.0) * 0.006 * smoothstep(0.08, 0.26, abs(transformed.y));
                 transformed += normal * uGill * 0.012;`,
              );
              shader.fragmentShader = `varying vec3 vFishLocal;\n${shader.fragmentShader}`.replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                 {
                   float m = ${marking.toFixed(1)};
                   float z = vFishLocal.z; float y = vFishLocal.y;
                   if (m > 0.5 && m < 1.5) {
                     // Mangrove jack dark band through eye and gill cover.
                     float band = smoothstep(0.1, 0.2, z) * (1.0 - smoothstep(0.3, 0.4, z));
                     diffuseColor.rgb *= mix(1.0, 0.32, band * 0.85);
                     diffuseColor.rgb *= 0.92 + 0.14 * smoothstep(-0.18, 0.22, y);
                   } else if (m > 1.5 && m < 2.5) {
                     diffuseColor.rgb *= 0.9 + 0.22 * (1.0 - smoothstep(0.02, 0.2, abs(y)));
                   } else if (m > 2.5 && m < 3.5) {
                     diffuseColor.rgb *= 0.93 + 0.07 * sin(z * 42.0);
                   } else if (m > 3.5 && m < 4.5) {
                     float n = sin(z * 34.0 + sin(y * 40.0) * 2.0) * sin(z * 13.0 - y * 22.0);
                     diffuseColor.rgb *= 0.88 + 0.16 * smoothstep(-0.4, 0.7, n);
                   } else if (m > 4.5 && m < 5.5) {
                     diffuseColor.rgb *= 0.9 + 0.18 * (1.0 - smoothstep(0.01, 0.07, abs(y - 0.02)));
                   } else if (m > 5.5 && m < 6.5) {
                     float n = sin(z * 22.0 + 1.7) * sin(y * 26.0);
                     diffuseColor.rgb *= 0.9 + 0.12 * smoothstep(0.1, 0.8, n);
                   } else if (m > 6.5 && m < 7.5) {
                     float n = sin(z * 48.0) * sin(y * 44.0 + z * 9.0);
                     diffuseColor.rgb *= 0.94 + 0.1 * smoothstep(0.55, 0.95, n);
                   } else if (m > 7.5) {
                     float stripe = 1.0 - smoothstep(0.015, 0.06, abs(y - 0.03));
                     diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.94, 0.62), stripe * 0.7);
                   }
                 }`,
              );
            };
            // Distinct programs per species marking/amplitude.
            mat.customProgramCacheKey = () => `fish-${name}-${mat!.name}`;
          }
          if (mat.name === 'body' || mat.name === 'fin') applySurface(mat, 'shell', this.quality.name, { keepRoughness: true, dry: true, repeat: 6 });
          this.fishMats.set(cacheKey, mat);
        }
        mesh.material = mat;
        mesh.onBeforeRender = () => {
          const u = (mat as THREE.MeshStandardMaterial).userData.fishUniforms as Record<string, { value: number }> | undefined;
          if (!u) return;
          if (u.uSwimPhase) u.uSwimPhase.value = anim.phase;
          if (u.uTurnBend) u.uTurnBend.value = anim.turn;
          if (u.uGill) u.uGill.value = anim.gill;
        };
      });
      cloned.userData.detailMeshes = detail;
      cloned.scale.set(visual.scale * visual.proportions[0], visual.scale * visual.proportions[1], visual.scale * visual.proportions[2]);
      return cloned;
    }
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), new THREE.MeshStandardMaterial({ color: visual.bodyTint, roughness: visual.roughness }));
    body.scale.set(visual.proportions[0], visual.proportions[1], visual.proportions[2] * 1.8);
    g.add(body);
    g.userData.visual = visual;
    g.userData.anim = { phase: 0, gill: 0, turn: 0, effort: 0 };
    g.userData.detailMeshes = [];
    return g;
  }

  /** Advance one fish model's swim/gill state and write its transform. */
  private animateFishModel(
    m: THREE.Object3D, visual: SpeciesVisual, dt: number,
    speed: number, effort: number, turnRate: number, time: number,
  ): void {
    const anim = m.userData.anim as { phase: number; gill: number; turn: number; effort: number } | undefined;
    if (!anim) return;
    anim.phase = advanceSwimPhase(anim.phase, visual, speed, effort, dt);
    anim.effort = effort;
    anim.turn += (Math.max(-.55, Math.min(.55, turnRate * .16)) - anim.turn) * Math.min(1, dt * 5);
    // Gill covers work harder after effort/fight; gentle at rest.
    anim.gill = (0.5 + 0.5 * Math.sin(time * visual.gillHz * Math.PI * 2 * (1 + effort * .8))) * (.35 + effort * .65);
  }

  resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.postStats.composerBytes = composerBytes(w, h, this.renderer.getPixelRatio(), this.postStats.bloom);
  }

  addLook(dx: number, dy: number): void {
    // Input sets a target; frame() springs toward it so drag look has
    // weight without the old one-frame snap. Reduced motion tracks firmer.
    this.lookTargetYaw -= dx * .005;
    this.lookTargetPitch = clamp(this.lookTargetPitch + dy * .004, -.15, 1.05);
  }

  get reducedMotion(): boolean {
    return this.reducedMotionOverride ?? this.systemReducedMotion?.matches ?? false;
  }

  setReducedMotionOverride(value: boolean | null): void {
    this.reducedMotionOverride = value;
    this.cameraStats.reducedMotion = this.reducedMotion;
  }


  /** Cheap per-location landmarks so each Townsville spot reads as itself. */
  private makeLocationProps(): void {
    const q = this.quality.name;
    const rock = applySurface(new THREE.MeshStandardMaterial({ color: 0x6b6259, roughness: .95 }), 'rock', q);
    const darkRock = applySurface(new THREE.MeshStandardMaterial({ color: 0x4e4a44, roughness: .98 }), 'rock', q);
    const concrete = applySurface(new THREE.MeshStandardMaterial({ color: 0x9aa0a2, roughness: .9 }), 'rock', q, { repeat: 4 });
    const paleConcrete = applySurface(new THREE.MeshStandardMaterial({ color: 0xc8c4b8, roughness: .88 }), 'rock', q, { repeat: 4 });
    const green = applySurface(new THREE.MeshStandardMaterial({ color: 0x4d6b35, roughness: .95 }), 'leaf', q);
    const palmGreen = applySurface(new THREE.MeshStandardMaterial({ color: 0x2e6b3a, roughness: .9, side: THREE.DoubleSide }), 'leaf', q);
    const trunkMat = applySurface(new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: .95 }), 'bark', q);
    const islandMat = new THREE.MeshStandardMaterial({ color: 0x51665e, roughness: 1 });
    const add = (id: string, build: (grp: THREE.Group) => void) => {
      const grp = new THREE.Group(); build(grp); grp.visible = false;
      this.variantProps.set(id, grp); this.scene.add(grp);
    };
    const box = (grp: THREE.Group, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z); m.rotation.y = ry; grp.add(m); return m;
    };
    const island = (grp: THREE.Group, x = 8, z = -72, sx = 2.6) => {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 10), islandMat);
      hill.scale.set(sx, .34, .9); hill.position.set(x, .4, z); grp.add(hill);
      const hill2 = hill.clone(); hill2.scale.set(sx * .62, .24, .7); hill2.position.set(x - 30, .1, z + 5); grp.add(hill2);
    };
    const palm = (grp: THREE.Group, x: number, z: number, h = 4.6) => {
      const y = ground(x, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.09, .14, h, 6), trunkMat);
      trunk.position.set(x, y + h / 2, z); trunk.rotation.z = .08; grp.add(trunk);
      for (let i = 0; i < 7; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(.16, 2.3, 4), palmGreen);
        const a = i / 7 * Math.PI * 2;
        frond.position.set(x + Math.cos(a) * .85, y + h + .25, z + Math.sin(a) * .85);
        frond.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
        grp.add(frond);
      }
    };
    const gum = (grp: THREE.Group, x: number, z: number, h = 5.2) => {
      const y = ground(x, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, h, 7), paleConcrete);
      trunk.position.set(x, y + h / 2, z); grp.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.7, 9, 7), green);
      crown.scale.y = .62; crown.position.set(x, y + h + .7, z); grp.add(crown);
    };
    const sign = (grp: THREE.Group, x: number, z: number, colour = 0x24506e) => {
      const y = ground(x, z);
      box(grp, concrete, .08, 1.5, .08, x, y + .75, z);
      box(grp, new THREE.MeshStandardMaterial({ color: colour, roughness: .7 }), 1.15, .62, .07, x, y + 1.55, z);
    };

    add('kissing-point', (grp) => {
      // Rocky point + pale Rockpool lagoon wall behind the stand point.
      for (let i = 0; i < 20; i++) {
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(.45 + (i % 4) * .24, 0), i % 3 ? rock : darkRock);
        m.position.set(-16 + (i % 8) * 1.25, .12, 7.2 - Math.floor(i / 8) * 2.7);
        m.rotation.set(i, i * 2.1, i * .7); grp.add(m);
      }
      box(grp, paleConcrete, 9, .55, .7, -11.5, ground(-11.5, 12.5) + .28, 12.5, .12);
      const lagoon = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshStandardMaterial({ color: 0x63c7d8, roughness: .25 }));
      lagoon.rotation.x = -Math.PI / 2; lagoon.position.set(-11.5, ground(-11.5, 15.5) + .06, 15.5); grp.add(lagoon);
      palm(grp, -16.5, 13.5); palm(grp, -6.5, 14.2, 5.1); sign(grp, -9.2, 11.2);
      island(grp, 10, -74, 2.8);
    });
    add('strand-jetty', (grp) => {
      // City skyline and Strand palms behind; Magnetic Island across the bay.
      for (let i = 0; i < 9; i++) {
        const h = 4 + (i * 37 % 7);
        box(grp, new THREE.MeshStandardMaterial({ color: [0xb8c2c6, 0xd8d2c2, 0x9fb4bc][i % 3], roughness: .85 }),
          3.2, h, 3, -26 + i * 5.4, h / 2 - .4, 34 + (i % 2) * 3);
      }
      palm(grp, -17, 16); palm(grp, -6, 17.5, 5.2); palm(grp, 4, 16.4, 4.4);
      for (let i = 0; i < 4; i++) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 3.4, 6), concrete);
        pole.position.set(-15 + i * 4.5, ground(-15 + i * 4.5, 8) + 1.7, 8); grp.add(pole);
      }
      island(grp, 6, -76, 3.0);
    });
    add('ross-weirs', (grp) => {
      // Concrete weir wall + rail across the pool, grassy bank, gum trees.
      box(grp, concrete, 30, 1.25, 1.3, -8, .42, -7);
      box(grp, paleConcrete, 30, .18, 1.7, -8, 1.12, -7);
      for (let i = 0; i < 10; i++) box(grp, concrete, .09, 1, .09, -21 + i * 3, 1.65, -7);
      box(grp, concrete, 30, .07, .07, -8, 2.12, -7);
      gum(grp, -18, 14.5); gum(grp, -1.5, 15.5, 6); gum(grp, 7, 16.8, 4.6); gum(grp, -22, 10, 5.6);
      sign(grp, -7.2, 12.6, 0x2e5c34);
    });
    add('balgal', (grp) => {
      // Open beach, dune grass, creek-mouth dark water strip to the side.
      const creek = new THREE.Mesh(new THREE.PlaneGeometry(7, 24), new THREE.MeshStandardMaterial({ color: 0x2e5c58, roughness: .3 }));
      creek.rotation.x = -Math.PI / 2; creek.rotation.z = .18; creek.position.set(-13, .04, 2); grp.add(creek);
      for (let i = 0; i < 16; i++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(.2, .5, 6), green);
        const x = -8 + (i * 1.9) % 22, z = 19.4 + (i % 3) * .7;
        tuft.position.set(x, ground(x, z) + .22, z); grp.add(tuft);
      }
      palm(grp, 9.5, 17.8, 4.2); sign(grp, -3.4, 15.8, 0x8a5a20);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 2.2, 6), concrete);
      pole.position.set(3.4, ground(3.4, 16.5) + 1.1, 16.5); grp.add(pole);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(1.5, .45, 10), new THREE.MeshStandardMaterial({ color: 0xd8543c, roughness: .8 }));
      shade.position.set(3.4, ground(3.4, 16.5) + 2.25, 16.5); grp.add(shade);
      island(grp, 22, -80, 1.7);
    });
    add('bushland', (grp) => {
      // Wide flats, concrete boat ramp, sparse dune scrub, different shade.
      box(grp, paleConcrete, 3.4, .16, 11, 10.5, .12, 8.5, .1);
      for (let i = 0; i < 12; i++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(.22, .45, 6), i % 2 ? green : palmGreen);
        const x = -6 + (i * 2.3) % 24, z = 19.6 + (i % 3) * .8;
        tuft.position.set(x, ground(x, z) + .2, z); grp.add(tuft);
      }
      gum(grp, -8.5, 18.2, 4.4); gum(grp, 15, 17.4, 5);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 2.2, 6), concrete);
      pole.position.set(6.8, ground(6.8, 16.4) + 1.1, 16.4); grp.add(pole);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(1.45, .45, 10), new THREE.MeshStandardMaterial({ color: 0x2e7d9b, roughness: .8 }));
      shade.position.set(6.8, ground(6.8, 16.4) + 2.25, 16.4); grp.add(shade);
      const esky = box(grp, new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: .6 }), .55, .4, .38, 6, ground(6, 16.1) + .2, 16.1);
      esky.rotation.y = .4;
      island(grp, 26, -82, 1.5);
    });
    add('ross-creek-wall', (grp) => {
      // Rock wall + marina masts and hulls behind the public wall.
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(.55 + (i % 3) * .16, 0), i % 2 ? rock : darkRock);
        m.position.set(-10.4 + (i % 2) * .8, .08, 6.5 - Math.floor(i / 2) * 2.2);
        m.rotation.set(i * .7, i * 1.3, i); grp.add(m);
      }
      box(grp, concrete, 2.4, .5, 14, -12, .3, 1); // platform top at y=.55, the stand height
      for (let i = 0; i < 6; i++) {
        const x = -19 + i * 2.6, z = 13 + (i % 2) * 2.4;
        const hull = box(grp, new THREE.MeshStandardMaterial({ color: [0xe8e4da, 0xb8ccd4, 0xd8c8a8][i % 3], roughness: .55 }), 1.1, .55, 3.4, x, .55, z, .25);
        hull.rotation.z = .04;
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 5.6, 6), concrete);
        mast.position.set(x, 3.4, z); grp.add(mast);
      }
      const marker = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0xc23b2a, roughness: .7 }));
      marker.position.set(-5.5, .55, -7); grp.add(marker);
      sign(grp, -10.8, 4.6, 0x8a2e22);
      island(grp, 14, -78, 2.2);
    });
  }

  private applyLocation(loc: FishingLocation): void {
    const travelling = !!this.appliedLocation && this.appliedLocation !== loc.id;
    this.appliedLocation = loc.id;
    if (travelling) this.travelUntil = this.game().time + 1.8;
    for (const [key, grp] of this.variantProps) grp.visible = key === loc.id;
    const v = loc.visual;
    if (this.mara) this.mara.visible = v.showMara;
    if (this.jettyObj) this.jettyObj.visible = v.showJetty;
    if (this.kayak) this.kayak.visible = v.showKayak;
    this.estuaryDetail.visible = v.showEstuaryDetail;
    // Mangroves belong to the estuary; beaches/weir keep at most a sparse
    // distant fringe, rock/jetty/marina spots none in the play area.
    const keep = v.vegetation === 'mangrove' ? 1 : v.vegetation === 'sparse' ? 0.14 : 0;
    this.mangroves.forEach((tree, i) => {
      const fringe = tree.position.z < -14 || tree.position.x > 18;
      tree.visible = keep === 1 || (keep > 0 && fringe && i % Math.max(2, Math.round(1 / keep)) === 0);
    });
    this.vegetation?.setLocation(loc.id, keep);
    this.life?.setStyle(loc.style);
    if (this.terrainMat) this.terrainMat.color.set(v.groundTint);
    if (this.waterMat) {
      const tint = new THREE.Color(loc.waterTint);
      const prof = waterProfileFor(loc.style);
      const deep = (this.waterMat.uniforms.uDeep!.value as THREE.Color).set(0x0c3a3c).multiply(tint);
      deep.setRGB(deep.r * prof.deep[0], deep.g * prof.deep[1], deep.b * prof.deep[2]);
      const shallow = (this.waterMat.uniforms.uShallow!.value as THREE.Color).set(0xb7c878).multiply(tint);
      shallow.setRGB(shallow.r * prof.shallow[0], shallow.g * prof.shallow[1], shallow.b * prof.shallow[2]);
      this.waterMat.uniforms.uTurbidity.value = prof.turbidity;
      this.waterMat.uniforms.uFoamAmt.value = prof.foam;
      this.waterMat.uniforms.uFlowAmt.value = prof.flow;
      this.waterMat.uniforms.uCausticAmt.value = prof.caustic;
      this.waterMat.uniforms.uBankAmt.value = prof.bank;
    }
    // Fresh fish ids after travel must not inherit stale species meshes.
    for (const [, m] of this.fish) this.scene.remove(m);
    this.fish.clear();
    if (this.landedFish) { this.scene.remove(this.landedFish); this.landedFish = null; }
    if (this.fightFish) { this.scene.remove(this.fightFish); this.fightFish = null; this.fightFishName = ''; }
  }

  /** Water disturbances from gameplay events. Visual only: bite timing,
   *  fight balance and haptics stay in the sim/feedback systems. */
  private waterEvents(g: AdventureGame, dt: number, afloat: boolean): void {
    const lure = g.lure;
    if (g.approachSeq !== this.lastApproachSeq) {
      this.lastApproachSeq = g.approachSeq;
      if (lure) this.feedback.splash(lure.x, lure.z, .28, RIPPLE_KIND.nibble);
      this.boilAmt = Math.max(this.boilAmt, .55);
    }
    if (g.hookSeq !== this.lastHookSeq) {
      this.lastHookSeq = g.hookSeq;
      const f = g.hooked;
      if (f) this.feedback.splash(f.x, f.z, 1.0, RIPPLE_KIND.bite);
      else if (lure) this.feedback.splash(lure.x, lure.z, 1.0, RIPPLE_KIND.bite);
    }
    if (g.runSeq !== this.lastRunSeq) {
      this.lastRunSeq = g.runSeq;
      if (g.hooked) this.feedback.splash(g.hooked.x, g.hooked.z, .9, RIPPLE_KIND.bite);
    }
    if (g.landedSeq !== this.lastLandedSeq) {
      this.lastLandedSeq = g.landedSeq;
      this.feedback.splash(g.x + Math.sin(g.yaw) * 1.2, g.z + Math.cos(g.yaw) * 1.2, .8, RIPPLE_KIND.splash);
    }
    if (g.lostSeq !== this.lastLostSeq) {
      this.lastLostSeq = g.lostSeq;
      if (lure) this.feedback.splash(lure.x, lure.z, .6, RIPPLE_KIND.bite);
    }
    // Fight surface disturbance at the fish, faster when it runs/jumps.
    if (g.phase === 'fight' && g.hooked) {
      this.fightRippleTimer -= dt;
      const rate = g.fight?.jumping ? .16 : .42;
      if (this.fightRippleTimer <= 0) {
        this.fightRippleTimer = rate;
        this.feedback.splash(this.fightFishPos.x || g.hooked.x, this.fightFishPos.z || g.hooked.z, g.fight?.jumping ? 1.05 : .55, RIPPLE_KIND.bite);
      }
    }
    // Lure wake while winding/twitching across the surface.
    if (g.phase === 'present' && lure && (g.reel || lure.speed > .2)) {
      this.lureRippleTimer -= dt;
      if (this.lureRippleTimer <= 0) {
        this.lureRippleTimer = .3;
        this.feedback.splash(lure.x, lure.z, .3, RIPPLE_KIND.nibble);
      }
    }
    // Kayak: continuous V wake in the shader + alternating paddle dips.
    const paddling = g.mode === 'kayak' && afloat && this.moving;
    const target = paddling ? 1 : g.mode === 'kayak' && afloat ? .25 : 0;
    this.wakeAmt += (target - this.wakeAmt) * Math.min(1, dt * 2.2);
    const fwdX = Math.sin(g.kayakYaw), fwdZ = Math.cos(g.kayakYaw);
    (this.waterMat.uniforms.uWake.value as THREE.Vector4).set(g.kayakX, g.kayakZ, fwdX, fwdZ);
    this.waterMat.uniforms.uWakeAmt.value = this.wakeAmt;
    if (paddling) {
      this.paddleTimer -= dt;
      if (this.paddleTimer <= 0) {
        this.paddleTimer = .85;
        this.paddleSide *= -1;
        const sideX = -fwdZ * this.paddleSide, sideZ = fwdX * this.paddleSide;
        this.feedback.splash(g.kayakX + sideX * .75 + fwdX * .3, g.kayakZ + sideZ * .75 + fwdZ * .3, .5, RIPPLE_KIND.paddle);
      }
    }
  }

  frame(dt: number): void {
    if (!this.waterMat || !this.built) return;
    const g = this.game();
    if (g.location.id !== this.appliedLocation) this.applyLocation(g.location);
    const weather = this.storm ? 'storm' : g.clock.weather;
    const light = lightingFor(g.clock.hour, weather);
    const night = light.nightAmount;
    // Weather fronts ease in/out over about half a second instead of the
    // rain, cloud deck and water chop switching in a single frame.
    const ease = 1 - Math.exp(-Math.max(0, dt) * 4);
    this.rainBlend = this.rainBlend === null ? light.rainOpacity : this.rainBlend + (light.rainOpacity - this.rainBlend) * ease;
    this.cloudBlend = this.cloudBlend === null ? light.cloudAmount : this.cloudBlend + (light.cloudAmount - this.cloudBlend) * ease;
    const rainAmount = Math.min(1, this.rainBlend / 0.42);
    // Phase 8 surface crossing: blend, never snap. The pulse drives the
    // finish-pass shimmer while camera/fog/grade cross together.
    const underTarget = this.under || g.under;
    if (underTarget !== this.lastUnderTarget) {
      this.surfacePulse = this.reducedMotion ? .35 : 1;
      this.lastUnderTarget = underTarget;
    }
    this.underBlend = surfaceBlendStep(this.underBlend, underTarget ? 1 : 0, dt, this.reducedMotion);
    this.surfacePulse = Math.max(0, this.surfacePulse - dt * (this.reducedMotion ? 2.8 : 1.55));
    const underVisual = smoothstep01(this.underBlend);
    const tide = waterY(g.clock.tide);
    WETNESS.uWetWaterY.value = tide;
    WETNESS.uWetRain.value = rainAmount;
    this.water.position.y = tide;
    this.waterMat.uniforms.uTide.value = tide;
    this.waterMat.uniforms.uTime.value = g.time;
    this.waterMat.uniforms.uFlow.value = g.clock.flow;
    const atmo = g.atmosphere;
    this.waterMat.uniforms.uChop.value = atmo.chop + (this.storm ? .55 : 0) + Math.abs(g.clock.flow) * 0.18;
    (this.waterMat.uniforms.uWindDir.value as THREE.Vector2).set(atmo.windX, atmo.windZ);
    this.waterMat.uniforms.uWindSpeed.value = atmo.windSpeed;
    WIND_DIR.value.set(atmo.windX, atmo.windZ);
    const rippleSlots = this.waterMat.uniforms.uRipple.value as THREE.Vector4[];
    const kindSlots = this.waterMat.uniforms.uRippleKind.value as number[];
    // Newest disturbances win the 8 shader slots.
    const recent = this.feedback.ripples.slice(-8);
    for (let i = 0; i < 8; i++) {
      const r = recent[i];
      if (r) { rippleSlots[i]!.set(r.x, r.z, r.age, r.strength); kindSlots[i] = r.kind; }
      else { rippleSlots[i]!.set(0, 0, 0, 0); kindSlots[i] = 0; }
    }
    this.waterMat.uniforms.uLight.value = g.clock.light;
    this.waterMat.uniforms.uRain.value = rainAmount;
    this.waterMat.uniforms.uUnder.value = underVisual;
    this.waterMat.uniforms.uNight.value = night;
    const warmLabel = light.label === 'golden hour' || light.label === 'sunset' || light.label === 'dawn';
    this.waterMat.uniforms.uWarm.value = warmLabel ? 1 - night : 0;
    // Water reflection/glitter read the same Phase 1 rig as the land:
    // sky top, horizon, sun colour/intensity, cloud and fog.
    this.waterMat.uniforms.uSky.value.setRGB(...light.sky);
    this.waterMat.uniforms.uSkyTop.value.setRGB(...light.skyTop);
    this.waterMat.uniforms.uHorizon.value.setRGB(...light.skyHorizon);
    this.waterMat.uniforms.uSunColor.value.setRGB(...light.sunColor);
    this.waterMat.uniforms.uSunI.value = light.sunIntensity * (1 - night * 0.75);
    this.waterMat.uniforms.uCloud.value = this.cloudBlend;
    this.waterMat.uniforms.uFogColor.value.setRGB(...light.fogColor);
    this.waterMat.uniforms.uFogNear.value = light.fogNear + 8;
    this.waterMat.uniforms.uFogFar.value = light.fogFar + 20;

    const ang = light.sunAzimuth;
    const dayElev = Math.max(0.08, light.sunElevation);
    const sunH = Math.max(4.5, dayElev * 48) + (8 - Math.max(4.5, dayElev * 48)) * night;
    const texel = (this.quality.shadowExtent * 2) / this.quality.shadowSize;
    const snapX = Math.round(g.x / texel) * texel, snapZ = Math.round(g.z / texel) * texel;
    this.sun.position.set(snapX + Math.cos(ang) * 36, sunH, snapZ + Math.sin(ang) * 22);
    this.sun.target.position.set(snapX, 0, snapZ);
    this.sun.shadow.intensity = light.shadowIntensity;
    const canopyGlow = (.10 + .38 * Math.max(0, light.sunElevation)) * (1 - night) * (light.weather === 'rain' || light.weather === 'storm' ? .35 : 1);
    for (const m of this.leafMats) m.emissiveIntensity = canopyGlow;
    if (this.contactMat) this.contactMat.opacity = light.contactOpacity * (this.quality.shadows ? .8 : 1.15);
    if (this.contactFisher) this.contactFisher.position.set(g.x, Math.max(ground(g.x, g.z), tide - .02) + .07, g.z);
    if (this.contactKayak) { this.contactKayak.position.set(g.kayakX, Math.max(ground(g.kayakX, g.kayakZ), tide - .02) + .03, g.kayakZ); this.contactKayak.rotation.y = g.kayakYaw; }
    this.sun.color.setRGB(...light.sunColor);
    this.sun.intensity = light.sunIntensity;
    this.hemi.intensity = light.hemiIntensity;
    this.hemi.color.setRGB(...light.hemiSky);
    this.hemi.groundColor.setRGB(...light.hemiGround);
    const underNow = this.underBlend > .5;
    if (this.finish) {
      const plan = postPlan(this.quality.name);
      const grade = gradeFor(light, underNow);
      const u = this.finish.uniforms;
      u.uWarm.value = grade.warm;
      u.uNight.value = grade.night;
      u.uSaturation.value = grade.saturation;
      u.uContrast.value = grade.contrast;
      u.uShadowLift.value = grade.shadowLift;
      u.uVignette.value = grade.vignette;
      u.uHaze.value = grade.haze;
      u.uHazeColor.value.setRGB(...light.fogColor);
      u.uFogNear.value = (light.fogNear + 8) + (light.underFogNear - (light.fogNear + 8)) * underVisual;
      u.uFogFar.value = (light.fogFar + 20) + (light.underFogFar - (light.fogFar + 20)) * underVisual;
      u.uUnder.value = underVisual;
      u.uTime.value = g.time;
      u.uUnderDistort.value = underDistortionAmount(this.quality.name, this.reducedMotion, underVisual, this.surfacePulse);
      u.uSurfacePulse.value = this.surfacePulse;
      u.uProjection.value.copy(this.camera.projectionMatrix);
      // Adaptive scale sheds the expensive finishing first.
      const shed = this.adaptive.scale <= 0.7;
      u.uAoIntensity.value = shed ? 0 : plan.aoIntensity * (this.adaptive.scale < 0.85 ? 0.55 : 1);
      // DOF is contextual only: catch-card moment and underwater distance.
      // Normal play, bite and fight stay tack sharp.
      const landed = g.phase === 'landed';
      u.uDof.value = shed ? 0 : landed ? plan.dof : plan.dof * 0.45 * underVisual;
      u.uFocus.value = landed
        ? Math.max(2, this.camera.position.distanceTo(this.tmpV4.set(g.x, 1, g.z)))
        : 7;
      if (this.bloom) {
        const bloom = bloomFor(light, underNow);
        this.bloom.enabled = !shed;
        this.bloom.strength = bloom.strength;
        this.bloom.radius = bloom.radius;
        this.bloom.threshold = bloom.threshold;
      }
    }
    this.waterMat.uniforms.uSunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();

    if (this.quality.hdri && !this.hdri[light.hdri]) void this.loadHdri(light.hdri);
    const hdri = this.hdri[light.hdri];
    const useHdri = !!(hdri && this.envReady);
    // The HDRI sun is fixed in the panorama, so the visible sky is the procedural dome,
    // whose sun and horizon follow the clock. HDRI still lights the scene and the water.
    this.scene.background = this.underBlend > .72 ? this.underBg : null;
    this.scene.backgroundIntensity = 1;
    this.scene.environmentIntensity = light.environmentIntensity;
    if (this.skyDome) {
      this.skyDome.visible = this.underBlend < .82;
      const sky = this.skyDome.material as THREE.ShaderMaterial;
      sky.uniforms.uTop.value.setRGB(...light.skyTop);
      sky.uniforms.uHorizon.value.setRGB(...light.skyHorizon);
      sky.uniforms.uCloudColor.value.setRGB(...light.cloudColor);
      sky.uniforms.uSunColor.value.setRGB(...light.sunColor);
      sky.uniforms.uSun.value.copy(this.sun.position).sub(this.camera.position);
      sky.uniforms.uTime.value = g.time;
      sky.uniforms.uCloud.value = this.cloudBlend;
      (sky.uniforms.uWind.value as THREE.Vector2).set(atmo.windX * atmo.windSpeed, atmo.windZ * atmo.windSpeed);
      sky.uniforms.uNight.value = night;
      this.skyDome.position.copy(this.camera.position);
    }
    if (hdri && this.envReady) this.scene.environment = hdri;
    if (this.waterMat) {
      this.waterMat.uniforms.uHasEnv.value = useHdri ? 1 : 0;
      if (useHdri) this.waterMat.uniforms.uEnv.value = hdri;
    }
    this.fogAbove.color.setRGB(...light.fogColor);
    this.fogAbove.near = light.fogNear + 8;
    this.fogAbove.far = light.fogFar + 20;
    this.fogUnder.color.setRGB(...light.underFog);
    this.fogUnder.near = light.underFogNear;
    this.fogUnder.far = light.underFogFar;
    // One fog object lerped across the surface: no pop at the crossing.
    this.fogAbove.color.lerp(this.fogUnder.color, underVisual);
    this.fogAbove.near += (this.fogUnder.near - this.fogAbove.near) * underVisual;
    this.fogAbove.far += (this.fogUnder.far - this.fogAbove.far) * underVisual;
    this.scene.fog = this.fogAbove;
    this.underBg.setRGB(...light.underBackground);
    if (this.rain) {
      const mat = this.rain.material as THREE.LineBasicMaterial;
      mat.opacity = this.rainBlend;
      mat.color.setRGB(...light.rainColor);
    }
    // Sway rewrites every tree matrix each frame; on phone-low the planted
    // tilt stays and the matrices stay static.
    this.windTime.value = g.time;
    this.vegetation?.update(g.time, weather, canopyGlow);
    // One wind field: canopy/reeds/grass sway follows gust + direction.
    const vegWind = this.quality.name === 'low' ? 0 : atmo.windSpeed * (0.55 + atmo.gust * 0.75) * (this.quality.name === 'medium' ? 0.8 : 1.05);
    if (this.vegetation) this.vegetation.windStrength.value = vegWind;
    this.windStrength.value = vegWind;
    if (this.quality.name !== 'low') this.mangroves.forEach((tree) => {
      if (!tree.visible) return;
      const base = (tree.userData.baseTilt as number) ?? 0;
      const phase = (tree.userData.swayPhase as number) ?? 0;
      tree.rotation.z = base + Math.sin(g.time * 0.7 + phase) * 0.008 * (0.5 + atmo.windSpeed + atmo.gust * 0.7);
    });
    // Neutral (Khronos PBR) preserves authored colour better than ACES
    // hue shift or AgX muting in captures; slight exposure lift only.
    this.renderer.toneMappingExposure = light.exposure * 1.03 * (1 - underVisual * 0.04);

    const transitionKind = g.kayakTransition?.kind ?? '';
    if (transitionKind && transitionKind !== this.lastKayakTransition) {
      // Splash only when the hull is actually in the water, not on dry sand.
      if (depthAt(g.kayakX, g.kayakZ, g.clock.tide) > 0) this.feedback.splash(g.kayakX, g.kayakZ, .7);
    }
    this.lastKayakTransition = transitionKind;

    const kx = g.kayakX;
    const kz = g.kayakZ;
    const kayakDepth = depthAt(kx, kz, g.clock.tide);
    const afloat = kayakDepth > .08;
    // Hull rests on bow/stern support on the beach slope and on the tide
    // when afloat, pitching with the slope instead of floating level.
    const supportY = (x: number, z: number) => Math.max(ground(x, z) + 0.06, tide + 0.03);
    const bowX = kx + Math.sin(g.kayakYaw) * 1.55;
    const bowZ = kz + Math.cos(g.kayakYaw) * 1.55;
    const sternX = kx - Math.sin(g.kayakYaw) * 1.55;
    const sternZ = kz - Math.cos(g.kayakYaw) * 1.55;
    const bowSupport = supportY(bowX, bowZ);
    const sternSupport = supportY(sternX, sternZ);
    let kayakY = Math.max(supportY(kx, kz), (bowSupport + sternSupport) / 2);
    if (afloat) kayakY += Math.sin(g.time * 1.7) * .015;
    const kayakPitch = afloat ? Math.sin(g.time * 1.3) * .012 : clamp(Math.atan2(bowSupport - sternSupport, 3.1) * .75, -.2, .2);
    const standingY = g.location.visual.standY ?? (g.location.visual.showJetty ? surfaceY(g.x, g.z) : ground(g.x, g.z));
    // Hips sit about 0.89 m above the fisher origin. Drop the origin so the hips
    // meet the seat and the bent knees stay inside the cockpit.
    const seatedY = kayakY - 0.56;
    let gy = g.mode === 'kayak' ? seatedY : standingY;
    if (g.kayakTransition) {
      const p = g.kayakTransitionProgress;
      const settle = p * p * (3 - 2 * p);
      if (g.kayakTransition.kind === 'enter') {
        gy = ground(g.kayakTransition.fromX, g.kayakTransition.fromZ) + (seatedY - ground(g.kayakTransition.fromX, g.kayakTransition.fromZ)) * settle;
      } else {
        gy = seatedY + (ground(g.kayakTransition.toX, g.kayakTransition.toZ) - seatedY) * settle;
      }
    }
    if (this.fisher) {
      this.fisher.position.set(g.x, gy, g.z);
      this.fisher.rotation.order = 'YXZ';
      // Lean partly with a beached hull so the legs stay in the cockpit
      // instead of riding over the pitched deck.
      const fisherPitch = g.mode === 'kayak' || g.kayakTransition ? kayakPitch * .5 : 0;
      this.fisher.rotation.set(fisherPitch, g.yaw, 0);
      this.fisher.visible = true;
    }
    if (this.kayak) {
      this.kayak.position.set(kx, kayakY, kz);
      // The kayak bow faces the opposite way from the fisher rig, so turn the hull
      // to put the foot braces in front of the seated legs.
      this.kayak.rotation.order = 'YXZ';
      this.kayak.rotation.set(kayakPitch, g.kayakYaw + Math.PI, afloat && g.mode === 'kayak' ? Math.sin(g.time * 2) * .03 : 0);
    }

    if (g.spoke !== this.lastSpoke) { this.talkUntil = g.time + 1.1; this.lastSpoke = g.spoke; }
    if (g.twitchSeq !== this.lastTwitch) {
      this.lastTwitch = g.twitchSeq;
      if (g.lure) this.feedback.splash(g.lure.x, g.lure.z, .35, RIPPLE_KIND.splash);
      this.twitchUntil = g.time + 0.45;
    }
    if (g.phase !== this.lastPhase) {
      // Splash on landing (flying -> present), not at release.
      if (this.lastPhase === 'flying' && g.phase === 'present' && g.lure) this.feedback.splash(g.lure.x, g.lure.z, .95, RIPPLE_KIND.splash);
      if (g.phase === 'bite' && g.lure) this.feedback.splash(g.lure.x, g.lure.z, 1.15, RIPPLE_KIND.bite);
      if (this.lastPhase === 'bite' && g.phase === 'fight') this.strikePulse = 1;
      if (g.phase === 'landed') this.landedAt = g.time;
      this.lastPhase = g.phase;
    }
    this.waterEvents(g, dt, afloat);
    const fishing = g.phase === 'charging' || g.phase === 'flying' || g.phase === 'present' || g.phase === 'bite' || g.phase === 'fight';
    if (g.kayakTransition) this.play('kayak_enter');
    else if (g.mode === 'kayak' && !fishing) this.play('kayak');
    else if (g.time < this.talkUntil) this.play('talk');
    else if (g.phase === 'charging' || g.phase === 'flying') this.play('cast');
    else if (g.time < this.twitchUntil) this.play('twitch');
    else if (g.phase === 'fight' || (g.phase === 'present' && g.reel)) this.play('reel');
    else if (this.moving && (g.phase === 'roam' || g.phase === 'present')) this.play('walk');
    else this.play('idle');
    if (g.nibbleSeq !== this.lastNibbleSeq) {
      this.lastNibbleSeq = g.nibbleSeq;
      this.boilAmt = Math.max(this.boilAmt, .8);
      this.nibblePulse = Math.max(this.nibblePulse, g.nibbleStrength);
      if (g.lure) this.feedback.splash(g.lure.x, g.lure.z, .4 + g.nibbleStrength * .3, RIPPLE_KIND.nibble);
    }
    this.nibblePulse = Math.max(0, this.nibblePulse - dt * 2.6);
    this.strikePulse = Math.max(0, this.strikePulse - dt * 3.2);
    const winding = g.reel && (g.phase === 'present' || g.phase === 'fight');
    const load = g.phase === 'fight' && g.fight
      ? clamp(g.fight.tension / Math.max(.1, g.fight.limit), 0, 1)
      : g.phase === 'bite' ? .7 : g.phase === 'present' ? .22 : 0;
    // Crank speed follows resistance: fast and easy on a plain retrieve,
    // slower as tension builds, near-stalled on a jump/run. Smoothed so
    // starts/stops ease like a hand, not a switch.
    const targetSpeed = !winding ? 0
      : g.phase === 'fight'
        ? (g.fight?.jumping ? 1.6 : 8.6 - load * 4.6)
        : 7.4;
    this.reelSpeed += (targetSpeed - this.reelSpeed) * Math.min(1, dt * (winding ? 5 : 8));
    if (Math.abs(this.reelSpeed) > .01) this.reelAngle += this.reelSpeed * dt;
    this.fisherPose = fisherPoseFor({
      phase: g.phase,
      reel: g.reel,
      time: g.time,
      chargeT: g.chargeT,
      flyT: g.flyT,
      castDuration: this.actions.get('cast')?.getClip().duration ?? 1,
      twitching: g.time < this.twitchUntil,
      reelAngle: this.reelAngle,
      load,
      nibblePulse: this.nibblePulse * Math.abs(Math.sin(g.time * 22)),
      activity: g.phase === 'landed' ? 'landed'
        : g.time < this.talkUntil ? 'talk'
        : g.time < this.twitchUntil ? 'twitch'
        : this.moving && (g.phase === 'roam' || g.phase === 'present') ? 'walk' : 'idle',
      strikePulse: this.strikePulse,
    });
    if (g.mode === 'kayak' && !g.kayakTransition && !fishing) {
      const kayakAction = this.actions.get('kayak');
      const duration = kayakAction?.getClip().duration ?? 1;
      const phase = duration > 0 ? (kayakAction?.time ?? 0) / duration : 0;
      this.fisherPose = { ...this.fisherPose, offsets: kayakStrokeOffsets(phase) };
    }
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
    this.applyNpcOffsets(this.maraBones, npcOffsets(g.time, g.time < this.talkUntil && !g.strangerNear, 1));
    if (this.stranger) this.stranger.visible = g.strangerPresent;
    if (g.strangerPresent) {
      this.strangerMixer?.update(dt);
      this.applyNpcOffsets(this.strangerBones, npcOffsets(g.time, g.time < this.talkUntil && g.strangerNear, .72));
      if (this.lantern) {
        this.lantern.rotation.z = Math.sin(g.time * 1.15) * .05;
        this.lantern.rotation.x = Math.cos(g.time * .9) * .035;
      }
      if (this.lanternFlame) this.lanternFlame.emissiveIntensity = 3 + Math.sin(g.time * 11) * .35 + Math.sin(g.time * 23.7) * .2;
    }
    if (this.fisher) this.fisher.updateMatrixWorld(true);
    this.poseRod(g, gy);
    this.posePaddle(g);

    const live = new Set<number>();
    const lod = fishLod(this.quality.name);
    for (const f of g.fish) {
      if (!f.alive) continue;
      // The hooked fish is presented by the fight model below.
      if ((g.phase === 'bite' || g.phase === 'fight') && g.hooked?.id === f.id) continue;
      live.add(f.id);
      let m = this.fish.get(f.id);
      if (!m) { m = this.fishModel(f.kind.name); this.fish.set(f.id, m); this.scene.add(m); }
      const visual = speciesVisual(f.kind.name);
      const dx = f.x - this.camera.position.x, dz = f.z - this.camera.position.z;
      const dist2 = dx * dx + dz * dz;
      m.visible = dist2 < lod.visibleDist * lod.visibleDist;
      if (!m.visible) continue;
      const detail = m.userData.detailMeshes as THREE.Object3D[] | undefined;
      if (detail) { const show = dist2 < lod.detailDist * lod.detailDist; for (const d of detail) d.visible = show; }
      // Far fish on phone-low update transforms every few frames; swim
      // phase still integrates with the skipped dt so motion stays smooth.
      const far = dist2 > 18 * 18;
      if (far && lod.farInterval > 1 && (this.frameCount + f.id) % lod.farInterval !== 0) continue;
      const stepDt = dt * (far ? lod.farInterval : 1);
      const speed = Math.hypot(f.vx, f.vz);
      const effort = f.mind === 'flee' || f.mind === 'hunt' ? .95
        : f.mind === 'investigate' ? .35 + f.interest * .5
        : f.mind === 'hide' ? .3 : .18;
      this.animateFishModel(m, visual, stepDt, speed, effort, f.turnRate, g.time + f.id);
      m.position.set(f.x, f.y, f.z);
      m.rotation.order = 'YXZ';
      m.rotation.y = f.yaw + Math.PI;
      m.rotation.x = clamp((f.kind.depth * .1 - speed * .02), -.12, .18);
      m.rotation.z = bankAngle(visual, f.turnRate, speed) + Math.sin(g.time * 2.2 + f.id) * .025;
      m.scale.set(visual.scale * visual.proportions[0], visual.scale * visual.proportions[1], visual.scale * visual.proportions[2]);
    }
    if (this.fishShadows) {
      const dummy = this.tmpDummy;
      let n = 0;
      for (const f of g.fish) {
        if (!f.alive || n >= 48) continue;
        dummy.position.set(f.x, ground(f.x, f.z) + .04, f.z);
        dummy.rotation.set(-Math.PI / 2, 0, -f.yaw);
        const sh = speciesVisual(f.kind.name).scale;
        dummy.scale.set(sh * .8, sh * 1.5, 1);
        dummy.updateMatrix();
        this.fishShadows.setMatrixAt(n++, dummy.matrix);
      }
      this.fishShadows.count = n;
      this.fishShadows.instanceMatrix.needsUpdate = true;
    }
    for (const [id, m] of this.fish) if (!live.has(id)) { this.scene.remove(m); this.fish.delete(id); }

    // Fight/bite fish: the hooked agent leaves the shoal on strike, so a
    // dedicated model carries the fight — runs, head shakes, rolls,
    // jumps and near-landing surges from fightPose(), line tied to it.
    if ((g.phase === 'bite' || g.phase === 'fight') && g.hooked) {
      const name = g.hooked.kind.name;
      if (!this.fightFish || this.fightFishName !== name) {
        if (this.fightFish) this.scene.remove(this.fightFish);
        this.fightFish = this.fishModel(name);
        this.fightFishName = name;
        this.scene.add(this.fightFish);
      }
      const visual = speciesVisual(name);
      const fight = g.fight;
      const pose = fightPose(visual, {
        time: g.time,
        tensionRatio: fight ? fight.tension / Math.max(.1, fight.limit) : .65,
        stamina: fight?.stamina ?? .9,
        dist: fight?.dist ?? Math.hypot(g.hooked.x - g.x, g.hooked.z - g.z),
        jumping: fight?.jumping ?? false,
        side: fight?.side ?? 1,
      });
      const dist = fight?.dist ?? Math.hypot(g.hooked.x - g.x, g.hooked.z - g.z);
      const dirX = Math.sin(g.yaw), dirZ = Math.cos(g.yaw);
      const sideX = Math.cos(g.yaw), sideZ = -Math.sin(g.yaw);
      this.fightFishPos.set(
        g.x + dirX * dist + sideX * pose.side,
        tide - .14 + pose.lift,
        g.z + dirZ * dist + sideZ * pose.side,
      );
      this.animateFishModel(this.fightFish, visual, dt, 1.6, pose.effort, pose.yaw * 2, g.time);
      this.fightFish.position.copy(this.fightFishPos);
      this.fightFish.rotation.order = 'YXZ';
      this.fightFish.rotation.set(pose.pitch, g.yaw + Math.PI + pose.yaw, pose.roll);
      this.fightFish.scale.set(visual.scale * visual.proportions[0], visual.scale * visual.proportions[1], visual.scale * visual.proportions[2]);
      this.fightFish.visible = true;
      const detail = this.fightFish.userData.detailMeshes as THREE.Object3D[] | undefined;
      if (detail) for (const d of detail) d.visible = dist < lod.detailDist + 6;
    } else if (this.fightFish) this.fightFish.visible = false;

    if (g.phase === 'landed') {
      const catchName = g.lastCatch?.name ?? 'Mangrove Jack';
      if (!this.landedFish || this.landedFish.userData.catchName !== catchName) {
        if (this.landedFish) this.scene.remove(this.landedFish);
        this.landedFish = this.fishModel(catchName);
        this.landedFish.userData.catchName = catchName;
        this.landedFish.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && !Array.isArray(mesh.material)) {
            const mat = mesh.material.clone() as THREE.MeshStandardMaterial;
            if (mat.isMeshStandardMaterial) { mat.roughness = Math.min(mat.roughness, .2); mat.metalness = Math.max(mat.metalness, .1); }
            mesh.material = mat;
          }
        });
        this.scene.add(this.landedFish);
      }
      this.landedFish.visible = true;
      let lx = g.x + 0.85;
      let lz = g.z + 0.35;
      for (let s2 = 0; s2 < 10; s2++) {
        const tx = g.x + 0.7 + s2 * 0.15;
        const tz = g.z + 1.1 + s2 * 0.18;
        if (ground(tx, tz) > tide + 0.04) { lx = tx; lz = tz; break; }
      }
      const visual = speciesVisual(catchName);
      // Flops decay over a few seconds; gills keep working.
      const flopAge = this.landedAt >= 0 ? g.time - this.landedAt : 3;
      const flop = Math.exp(-flopAge * .55);
      this.animateFishModel(this.landedFish, visual, dt, .1, .25 + flop * .6, 0, g.time);
      this.landedFish.position.set(lx, ground(lx, lz) + 0.09 + Math.abs(Math.sin(g.time * 7)) * .05 * flop, lz);
      this.landedFish.rotation.order = 'YXZ';
      this.landedFish.rotation.set(0.08, g.yaw + Math.PI * 0.5, 0.3 + Math.sin(g.time * 11) * 0.16 * flop);
      this.landedFish.scale.set(visual.scale * visual.proportions[0] * .92, visual.scale * visual.proportions[1] * .92, visual.scale * visual.proportions[2] * .92);
    } else if (this.landedFish) this.landedFish.visible = false;

    if (g.lure) {
      this.lure.visible = true;
      const bob = this.nibblePulse * .05 * Math.sin(g.time * 26);
      this.lure.position.set(g.lure.x, tide - g.lure.depth * .35 + bob, g.lure.z);
    } else this.lure.visible = false;
    if (this.line && this.rod) {
      const a = this.tmpV.set(0, 1.85, 0); this.rod.localToWorld(a);
      const pos = this.line.geometry.attributes.position as THREE.BufferAttribute;
      const fighting = (g.phase === 'bite' || g.phase === 'fight') && this.fightFish?.visible;
      const endX = fighting ? this.fightFishPos.x : g.lure ? g.lure.x : a.x;
      const endY = fighting ? this.fightFishPos.y + .05 : g.lure ? tide - .1 + this.nibblePulse * .04 * Math.sin(g.time * 26) : a.y;
      const endZ = fighting ? this.fightFishPos.z : g.lure ? g.lure.z : a.z;
      const lineLoad = g.phase === 'fight' && g.fight ? clamp(g.fight.tension / Math.max(.1, g.fight.limit), 0, 1) : g.phase === 'present' ? .25 : .5;
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        // Sag when slack, straightens under load; a travelling ripple while
        // winding and a sharp twitch on a nibble make retrieve/bite visible.
        const sag = Math.sin(t * Math.PI) * (1 - lineLoad) * .35;
        const wave = Math.sin(t * Math.PI) * (
          (g.reel && g.phase === 'present' ? Math.sin(g.time * 14 - t * 9) * .035 : 0)
          + this.nibblePulse * Math.sin(g.time * 30 - t * 6) * .07);
        pos.setXYZ(i, a.x + (endX - a.x) * t, a.y + (endY - a.y) * t - sag + wave, a.z + (endZ - a.z) * t);
      }
      pos.needsUpdate = true;
      this.line.visible = !!(g.lure || g.phase === 'fight');
    }

    if (this.rain) {
      this.rain.visible = (this.rainBlend ?? 0) > 0.02 && this.underBlend < .55;
      if (this.rain.visible) {
        const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
        const fall = dt * (this.storm ? 26 : 16);
        for (let i = 0; i < p.count; i += 2) {
          let y = p.getY(i) - fall;
          if (y < 0) y = 15;
          p.setY(i, y);
          p.setY(i + 1, y - (this.storm ? .7 : .48));
          p.setX(i + 1, p.getX(i) + atmo.windX * atmo.windSpeed * 0.22);
          p.setZ(i + 1, p.getZ(i) + atmo.windZ * atmo.windSpeed * 0.22);
        }
        p.needsUpdate = true; this.rain.position.set(g.x, 0, g.z);
      }
    }
    if (this.birds) this.birds.visible = false; // Phase 6 instanced birds replace the static flock.
    // Bait boil excitement decays; approach/nibble/bite events feed it.
    this.boilAmt = Math.max(0, this.boilAmt - dt * 0.45);
    if (this.life) {
      this.life.update({
        time: g.time, dt, atmo, tide, style: g.location.style, night,
        rain: rainAmount, cloudColor: light.cloudColor, horizon: light.skyHorizon,
        playerX: g.x, playerZ: g.z,
        lure: g.lure ? { x: g.lure.x, z: g.lure.z } : null,
        boil: this.boilAmt,
        strangerPresent: strangerPresent(g.clock.hour, g.location.id),
      });
      this.lifeStats = this.life.stats;
      this.life.group.visible = this.underBlend < .55;
    }
    if (this.debris) {
      this.debris.children.forEach((bit, i) => {
        bit.position.x += Math.sin(g.time * 0.3 + i) * 0.004 + g.clock.flow * 0.01 + atmo.windX * atmo.windSpeed * dt * 0.12;
        bit.position.z += Math.cos(g.time * 0.22 + i) * 0.003 + atmo.windZ * atmo.windSpeed * dt * 0.12;
        bit.position.y = tide + 0.015 + Math.sin(g.time * 1.4 + i) * 0.012;
        bit.rotation.z = g.time * 0.15 + i;
      });
    }

    if (this.prints) {
      const dummy = this.tmpDummy;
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
      const show = !!r && r.strength >= .42;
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
      this.renderFrame(tide, false);
      return;
    }

    // Phase 8 context camera. The sim is untouched: phase/mode/talk/travel
    // only choose framing. Position and look target are critically damped
    // springs, the boom pulls in instantly around analytic mangrove/jetty
    // colliders and recovers slowly, and the surface crossing blends the
    // above/below rigs instead of snapping.
    const reduced = this.reducedMotion;
    const lookRate = reduced ? 18 : 11;
    const lookEase = 1 - Math.exp(-Math.max(0, dt) * lookRate);
    this.lookYaw += (this.lookTargetYaw - this.lookYaw) * lookEase;
    this.lookPitch += (this.lookTargetPitch - this.lookPitch) * lookEase;
    const talking = g.time < this.talkUntil;
    const travelling = g.time < this.travelUntil;
    const context = cameraContextFor({
      phase: g.phase,
      mode: g.mode,
      kayakTransition: !!g.kayakTransition,
      under: this.underBlend > .5 || (this.under || g.under),
      talking,
      travelling,
    });
    const tension = g.phase === 'fight' && g.fight
      ? clamp(g.fight.tension / Math.max(.1, g.fight.limit), 0, 1)
      : g.phase === 'bite' ? .72 : 0;
    const fishDistance = g.fight?.dist ?? (g.hooked ? Math.hypot(g.hooked.x - g.x, g.hooked.z - g.z) : 7);
    const plan = cameraPlan(context, {
      aspect: this.host.clientWidth / Math.max(1, this.host.clientHeight),
      width: this.host.clientWidth,
      reducedMotion: reduced,
      tension,
      fishDistance,
      power: g.power,
    });
    const yaw = g.yaw + this.lookYaw;
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const anchor = { x: g.x, y: gy + 1.12, z: g.z };

    // Subject the frame must keep readable beside the fisher/rod/line.
    let subject = { x: g.x + fwdX * plan.lookAhead, y: gy + plan.lookHeight, z: g.z + fwdZ * plan.lookAhead };
    if ((context === 'flying' || context === 'present') && g.lure) {
      subject = { x: g.lure.x, y: tide + .08, z: g.lure.z };
    } else if (context === 'bite' && g.hooked) {
      subject = { x: g.hooked.x, y: tide + .05, z: g.hooked.z };
    } else if (context === 'fight') {
      subject = { x: this.fightFishPos.x || g.hooked?.x || subject.x, y: Math.max(tide + .05, this.fightFishPos.y), z: this.fightFishPos.z || g.hooked?.z || subject.z };
    } else if (context === 'landed' && this.landedFish?.visible) {
      subject = { x: this.landedFish.position.x, y: this.landedFish.position.y + .18, z: this.landedFish.position.z };
    } else if (context === 'talk') {
      const npc = g.strangerNear && g.strangerPresent
        ? { x: STRANGER.x, z: STRANGER.z }
        : { x: LANDMARKS.mara.x, z: LANDMARKS.mara.z };
      subject = { x: (g.x + npc.x) / 2, y: gy + 1.18, z: (g.z + npc.z) / 2 };
    }

    // Above-water desired rig with collision-shortened boom.
    const desiredY = gy + plan.height + this.lookPitch * 1.15;
    const fullDest = {
      x: g.x - fwdX * plan.distance + rightX * plan.shoulder,
      y: desiredY,
      z: g.z - fwdZ * plan.distance + rightZ * plan.shoulder,
    };
    const ray = { x: fullDest.x - anchor.x, y: fullDest.y - anchor.y, z: fullDest.z - anchor.z };
    const rayLen = Math.max(.001, Math.hypot(ray.x, ray.y, ray.z));
    const rayDir = { x: ray.x / rayLen, y: ray.y / rayLen, z: ray.z / rayLen };
    const cylinders: CameraCylinder[] = [];
    for (const tree of this.mangroves) {
      if (!tree.visible) continue;
      const dx = tree.position.x - anchor.x, dz = tree.position.z - anchor.z;
      if (dx * dx + dz * dz > 15 * 15) continue;
      const baseY = ground(tree.position.x, tree.position.z);
      const sx = Math.max(.35, tree.scale.x);
      // Trunk/roots plus a softer canopy volume: enough to stop the lens
      // burying itself in leaves without raycasting scanned geometry.
      cylinders.push({ x: tree.position.x, z: tree.position.z, radius: .42 * sx, minY: baseY - .2, maxY: baseY + 2.7 * tree.scale.y });
      cylinders.push({ x: tree.position.x, z: tree.position.z, radius: 1.55 * sx, minY: baseY + 2.25 * tree.scale.y, maxY: baseY + 5.6 * tree.scale.y });
    }
    if (this.mara?.visible) cylinders.push({ x: LANDMARKS.mara.x, z: LANDMARKS.mara.z, radius: .38, minY: gy - .4, maxY: gy + 2 });
    if (g.strangerPresent) cylinders.push({ x: STRANGER.x, z: STRANGER.z, radius: .4, minY: gy - .4, maxY: gy + 2.05 });
    const boxes: CameraBox[] = [];
    if (this.jettyObj?.visible) {
      boxes.push({ minX: LANDMARKS.jetty.x - 1.18, maxX: LANDMARKS.jetty.x + 1.18, minY: -.25, maxY: 1.28, minZ: -2.45, maxZ: 6.75 });
    }
    let obstruction = obstructionDistance(anchor, rayDir, rayLen, cylinders, boxes);
    // Terrain clearance along the boom, sampled cheaply.
    for (let i = 2; i <= 8; i++) {
      const t = i / 8;
      const px = anchor.x + ray.x * t, pz = anchor.z + ray.z * t, py = anchor.y + ray.y * t;
      if (ground(px, pz) + .38 > py) { obstruction = Math.min(obstruction, rayLen * Math.max(.12, t - .14)); break; }
    }
    const obstructionBoom = Number.isFinite(obstruction)
      ? Math.max(1.15, plan.distance * clamp((obstruction - .32) / rayLen, .12, 1))
      : plan.distance;
    this.cameraBoom = resolveBoom(this.cameraBoom, plan.distance, obstructionBoom, dt);
    const boomT = plan.distance > 0 ? this.cameraBoom / plan.distance : 1;
    const abovePos = {
      x: anchor.x + ray.x * boomT,
      y: Math.max(anchor.y + ray.y * boomT, ground(anchor.x + ray.x * boomT, anchor.z + ray.z * boomT) + .42),
      z: anchor.z + ray.z * boomT,
    };
    const aheadLook = { x: g.x + fwdX * plan.lookAhead, y: gy + plan.lookHeight, z: g.z + fwdZ * plan.lookAhead };
    const aboveLook = {
      x: aheadLook.x + (subject.x - aheadLook.x) * plan.subjectWeight,
      y: aheadLook.y + (subject.y - aheadLook.y) * plan.subjectWeight,
      z: aheadLook.z + (subject.z - aheadLook.z) * plan.subjectWeight,
    };

    // Underwater desired rig: ahead in deep-enough water, looking along the
    // player's yaw with a gentle subject pull toward the nearest interest.
    let ux = g.x, uz = g.z;
    for (let s = 0; s < 8; s++) {
      const nx = g.x + Math.sin(g.yaw) * s, nz = g.z + Math.cos(g.yaw) * s;
      if (depthAt(nx, nz, g.clock.tide) > .7) { ux = nx; uz = nz; break; }
    }
    const underPos = {
      x: ux,
      y: Math.min(tide - .34, Math.max(ground(ux, uz) + .3, tide - .85)),
      z: uz,
    };
    const underAhead = { x: ux + fwdX * 6, y: Math.max(ground(ux + fwdX * 6, uz + fwdZ * 6) + .22, tide - .55), z: uz + fwdZ * 6 };
    const underSubject = g.hooked && (g.phase === 'bite' || g.phase === 'fight')
      ? { x: g.hooked.x, y: tide - .35, z: g.hooked.z }
      : underAhead;
    const underLook = {
      x: underAhead.x + (underSubject.x - underAhead.x) * .25,
      y: underAhead.y + (underSubject.y - underAhead.y) * .25,
      z: underAhead.z + (underSubject.z - underAhead.z) * .25,
    };

    const blend = smoothstep01(this.underBlend);
    const desiredPos = {
      x: abovePos.x + (underPos.x - abovePos.x) * blend,
      y: abovePos.y + (underPos.y - abovePos.y) * blend,
      z: abovePos.z + (underPos.z - abovePos.z) * blend,
    };
    const desiredLook = {
      x: aboveLook.x + (underLook.x - aboveLook.x) * blend,
      y: aboveLook.y + (underLook.y - aboveLook.y) * blend,
      z: aboveLook.z + (underLook.z - aboveLook.z) * blend,
    };

    if (!this.cameraInitialised) {
      this.cameraPosSpring.snap(desiredPos);
      this.cameraLookSpring.snap(desiredLook);
      this.cameraFovSpring.snap(plan.fov);
      this.cameraBoom = plan.distance;
      this.cameraInitialised = true;
    } else if (context === 'travel' && this.camera.position.distanceTo(this.tmpV.set(desiredPos.x, desiredPos.y, desiredPos.z)) > 10) {
      // Travel is a cut in the sim; start the new place wide/high and let
      // the spring settle into roam framing. Reduced motion starts settled.
      if (reduced) {
        this.cameraPosSpring.snap(desiredPos);
        this.cameraLookSpring.snap(desiredLook);
      } else {
        this.cameraPosSpring.snap({ x: desiredPos.x - fwdX * 1.6, y: desiredPos.y + .8, z: desiredPos.z - fwdZ * 1.6 });
        this.cameraLookSpring.snap(desiredLook);
      }
    }
    const pos = this.cameraPosSpring.update(desiredPos, plan.omega, dt);
    const look = this.cameraLookSpring.update(desiredLook, plan.lookOmega, dt);
    const shake = cameraShakeOffset(g.time, plan.shake);
    this.camera.position.set(pos.x + shake.x, pos.y + shake.y, pos.z + shake.z);
    this.camera.lookAt(look.x + shake.x * .35, look.y + shake.y * .35, look.z + shake.z * .35);
    const fov = this.cameraFovSpring.update(plan.fov, reduced ? 10 : 6.5, dt);
    if (Math.abs(fov - this.camera.fov) > .01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.cameraStats = {
      context,
      fov: Math.round(fov * 10) / 10,
      boom: Math.round(this.cameraBoom * 100) / 100,
      desiredBoom: Math.round(plan.distance * 100) / 100,
      obstruction: Number.isFinite(obstruction) ? Math.round(obstruction * 100) / 100 : 0,
      underBlend: Math.round(this.underBlend * 1000) / 1000,
      surfacePulse: Math.round(this.surfacePulse * 1000) / 1000,
      reducedMotion: reduced,
      shake: Math.round(plan.shake * 1000) / 1000,
    };
    if (this.skyDome && this.skyDome.visible) this.skyDome.position.copy(this.camera.position);
    this.renderFrame(tide, this.underBlend > .35);
  }

  /** Reflection pass (medium+) then the main render. Draw-call stats
   *  include both, so ?perf=1 stays honest about the extra pass. */
  private renderFrame(tide: number, under: boolean): void {
    this.frameCount++;
    this.renderer.info.reset();
    const interval = this.quality.reflectionInterval * (this.adaptive.scale < .85 ? 2 : 1);
    if (this.reflection && !under && interval > 0 && this.frameCount % interval === 0) {
      // Shadow map renders once (in the reflection pass) and is reused
      // by the main render below.
      if (this.quality.shadows) { this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = true; }
      const hide: THREE.Object3D[] = [this.water, this.contactGroup];
      if (this.rain) hide.push(this.rain);
      if (this.prints) hide.push(this.prints);
      if (this.fishShadows) hide.push(this.fishShadows);
      if (this.debris) hide.push(this.debris);
      if (this.birds) hide.push(this.birds);
      if (this.life) hide.push(...this.life.hideInReflection);
      if (this.landedFish) hide.push(this.landedFish);
      for (const [, m] of this.fish) hide.push(m);
      for (const r of this.rings) hide.push(r);
      const ok = this.reflection.render(this.renderer, this.scene, this.camera, tide, hide);
      this.waterMat.uniforms.uHasReflect.value = ok ? 1 : 0;
      if (ok) (this.waterMat.uniforms.uReflectMatrix.value as THREE.Matrix4).copy(this.reflection.textureMatrix);
    } else if (!this.reflection || under) {
      this.waterMat.uniforms.uHasReflect.value = 0;
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.renderer.shadowMap.autoUpdate = true;
    this.noteFps();
  }

  private noteFps(): void {
    const now = performance.now();
    if (this.lastFpsAt) {
      const frameMs = now - this.lastFpsAt;
      const instant = 1000 / Math.max(1, frameMs);
      this.fps = this.fps === 0 ? instant : this.fps + (instant - this.fps) * 0.12;
      if (frameMs > 0 && frameMs < 1000) {
        this.frameSamples.push(frameMs);
        if (this.frameSamples.length > 240) this.frameSamples.shift();
      }
      const changed = this.adaptive.sample(frameMs);
      if (changed !== null) { this.applyPixelRatio(); this.resize(); }
    }
    this.lastFpsAt = now;
    if (now - this.perfUpdatedAt < 500) return;
    this.perfUpdatedAt = now;
    const sorted = [...this.frameSamples].sort((a, b) => a - b);
    const info = this.renderer.info;
    const gl = this.renderer.getContext();
    this.perfStats = {
      fps: Math.round(this.fps * 10) / 10,
      frameMsAvg: sorted.length ? Math.round((sorted.reduce((a, b) => a + b, 0) / sorted.length) * 10) / 10 : 0,
      frameMsP95: sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]! * 10) / 10 : 0,
      quality: this.quality.name,
      adaptiveScale: this.adaptive.scale,
      pixelRatio: this.renderer.getPixelRatio(),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
    };
    if (this.perfOverlay) {
      const p = this.perfStats;
      this.perfOverlay.textContent =
        `${p.fps} fps · ${p.frameMsAvg} ms avg · ${p.frameMsP95} ms p95\n` +
        `${p.quality} · scale ${p.adaptiveScale} · ratio ${p.pixelRatio.toFixed(2)} · ${p.buffer[0]}×${p.buffer[1]}\n` +
        `${p.drawCalls} calls · ${Math.round(p.triangles / 1000)}k tris · ${p.geometries} geo · ${p.textures} tex`;
    }
  }
}
