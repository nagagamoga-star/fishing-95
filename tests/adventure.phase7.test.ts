import { describe, expect, it } from 'vitest';
import { advanceSwimPhase, bankAngle, fightPose, fishLod, speciesVisual, SPECIES_VISUALS, tailBeatHz } from '../src/adventure/render/fishAnim';
import { fisherPoseFor, npcOffsets } from '../src/adventure/render/fisherPose';
import { KINDS } from '../src/adventure/sim/species';
import { startFight, stepFight } from '../src/adventure/sim/line';
import { makeRng } from '../src/adventure/sim/rng';
import { AdventureGame } from '../src/adventure/sim/game';

describe('phase 7 species anatomy', () => {
  it('every roster species has a distinct visual profile', () => {
    for (const name of Object.keys(KINDS)) expect(SPECIES_VISUALS[name], name).toBeDefined();
    const markings = Object.values(SPECIES_VISUALS).map((v) => v.marking);
    expect(new Set(markings).size).toBe(markings.length);
  });
  it('mangrove jack reads as a jack: deep, copper, dark eye band, big eye', () => {
    const jack = speciesVisual('Mangrove Jack');
    expect(jack.proportions[1]).toBeGreaterThan(1.15); // deep body
    expect(jack.marking).toBe(1); // eye-band shader marking
    expect(jack.eyeScale).toBeGreaterThan(1.5);
    expect(jack.gillColor).toBeLessThan(0x603020);
    expect(jack.headShake).toBeGreaterThan(.8);
  });
  it('barra long, flathead flat, whiting slender, trevally deeper than queenfish', () => {
    expect(speciesVisual('Barramundi').proportions[2]).toBeGreaterThan(1.1);
    expect(speciesVisual('Flathead').proportions[1]).toBeLessThan(.7);
    expect(speciesVisual('Flathead').proportions[0]).toBeGreaterThan(1.2);
    expect(speciesVisual('Whiting').proportions[0]).toBeLessThan(.8);
    expect(speciesVisual('Trevally').proportions[1]).toBeGreaterThan(speciesVisual('Queenfish').proportions[1]);
    expect(speciesVisual('Queenfish').jump).toBeGreaterThan(speciesVisual('Trevally').jump);
  });
});

describe('phase 7 swimming maths', () => {
  it('swim phase integrates without snapping when speed changes', () => {
    const v = speciesVisual('Barramundi');
    let phase = 0;
    for (let i = 0; i < 60; i++) phase = advanceSwimPhase(phase, v, .4, .1, 1 / 60);
    const before = phase;
    phase = advanceSwimPhase(phase, v, 3, 1, 1 / 60);
    expect(phase - before).toBeLessThan(.6); // one frame of faster beat, no jump
    expect(tailBeatHz(v, 3, 1)).toBeGreaterThan(tailBeatHz(v, .2, 0));
  });
  it('banking is bounded and sign follows turn direction', () => {
    const v = speciesVisual('Bream');
    expect(bankAngle(v, 2, 1)).toBeLessThan(0);
    expect(bankAngle(v, -2, 1)).toBeGreaterThan(0);
    expect(Math.abs(bankAngle(v, 50, 5))).toBeLessThanOrEqual(.62);
  });
  it('fight pose: jumps lift, tired near fish surges, disturbance bounded', () => {
    const barra = speciesVisual('Barramundi');
    const jump = fightPose(barra, { time: .46, tensionRatio: .8, stamina: .8, dist: 8, jumping: true, side: 1 });
    const calm = fightPose(barra, { time: .46, tensionRatio: .2, stamina: .8, dist: 8, jumping: false, side: 1 });
    expect(jump.lift).toBeGreaterThan(calm.lift + .2);
    expect(jump.disturbance).toBeGreaterThan(calm.disturbance);
    for (let t = 0; t < 20; t += .37) {
      const p = fightPose(barra, { time: t, tensionRatio: 1, stamina: .1, dist: 2, jumping: true, side: -1 });
      expect(Math.abs(p.roll)).toBeLessThanOrEqual(.9);
      expect(p.disturbance).toBeLessThanOrEqual(1);
      expect(p.effort).toBeLessThanOrEqual(1);
    }
    // Flathead do not jump.
    const flat = fightPose(speciesVisual('Flathead'), { time: .46, tensionRatio: .8, stamina: .8, dist: 8, jumping: true, side: 1 });
    expect(flat.lift).toBeLessThan(.15);
  });
  it('phone-low LOD sheds detail and far updates, keeps the wave', () => {
    expect(fishLod('low').detailDist).toBeLessThan(fishLod('high').detailDist);
    expect(fishLod('low').farInterval).toBeGreaterThan(1);
    expect(fishLod('low').ampScale).toBeGreaterThan(.6);
  });
});

