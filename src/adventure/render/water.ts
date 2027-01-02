/**
 * Saltwake water (Phase 2). One shader for every location; the profile
 * per location style changes turbidity, foam, flow and clarity.
 *
 * Reflection strategy by tier, honestly:
 * - low: no render target. Fresnel blend of the Phase 1 sky rig
 *   (skyTop/horizon/sun colour from lightingFor) plus a dark bank tint
 *   at grazing angles toward the mangrove banks, so the reflection
 *   still follows time, weather and sun position.
 * - medium/high/cinematic: a real planar reflection of the actual
 *   scene (sky dome, mangroves, jetty, fisher, kayak) rendered with a
 *   mirrored camera and oblique near-plane clipping, adapted from
 *   three.js Reflector (MIT, three.js authors). Medium renders it at
 *   320px every second frame; high 512px, cinematic 768px, each frame.
 *   The adaptive pixel-ratio scale stretches the interval when the
 *   device is struggling.
 *
 * Research notes and rejected alternatives live in the Phase 2
 * evidence README.
 */
import * as THREE from 'three';
import type { LocationStyle } from '../sim/locations';
import type { QualityName } from './quality';

export interface WaterProfile {
  /** 0 clear bay water, 1 muddy creek. Drives absorption + bed visibility. */
  turbidity: number;
  /** Shoreline/crest foam amount. */
  foam: number;
  /** Surface drift/current line strength. */
  flow: number;
  /** Caustic strength in the shallows. */
  caustic: number;
  /** Deep/shallow colour multipliers over the location waterTint. */
  deep: [number, number, number];
  shallow: [number, number, number];
  /** Dark vegetation reflection approximation strength (low tier). */
  bank: number;
}

export const WATER_PROFILES: Record<LocationStyle, WaterProfile> = {
  // Olive, tannin-stained, mangrove reflections, gentle tide flow.
  estuary: { turbidity: 0.55, foam: 0.55, flow: 0.7, caustic: 0.55, deep: [0.75, 1.0, 0.82], shallow: [0.92, 0.98, 0.66], bank: 0.75 },
  // Clearer bay water over rock, swell foam on the edges.
  rocks: { turbidity: 0.18, foam: 1.0, flow: 0.35, caustic: 0.9, deep: [0.55, 0.95, 1.15], shallow: [0.8, 1.05, 1.05], bank: 0.15 },
  jetty: { turbidity: 0.25, foam: 0.5, flow: 0.3, caustic: 0.8, deep: [0.6, 0.95, 1.12], shallow: [0.85, 1.05, 1.0], bank: 0.1 },
  // Still, green, weed-dark weir pool; almost no foam, slow drift.
  weir: { turbidity: 0.45, foam: 0.12, flow: 0.18, caustic: 0.4, deep: [0.55, 0.9, 0.55], shallow: [0.8, 1.0, 0.6], bank: 0.55 },
  // Bright shallow flats, swash foam, clear over sand.
  beach: { turbidity: 0.15, foam: 0.9, flow: 0.4, caustic: 1.0, deep: [0.5, 0.95, 1.05], shallow: [0.9, 1.08, 0.95], bank: 0.05 },
  // Creek/marina water: murkier, current lines, rock-wall foam.
  breakwater: { turbidity: 0.6, foam: 0.65, flow: 0.85, caustic: 0.45, deep: [0.65, 0.92, 0.9], shallow: [0.9, 1.0, 0.78], bank: 0.35 },
};

export function waterProfileFor(style: LocationStyle): WaterProfile {
  return WATER_PROFILES[style];
}

export interface ReflectionPlan { size: number; interval: number }
export function reflectionPlan(quality: QualityName): ReflectionPlan {
  switch (quality) {
    case 'low': return { size: 0, interval: 0 };
    case 'medium': return { size: 320, interval: 2 };
    case 'high': return { size: 512, interval: 1 };
    case 'cinematic': return { size: 768, interval: 1 };
  }
}

/** Ripple disturbance kinds shared with sim/feedback. */
export const RIPPLE_KIND = { splash: 0, nibble: 1, bite: 2, paddle: 3 } as const;

