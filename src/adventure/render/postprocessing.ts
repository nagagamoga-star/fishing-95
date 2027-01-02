import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { LightRig } from './lighting';
import type { QualityName } from './quality';

/**
 * Phase 5 finishing pipeline.
 *
 * One custom linear-HDR pass combines depth-aware AO, contextual depth of
 * field, aerial haze, colour grade and a restrained vignette. That keeps
 * the pass count flat: Render -> Finish -> Bloom -> Output. Bloom and
 * OutputPass remain three.js native passes; no new
 * dependency is shipped.
 */
export interface PostPlan {
  /** MSAA samples on the composer's scene target (WebGL2). */
  samples: number;
  aoSamples: number;
  aoIntensity: number;
  aoRadius: number;
  bloom: boolean;
  fxaa: boolean;
  /** Maximum contextual DOF amount; 0 disables it for the tier. */
  dof: number;
  passCount: number;
}

export function postPlan(quality: QualityName): PostPlan {
  switch (quality) {
    case 'low':
      // No AO/bloom/DOF and no MSAA target: grade + FXAA only. Contact
      // shadows, baked terrain AO and material AO still ground the scene.
      return { samples: 0, aoSamples: 0, aoIntensity: 0, aoRadius: 0, bloom: false, fxaa: false, dof: 0, passCount: 3 };
    case 'medium':
      return { samples: 2, aoSamples: 8, aoIntensity: 0.30, aoRadius: 0.42, bloom: true, fxaa: false, dof: 0.35, passCount: 4 };
    case 'high':
      return { samples: 4, aoSamples: 12, aoIntensity: 0.40, aoRadius: 0.50, bloom: true, fxaa: false, dof: 0.55, passCount: 4 };
    case 'cinematic':
      return { samples: 4, aoSamples: 16, aoIntensity: 0.46, aoRadius: 0.58, bloom: true, fxaa: false, dof: 0.75, passCount: 4 };
  }
}

export interface GradeSettings {
  warm: number;
  night: number;
  saturation: number;
  contrast: number;
  shadowLift: number;
  vignette: number;
  haze: number;
  under: number;
}

/** Grade follows the Phase 1 rig; it never invents a second time of day. */
export function gradeFor(light: LightRig, under: boolean): GradeSettings {
  const rain = light.weather === 'rain' || light.weather === 'storm';
  const cloud = light.weather === 'cloud' || rain;
  return {
    warm: light.gradeWarm,
    night: light.gradeNight,
    saturation: under ? 0.84 : rain ? 0.92 : cloud ? 0.97 : 1.03 + light.gradeWarm * 0.25 - light.nightAmount * 0.08,
    contrast: under ? 0.97 : rain ? 0.99 : 1.04,
    // Lift only enough to keep fisher/rod/bite cues readable at night.
    shadowLift: 0.012 + light.nightAmount * 0.030 + (under ? 0.010 : 0),
    vignette: under ? 0.16 : 0.09 + light.nightAmount * 0.03,
    // Scene fog already does the heavy lifting; this is a whisper of
    // aerial perspective on top, strongest looking into warm haze.
    haze: under ? 0.05 : rain ? 0.05 : 0.035 + light.gradeWarm * 0.10,
    under: under ? 1 : 0,
  };
}

export interface BloomSettings { strength: number; radius: number; threshold: number }

/** Bloom is for sun glitter, sky disc and the stranger's lantern only. */
export function bloomFor(light: LightRig, under: boolean): BloomSettings {
  if (under) return { strength: 0.018, radius: 0.18, threshold: 1.10 };
  if (light.nightAmount > 0.65) return { strength: 0.065, radius: 0.26, threshold: 0.82 };
  if (light.weather === 'rain' || light.weather === 'storm') return { strength: 0.022, radius: 0.18, threshold: 1.18 };
  if (light.weather === 'cloud') return { strength: 0.028, radius: 0.20, threshold: 1.15 };
  if (light.gradeWarm > 0.12) return { strength: 0.052, radius: 0.24, threshold: 1.00 };
  return { strength: 0.034, radius: 0.20, threshold: 1.25 };
}

