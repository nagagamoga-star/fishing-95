/** Simplified, game-grade environment. Not a tide or weather forecast. */
import { clamp, type Rng } from '../core/rng';
import type { Location } from '../data/locations';
export type Weather = 'clear' | 'cloudy' | 'overcast' | 'rain' | 'storm';
export interface Env {
  date: Date; hour: number; weather: Weather; wind: { speed: number; dir: number }; weatherLeft: number;
  tide: number; flow: number; moon: number; temp: number; turbidity: number; light: number; season: 'wet' | 'dry';
}
/** 0 new, 0.5 full */
export function moonPhase(date: Date): number {
  const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
  return ((days % 29.53059) + 29.53059) % 29.53059 / 29.53059;
}
export function moonName(p: number): string {
  return ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'][Math.round(p * 8) % 8]!;
}
export function makeEnv(start: Date, loc: Location): Env {
  const e: Env = { date: new Date(start), hour: start.getHours() + start.getMinutes() / 60, weather: 'cloudy', wind: { speed: 10, dir: 1 }, weatherLeft: 2,
    tide: 0, flow: 0, moon: 0, temp: 26, turbidity: .3, light: 1, season: 'wet' };
  stepEnv(e, 0, loc, () => .5);
  return e;
}
/** hours = game hours elapsed */
export function stepEnv(e: Env, hours: number, loc: Location, rng: Rng): void {
  e.date = new Date(e.date.getTime() + hours * 3600000);
  e.hour = (e.hour + hours) % 24;
  const m = e.date.getMonth();
  e.season = m >= 10 || m <= 3 ? 'wet' : 'dry';
  e.weatherLeft -= hours;
  if (e.weatherLeft <= 0) {
    const r = rng(), wet = e.season === 'wet';
    e.weather = r < (wet ? .3 : .55) ? 'clear' : r < (wet ? .55 : .8) ? 'cloudy' : r < (wet ? .72 : .92) ? 'overcast' : r < (wet ? .92 : .99) ? 'rain' : 'storm';
    e.wind = { speed: Math.round((e.weather === 'storm' ? 22 : 2) + rng() * 20), dir: rng() * Math.PI * 2 };
    e.weatherLeft = 2 + rng() * 4;
  }
  e.moon = moonPhase(e.date);
  const spring = .65 + .35 * Math.abs(Math.cos(e.moon * Math.PI * 2));
  const th = (e.date.getTime() / 3600000 / 12.42) * Math.PI * 2;
  e.tide = loc.water === 'tidal' ? Math.sin(th) * spring : 0;
  e.flow = loc.water === 'tidal' ? Math.cos(th) * spring : (e.season === 'wet' ? .25 : .08);
  const seasonal = 26 + 4 * Math.cos(((m - 0) / 12) * Math.PI * 2);
  e.temp = Math.round((seasonal + 1.5 * Math.sin(((e.hour - 9) / 24) * Math.PI * 2) - (e.weather === 'rain' || e.weather === 'storm' ? 1.5 : 0)) * 10) / 10;
  const target = clamp(1 - loc.clarity + (e.weather === 'rain' ? .3 : e.weather === 'storm' ? .45 : 0) + Math.abs(e.flow) * .1, 0, .9);
  e.turbidity = hours ? e.turbidity + (target - e.turbidity) * Math.min(1, hours * .6) : target;
  const sun = clamp(Math.sin(((e.hour - 6) / 12) * Math.PI) * 2 + .15, 0, 1);
  e.light = clamp(sun * ({ clear: 1, cloudy: .85, overcast: .65, rain: .55, storm: .4 })[e.weather], .08, 1);
}
/** How willing fish are to feed, roughly .3 to 1.8 */
export function activity(e: Env, temp: [number, number]): number {
  const dawnDusk = Math.max(0, 1 - Math.min(Math.abs(e.hour - 6), Math.abs(e.hour - 18)) / 2);
  const comfort = e.temp < temp[0] ? clamp(1 - (temp[0] - e.temp) / 6, .3, 1) : e.temp > temp[1] ? clamp(1 - (e.temp - temp[1]) / 5, .3, 1) : 1;
  const water = .75 + .35 * Math.min(1, Math.abs(e.flow) * 1.5);
  const moon = 1 + .1 * Math.abs(Math.cos(e.moon * Math.PI * 2));
  return clamp(comfort * water * moon * (1 + .5 * dawnDusk) * (e.weather === 'storm' ? .7 : e.weather === 'overcast' ? 1.1 : 1), .3, 1.8);
}
