import type { Weather } from '../sim/clock';

export type Rgb = [number, number, number];

export interface LightRig {
  hour: number;
  weather: Weather | 'storm';
  sunElevation: number;
  sunAzimuth: number;
  sunColor: Rgb;
  sunIntensity: number;
  sky: Rgb;
  fogNear: number;
  fogFar: number;
  exposure: number;
  hdri: 'day' | 'sunset' | 'night' | 'overcast';
  label: string;
  /** 0 in daylight, 1 in full night; eased across dawn/dusk so values never snap. */
  nightAmount: number;
  hemiIntensity: number;
  hemiSky: Rgb;
  hemiGround: Rgb;
  fogColor: Rgb;
  skyTop: Rgb;
  skyHorizon: Rgb;
  cloudAmount: number;
  cloudColor: Rgb;
  rainOpacity: number;
  rainColor: Rgb;
  environmentIntensity: number;
  shadowIntensity: number;
  contactOpacity: number;
  gradeNight: number;
  gradeWarm: number;
  underBackground: Rgb;
  underFog: Rgb;
  underFogNear: number;
  underFogFar: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/**
 * Full night by 19:30 and until 04:51, easing in/out over about 51 game
 * minutes. The old rig switched every value at 19:06/05:24 in one frame.
 */
export function nightAmountFor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 19.5 || h < 4.85) return 1;
  if (h >= 18.65) return smooth((h - 18.65) / 0.85);
  if (h < 5.7) return 1 - smooth((h - 4.85) / 0.85);
  return 0;
}

