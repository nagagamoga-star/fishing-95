import { describe, expect, it } from 'vitest';
import { activity, makeClock, stepClock } from '../src/adventure/sim/clock';
import { spawnShoal, stepFish, scare } from '../src/adventure/sim/fish';
import { AdventureGame } from '../src/adventure/sim/game';
import { lineBroken, startFight, stepFight } from '../src/adventure/sim/line';
import { makeRng } from '../src/adventure/sim/rng';
import { KINDS } from '../src/adventure/sim/species';
import { depthAt, ground, habitat, LANDMARKS, walkable } from '../src/adventure/sim/terrain';

describe('clock and estuary', () => {
  it('moves from afternoon toward dusk and can rain', () => {
    const c = makeClock(16.4);
    const light0 = c.light;
    for (let i = 0; i < 80; i++) stepClock(c, .045);
    expect(c.hour).toBeGreaterThan(16.4);
    expect(c.light).toBeLessThan(light0 + .05);
    let rained = false;
    for (let i = 0; i < 400; i++) { stepClock(c, .045); if (c.weather === 'rain') rained = true; }
    expect(rained).toBe(true);
  });
  it('dusk lifts activity above harsh noon', () => {
    const noon = makeClock(12); stepClock(noon, 0);
    const dusk = makeClock(18); stepClock(dusk, 0);
    expect(activity(dusk)).toBeGreaterThan(activity(noon));
  });
  it('has land, channel, and a deeper drain', () => {
    expect(ground(LANDMARKS.spawn.x, LANDMARKS.spawn.z)).toBeGreaterThan(0);
    expect(depthAt(0, 0, 0)).toBeGreaterThan(1);
    expect(habitat(LANDMARKS.drain.x, LANDMARKS.drain.z, 0)).toBe('drain');
    expect(depthAt(LANDMARKS.drain.x, LANDMARKS.drain.z, 0)).toBeGreaterThan(depthAt(8, 8, 0));
  });
  it('keeps a walker on wet sand instead of waist-deep water', () => {
    expect(walkable(LANDMARKS.spawn.x, LANDMARKS.spawn.z, 0, false)).toBe(true);
    expect(walkable(LANDMARKS.jetty.x, LANDMARKS.jetty.z, 0, false)).toBe(true);
    expect(walkable(0, 14, 0, false)).toBe(false);
    expect(depthAt(1.2, 14.5, 0)).toBeGreaterThan(.38);
    expect(walkable(1.2, 14.5, 0, false)).toBe(false);
    expect(walkable(1.2, 15, 0, false)).toBe(true);
  });
});

describe('fish AI', () => {
  it('schools stay nearer each other than random roamers would', () => {
    const rng = makeRng(3), clock = makeClock(17), fish = spawnShoal(rng, clock.tide);
    const senses = { noiseX: 0, noiseZ: 0, noise: 0, shadowX: 99, shadowZ: 99, shadow: 0 };
    for (let i = 0; i < 180; i++) stepFish(fish, 1 / 30, clock, null, senses, rng);
    const minnows = fish.filter((f) => f.kind.name === 'Minnow' && f.alive);
    const cx = minnows.reduce((s, f) => s + f.x, 0) / minnows.length;
    const cz = minnows.reduce((s, f) => s + f.z, 0) / minnows.length;
    const spread = minnows.reduce((s, f) => s + Math.hypot(f.x - cx, f.z - cz), 0) / minnows.length;
    expect(spread).toBeLessThan(9);
  });
  it('noise and shadow raise fear', () => {
    const rng = makeRng(4), clock = makeClock(17), fish = spawnShoal(rng, clock.tide);
    const a = fish.find((f) => f.kind.name === 'Bream')!;
    const senses = { noiseX: a.x, noiseZ: a.z, noise: 1.2, shadowX: a.x, shadowZ: a.z, shadow: 1 };
    stepFish(fish, 1 / 30, clock, null, senses, rng);
    expect(a.fear).toBeGreaterThan(.3);
    scare(fish, a.x, a.z, 1);
    expect(a.fear).toBeGreaterThan(.5);
  });
  it('a worked lure draws interest; a dead lure does not strike as readily', () => {
    const rng = makeRng(6), clock = makeClock(18);
    const fish = spawnShoal(rng, clock.tide);
    const barra = fish.find((f) => f.kind.name === 'Barramundi')!;
    barra.hunger = 1; barra.fear = 0; barra.x = 0; barra.z = 0;
    const senses = { noiseX: 40, noiseZ: 40, noise: 0, shadowX: 40, shadowZ: 40, shadow: 0 };
    let struck = false;
    for (let i = 0; i < 30 * 25 && !struck; i++) {
      struck = !!stepFish(fish, 1 / 30, clock, { x: barra.x, z: barra.z, depth: .5, tech: 'soft', action: 1, speed: .4 }, senses, rng).strike;
    }
    expect(struck).toBe(true);
    const barra2 = fish.find((f) => f.kind.name === 'Barramundi' && f.alive) ?? barra;
    barra2.alive = true; barra2.interest = 0; barra2.hunger = 1; barra2.fear = 0;
    let dead = false;
    for (let i = 0; i < 30 * 8; i++) {
      dead = !!stepFish(fish, 1 / 30, clock, { x: barra2.x + 12, z: barra2.z, depth: .5, tech: 'soft', action: .05, speed: 0 }, senses, rng).strike;
      if (dead) break;
    }
    expect(dead).toBe(false);
  });
  it('predators can hunt bait without the player', () => {
    const rng = makeRng(9), clock = makeClock(18), fish = spawnShoal(rng, clock.tide);
    const barra = fish.find((f) => f.kind.name === 'Barramundi')!;
    const bait = fish.find((f) => f.kind.name === 'Minnow')!;
    barra.hunger = 1; bait.x = barra.x + .4; bait.z = barra.z;
    let boil = false;
    const senses = { noiseX: 50, noiseZ: 50, noise: 0, shadowX: 50, shadowZ: 50, shadow: 0 };
    for (let i = 0; i < 90; i++) if (stepFish(fish, 1 / 30, clock, null, senses, rng).boil) boil = true;
    expect(boil).toBe(true);
  });
});