/** Approximate composer GPU memory: two half-float colour targets, two
 *  depth textures and UnrealBloom's mip chain (~1/3 of a full target). */
export function composerBytes(width: number, height: number, pixelRatio: number, bloom: boolean): number {
  const pixels = Math.max(1, width * pixelRatio) * Math.max(1, height * pixelRatio);
  const colour = pixels * 8 * 2; // RGBA16F x2
  const depth = pixels * 4 * 2; // DEPTH24 x2
  const bloomBytes = bloom ? pixels * 8 / 3 : 0;
  return Math.round(colour + depth + bloomBytes);
}

const FINISH = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.08 },
    uFar: { value: 260 },
    uProjection: { value: new THREE.Matrix4() },
    uAoSamples: { value: 0 },
    uAoIntensity: { value: 0 },
    uAoRadius: { value: 0.5 },
    uDof: { value: 0 },
    uFocus: { value: 8 },
    uWarm: { value: 0 },
    uNight: { value: 0 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uShadowLift: { value: 0.01 },
    uVignette: { value: 0.09 },
    uHaze: { value: 0.04 },
    uHazeColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
    uFogNear: { value: 50 },
    uFogFar: { value: 200 },
    uUnder: { value: 0 },
    uTime: { value: 0 },
    uUnderDistort: { value: 0 },
    uSurfacePulse: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uNear, uFar, uAoIntensity, uAoRadius, uDof, uFocus;
    uniform int uAoSamples;
    uniform mat4 uProjection;
    uniform float uWarm, uNight, uSaturation, uContrast, uShadowLift, uVignette, uHaze, uFogNear, uFogFar, uUnder;
    uniform float uTime, uUnderDistort, uSurfacePulse;
    uniform vec3 uHazeColor;
    varying vec2 vUv;

    float viewZ(float depth){
      return (uNear * uFar) / ((uFar - uNear) * depth - uFar);
    }
    vec3 viewPos(vec2 uv, float depth){
      float z = viewZ(depth);
      vec2 ndc = uv * 2.0 - 1.0;
      return vec3(ndc.x * -z / uProjection[0][0], ndc.y * -z / uProjection[1][1], z);
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    float ambientOcclusion(vec3 pos, float dist){
      if (uAoSamples <= 0 || uAoIntensity <= 0.0 || dist > 34.0) return 1.0;
      vec3 normal = normalize(cross(dFdx(pos), dFdy(pos)));
      if (normal.z < 0.0) normal = -normal;
      float rot = hash(vUv * uResolution) * 6.28318;
      vec3 tangent = normalize(abs(normal.x) > 0.9 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0)));
      vec3 bitangent = cross(normal, tangent);
      float occlusion = 0.0;
      for (int i = 0; i < 16; i++) {
        if (i >= uAoSamples) break;
        float fi = float(i);
        float angle = rot + fi * 2.39996; // golden-angle spiral
        float r = sqrt((fi + 0.5) / 16.0);
        vec3 dir = tangent * (cos(angle) * r) + bitangent * (sin(angle) * r) + normal * sqrt(max(0.0, 1.0 - r * r));
        vec3 samplePos = pos + dir * uAoRadius * (0.35 + 0.65 * r);
        vec4 clip = uProjection * vec4(samplePos, 1.0);
        if (clip.w <= 0.0) continue;
        vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        float sampleZ = viewZ(texture2D(tDepth, suv).x);
        float range = smoothstep(0.0, 1.0, uAoRadius / max(0.001, abs(pos.z - sampleZ)));
        // View z is negative: a closer occluder has the greater z.
        occlusion += (sampleZ >= samplePos.z + 0.025 + dist * 0.002 ? 1.0 : 0.0) * range;
      }
      float fade = 1.0 - smoothstep(22.0, 34.0, dist);
      return 1.0 - clamp(occlusion / float(uAoSamples), 0.0, 1.0) * uAoIntensity * fade;
    }

    vec3 dofSample(vec3 sharp, float dist, vec2 uv){
      if (uDof <= 0.001) return sharp;
      float coc = clamp(abs(dist - uFocus) / max(1.0, uFocus), 0.0, 1.0);
      // Foreground blur is kept weaker so the fisher/rod never smear.
      if (dist < uFocus) coc *= 0.45;
      float radius = coc * uDof * 0.0055;
      if (radius < 0.0004) return sharp;
      vec2 px = radius * vec2(uResolution.y / uResolution.x, 1.0);
      vec3 sum = sharp;
      sum += texture2D(tDiffuse, uv + px * vec2( 1.0,  0.0)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2(-1.0,  0.0)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2( 0.0,  1.0)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2( 0.0, -1.0)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2( 0.7,  0.7)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2(-0.7,  0.7)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2( 0.7, -0.7)).rgb;
      sum += texture2D(tDiffuse, uv + px * vec2(-0.7, -0.7)).rgb;
      return mix(sharp, sum / 9.0, clamp(coc * 1.4, 0.0, 0.85));
    }

    void main(){
      // Phase 8: one cheap refraction sample inside the existing finish
      // pass. Colour and depth use the same distorted UV so AO/DOF stay
      // coherent; the surface pulse adds a brief crossing shimmer.
      float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x)
        * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
      vec2 refractUv = vUv + vec2(
        sin(vUv.y * 34.0 + uTime * 1.7) + 0.55 * sin(vUv.y * 71.0 - uTime * 2.3),
        cos(vUv.x * 29.0 - uTime * 1.35) + 0.45 * sin((vUv.x + vUv.y) * 53.0 + uTime * 1.9)
      ) * (0.0026 * uUnderDistort * edge);
      float depth = texture2D(tDepth, refractUv).x;
      vec3 pos = viewPos(refractUv, depth);
      float dist = length(pos);
      bool sky = depth >= 0.9999;
      vec3 c = texture2D(tDiffuse, refractUv).rgb;
      if (!sky) c = dofSample(c, dist, refractUv);
      if (!sky) c *= mix(ambientOcclusion(pos, dist), 1.0, clamp(uUnder, 0.0, 1.0));

      // Aerial perspective: distant vegetation melts toward the rig haze.
      if (!sky) {
        float hazeAmt = smoothstep(uFogNear, uFogFar, dist) * uHaze;
        c = mix(c, uHazeColor, clamp(hazeAmt, 0.0, 0.35));
      }

      // Linear-HDR grade (OutputPass tone-maps after this).
      c = mix(c, c * vec3(1.16, 0.94, 0.72) + vec3(0.030, 0.008, 0.0), uWarm);
      c = mix(c, c * vec3(0.74, 0.82, 1.06), uNight);
      c *= mix(vec3(1.0), vec3(0.72, 0.96, 0.94), clamp(uUnder, 0.0, 1.0));
      float surfaceBand = exp(-pow((vUv.y - 0.5) * 4.2, 2.0)) * uSurfacePulse;
      c += vec3(0.10, 0.16, 0.15) * surfaceBand;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(lum), c, uSaturation);
      c = (c - 0.18) * uContrast + 0.18;
      c += uShadowLift * (1.0 - smoothstep(0.0, 0.35, lum));
      float vig = smoothstep(0.98, 0.38, length(vUv - 0.5));
      c *= mix(1.0 - uVignette, 1.0, vig);
      gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
    }`,
};

/** ShaderPass that binds the read buffer's depth texture each frame. */
export class FinishPass extends ShaderPass {
  constructor() {
    super(FINISH);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime = 0,
    maskActive = false,
  ): void {
    this.uniforms.tDepth.value = readBuffer.depthTexture;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }

  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    this.uniforms.uResolution.value.set(width, height);
  }
}

export const FINISH_FRAG = FINISH.fragmentShader;


/** Phase 8 underwater refraction strength. Phone-low and reduced-motion
 *  keep a hint of water without swimming edges; never a new pass. */
export function underDistortionAmount(quality: QualityName, reducedMotion: boolean, underBlend: number, surfacePulse: number): number {
  const tier = quality === 'low' ? 0.42 : quality === 'medium' ? 0.72 : 1;
  const motion = reducedMotion ? 0.16 : 1;
  const blend = Math.max(0, Math.min(1, underBlend));
  const pulse = Math.max(0, Math.min(1, surfacePulse));
  return Math.min(1.25, (blend + pulse * 0.55) * tier * motion);
}