export function lightingFor(hour: number, weather: Weather | 'storm'): LightRig {
  const h = ((hour % 24) + 24) % 24;
  const elev = Math.sin(((h - 6) / 12) * Math.PI);
  const nightAmount = nightAmountFor(h);
  const night = h < 5.4 || h >= 19.1;
  const dawn = h >= 5.4 && h < 7.4;
  const dusk = h >= 17 && h < 19.1;
  const storm = weather === 'storm';
  const rain = weather === 'rain' || storm;
  const cloud = weather === 'cloud' || rain;
  const warm = dawn || dusk;
  // Transition bases run to the ends of the nightAmount windows so the
  // daylight palette itself does not switch at the 19:06/05:24 labels.
  const evening = h >= 17 && h < 19.5;
  const morning = h >= 4.85 && h < 7.4;
  const warmBase = evening || morning;

  let hdri: LightRig['hdri'] = 'day';
  if (night) hdri = 'night';
  else if (warm) hdri = 'sunset';
  else if (cloud) hdri = 'overcast';

  const label = night ? 'night' : dawn ? 'dawn' : dusk && h >= 18.2 ? 'sunset' : dusk ? 'golden hour' : h >= 11 && h < 14 ? 'midday' : 'day';

  // Daylight/dusk values are the previous rig, unchanged away from the
  // transition windows. Night values lift the fisher with blue moon fill
  // while keeping sky, fog and clouds genuinely dark.
  const daySunColor: Rgb = warmBase ? [1, 0.52, 0.22] : [1, 0.93, 0.76];
  const daySky: Rgb = evening ? [0.86, 0.38, 0.16] : morning ? [0.70, 0.42, 0.32] : storm ? [0.10, 0.12, 0.14] : rain ? [0.28, 0.32, 0.34] : [0.28, 0.52, 0.78];
  const daySunIntensity = storm ? 0.30 : rain ? 0.52 : cloud ? 0.95 : warmBase ? 2.15 : 2.05;
  const dayExposure = evening ? 0.80 : storm ? 0.72 : rain ? 0.82 : 0.84;
  const dayFogNear = storm ? 14 : rain ? 22 : evening ? 32 : 42;
  const dayFogFar = storm ? 64 : rain ? 96 : evening ? 150 : 180;

  const nightSunIntensity = storm ? 0.44 : rain ? 0.54 : 0.66;
  const nightExposure = storm ? 1.05 : rain ? 1.09 : 1.12;
  const nightFogNear = storm ? 16 : rain ? 24 : 34;
  const nightFogFar = storm ? 72 : rain ? 104 : 150;
  const nightSky: Rgb = storm ? [0.018, 0.028, 0.05] : rain ? [0.025, 0.04, 0.075] : [0.03, 0.05, 0.10];

  // Previous haze formula, kept for daylight so day/dusk do not shift.
  const dayHaze: Rgb = [
    Math.min(1, daySky[0] * (warmBase ? 0.7 : 0.55) + (warmBase ? 0.22 : 0.28)),
    Math.min(1, daySky[1] * (warmBase ? 0.45 : 0.55) + (warmBase ? 0.16 : 0.26)),
    Math.min(1, daySky[2] * (warmBase ? 0.28 : 0.5) + (warmBase ? 0.08 : 0.22)),
  ];
  const nightFog: Rgb = storm ? [0.035, 0.045, 0.065] : rain ? [0.055, 0.07, 0.095] : [0.045, 0.065, 0.10];

  const daySkyTop: Rgb = storm ? [0.12, 0.14, 0.16] : rain ? [0.28, 0.32, 0.36] : warmBase ? [0.18, 0.28, 0.48] : [0.16, 0.40, 0.72];
  const daySkyHorizon: Rgb = storm ? [0.22, 0.24, 0.26] : rain ? [0.42, 0.46, 0.48] : (h >= 18.2 && h < 19.5) ? [0.96, 0.42, 0.16] : warmBase ? [0.98, 0.62, 0.28] : [0.72, 0.82, 0.88];
  const nightSkyTop: Rgb = storm ? [0.008, 0.014, 0.035] : rain ? [0.02, 0.032, 0.065] : [0.015, 0.025, 0.06];
  const nightSkyHorizon: Rgb = storm ? [0.035, 0.045, 0.07] : rain ? [0.065, 0.085, 0.12] : [0.05, 0.07, 0.12];

  const dayCloudAmount = storm ? 0.96 : rain ? 0.9 : 0.55;
  const nightCloudAmount = storm ? 0.97 : rain ? 0.92 : 0.22;
  const dayCloudColor: Rgb = [0.93, 0.94, 0.95];
  const nightCloudColor: Rgb = storm ? [0.07, 0.09, 0.13] : rain ? [0.10, 0.13, 0.19] : [0.16, 0.20, 0.28];

  const dayHemiIntensity = storm ? 0.30 : rain ? 0.40 : 0.34 + clamp01(elev * 1.7 + 0.12) * (cloud ? 0.72 : 1) * 0.22;
  const nightHemiIntensity = storm ? 0.58 : rain ? 0.66 : 0.74;

  return {
    hour: h,
    weather,
    sunElevation: elev,
    sunAzimuth: ((h - 6) / 12) * Math.PI,
    sunColor: mixRgb(daySunColor, [0.55, 0.64, 0.92], nightAmount),
    sunIntensity: lerp(daySunIntensity, nightSunIntensity, nightAmount),
    sky: mixRgb(daySky, nightSky, nightAmount),
    fogNear: lerp(dayFogNear, nightFogNear, nightAmount),
    fogFar: lerp(dayFogFar, nightFogFar, nightAmount),
    exposure: lerp(dayExposure, nightExposure, nightAmount),
    hdri,
    // Night stays night in rain or storm so the sky does not jump to daytime grey.
    label: night ? 'night' : storm ? 'storm' : rain ? 'rain' : label,
    nightAmount,
    hemiIntensity: lerp(dayHemiIntensity, nightHemiIntensity, nightAmount),
    hemiSky: mixRgb(warmBase ? [0.36, 0.38, 0.58] : rain || storm ? [0.42, 0.47, 0.52] : [0.45, 0.62, 0.85], [0.34, 0.44, 0.64], nightAmount),
    hemiGround: mixRgb(warmBase ? [0.30, 0.24, 0.20] : [0.52, 0.44, 0.30], [0.10, 0.13, 0.10], nightAmount),
    fogColor: mixRgb(dayHaze, nightFog, nightAmount),
    skyTop: mixRgb(daySkyTop, nightSkyTop, nightAmount),
    skyHorizon: mixRgb(daySkyHorizon, nightSkyHorizon, nightAmount),
    cloudAmount: lerp(dayCloudAmount, nightCloudAmount, nightAmount),
    cloudColor: mixRgb(dayCloudColor, nightCloudColor, nightAmount),
    rainOpacity: storm ? lerp(0.48, 0.42, nightAmount) : rain ? lerp(0.42, 0.28, nightAmount) : 0,
    rainColor: mixRgb([0.78, 0.86, 0.90], [0.45, 0.56, 0.72], nightAmount),
    environmentIntensity: lerp(storm || rain ? 0.24 : warmBase ? 0.30 : 0.32, 0.22, nightAmount),
    shadowIntensity: lerp(storm ? 0.35 : rain ? 0.45 : cloud ? 0.55 : warmBase ? 0.88 : 0.82, 0.45, nightAmount),
    contactOpacity: lerp(storm || rain ? 0.34 : 0.52, 0.30, nightAmount),
    gradeNight: 0.30 * nightAmount,
    gradeWarm: lerp(warmBase ? 0.28 : rain || storm ? 0 : 0.04, 0, nightAmount),
    underBackground: mixRgb([0.086, 0.243, 0.259], [0.027, 0.114, 0.141], nightAmount),
    underFog: mixRgb([0.102, 0.333, 0.322], [0.035, 0.145, 0.165], nightAmount),
    underFogNear: lerp(4.5, 3.6, nightAmount),
    underFogFar: lerp(26, 21, nightAmount),
  };
}
