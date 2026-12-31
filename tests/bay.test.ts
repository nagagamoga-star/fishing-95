import { describe, expect, it } from 'vitest';
import { floorAt, ground, place } from '../src/render3d/ground';

describe('Island Bay in 3D', () => {
  it('has water everywhere a lure or fish can be, with room above the bed', () => {
    const p = { x: 0, y: 0, z: 0 };
    for (let dist = 1; dist <= 90; dist++) for (let lat = -32; lat <= 32; lat += 2) {
      place(dist, lat, 1, p); const floor = floorAt(p.x, p.z);
      expect(floor, `floor at ${dist} m, ${lat} m`).toBeLessThan(-1); expect(p.y).toBeGreaterThan(floor); expect(p.y).toBeLessThan(-.5);
      place(dist, lat, 0, p); expect(p.y).toBeCloseTo(-.12);
    }
  });
  it('puts further casts further away, and has an island behind them', () => {
    const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }; place(20, 0, 0, a); place(60, 0, 0, b); expect(b.z).toBeLessThan(a.z);
    let top = -9; for (let x = -60; x < 40; x += 2) for (let z = -120; z < -50; z += 2) top = Math.max(top, ground(x, z)); expect(top).toBeGreaterThan(10);
  });
});
