import type { Weather } from '../sim/clock';

export interface LightRig {
  hour: number;
  weather: Weather | 'storm';
  sunElevation: number;
  sunAzimuth: number;
  sunColor: [number, number, number];
  sunIntensity: number;
  sky: [number, number, number];
  fogNear: number;
  fogFar: number;
  exposure: number;
  hdri: 'day' | 'sunset' | 'night' | 'overcast';
  label: string;
}

export function lightingFor(hour: number, weather: Weather | 'storm'): LightRig {
  const h = ((hour % 24) + 24) % 24;
  const elev = Math.sin(((h - 6) / 12) * Math.PI);
  const night = h < 5.4 || h >= 19.1;
  const dawn = h >= 5.4 && h < 7.4;
  const dusk = h >= 17 && h < 19.1;
  const storm = weather === 'storm';
  const rain = weather === 'rain' || storm;
  const cloud = weather === 'cloud' || rain;
  let hdri: LightRig['hdri'] = 'day';
  if (night) hdri = 'night';
  else if (dusk || dawn) hdri = 'sunset';
  else if (cloud) hdri = 'overcast';
  const sunColor: [number, number, number] = night ? [0.55, 0.64, 0.92] : dusk || dawn ? [1, 0.52, 0.22] : [1, 0.93, 0.76];
  const sky: [number, number, number] = night ? [0.03, 0.05, 0.10] : dusk ? [0.86, 0.38, 0.16] : dawn ? [0.70, 0.42, 0.32] : storm ? [0.10, 0.12, 0.14] : rain ? [0.28, 0.32, 0.34] : [0.28, 0.52, 0.78];
  const label = night ? 'night' : dawn ? 'dawn' : dusk && h >= 18.2 ? 'sunset' : dusk ? 'golden hour' : h >= 11 && h < 14 ? 'midday' : 'day';
  return {
    hour: h, weather, sunElevation: elev, sunAzimuth: ((h - 6) / 12) * Math.PI,
    sunColor, sunIntensity: night ? 0.55 : storm ? 0.28 : rain ? 0.48 : cloud ? 0.85 : dusk || dawn ? 1.85 : 1.7,
    sky, fogNear: storm ? 14 : rain ? 22 : dusk ? 32 : 42, fogFar: storm ? 64 : rain ? 96 : dusk ? 150 : 180,
    exposure: night ? 1.08 : dusk ? 0.78 : storm ? 0.7 : rain ? 0.8 : 0.88, hdri,
    // Night stays night in rain or storm so the sky does not jump to daytime grey.
    label: night ? 'night' : storm ? 'storm' : rain ? 'rain' : label,
  };
}
