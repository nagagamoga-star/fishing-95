import { describe, expect, it } from 'vitest';
import { Feedback } from '../src/adventure/sim/feedback';
import { lightingFor } from '../src/adventure/render/lighting';
import { defaultQuality, parseQuality, QUALITY } from '../src/adventure/render/quality';

describe('quality presets', () => {
  it('defaults phones to low and desktops to high', () => {
    expect(defaultQuality(390, true)).toBe('low');
    expect(defaultQuality(1280, false)).toBe('high');
    expect(parseQuality('cinematic')).toBe('cinematic');
    expect(parseQuality('ultra')).toBeNull();
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.low.hdri).toBe(false);
    expect(QUALITY.high.shadowSize).toBe(1024);
    expect(QUALITY.cinematic.bloom).toBe(true);
  });
});

describe('asset loading fallbacks', () => {
  it('keeps a playable preset when optional HDRI and shadows are off', () => {
    expect(QUALITY.low.hdri).toBe(false);
    expect(QUALITY.low.mangroveCount).toBeGreaterThan(10);
    expect(lightingFor(12, 'rain').hdri).toBe('overcast');
  });
});

describe('time of day lighting', () => {
  it('separates dawn, midday, golden hour, sunset, night, rain and storm', () => {
    expect(lightingFor(6.2, 'clear').label).toBe('dawn');
    expect(lightingFor(12, 'clear').label).toBe('midday');
    expect(lightingFor(17.4, 'clear').label).toBe('golden hour');
    expect(lightingFor(18.5, 'clear').label).toBe('sunset');
    expect(lightingFor(22, 'clear').hdri).toBe('night');
    expect(lightingFor(12, 'rain').label).toBe('rain');
    expect(lightingFor(22, 'rain').label).toBe('night');
    expect(lightingFor(22, 'storm').label).toBe('night');
    expect(lightingFor(22, 'rain').hdri).toBe('night');
    expect(lightingFor(12, 'storm').fogFar).toBeLessThan(lightingFor(12, 'clear').fogFar);
    expect(lightingFor(18.5, 'clear').sunColor[0]).toBeGreaterThan(lightingFor(18.5, 'clear').sunColor[2]);
    expect(lightingFor(17.4, 'clear').sunIntensity).toBeGreaterThan(lightingFor(12, 'rain').sunIntensity);
    expect(lightingFor(17.4, 'clear').hdri).toBe('sunset');
  });
});

describe('footprints and ripples', () => {
  it('prints on wet sand and splashes in the shallows', () => {
    const f = new Feedback();
    f.walk(1, 18, 0.2, true, 0.4);
    expect(f.marks.some((m) => m.kind === 'print')).toBe(true);
    f.walk(1, 16, 0.8, true, 0.4);
    expect(f.ripples.length).toBeGreaterThan(0);
    f.splash(0, 10, 1);
    f.stepAll(4);
    expect(f.ripples.length).toBe(0);
  });
});