describe('phase 7 fisher and NPC presentation', () => {
  const base = { reel: false, time: 1, chargeT: 0, flyT: 0, castDuration: 1, twitching: false };
  it('idle breathes, talk gestures, walk swings, landed reaches — all bounded', () => {
    for (const activity of ['idle', 'talk', 'walk', 'landed', 'twitch'] as const) {
      const pose = fisherPoseFor({ ...base, phase: 'roam', activity });
      for (const offset of Object.values(pose.offsets))
        for (const v of offset!) expect(Math.abs(v)).toBeLessThan(.85);
    }
    const idleA = fisherPoseFor({ ...base, phase: 'roam', activity: 'idle', time: 0 });
    const idleB = fisherPoseFor({ ...base, phase: 'roam', activity: 'idle', time: 1.1 });
    expect(idleA.offsets.chest![0]).not.toBeCloseTo(idleB.offsets.chest![0], 3);
    const landed = fisherPoseFor({ ...base, phase: 'landed', activity: 'landed' });
    expect(landed.offsets.spine![0]).toBeGreaterThan(.15);
  });
  it('strike pulse snaps the rod back', () => {
    const calm = fisherPoseFor({ ...base, phase: 'bite', strikePulse: 0 });
    const snap = fisherPoseFor({ ...base, phase: 'bite', strikePulse: 1 });
    expect(snap.rodPitch).toBeLessThan(calm.rodPitch - .25);
  });
  it('NPC offsets bounded; talk gestures more than idle', () => {
    const idle = npcOffsets(1, false); const talk = npcOffsets(1, true);
    expect(Math.abs(talk['upper.R']![0])).toBeGreaterThan(Math.abs(idle['upper.R']![0]));
    for (const offset of Object.values(talk)) for (const v of offset!) expect(Math.abs(v)).toBeLessThan(.8);
  });
});

describe('phase 7 fight balance preserved', () => {
  it('informed play lands most fights across species; matrix recorded', () => {
    let landed = 0, total = 0; const times: number[] = [];
    for (const kind of Object.values(KINDS)) {
      for (let seed = 1; seed <= 24; seed++) {
        const rng = makeRng(seed * 131 + kind.name.length);
        const f = startFight(kind, kind.kg, 14, { fire: 1, grit: 1, flash: 1, cunning: 1 });
        for (let i = 0; i < 30 * 120 && !f.result; i++) {
          stepFight(f, {
            reel: f.tension < f.limit * .72 && !f.jumping,
            drag: f.limit * (f.jumping ? .35 : .58),
            net: f.dist <= 3.1 && f.stamina < .36,
          }, 1 / 30, rng);
        }
        total++; if (f.result === 'landed') { landed++; times.push(f.t); }
      }
    }
    times.sort((a, b) => a - b);
    // eslint-disable-next-line no-console
    console.log(`fight matrix landed ${landed}/${total}, p90 ${times[Math.floor(times.length * .9)]?.toFixed(1)}s`);
    expect(landed / total).toBeGreaterThan(.75);
  });
  it('fish turn-rate limiting and swim phase advance in the sim', () => {
    const g = new AdventureGame(11);
    const fish = g.fish[0]!;
    fish.vx = 1; fish.vz = 0;
    for (let i = 0; i < 90; i++) g.step(1 / 30);
    expect(fish.swimPhase).toBeGreaterThan(0);
    expect(Number.isFinite(fish.turnRate)).toBe(true);
    expect(Math.abs(fish.turnRate)).toBeLessThan(4);
  });
});