export const WATER_VERT = `
uniform float uTime; uniform float uChop; uniform float uFlow; uniform float uTide;
uniform vec2 uWindDir; uniform float uWindSpeed;
uniform sampler2D uGround;
uniform vec4 uWake; uniform float uWakeAmt;
varying vec3 vWorld; varying vec3 vN; varying float vFoam; varying float vCrest; varying vec4 vReflUv;
uniform mat4 uReflectMatrix;
float bedAt(vec2 xz) {
  vec2 guv = vec2((xz.x + 58.0) / 116.0, (xz.y + 46.0) / 88.0);
  return texture2D(uGround, guv).r * 5.0 - 3.0;
}
void main() {
  vec3 p = position;
  // Plane geometry is XY before the mesh rotation; world xz = (x, -y).
  vec2 wxz = vec2(p.x, -p.y);
  float depth = max(0.0, uTide - bedAt(wxz));
  // Waves flatten over the shallows and steepen slightly in the channel.
  float amp = uChop * mix(0.25, 1.0, smoothstep(0.05, 1.1, depth));
  float t = uTime;
  // Phase 6: wave trains travel with the shared wind field.
  vec2 d1 = normalize(uWindDir + vec2(uFlow * 0.22, 0.0));
  vec2 d2 = normalize(vec2(-uWindDir.y, uWindDir.x) * 0.7 + uWindDir * 0.7);
  vec2 d3 = normalize(uWindDir * 1.3 + vec2(-uWindDir.y, uWindDir.x) * 0.45);
  float ph1 = dot(wxz, d1) * 0.34 - t * (0.75 + uWindSpeed * 0.65);
  float ph2 = dot(wxz, d2) * 0.58 - t * (0.55 + uWindSpeed * 0.5);
  float ph3 = dot(wxz, d3) * 1.25 - t * (1.1 + uWindSpeed * 0.9);
  // Sharpened crests (Gerstner-lite): pow on the sine, no horizontal push
  // so the shoreline stays registered with the terrain.
  float w = (pow(sin(ph1) * 0.5 + 0.5, 1.6) - 0.42) * 0.13
          + (sin(ph2)) * 0.055
          + (sin(ph3)) * 0.022;
  w *= amp;
  // Kayak hull depression + trailing V wake lift.
  if (uWakeAmt > 0.001) {
    vec2 rel = wxz - uWake.xy;
    vec2 fwd = uWake.zw;
    float along = dot(rel, fwd);
    float side = dot(rel, vec2(-fwd.y, fwd.x));
    float hull = exp(-(along * along) * 0.55 - side * side * 3.2) * -0.035;
    float behind = clamp(-along / 7.0, 0.0, 1.0);
    float vline = exp(-pow(abs(side) - behind * 2.6, 2.0) * 2.4) * (1.0 - behind) * step(along, 0.4);
    w += (hull + vline * sin(behind * 22.0 - t * 6.0) * 0.016) * uWakeAmt;
  }
  p.z += w;
  vCrest = w;
  vFoam = smoothstep(0.045, 0.11, w) * smoothstep(0.25, 1.2, depth);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  float dx = cos(ph1) * 0.13 * 0.34 * d1.x + cos(ph2) * 0.055 * 0.58 * d2.x + cos(ph3) * 0.022 * 1.25 * d3.x;
  float dz = cos(ph1) * 0.13 * 0.34 * d1.y + cos(ph2) * 0.055 * 0.58 * d2.y + cos(ph3) * 0.022 * 1.25 * d3.y;
  vN = normalize(vec3(-dx * amp, 1.0, -dz * amp));
  vReflUv = uReflectMatrix * world;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const WATER_FRAG = `
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSunDir; uniform vec3 uSunColor;
uniform vec3 uSky; uniform vec3 uSkyTop; uniform vec3 uHorizon; uniform vec3 uFogColor;
uniform float uSunI; uniform float uLight; uniform float uRain; uniform float uUnder;
uniform float uNight; uniform float uWarm; uniform float uCloud;
uniform float uTime; uniform float uTide; uniform float uFlow; uniform float uHasEnv;
uniform vec2 uWindDir; uniform float uWindSpeed;
uniform float uTurbidity; uniform float uFoamAmt; uniform float uFlowAmt; uniform float uCausticAmt;
uniform float uBankAmt; uniform float uFogNear; uniform float uFogFar;
uniform sampler2D uNrm; uniform sampler2D uGround; uniform sampler2D uSand; uniform sampler2D uMud;
uniform sampler2D uEnv; uniform sampler2D uReflect; uniform float uHasReflect; uniform float uReflectBlur;
uniform vec4 uRipple[8]; uniform float uRippleKind[8];
uniform vec4 uWake; uniform float uWakeAmt;
varying vec3 vWorld; varying vec3 vN; varying float vFoam; varying float vCrest; varying vec4 vReflUv;
vec2 envUv(vec3 d) {
  return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float causticLayer(vec2 p, float t) {
  vec2 q = p;
  float c = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    q += vec2(sin(q.y * 1.7 + t * (0.7 + fi * 0.23)), cos(q.x * 1.6 - t * (0.6 + fi * 0.19))) * 0.35;
    c += pow(abs(sin(q.x * 2.1 + sin(q.y * 1.9 + t))), 6.0);
  }
  return c / 3.0;
}
void main() {
  float flow = uFlow * uFlowAmt;
  vec2 drift = uWindDir * uTime * (0.012 + uWindSpeed * 0.028) + vec2(uTime * flow * 0.04, -uTime * flow * 0.018);
  vec2 uv = vWorld.xz * 0.075 + drift;
  vec3 n1 = texture2D(uNrm, uv).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNrm, uv * 2.7 - uWindDir * uTime * (0.02 + uWindSpeed * 0.035)).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uNrm, vWorld.xz * 0.62 + uWindDir * uTime * (0.03 + uWindSpeed * 0.05)).xyz * 2.0 - 1.0;
  float chopN = 0.62 + uWindSpeed * 0.42 + uRain * 0.45 + abs(flow) * 0.3;
  vec3 n = normalize(vN + vec3(n1.x, 0.0, n1.y) * 0.42 * chopN
                          + vec3(n2.x, 0.0, n2.y) * 0.22 * chopN
                          + vec3(n3.x, 0.0, n3.y) * 0.11);
  // Tide current lines stretched along the flow.
  float current = sin(vWorld.x * 0.5 + vWorld.z * 0.16 + uTime * (0.6 + flow * 1.4)) * 0.5 + 0.5;
  n.x += (current - 0.5) * 0.08 * uFlowAmt;
  n = normalize(n);
  // Rain rings: hashed cells, each with an expanding ring.
  float rainRing = 0.0;
  if (uRain > 0.02) {
    vec2 cell = floor(vWorld.xz * 2.6);
    vec2 f = fract(vWorld.xz * 2.6) - 0.5;
    float h = hash(cell);
    float phase = fract(uTime * (0.55 + h * 0.5) + h * 7.0);
    float d = length(f - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6);
    rainRing = smoothstep(0.05, 0.0, abs(d - phase * 0.42)) * (1.0 - phase) * uRain;
    n = normalize(n + vec3(f.x, 0.0, f.y) * rainRing * 0.35);
  }
  // Event disturbances: cast splash, nibble rings, bite burst, paddle dip.
  float rippleN = 0.0; float rippleFoam = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 rp = uRipple[i];
    if (rp.w < 0.01) continue;
    float kind = uRippleKind[i];
    float d = length(vWorld.xz - rp.xy);
    float speed = kind > 1.5 && kind < 2.5 ? 13.0 : 9.0;
    float freq = kind > 0.5 && kind < 1.5 ? 26.0 : 17.0;
    float spread = kind > 1.5 && kind < 2.5 ? 0.85 : 1.35;
    float ring = sin(d * freq - rp.z * speed) * exp(-d * spread) * rp.w * max(0.0, 1.0 - rp.z * 0.32);
    rippleN += ring;
    rippleFoam += abs(ring) * (kind > 1.5 && kind < 2.5 ? 0.9 : 0.45);
  }
  n = normalize(n + vec3(rippleN * 0.4, 0.0, rippleN * 0.26));

  vec2 guv = vec2((vWorld.x + 58.0) / 116.0, (vWorld.z + 46.0) / 88.0);
  float bed = texture2D(uGround, guv).r * 5.0 - 3.0;
  float depth = max(0.0, uTide - bed);
  // Beer-Lambert absorption: red dies first, turbidity shortens the path.
  float clarity = mix(1.25, 0.42, uTurbidity) * mix(1.0, 0.62, uRain);
  vec3 absorb = exp(-depth * vec3(0.85, 0.38, 0.30) / clarity);
  vec2 refrUv = vWorld.xz + n.xz * (0.42 + depth * 0.10);
  vec3 sand = texture2D(uSand, refrUv * 0.18).rgb;
  vec3 mud = texture2D(uMud, refrUv * 0.14).rgb;
  float mudMix = smoothstep(0.3, 1.2, depth) * (0.45 + uTurbidity * 0.55);
  vec3 bedCol = mix(sand * vec3(0.95, 0.82, 0.54), mud * vec3(0.5, 0.43, 0.26), mudMix);
  float caust = causticLayer(refrUv * 1.35, uTime) * uCausticAmt;
  float caustFade = (1.0 - smoothstep(0.15, 1.7, depth)) * uLight * (1.0 - uRain * 0.75) * (1.0 - uNight * 0.9);
  bedCol *= 0.92 + caust * caustFade * 0.85;
  bedCol *= absorb * 1.22;
  // Wet-sand darkening right at the waterline.
  bedCol *= mix(0.72, 1.0, smoothstep(0.0, 0.22, depth));

  vec3 mid = mix(uShallow, uDeep, 0.5);
  vec3 col = mix(uShallow, mid, smoothstep(0.06, 0.8, depth));
  col = mix(col, uDeep, smoothstep(0.8, 2.5, depth));
  col *= mix(vec3(1.0), absorb * 1.7, 0.35 + smoothstep(0.2, 2.0, depth) * 0.4);
  float seeBed = (1.0 - smoothstep(0.03, mix(2.1, 0.65, uTurbidity), depth)) * clarity * (1.0 - uNight * 0.55);
  col = mix(col, bedCol, clamp(seeBed, 0.0, 1.0) * 0.72);
  col += uSunColor * caust * caustFade * seeBed * 0.10;
  col += vec3(0.04, 0.05, 0.025) * (current - 0.5) * uFlowAmt;

  vec3 view = normalize(cameraPosition - vWorld);
  float ndv = max(dot(view, n), 0.0);
  // Schlick Fresnel for water (F0 ~0.02), roughened by chop and rain.
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  fres = mix(fres, clamp(fres * 1.5, 0.0, 1.0), 0.35);
  vec3 R = reflect(-view, n);
  R.y = abs(R.y);
  // Sky reflection from the actual Phase 1 rig.
  vec3 skyRefl = mix(uHorizon, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.65));
  skyRefl = mix(skyRefl, uSky, 0.25);
  vec3 refl = skyRefl;
  if (uHasEnv > 0.5) {
    vec3 hdr = texture2D(uEnv, envUv(R)).rgb;
    vec3 mapped = (hdr * 0.5) / (vec3(1.0) + hdr * 0.5);
    refl = mix(refl, mapped * (0.55 + uLight * 0.6), 0.55);
  }
  // Low-tier vegetation approximation: dark bank reflection at grazing
  // angles toward the north/east/west banks (never toward open south).
  float bankDir = smoothstep(0.1, 0.75, -R.z) * 0.7 + smoothstep(0.45, 0.95, abs(R.x)) * 0.5;
  vec3 bankCol = mix(vec3(0.05, 0.10, 0.045), uHorizon, 0.18) * (0.35 + uLight * 0.75);
  refl = mix(refl, bankCol, clamp(bankDir, 0.0, 1.0) * uBankAmt * (1.0 - uHasReflect) * smoothstep(0.35, 0.05, R.y));
  if (uHasReflect > 0.5) {
    vec2 puv = vReflUv.xy / max(vReflUv.w, 0.0001);
    puv += n.xz * (0.035 + uRain * 0.02);
    vec3 planar = texture2D(uReflect, puv).rgb;
    if (uReflectBlur > 0.5) {
      float b = 0.006 + uRain * 0.006;
      planar += texture2D(uReflect, puv + vec2(b, 0.0)).rgb;
      planar += texture2D(uReflect, puv + vec2(-b, 0.0)).rgb;
      planar += texture2D(uReflect, puv + vec2(0.0, b)).rgb;
      planar += texture2D(uReflect, puv + vec2(0.0, -b)).rgb;
      planar /= 5.0;
    }
    // The reflection pass is tone-mapped once; lift it back toward the
    // scene exposure so mangroves do not reflect near-black.
    planar = pow(clamp(planar, 0.0, 1.0), vec3(0.82)) * 1.12;
    float inFrame = step(0.001, puv.x) * step(puv.x, 0.999) * step(0.001, puv.y) * step(puv.y, 0.999);
    refl = mix(refl, planar, inFrame * 0.92);
  }
  float sunFace = max(dot(R, normalize(uSunDir)), 0.0);
  refl += uSunColor * pow(sunFace, 90.0) * uSunI * 0.55 * (1.0 - uCloud * 0.75);
  float reflAmt = clamp((0.10 + fres * 1.05) * (1.0 - seeBed * 0.45) * (1.0 - uRain * 0.2), 0.0, 0.92);
  col = mix(col, refl, reflAmt);
  // Sun glitter path: tight GGX-ish lobe plus sparkle breakup.
  vec3 hv = normalize(view + normalize(uSunDir));
  float ndh = max(dot(n, hv), 0.0);
  float rough = mix(0.055, 0.22, uRain) + abs(flow) * 0.02;
  float ggx = pow(ndh, 2.0 / max(rough * rough, 0.004)) * (rough * 14.0);
  float sparkle = smoothstep(0.72, 0.98, hash(floor(vWorld.xz * 14.0) + floor(uTime * 7.0)));
  col += uSunColor * ggx * uSunI * (0.35 + sparkle * 0.9) * (1.0 - uCloud * 0.8) * (1.0 - uNight * 0.55);
  // Moon glitter at night keeps the same path, blue and dim.
  col += vec3(0.55, 0.65, 0.9) * ggx * uNight * 0.35 * (1.0 - uCloud * 0.85);
  col *= mix(1.0, 0.42, uNight);

  // Foam: swash band at the shoreline, crest foam, event foam, wake foam.
  float swash = sin(uTime * 0.9 - depth * 9.0 + sin(vWorld.x * 0.22 + vWorld.z * 0.3) * 1.6) * 0.5 + 0.5;
  float shoreBand = smoothstep(0.34, 0.02, depth) * smoothstep(-0.02, 0.05, depth);
  float foamNoise = texture2D(uNrm, vWorld.xz * 0.85 + vec2(uTime * 0.05, -uTime * 0.03)).r;
  float foamNoise2 = texture2D(uNrm, vWorld.xz * 2.3 - vec2(uTime * 0.07, uTime * 0.04)).g;
  float broken = smoothstep(0.42, 0.78, foamNoise * 0.65 + foamNoise2 * 0.45 + swash * 0.22);
  float foam = shoreBand * broken * (0.22 + swash * 0.5);
  foam = max(foam, vFoam * 0.5);
  foam = max(foam, rippleFoam * 0.6);
  foam = max(foam, rainRing * 0.35);
  if (uWakeAmt > 0.001) {
    vec2 rel = vWorld.xz - uWake.xy;
    vec2 fwd = uWake.zw;
    float along = dot(rel, fwd);
    float side = dot(rel, vec2(-fwd.y, fwd.x));
    float behind = clamp(-along / 7.0, 0.0, 1.0);
    float vline = exp(-pow(abs(side) - behind * 2.6, 2.0) * 3.0) * (1.0 - behind) * step(along, 0.4);
    float churn = exp(-along * along * 0.8 - side * side * 2.2);
    foam = max(foam, (vline * 0.9 + churn * 0.85) * uWakeAmt * (0.45 + 0.55 * broken));
  }
  foam *= uFoamAmt * mix(1.0, 0.5, uNight);
  vec3 foamCol = mix(vec3(0.90, 0.92, 0.86), vec3(0.40, 0.48, 0.54), uNight);
  foamCol *= 0.55 + uLight * 0.55;
  col = mix(col, foamCol, clamp(foam, 0.0, 0.92));

  float alpha = mix(0.06, 0.90, smoothstep(0.015, 1.8, depth));
  alpha = mix(alpha, 0.30, clamp(seeBed, 0.0, 1.0) * 0.75);
  alpha = max(alpha, clamp(foam, 0.0, 0.95));
  alpha = max(alpha, reflAmt * 0.85);
  // Soft shoreline: fade the last centimetres into the wet sand.
  alpha *= smoothstep(-0.015, 0.045, depth);

  // Atmospheric haze over distance, same fog as the land.
  float dist = length(cameraPosition - vWorld);
  float fogAmt = smoothstep(uFogNear, uFogFar, dist);
  col = mix(col, uFogColor, fogAmt * 0.85);

  if (uUnder > 0.5) {
    // From below: Snell window bright overhead, dark mirror at grazing,
    // sun glow through the surface, caustic shimmer on the underside.
    float up = clamp(view.y * -1.0, 0.0, 1.0);
    float window_ = smoothstep(0.25, 0.85, up);
    vec3 underDeep = mix(vec3(0.03, 0.10, 0.09), vec3(0.006, 0.025, 0.035), uNight);
    vec3 underSky = mix(uSkyTop * 0.9 + vec3(0.10, 0.14, 0.10), vec3(0.03, 0.06, 0.10), uNight);
    col = mix(underDeep, underSky, window_);
    col += uSunColor * pow(max(dot(normalize(vec3(view.x, -view.y, view.z)), normalize(uSunDir)), 0.0), 24.0) * uSunI * 0.5 * (1.0 - uNight);
    col += vec3(0.08, 0.12, 0.07) * caust * uLight * window_;
    alpha = mix(0.38, 0.62, window_);
  }
  gl_FragColor = vec4(col, alpha);
}`;

/**
 * Planar reflection of the real scene. Mirrored camera + oblique
 * near-plane clipping adapted from three.js Reflector (MIT).
 */
export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  private readonly virtualCamera = new THREE.PerspectiveCamera();
  private readonly reflectorPlane = new THREE.Plane();
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private readonly mirrorWorldPosition = new THREE.Vector3();
  private readonly cameraWorldPosition = new THREE.Vector3();
  private readonly rotationMatrix = new THREE.Matrix4();
  private readonly lookAtPosition = new THREE.Vector3();
  private readonly clipPlane = new THREE.Vector4();
  private readonly view = new THREE.Vector3();
  private readonly q = new THREE.Vector4();

  constructor(size: number) {
    this.target = new THREE.WebGLRenderTarget(size, size, { samples: 0, type: THREE.HalfFloatType });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
  }

  dispose(): void { this.target.dispose(); }

  /**
   * Render the scene mirrored about y = waterY into the target.
   * `hide` objects (water itself, rain, contact blobs) are skipped.
   * Returns false when the camera is at/below the surface.
   */
  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    waterY: number,
    hide: THREE.Object3D[],
  ): boolean {
    this.mirrorWorldPosition.set(0, waterY, 0);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    if (this.cameraWorldPosition.y <= waterY + 0.05) return false;
    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix).add(this.cameraWorldPosition);
    this.view.subVectors(this.mirrorWorldPosition, this.cameraWorldPosition);
    if (this.view.dot(this.normal) > 0) return false;
    this.view.reflect(this.normal).negate().add(this.mirrorWorldPosition);
    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.subVectors(this.cameraWorldPosition, this.lookAtPosition);
    this.lookAtPosition.reflect(this.normal).negate().add(this.cameraWorldPosition);
    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    this.virtualCamera.lookAt(this.lookAtPosition);
    this.virtualCamera.far = camera.far;
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1,
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    // Oblique frustum: clip everything below the water plane.
    this.reflectorPlane.setFromNormalAndCoplanarPoint(this.normal, this.mirrorWorldPosition);
    this.reflectorPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipPlane.set(
      this.reflectorPlane.normal.x, this.reflectorPlane.normal.y,
      this.reflectorPlane.normal.z, this.reflectorPlane.constant,
    );
    const projectionMatrix = this.virtualCamera.projectionMatrix;
    this.q.x = (Math.sign(this.clipPlane.x) + projectionMatrix.elements[8]!) / projectionMatrix.elements[0]!;
    this.q.y = (Math.sign(this.clipPlane.y) + projectionMatrix.elements[9]!) / projectionMatrix.elements[5]!;
    this.q.z = -1.0;
    this.q.w = (1.0 + projectionMatrix.elements[10]!) / projectionMatrix.elements[14]!;
    this.clipPlane.multiplyScalar(2.0 / this.clipPlane.dot(this.q));
    projectionMatrix.elements[2] = this.clipPlane.x;
    projectionMatrix.elements[6] = this.clipPlane.y;
    projectionMatrix.elements[10] = this.clipPlane.z + 1.0 - 0.003;
    projectionMatrix.elements[14] = this.clipPlane.w;

    const hidden: [THREE.Object3D, boolean][] = hide.map((o) => [o, o.visible]);
    for (const o of hide) o.visible = false;
    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, this.virtualCamera);
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setRenderTarget(prevTarget);
    for (const [o, v] of hidden) o.visible = v;
    return true;
  }
}
