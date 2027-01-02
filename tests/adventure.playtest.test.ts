import { describe, expect, it } from 'vitest';
import { BiteFeedback, commentaryFor, hapticPattern, recordedCallFor, RECORDED_CALLS } from '../src/adventure/feedback';
import { AdventureGame } from '../src/adventure/sim/game';
import { fisherPoseFor } from '../src/adventure/render/fisherPose';
import { migrateSaltwakeSave, snapshotSaltwakeSave } from '../src/adventure/save';
import { readFileSync } from 'node:fs';

describe('playtest feedback: nibbles, bite, haptics, voice', () => {
  it('emits nibble taps before a committed bite, without guaranteeing one', () => {
    const g = new AdventureGame(3);
    g.phase = 'roam'; g.castStart(); g.power = .6; g.castRelease();
    g.phase = 'present';
    const fish = g.fish.find((f) => f.kind.role !== 'bait')!;
    fish.x = g.lure!.x + .8; fish.z = g.lure!.z; fish.interest = .62; fish.fear = 0; fish.mind = 'investigate';
    g.step(1 / 30);
    expect(g.nibbleSeq).toBeGreaterThan(0);
    expect(g.phase).toBe('present');
    expect(g.biteSeq).toBe(0);
    // Interest alone at nibble level never forces the strike.
    fish.interest = .7;
    g.step(1 / 30);
    expect(g.phase).toBe('present');
  });

  it('haptic patterns: subtle double-tap nibble, strong bite, silent when off', () => {
    expect(hapticPattern('nibble', .5)).toHaveLength(3);
    expect(Math.max(...hapticPattern('nibble', 1))).toBeLessThan(60);
    expect(Math.max(...hapticPattern('bite'))).toBeGreaterThan(100);
    const seen: number[][] = [];
    let t = 0;
    const fb = new BiteFeedback({ haptics: false, voice: false, ambience: true }, {
      vibrate: (p) => { seen.push(p); return true; }, now: () => t,
    });
    expect(fb.handle('nibble', 1)).toMatch(/nibbl|Tap|interest/i);
    expect(seen).toHaveLength(0);
    fb.setSettings({ haptics: true, voice: false, ambience: true });
    t = 10;
    expect(fb.handle('bite', 1)).toMatch(/Bite|bite|Strike/);
    expect(seen.at(-1)).toEqual(hapticPattern('bite'));
  });

  it('commentary varies, voice throttles nibbles but never the bite', async () => {
    expect(new Set([1, 2, 3, 4].map((n) => commentaryFor('nibble', n))).size).toBe(4);
    expect(recordedCallFor('nibble', 1)).toBe('a nibble');
    expect(recordedCallFor('bite', 1)).toBe('strike now');
    const spoken: string[] = [];
    let t = 0;
    const fb = new BiteFeedback({ haptics: false, voice: true, ambience: false }, {
      vibrate: () => true, speakFallback: (s) => spoken.push(s), cancelFallback: () => {}, now: () => t,
    });
    // No AudioContext in node: recorded pack falls back to device voice.
    fb.handle('nibble', 1); t = 1; fb.handle('nibble', 2); t = 2; fb.handle('bite', 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(spoken.length).toBe(2); // first nibble + bite; second nibble throttled
    expect(spoken[1]).toMatch(/Bite|Strike/);
  });

  it('recorded call pack is tiny and matches the announcer manifest', () => {
    const manifest = JSON.parse(readFileSync('src/assets/voice/announcer.json', 'utf8')) as [string, number][];
    const byKey = new Map(manifest);
    for (const clip of RECORDED_CALLS) expect(byKey.get(clip.key)).toBe(clip.bytes);
    expect(RECORDED_CALLS.reduce((n, c) => n + c.bytes, 0)).toBeLessThan(20_000);
  });

  it('feedback toggles persist in the save and default on for old saves', () => {
    const g = new AdventureGame(4);
    const save = snapshotSaltwakeSave(g, 'high', 1, { haptics: false, voice: true, ambience: false });
    expect(migrateSaltwakeSave(JSON.parse(JSON.stringify(save)))!.feedback).toEqual({ haptics: false, voice: true, ambience: false });
    expect(migrateSaltwakeSave({ version: 1 })!.feedback).toEqual({ haptics: true, voice: true, ambience: true });
  });
});

describe('playtest feedback: natural reel pose', () => {
  const base = { reel: true, time: 0, chargeT: 0, flyT: 0, castDuration: 1, twitching: false };
  it('hand circles with elbow/shoulder lag and near-natural clip speed', () => {
    const angles = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    const poses = angles.map((reelAngle) => fisherPoseFor({ ...base, phase: 'present', reelAngle, load: .25 }));
    for (const p of poses) {
      expect(p.reelTimeScale).toBeGreaterThan(.9);
      expect(p.reelTimeScale).toBeLessThan(1.4);
      expect(p.reelAngle).not.toBeNull();
    }
    const handX = poses.map((p) => p.offsets['hand.L']![0]);
    const handZ = poses.map((p) => p.offsets['hand.L']![2]);
    expect(Math.max(...handX) - Math.min(...handX)).toBeGreaterThan(.3);
    expect(Math.max(...handZ) - Math.min(...handZ)).toBeGreaterThan(.1);
    // Forearm pronation/supination carries the crank (atlas constraint).
    const pronation = poses.map((p) => p.offsets['fore.L']![1]);
    expect(Math.max(...pronation) - Math.min(...pronation)).toBeGreaterThan(.15);
    // Torso sway stays small against the braced rod arm.
    const sway = poses.map((p) => p.offsets.spine![1]);
    expect(Math.max(...sway) - Math.min(...sway)).toBeLessThan(.06);
  });
  it('load tightens the circle, raises rod pitch, and fight without reel rests the handle', () => {
    const easy = fisherPoseFor({ ...base, phase: 'present', reelAngle: 0, load: .1 });
    const loaded = fisherPoseFor({ ...base, phase: 'fight', reelAngle: 0, load: .95 });
    expect(Math.abs(loaded.offsets['hand.L']![0])).toBeLessThan(Math.abs(easy.offsets['hand.L']![0]));
    expect(loaded.rodPitch).toBeGreaterThan(easy.rodPitch);
    expect(loaded.reelTimeScale).toBeLessThan(easy.reelTimeScale);
    const braced = fisherPoseFor({ ...base, reel: false, phase: 'fight', reelAngle: 0, load: .8 });
    expect(braced.reelAngle).toBeNull();
    const nibble = fisherPoseFor({ ...base, reel: false, phase: 'present', load: .25, nibblePulse: 1 });
    const calm = fisherPoseFor({ ...base, reel: false, phase: 'present', load: .25, nibblePulse: 0 });
    expect(nibble.rodPitch).toBeGreaterThan(calm.rodPitch + .1);
  });
});

describe('four-stage bite sequence and fight feedback', () => {
  it('has a distinct haptic pattern per stage, none constant', () => {
    const kinds = ['approach', 'nibble', 'bite', 'hook', 'run', 'tension', 'lost', 'landed'] as const;
    const patterns = kinds.map((k) => hapticPattern(k, .8).join(','));
    expect(new Set(patterns).size).toBe(kinds.length);
    for (const k of kinds) expect(hapticPattern(k).reduce((a, b) => a + b, 0)).toBeLessThan(600);
  });
  it('bite caption is unmistakable and hook names the species', () => {
    expect(commentaryFor('bite', 1)).toContain('BITE!');
    expect(commentaryFor('hook', 1, { species: 'Barramundi' })).toContain('Barramundi');
    expect(commentaryFor('approach', 1, { weather: 'rain' })).toContain('rain');
  });
  it('approach stays caption-only; run/tension voice is throttled', () => {
    let t = 0; const spoken: string[] = [];
    const fb = new BiteFeedback({ haptics: true, voice: true, ambience: true }, { vibrate: () => true, speakFallback: (x) => spoken.push(x), cancelFallback: () => {}, now: () => t });
    fb.handle('approach', 1); expect(spoken).toHaveLength(0);
    fb.handle('run', 1); t = 1; fb.handle('tension', 1);
    expect(spoken.length).toBeLessThanOrEqual(1);
  });
});
