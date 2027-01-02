/**
 * Phase 6 coherent atmosphere: one wind/weather/tide field drives
 * vegetation, water, clouds, particles, wildlife, audio and a small,
 * fair fishing-activity modifier. Pure and unit-testable.
 */
import type { Weather } from './clock';
import type { LocationStyle } from './locations';
import { clamp } from './math';

export interface Atmosphere {
  /** Unit wind direction (where the air moves toward), world XZ. */
  windX: number; windZ: number;
  /** 0..~1.6 relative speed; storm gusts exceed 1. */
  windSpeed: number;
  /** 0..1 gust envelope at this instant (gust fronts sweep the scene). */
  gust: number;
  /** Water chop multiplier contribution. */
  chop: number;
  /** 0..1 dawn/rain mist over the channel. */
  mist: number;
  /** 0..1 airborne insect/pollen activity. */
  insects: number;
  /** 0..1 bird flight activity (dawn/dusk peaks, rain suppresses). */
  birds: number;
  /** 0..1 baitfish surface activity. */
  bait: number;
  /** Bounded bite-interest modifier: weather helps/hinders a little,
   *  never gates a bite. Range is clamped to 0.90..1.14. */
  biteModifier: number;
}

const STYLE_WIND: Record<LocationStyle, number> = {
  estuary: 0.82, rocks: 1.18, jetty: 1.12, weir: 0.58, beach: 1.22, breakwater: 1.05,
};
const STYLE_BAIT: Record<LocationStyle, number> = {
  estuary: 0.9, rocks: 1.15, jetty: 1.05, weir: 0.72, beach: 0.95, breakwater: 1.1,
};

function bell(hour: number, centre: number, width: number): number {
  const d = Math.min(Math.abs(hour - centre), 24 - Math.abs(hour - centre));
  return Math.max(0, 1 - d / width);
}

export function atmosphereFor(
  time: number, hour: number, weather: Weather | 'storm', tide: number, flow: number,
  style: LocationStyle = 'estuary',
): Atmosphere {
  const rain = weather === 'rain' ? 1 : weather === 'storm' ? 1.35 : 0;
  const cloud = weather === 'cloud' ? 0.55 : rain ? 1 : 0;
  // Prevailing south-easterly trades, veering with the day and backing
  // ahead of rain; direction is continuous so nothing snaps.
  const ang = -0.72 + Math.sin((hour - 6) / 24 * Math.PI * 2) * 0.38
    + Math.sin(time * 0.021) * 0.16 - rain * 0.35;
  const afternoon = bell(hour, 15, 5);
  const gustWave = 0.5 + 0.5 * Math.sin(time * 0.37 + Math.sin(time * 0.11) * 2.1);
  const gust = clamp(0.22 + gustWave * (0.38 + rain * 0.42 + afternoon * 0.18), 0, 1);
  const base = (0.34 + afternoon * 0.30 + cloud * 0.16 + rain * 0.42) * STYLE_WIND[style];
  const windSpeed = clamp(base * (0.72 + gust * 0.62), 0.08, 1.65);
  const dawn = bell(hour, 6.15, 1.9);
  const dusk = bell(hour, 18.15, 1.9);
  const night = clamp(bell(hour, 0, 5.2) + bell(hour, 24, 5.2), 0, 1);
  const mist = clamp(dawn * (0.72 - windSpeed * 0.28) + rain * 0.34 + cloud * 0.10, 0, 1)
    * (style === 'weir' ? 1.15 : style === 'estuary' ? 1 : 0.62);
  const insects = clamp((0.22 + dusk * 0.75 + dawn * 0.35 + night * 0.42)
    * (1 - rain * 0.72) * (style === 'weir' || style === 'estuary' ? 1 : 0.55), 0, 1);
  const birds = clamp((0.28 + dawn * 0.85 + dusk * 0.8) * (1 - rain * 0.68) * (1 - night * 0.78)
    * (style === 'weir' ? 0.72 : 1), 0, 1);
  const tidePush = 0.72 + Math.min(1, Math.abs(flow) * 1.5) * 0.38;
  const bait = clamp(STYLE_BAIT[style] * tidePush
    * (0.48 + dawn * 0.42 + dusk * 0.48 + cloud * 0.10)
    * (1 - Math.max(0, windSpeed - 0.95) * 0.35), 0.05, 1);
  // Fair weather effect: light chop/cloud/dawn-dusk bait movement helps
  // a little; hard rain and glassy midday hinder a little. Bounded so
  // existing strike balance and the 2.4-2.6 s hook window are untouched.
  const biteModifier = clamp(
    1 + (bait - 0.55) * 0.13 + cloud * 0.025 - rain * 0.055
    - Math.max(0, windSpeed - 1.05) * 0.05 + Math.abs(tide) * 0.012,
    0.90, 1.14,
  );
  return {
    windX: Math.sin(ang), windZ: Math.cos(ang), windSpeed, gust,
    chop: 0.82 + windSpeed * 0.55 + rain * 0.35,
    mist: clamp(mist, 0, 1), insects, birds, bait, biteModifier,
  };
}

/** Head/tail wind along a cast direction, for castLine's wind term. */
export function castWind(atmo: Atmosphere, yaw: number): number {
  const along = atmo.windX * Math.sin(yaw) + atmo.windZ * Math.cos(yaw);
  return clamp(along * atmo.windSpeed * 1.6, -2.2, 2.2);
}
