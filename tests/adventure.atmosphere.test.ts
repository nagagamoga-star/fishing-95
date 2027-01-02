import { describe, expect, it } from 'vitest';
import { atmosphereFor, castWind } from '../src/adventure/sim/atmosphere';
import { ambienceMix } from '../src/adventure/ambience';
import { AdventureGame } from '../src/adventure/sim/game';

describe('phase 6 atmosphere field', () => {
  it('wind is a unit direction, gusting, stronger in rain and on the beach', () => {
    const calm = atmosphereFor(10, 9, 'clear', 0, 0.4, 'weir');
    const wet = atmosphereFor(10, 15, 'rain', 0, 0.4, 'beach');
    expect(Math.hypot(calm.windX, calm.windZ)).toBeCloseTo(1, 6);
    expect(wet.windSpeed).toBeGreaterThan(calm.windSpeed);
    expect(wet.chop).toBeGreaterThan(calm.chop);
    const gusts = [0, 3, 7, 13, 21].map((t) => atmosphereFor(t, 15, 'cloud', 0, 0).gust);
    expect(Math.max(...gusts) - Math.min(...gusts)).toBeGreaterThan(0.15);
  });
  it('dawn mist and dawn/dusk birds/bait peak; rain suppresses birds/insects', () => {
    const dawn = atmosphereFor(0, 6.15, 'clear', 0, 0.8);
    const midday = atmosphereFor(0, 12.5, 'clear', 0, 0.8);
    const rainDawn = atmosphereFor(0, 6.15, 'rain', 0, 0.8);
    expect(dawn.mist).toBeGreaterThan(midday.mist + 0.25);
    expect(dawn.birds).toBeGreaterThan(midday.birds);
    expect(dawn.bait).toBeGreaterThan(midday.bait);
    expect(rainDawn.birds).toBeLessThan(dawn.birds);
    expect(rainDawn.insects).toBeLessThan(dawn.insects);
  });
  it('bite modifier is bounded and fair across every weather/hour/style', () => {
    for (const style of ['estuary', 'rocks', 'jetty', 'weir', 'beach', 'breakwater'] as const) {
      for (const weather of ['clear', 'cloud', 'rain', 'storm'] as const) {
        for (let hour = 0; hour < 24; hour += 2) {
          const m = atmosphereFor(hour * 3, hour, weather, 0.6, 0.8, style).biteModifier;
          expect(m).toBeGreaterThanOrEqual(0.9);
          expect(m).toBeLessThanOrEqual(1.14);
        }
      }
    }
  });
  it('cast wind helps downwind and hinders upwind, bounded', () => {
    const a = atmosphereFor(5, 15, 'rain', 0, 0, 'beach');
    const yaw = Math.atan2(a.windX, a.windZ);
    expect(castWind(a, yaw)).toBeGreaterThan(0);
    expect(castWind(a, yaw + Math.PI)).toBeLessThan(0);
    expect(Math.abs(castWind(a, yaw))).toBeLessThanOrEqual(2.2);
  });
  it('ambience mix follows weather, place and night', () => {
    const dawn = atmosphereFor(0, 6.15, 'clear', 0, 0.8, 'estuary');
    const rainy = atmosphereFor(0, 14, 'rain', 0, 0.8, 'beach');
    const night = atmosphereFor(0, 22, 'clear', 0, 0.4, 'weir');
    expect(ambienceMix(rainy, 'rain', 'beach', 0).rain).toBeGreaterThan(0.5);
    expect(ambienceMix(rainy, 'rain', 'beach', 0).water)
      .toBeGreaterThan(ambienceMix(dawn, 'clear', 'weir', 0).water);
    expect(ambienceMix(dawn, 'clear', 'estuary', 0).birds).toBeGreaterThan(0.3);
    expect(ambienceMix(night, 'clear', 'weir', 1).insects)
      .toBeGreaterThan(ambienceMix(dawn, 'clear', 'estuary', 0).insects);
    expect(ambienceMix(night, 'clear', 'weir', 1).birds).toBe(0);
  });
  it('game exposes one atmosphere and weather never blocks a strike path', () => {
    const g = new AdventureGame(11);
    g.clock.weather = 'rain';
    expect(g.atmosphere.biteModifier).toBeGreaterThanOrEqual(0.9);
    expect(g.atmosphere.windSpeed).toBeGreaterThan(0);
  });
});
