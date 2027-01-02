import { describe, expect, it } from 'vitest';
import { Feedback } from '../src/adventure/sim/feedback';
import { lightingFor } from '../src/adventure/render/lighting';
import { defaultQuality, parseQuality, QUALITY } from '../src/adventure/render/quality';
import { fisherPoseFor } from '../src/adventure/render/fisherPose';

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


describe('fisher cast and reel poses', () => {
  const base = { reel: false, time: 0, chargeT: 0, flyT: 0, castDuration: 1, twitching: false };

  it('holds the loaded cast pose instead of looping back to idle', () => {
    const early = fisherPoseFor({ ...base, phase: 'charging', chargeT: 0.05 });
    const loaded = fisherPoseFor({ ...base, phase: 'charging', chargeT: 0.6 });
    const held = fisherPoseFor({ ...base, phase: 'charging', chargeT: 3 });
    expect(early.castClipTime).toBeGreaterThan(0.04);
    expect(loaded.castClipTime).toBeCloseTo(0.17, 5);
    expect(held.castClipTime).toBeCloseTo(0.17, 5);
    expect(loaded.rodPitch).toBeLessThan(0.1);
    expect(Math.abs(loaded.offsets['upper.R']![0])).toBeGreaterThan(0.1);
    expect(Math.abs(loaded.offsets.spine![1])).toBeGreaterThan(0.05);
  });

  it('scrubs the release only after the cast is let go', () => {
    const start = fisherPoseFor({ ...base, phase: 'flying', flyT: 0 });
    const end = fisherPoseFor({ ...base, phase: 'flying', flyT: 0.55 });
    expect(start.castClipTime).toBeCloseTo(0.17, 5);
    expect(end.castClipTime).toBeCloseTo(0.68, 5);
    expect(end.rodPitch).toBeGreaterThan(1);
  });

  it('makes reeling a braced, circular winding motion', () => {
    const poses = [0, 0.12, 0.24, 0.36].map((time) => fisherPoseFor({ ...base, phase: 'present', reel: true, time }));
    expect(poses[0]!.reelTimeScale).toBeGreaterThan(1.5);
    expect(poses[0]!.offsets['upper.R']![0]).toBeLessThan(-0.2);
    expect(Math.abs(poses[0]!.offsets.spine![1])).toBeGreaterThan(0.05);
    const forearm = poses.map((p) => p.offsets['fore.L']![0]);
    expect(Math.max(...forearm) - Math.min(...forearm)).toBeGreaterThan(0.35);
    expect(new Set(poses.map((p) => p.reelAngle?.toFixed(2))).size).toBe(poses.length);
  });

  it('leaves idle unoffset', () => {
    const idle = fisherPoseFor({ ...base, phase: 'roam' });
    expect(idle.castClipTime).toBeNull();
    expect(idle.reelAngle).toBeNull();
    expect(idle.offsets).toEqual({});
    expect(idle.rodPitch).toBeCloseTo(0.58, 5);
  });
});
