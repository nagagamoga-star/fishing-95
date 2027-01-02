/** Fast estuary clock: day, tide, and a rain front the player can feel in one sitting. */
import { clamp } from './math';

export type Weather = 'clear' | 'cloud' | 'rain';
export interface Clock {
  hour: number;
  weather: Weather;
  weatherT: number;
  tide: number;
  flow: number;
  light: number;
  rain: number;
  turbidity: number;
}

export function makeClock(hour = 16.4): Clock {
  const c: Clock = { hour, weather: 'clear', weatherT: 0, tide: 0, flow: 0, light: 1, rain: 0, turbidity: .28 };
  stepClock(c, 0);
  return c;
}

/** hours = game hours. Prototype: 1 real second ≈ 0.045 game hours so dusk and rain arrive in a sitting. */
export function stepClock(c: Clock, hours: number): void {
  c.hour = (c.hour + hours + 24) % 24;
  c.weatherT += hours;
  if (c.weather === 'clear' && c.weatherT > 0.55) { c.weather = 'cloud'; c.weatherT = 0; }
  else if (c.weather === 'cloud' && c.weatherT > 0.28) { c.weather = 'rain'; c.weatherT = 0; }
  else if (c.weather === 'rain' && c.weatherT > 0.7) { c.weather = 'cloud'; c.weatherT = 0; }
  const th = c.hour / 12.42 * Math.PI * 2;
  c.tide = Math.sin(th);
  c.flow = Math.cos(th);
  const sun = clamp(Math.sin(((c.hour - 6) / 12) * Math.PI) * 1.7 + .12, 0, 1);
  const cover = c.weather === 'rain' ? .45 : c.weather === 'cloud' ? .72 : 1;
  c.light = clamp(sun * cover, .08, 1);
  c.rain = c.weather === 'rain' ? 1 : 0;
  const target = .28 + (c.weather === 'rain' ? .32 : 0) + Math.abs(c.flow) * .08;
  c.turbidity = hours ? c.turbidity + (target - c.turbidity) * Math.min(1, hours * 2) : target;
}

export function activity(c: Clock, temp: [number, number] = [22, 32]): number {
  const dusk = Math.max(0, 1 - Math.min(Math.abs(c.hour - 6), Math.abs(c.hour - 18)) / 2.2);
  const water = 26 + 2 * Math.sin(((c.hour - 9) / 24) * Math.PI * 2);
  const comfort = water < temp[0] ? .7 : water > temp[1] ? .75 : 1;
  const tide = .8 + .3 * Math.min(1, Math.abs(c.flow) * 1.4);
  return clamp(comfort * tide * (1 + .45 * dusk) * (c.weather === 'rain' ? .85 : 1), .35, 1.7);
}

export function skyLabel(c: Clock): string {
  const h = c.hour;
  const tod = h < 5.5 || h >= 19 ? 'Night' : h < 7.5 ? 'Dawn' : h < 17 ? 'Day' : h < 19 ? 'Dusk' : 'Night';
  const tide = c.flow > .25 ? 'making tide' : c.flow < -.25 ? 'run-out' : 'slack';
  return `${tod} · ${c.weather} · ${tide}`;
}