describe('line and fight', () => {
  it('tight drag over the limit breaks the line', () => {
    const f = startFight(KINDS.Barramundi, 8, 20, { fire: 1.2, grit: 1, flash: 1, cunning: 1 }, .8);
    const rng = makeRng(1);
    for (let i = 0; i < 90 && !f.result; i++) stepFight(f, { reel: true, drag: 6, net: false }, 1 / 30, rng);
    expect(f.result).toBe('lost');
    expect(f.reason).toMatch(/line|drag/i);
  });
  it('lineBroken helper matches the over-limit rule', () => {
    expect(lineBroken(4, 5, .4)).toBe(true);
    expect(lineBroken(4, 3, .4)).toBe(false);
  });
  it('a careful fight can land a jack', () => {
    const f = startFight(KINDS['Mangrove Jack'], 2.2, 12, { fire: .9, grit: 1, flash: .8, cunning: 1 }, .9);
    const rng = makeRng(2);
    for (let i = 0; i < 30 * 80 && !f.result; i++) {
      const drag = f.limit * (f.jumping ? .32 : .52);
      stepFight(f, { reel: f.tension < f.limit * .75 && !f.jumping, drag, net: f.dist < 3.1 && f.stamina < .36 }, 1 / 30, rng);
    }
    expect(f.result).toBe('landed');
  });
});

describe('adventure loop', () => {
  it('talking to Mara starts the quest and a jack catch fills the journal', () => {
    const g = new AdventureGame(11);
    g.x = LANDMARKS.mara.x; g.z = LANDMARKS.mara.z; g.talk();
    expect(g.talked).toBe(true);
    expect(g.quest.text.length).toBeGreaterThan(10);
    expect(g.debugCatchJack()).toBe(true);
    expect(g.journal[0]?.name).toBe('Mangrove Jack');
    expect(g.quest.done).toBe(true);
  });
  it('twitch registers before a lure is in the water', () => {
    const g = new AdventureGame(8);
    g.twitch = true;
    g.step(1 / 30);
    expect(g.twitchSeq).toBe(1);
    expect(g.twitch).toBe(false);
  });
  it('the kayak can launch from the spit and paddle into the shallows', () => {
    const g = new AdventureGame(5);
    g.x = LANDMARKS.kayak.x; g.z = LANDMARKS.kayak.z;
    g.toggleKayak();
    expect(g.mode).toBe('kayak');
    expect(walkable(LANDMARKS.kayak.x, LANDMARKS.kayak.z, g.clock.tide, true)).toBe(true);
    const before = g.z;
    g.move(0, -1, 0.4);
    expect(g.z).toBeLessThan(before);
  });
  it('W walks forward and S, A, D keep a stable facing', () => {
    const g = new AdventureGame(5);
    g.yaw = Math.PI;
    const z0 = g.z;
    for (let i = 0; i < 20; i++) g.steer(0, 1, 1 / 30);
    expect(g.z).toBeLessThan(z0);
    expect(g.yaw).toBeCloseTo(Math.PI, 5);
    const yawAfterW = g.yaw;
    const zAfterW = g.z;
    for (let i = 0; i < 20; i++) g.steer(0, -1, 1 / 30);
    expect(g.yaw).toBeCloseTo(yawAfterW, 5);
    expect(g.z).toBeGreaterThan(zAfterW);
    const xAfterS = g.x;
    for (let i = 0; i < 20; i++) g.steer(-1, 0, 1 / 30);
    expect(g.yaw).toBeCloseTo(yawAfterW, 5);
    expect(g.x).toBeGreaterThan(xAfterS);
    const xAfterA = g.x;
    for (let i = 0; i < 20; i++) g.steer(1, 0, 1 / 30);
    expect(g.yaw).toBeCloseTo(yawAfterW, 5);
    expect(g.x).toBeLessThan(xAfterA);
  });
});
