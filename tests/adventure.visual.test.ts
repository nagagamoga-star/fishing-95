import { describe, expect, it } from 'vitest';
import { Feedback } from '../src/adventure/sim/feedback';
import { lightingFor, nightAmountFor } from '../src/adventure/render/lighting';
import { AdaptivePixelRatio, defaultQuality, parsePerfFlag, parseQuality, QUALITY } from '../src/adventure/render/quality';
import { fisherPoseFor, kayakStrokeOffsets } from '../src/adventure/render/fisherPose';
import { JACK_CLOSEUP, KAYAK_CLOSEUP } from '../src/adventure/render/closeup';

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

describe('adaptive pixel ratio and perf flag', () => {
  const feed = (a: AdaptivePixelRatio, frameMs: number, seconds: number) => {
    let changed: number | null = null;
    for (let t = 0; t < seconds * 1000; t += frameMs) changed = a.sample(frameMs) ?? changed;
    return changed;
  };

  it('ignores warmup streaming hitches, then steps down under sustained slow frames', () => {
    const a = new AdaptivePixelRatio();
    expect(feed(a, 100, 7)).toBeNull();
    expect(a.scale).toBe(1);
    feed(a, 50, 6);
    expect(a.scale).toBeLessThan(1);
    feed(a, 50, 30);
    expect(a.scale).toBe(0.55);
  });

  it('steps back up only after several fast windows and resets cleanly', () => {
    const a = new AdaptivePixelRatio();
    feed(a, 50, 20);
    expect(a.scale).toBeLessThan(1);
    const before = a.scale;
    feed(a, 10, 2.1);
    expect(a.scale).toBe(before);
    feed(a, 10, 30);
    expect(a.scale).toBe(1);
    feed(a, 50, 20);
    a.reset();
    expect(a.scale).toBe(1);
  });

  it('rejects tab-switch gaps and parses the perf flag', () => {
    const a = new AdaptivePixelRatio();
    expect(a.sample(5000)).toBeNull();
    expect(a.sample(Number.NaN)).toBeNull();
    expect(parsePerfFlag('1')).toBe(true);
    expect(parsePerfFlag('true')).toBe(true);
    expect(parsePerfFlag(null)).toBe(false);
    expect(parsePerfFlag('0')).toBe(false);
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

describe('night and rain lighting', () => {
  const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

  it('eases night in and out instead of snapping at the label boundary', () => {
    expect(nightAmountFor(18.5)).toBe(0);
    expect(nightAmountFor(19.1)).toBeGreaterThan(0.2);
    expect(nightAmountFor(19.1)).toBeLessThan(0.8);
    expect(nightAmountFor(19.5)).toBe(1);
    expect(nightAmountFor(22)).toBe(1);
    expect(nightAmountFor(5.4)).toBeGreaterThan(0.2);
    expect(nightAmountFor(5.4)).toBeLessThan(0.8);
    expect(nightAmountFor(12)).toBe(0);
    // Adjacent minutes move exposure/fog only a little.
    const a = lightingFor(19.05, 'clear'), b = lightingFor(19.15, 'clear');
    expect(Math.abs(b.exposure - a.exposure)).toBeLessThan(0.08);
    expect(Math.abs(b.fogFar - a.fogFar)).toBeLessThan(8);
  });

  it('keeps night sky, fog and clouds dark while lifting moon fill on the fisher', () => {
    const night = lightingFor(22, 'clear');
    const rain = lightingFor(22, 'rain');
    expect(night.label).toBe('night');
    expect(rain.label).toBe('night');
    expect(lum(night.skyTop)).toBeLessThan(0.05);
    expect(lum(night.fogColor)).toBeLessThan(0.09);
    expect(lum(rain.fogColor)).toBeLessThan(0.11);
    expect(lum(rain.cloudColor)).toBeLessThan(0.18);
    expect(rain.cloudAmount).toBeGreaterThan(0.85);
    // Stronger, bluer fill than the old 0.52 grey hemisphere / 0.55 moon.
    expect(night.hemiIntensity).toBeGreaterThan(0.70);
    expect(night.hemiSky[2]).toBeGreaterThan(night.hemiSky[0]);
    expect(night.sunIntensity).toBeGreaterThan(0.60);
    expect(night.exposure).toBeGreaterThan(1.08);
    expect(rain.hemiIntensity).toBeGreaterThan(0.60);
    expect(rain.fogFar).toBeLessThan(night.fogFar);
  });

  it('mutes rain streaks at night and darkens underwater night', () => {
    expect(lightingFor(12, 'rain').rainOpacity).toBeGreaterThan(lightingFor(22, 'rain').rainOpacity);
    expect(lightingFor(22, 'rain').rainOpacity).toBeGreaterThan(0.25);
    expect(lightingFor(22, 'rain').rainOpacity).toBeLessThan(0.4);
    expect(lightingFor(22, 'clear').rainOpacity).toBe(0);
    const dayUnder = lightingFor(12, 'clear'), nightUnder = lightingFor(22, 'rain');
    expect(lum(nightUnder.underBackground)).toBeLessThan(lum(dayUnder.underBackground) * 0.65);
    expect(lum(nightUnder.underFog)).toBeLessThan(lum(dayUnder.underFog) * 0.65);
    expect(nightUnder.underFogFar).toBeLessThan(dayUnder.underFogFar);
  });

  it('leaves midday and sunset anchors unchanged', () => {
    const midday = lightingFor(12, 'clear');
    expect(midday.sunIntensity).toBeCloseTo(1.7);
    expect(midday.exposure).toBeCloseTo(0.88);
    expect(midday.fogNear).toBe(42);
    expect(midday.fogFar).toBe(180);
    const sunset = lightingFor(18.5, 'clear');
    expect(sunset.nightAmount).toBe(0);
    expect(sunset.sunIntensity).toBeCloseTo(1.85);
    expect(sunset.exposure).toBeCloseTo(0.78);
    expect(sunset.gradeWarm).toBeCloseTo(0.28);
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

  it('spreads the kayak grip and swings the torso through the stroke', () => {
    const phases = [0, .25, .5, .75].map((phase) => kayakStrokeOffsets(phase));
    for (const pose of phases) {
      expect(pose['upper.L']![2]).toBeGreaterThan(.2);
      expect(pose['upper.R']![2]).toBeLessThan(-.2);
      expect(pose['fore.L']![0]).toBeGreaterThan(.1);
      expect(pose['fore.R']![0]).toBeGreaterThan(.1);
    }
    const spineYaw = phases.map((pose) => pose.spine![1]);
    expect(Math.max(...spineYaw) - Math.min(...spineYaw)).toBeGreaterThan(.1);
  });

  it('leaves idle unoffset', () => {
    const idle = fisherPoseFor({ ...base, phase: 'roam' });
    expect(idle.castClipTime).toBeNull();
    expect(idle.reelAngle).toBeNull();
    expect(idle.offsets).toEqual({});
    expect(idle.rodPitch).toBeCloseTo(0.58, 5);
  });
});

describe('jack and kayak close-up tweaks', () => {
  it('makes the jack eye and eye band readable without enlarging the sail fins', () => {
    expect(JACK_CLOSEUP.eyeScale).toBeGreaterThan(1.4);
    expect(JACK_CLOSEUP.dorsalScaleY).toBeLessThan(1);
    expect(JACK_CLOSEUP.analScaleY).toBeLessThan(1);
    expect(JACK_CLOSEUP.pectoralScale).toBeGreaterThan(1);
    expect(JACK_CLOSEUP.finOpacity).toBeLessThan(0.82);
    expect(JACK_CLOSEUP.scaleRepeat[0]).toBeGreaterThan(7);
    // Gill rim darker than gill cover, both darker than the fin.
    expect(JACK_CLOSEUP.gillRimColor).toBeLessThan(JACK_CLOSEUP.gillColor);
    expect(JACK_CLOSEUP.gillColor).toBeLessThan(JACK_CLOSEUP.finColor);
  });

  it('separates kayak hull, deck, wetline and seat tones', () => {
    const tones = [KAYAK_CLOSEUP.hullColor, KAYAK_CLOSEUP.deckColor, KAYAK_CLOSEUP.wetColor, KAYAK_CLOSEUP.seatColor];
    expect(new Set(tones).size).toBe(tones.length);
    expect(KAYAK_CLOSEUP.deckColor).toBeLessThan(KAYAK_CLOSEUP.hullColor);
    expect(KAYAK_CLOSEUP.wetColor).toBeLessThan(KAYAK_CLOSEUP.deckColor);
    expect(KAYAK_CLOSEUP.hullRoughness).toBeGreaterThan(0.22);
    expect(KAYAK_CLOSEUP.paddleThickness).toBeGreaterThan(1.5);
    expect(KAYAK_CLOSEUP.backrestScaleY).toBeGreaterThan(1);
  });
});
