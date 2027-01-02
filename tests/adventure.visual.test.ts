import { describe, expect, it } from 'vitest';
import { Feedback } from '../src/adventure/sim/feedback';
import { lightingFor, nightAmountFor } from '../src/adventure/render/lighting';
import { AdaptivePixelRatio, defaultQuality, parsePerfFlag, parseQuality, QUALITY } from '../src/adventure/render/quality';
import { fisherPoseFor, kayakStrokeOffsets } from '../src/adventure/render/fisherPose';
import { JACK_CLOSEUP, KAYAK_CLOSEUP } from '../src/adventure/render/closeup';
import { reflectionPlan, waterProfileFor, WATER_FRAG } from '../src/adventure/render/water';
import { LOCATIONS } from '../src/adventure/sim/locations';
import { sampleHabitat, seededRng, vegetationProfile, vegetationScale, windStrengthFor } from '../src/adventure/render/vegetation';
import { ground } from '../src/adventure/sim/terrain';
import { FINISH_FRAG, bloomFor, composerBytes, gradeFor, postPlan } from '../src/adventure/render/postprocessing';

describe('quality presets', () => {
  it('defaults phones to low and desktops to high', () => {
    expect(defaultQuality(390, true)).toBe('low');
    expect(defaultQuality(1280, false)).toBe('high');
    expect(parseQuality('cinematic')).toBe('cinematic');
    expect(parseQuality('ultra')).toBeNull();
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.low.hdri).toBe(false);
    expect(QUALITY.high.shadowSize).toBe(2048);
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

  it('phase 1 anchors: stronger sun, dusk separation', () => {
    const midday = lightingFor(12, 'clear');
    expect(midday.sunIntensity).toBeCloseTo(2.05);
    expect(midday.exposure).toBeCloseTo(0.84);
    expect(midday.fogNear).toBe(42);
    expect(midday.fogFar).toBe(180);
    const sunset = lightingFor(18.5, 'clear');
    expect(sunset.nightAmount).toBe(0);
    expect(sunset.sunIntensity).toBeCloseTo(2.15);
    expect(sunset.exposure).toBeCloseTo(0.80);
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

  it('tags disturbances by kind for the water shader', () => {
    const f = new Feedback();
    f.splash(0, 6, 0.4, 1); // nibble
    f.splash(0, 6, 1.1, 2); // bite
    f.splash(2, 4, 0.5, 3); // paddle
    expect(f.ripples.map((r) => r.kind)).toEqual([1, 2, 3]);
  });
});

describe('water profiles and reflection tiers', () => {
  it('gives every location style a plausible profile', () => {
    for (const loc of LOCATIONS) {
      const prof = waterProfileFor(loc.style);
      expect(prof.turbidity).toBeGreaterThanOrEqual(0);
      expect(prof.turbidity).toBeLessThanOrEqual(1);
      expect(prof.foam).toBeGreaterThan(0);
    }
    // Beach flats clearer than the creek wall; weir foam near zero.
    expect(waterProfileFor('beach').turbidity).toBeLessThan(waterProfileFor('breakwater').turbidity);
    expect(waterProfileFor('weir').foam).toBeLessThan(waterProfileFor('rocks').foam);
    expect(waterProfileFor('estuary').bank).toBeGreaterThan(waterProfileFor('beach').bank);
  });

  it('keeps phone-low free of a reflection pass, richer tiers planar', () => {
    expect(reflectionPlan('low')).toEqual({ size: 0, interval: 0 });
    expect(QUALITY.low.reflectionSize).toBe(0);
    expect(reflectionPlan('medium').interval).toBe(2);
    expect(reflectionPlan('high').size).toBe(512);
    expect(reflectionPlan('cinematic').size).toBeGreaterThan(reflectionPlan('high').size);
    expect(QUALITY.high.reflectionSize).toBe(reflectionPlan('high').size);
  });

  it('shader reads the lighting rig and planar reflection, not a fixed texture', () => {
    for (const u of ['uSunColor', 'uSkyTop', 'uHorizon', 'uFogColor', 'uReflect', 'uWake', 'uRippleKind'])
      expect(WATER_FRAG).toContain(u);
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
    expect(poses[0]!.reelTimeScale).toBeGreaterThan(.9);
    expect(poses[0]!.reelTimeScale).toBeLessThan(1.4); // natural speed, not the old robotic 1.7x
    expect(poses[0]!.offsets['upper.R']![0]).toBeLessThan(-0.2);
    expect(Math.abs(poses[0]!.offsets.spine![1])).toBeGreaterThan(0.05);
    const forearm = poses.map((p) => p.offsets['fore.L']![0]);
    expect(Math.max(...forearm) - Math.min(...forearm)).toBeGreaterThan(0.2);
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

  it('idle breathes with small bounded offsets', () => {
    const idle = fisherPoseFor({ ...base, phase: 'roam' });
    expect(idle.castClipTime).toBeNull();
    expect(idle.reelAngle).toBeNull();
    for (const offset of Object.values(idle.offsets)) for (const v of offset!) expect(Math.abs(v)).toBeLessThan(.12);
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


describe('phase 1 lighting depth', () => {
  it('every tier grounds objects; only medium+ pays for a shadow map', () => {
    for (const q of Object.values(QUALITY)) expect(q.contactShadows).toBe(true);
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.high.shadowExtent).toBeLessThan(30);
    expect(QUALITY.high.shadowRadius).toBeGreaterThan(1);
  });
  it('dusk separates warm sun from cool shadow fill', () => {
    const dusk = lightingFor(18.3, 'clear');
    expect(dusk.sunColor[0]).toBeGreaterThan(dusk.sunColor[2] + .3);
    expect(dusk.hemiSky[2]).toBeGreaterThan(dusk.hemiSky[0]);
    expect(dusk.shadowIntensity).toBeGreaterThan(.8);
  });
  it('rain softens shadows and midday sun is strongest', () => {
    expect(lightingFor(14, 'rain').shadowIntensity).toBeLessThan(lightingFor(14, 'clear').shadowIntensity);
    expect(lightingFor(12.5, 'clear').sunIntensity).toBeGreaterThan(lightingFor(14, 'rain').sunIntensity);
    expect(lightingFor(21.5, 'clear').contactOpacity).toBeLessThan(lightingFor(12, 'clear').contactOpacity);
  });
});


describe('phase 3 vegetation and shoreline detail', () => {
  it('gives each location an ecologically plausible habitat profile', () => {
    expect(vegetationProfile('estuary').mangrove).toBe(1);
    expect(vegetationProfile('estuary').counts.pneumatophore).toBeGreaterThan(200);
    expect(vegetationProfile('rocks').mangrove).toBe(0);
    expect(vegetationProfile('jetty').mangrove).toBe(0);
    expect(vegetationProfile('weir').counts.lily).toBeGreaterThan(0);
    expect(vegetationProfile('weir').counts.pneumatophore ?? 0).toBe(0);
    expect(vegetationProfile('beach').counts.duneGrass).toBeGreaterThan(vegetationProfile('estuary').counts.duneGrass ?? 0);
    expect(vegetationProfile('breakwater').mangrove).toBeGreaterThan(0);
    expect(vegetationProfile('breakwater').mangrove).toBeLessThan(1);
    // Location identity: only Saltwake is full mangrove forest.
    for (const loc of LOCATIONS) {
      if (loc.id !== 'saltwake') expect(loc.visual.vegetation, loc.id).not.toBe('mangrove');
    }
    expect(LOCATIONS.find((l) => l.id === 'ross-creek-wall')!.visual.vegetation).toBe('sparse');
    expect(LOCATIONS.find((l) => l.id === 'ross-weirs')!.visual.vegetation).toBe('grass');
  });

  it('places habitat by elevation/depth, deterministically', () => {
    const pegs = sampleHabitat('pneumatophore', 'estuary', 120, 42);
    expect(pegs.length).toBeGreaterThan(80);
    for (const p of pegs) {
      expect(p.y).toBeGreaterThanOrEqual(-0.42);
      expect(p.y).toBeLessThanOrEqual(0.28);
      expect(Math.abs(p.y - ground(p.x, p.z))).toBeLessThan(1e-9);
    }
    const again = sampleHabitat('pneumatophore', 'estuary', 120, 42);
    expect(again).toEqual(pegs);
    const weed = sampleHabitat('submerged', 'estuary', 80, 7);
    expect(weed.length).toBeGreaterThan(40);
    for (const p of weed) expect(p.y).toBeLessThan(-0.1);
    const dune = sampleHabitat('duneGrass', 'beach', 80, 9);
    for (const p of dune) expect(p.y).toBeGreaterThan(0.35);
    const rng = seededRng(5);
    expect([rng(), rng()]).not.toEqual([rng(), rng()]);
  });

  it('scales density and wind by quality tier, phone-low lean and static', () => {
    expect(vegetationScale('low')).toBeLessThan(vegetationScale('medium'));
    expect(vegetationScale('medium')).toBeLessThan(vegetationScale('high'));
    expect(vegetationScale('cinematic')).toBeGreaterThan(vegetationScale('high'));
    expect(windStrengthFor('low', 'storm')).toBe(0);
    expect(windStrengthFor('high', 'storm')).toBeGreaterThan(windStrengthFor('high', 'clear'));
    expect(windStrengthFor('medium', 'clear')).toBeLessThan(windStrengthFor('high', 'clear'));
  });
});


describe('phase 5 post-processing tiers', () => {
  it('keeps phone-low lean: grade only, no AO/bloom/DOF/MSAA/FXAA blur', () => {
    const low = postPlan('low');
    expect(low.aoSamples).toBe(0);
    expect(low.bloom).toBe(false);
    expect(low.dof).toBe(0);
    expect(low.samples).toBe(0);
    expect(low.fxaa).toBe(false);
    expect(low.passCount).toBe(3);
  });
  it('scales AO/MSAA/DOF with tier and keeps pass count flat', () => {
    expect(postPlan('medium').samples).toBe(2);
    expect(postPlan('high').samples).toBe(4);
    expect(postPlan('high').aoSamples).toBeGreaterThan(postPlan('medium').aoSamples);
    expect(postPlan('cinematic').aoSamples).toBeGreaterThan(postPlan('high').aoSamples);
    for (const q of ['low', 'medium', 'high', 'cinematic'] as const) {
      expect(postPlan(q).passCount).toBe(q === 'low' ? 3 : 4);
      if (q !== 'low') expect(postPlan(q).fxaa).toBe(false);
    }
  });
  it('grades by rig without crushing night or rain', () => {
    const midday = gradeFor(lightingFor(12, 'clear'), false);
    const rain = gradeFor(lightingFor(14, 'rain'), false);
    const night = gradeFor(lightingFor(22, 'clear'), false);
    const under = gradeFor(lightingFor(12, 'clear'), true);
    expect(rain.saturation).toBeLessThan(midday.saturation);
    expect(night.shadowLift).toBeGreaterThan(midday.shadowLift);
    expect(night.vignette).toBeLessThan(0.14);
    expect(under.under).toBe(1);
    expect(under.saturation).toBeLessThan(midday.saturation);
  });
  it('bloom targets glitter/lantern, not whole-scene glow', () => {
    expect(bloomFor(lightingFor(12, 'clear'), false).threshold).toBeGreaterThan(1.1);
    expect(bloomFor(lightingFor(18.3, 'clear'), false).strength).toBeGreaterThan(bloomFor(lightingFor(12, 'clear'), false).strength);
    expect(bloomFor(lightingFor(22, 'clear'), false).threshold).toBeLessThan(1);
    expect(bloomFor(lightingFor(12, 'clear'), true).strength).toBeLessThan(0.03);
    for (const h of [6.25, 12, 18.3, 22]) expect(bloomFor(lightingFor(h, 'clear'), false).strength).toBeLessThan(0.08);
  });
  it('finish shader does depth AO, contextual DOF and haze in one pass', () => {
    for (const token of ['tDepth', 'ambientOcclusion', 'dofSample', 'uHazeColor', 'uVignette', 'uShadowLift'])
      expect(FINISH_FRAG).toContain(token);
    expect(composerBytes(412, 780, 1, false)).toBeGreaterThan(0);
    expect(composerBytes(412, 780, 1, true)).toBeGreaterThan(composerBytes(412, 780, 1, false));
  });
});
