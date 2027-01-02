import { describe, expect, it } from 'vitest';
import {
  SURFACES, algaeAt, detailTextureBytes, detailTextureSize,
  surfaceKindForName, wetnessAt,
} from '../src/adventure/render/materials';

describe('phase 4 surfaces', () => {
  it('every named surface has a distinct believable profile', () => {
    const kinds = Object.keys(SURFACES);
    expect(kinds).toEqual(expect.arrayContaining([
      'sand', 'mud', 'bark', 'leaf', 'rock', 'fabric', 'skin',
      'plastic', 'timber', 'metal', 'carbon', 'cork',
    ]));
    // Metal guides/reel are the only strongly metallic surfaces;
    // skin is smoother than clothing; wet plastic kayak is glossy.
    expect(SURFACES.metal.metalness).toBeGreaterThan(0.8);
    expect(SURFACES.skin.roughness).toBeLessThan(SURFACES.fabric.roughness);
    expect(SURFACES.plastic.roughness).toBeLessThan(SURFACES.timber.roughness);
    expect(SURFACES.carbon.roughness).toBeLessThan(SURFACES.cork.roughness);
    for (const p of Object.values(SURFACES)) {
      expect(p.roughness).toBeGreaterThan(0);
      expect(p.roughness).toBeLessThanOrEqual(1);
      expect(p.normalScale).toBeGreaterThan(0);
    }
  });

  it('intertidal surfaces carry algae, worn gear carries salt', () => {
    expect(SURFACES.bark.algae).toBeGreaterThan(0.5);
    expect(SURFACES.rock.algae).toBeGreaterThan(0.5);
    expect(SURFACES.skin.algae).toBe(0);
    expect(SURFACES.plastic.salt).toBeGreaterThan(SURFACES.skin.salt);
  });

  it('phone-low detail textures are smaller and bounded', () => {
    expect(detailTextureSize('low')).toBeLessThan(detailTextureSize('high'));
    expect(detailTextureBytes('low')).toBeLessThan(1024 * 1024);
    expect(detailTextureBytes('high')).toBeLessThan(5 * 1024 * 1024);
  });

  it('wetness follows tide height and rain', () => {
    expect(wetnessAt(-0.2, 0, 0)).toBe(1); // below tide: saturated
    expect(wetnessAt(0.1, 0, 0)).toBeGreaterThan(0.5); // splash band
    expect(wetnessAt(1.2, 0, 0)).toBe(0); // dry spit
    expect(wetnessAt(1.2, 0, 1)).toBeCloseTo(0.75); // rain wets dry ground
    // Rising tide wets a fixed bank.
    expect(wetnessAt(0.3, 0.35, 0)).toBeGreaterThan(wetnessAt(0.3, -0.2, 0));
  });

  it('algae peaks in the tide band and vanishes high and dry', () => {
    expect(algaeAt(0.08, 0)).toBeGreaterThan(0.7);
    expect(algaeAt(1.4, 0)).toBe(0);
    expect(algaeAt(-0.8, 0)).toBe(0);
  });

  it('classifies GLB material names into surfaces', () => {
    expect(surfaceKindForName('skin')).toBe('skin');
    expect(surfaceKindForName('shirt')).toBe('fabric');
    expect(surfaceKindForName('hat')).toBe('fabric');
    expect(surfaceKindForName('shoe')).toBe('rubber');
    expect(surfaceKindForName('bark')).toBe('bark');
    expect(surfaceKindForName('leaf2')).toBe('leaf');
    expect(surfaceKindForName('pile')).toBe('timber');
    expect(surfaceKindForName('wood')).toBe('timber');
    expect(surfaceKindForName('rail')).toBe('metal');
    expect(surfaceKindForName('blank')).toBe('carbon');
    expect(surfaceKindForName('grip')).toBe('cork');
    expect(surfaceKindForName('spool')).toBe('metal');
    expect(surfaceKindForName('hull')).toBe('plastic');
    expect(surfaceKindForName('wetstone')).toBe('rock');
    expect(surfaceKindForName('eye')).toBeNull();
  });
});
