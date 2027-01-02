import { describe, expect, it } from 'vitest';
import { activity, makeClock, stepClock } from '../src/adventure/sim/clock';
import { spawnShoal, stepFish, scare } from '../src/adventure/sim/fish';
import { AdventureGame } from '../src/adventure/sim/game';
import { lineBroken, startFight, stepFight } from '../src/adventure/sim/line';
import { makeRng } from '../src/adventure/sim/rng';
import { KINDS, lengthCm } from '../src/adventure/sim/species';
import { depthAt, ground, habitat, JETTY, LANDMARKS, onJetty, surfaceY, walkable } from '../src/adventure/sim/terrain';
import { fightPrompt } from '../src/adventure/ui/hud';
import { LOCATIONS, locationById } from '../src/adventure/sim/locations';
import { STRANGER, STRANGER_LINES, strangerPresent } from '../src/adventure/sim/stranger';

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
    expect(depthAt(1.2, 14, 0)).toBeGreaterThan(.08);
    expect(walkable(1.2, 14, 0, false)).toBe(false);
  });
  it('eases the spit into a beach slope instead of a cliff', () => {
    let steepest = 0;
    for (let z = 17.6; z > 10; z -= .05) {
      steepest = Math.max(steepest, Math.abs(ground(1.2, z - .05) - ground(1.2, z)) / .05);
    }
    // The old pure smoothstep peaked at about 0.86 m per metre (41 degrees).
    expect(steepest).toBeLessThan(.54);
    expect(steepest).toBeGreaterThan(.45);
    let previous = ground(1.2, 17.6);
    for (let z = 17.4; z >= 10; z -= .2) {
      const height = ground(1.2, z);
      expect(height).toBeLessThan(previous);
      previous = height;
    }
    expect(ground(LANDMARKS.spawn.x, LANDMARKS.spawn.z)).toBeGreaterThan(1.1);
    expect(ground(LANDMARKS.kayak.x, LANDMARKS.kayak.z)).toBeGreaterThan(.5);
    expect(ground(LANDMARKS.kayak.x, LANDMARKS.kayak.z)).toBeLessThan(.7);
    expect(ground(LANDMARKS.mara.x, LANDMARKS.mara.z)).toBeGreaterThan(.6);
    expect(ground(LANDMARKS.jetty.x, LANDMARKS.jetty.z)).toBeCloseTo(.35, 5);
    expect(habitat(1.2, 14, 0)).toBe('shallows');
    expect(habitat(1.2, 13, 0)).toBe('sand');
    expect(habitat(0, 0, 0)).toBe('channel');
  });
  it('stops the spawn walk on wet sand without a teleport or deep wade', () => {
    const g = new AdventureGame(5);
    g.clock.hour = 10;
    g.clock.tide = Math.sin((10 / 12.42) * Math.PI * 2);
    let previousZ = g.z;
    let largestStep = 0;
    for (let i = 0; i < 600; i++) {
      g.steer(0, 1, 1 / 60);
      largestStep = Math.max(largestStep, Math.abs(g.z - previousZ));
      if (Math.abs(g.z - previousZ) < 1e-9 && i > 10) break;
      previousZ = g.z;
    }
    expect(g.z).toBeGreaterThan(13.6);
    expect(g.z).toBeLessThan(13.9);
    expect(depthAt(g.x, g.z, g.clock.tide)).toBeLessThanOrEqual(.08);
    expect(walkable(g.x, g.z - .06, g.clock.tide, false)).toBe(false);
    expect(largestStep).toBeLessThan(.07);
  });
});

describe('movement leftovers (Task 13)', () => {
  it('WASD and diagonals move without yaw spin; gentle stick walks slowly', () => {
    const run = (strafe: number, forward: number, seconds = 1) => {
      const g = new AdventureGame(5);
      const x0 = g.x, z0 = g.z, yaw0 = g.yaw;
      for (let i = 0; i < seconds * 60; i++) g.steer(strafe, forward, 1 / 60);
      return { dx: g.x - x0, dz: g.z - z0, yaw: g.yaw, yaw0, dist: Math.hypot(g.x - x0, g.z - z0) };
    };
    const w = run(0, 1), s = run(0, -1), a = run(-1, 0), d = run(1, 0), diag = run(1, 1);
    expect(w.dz).toBeLessThan(-2.5);           // forward is toward the water
    expect(s.dz).toBeGreaterThan(2.5);
    expect(a.dx).toBeLessThan(-2.5);
    expect(d.dx).toBeGreaterThan(2.5);
    // Strafe/reverse keep facing; forward/diagonal face travel, no 90° spin.
    expect(Math.abs(s.yaw - s.yaw0)).toBeLessThan(.01);
    expect(Math.abs(a.yaw - a.yaw0)).toBeLessThan(.01);
    expect(Math.abs(d.yaw - d.yaw0)).toBeLessThan(.01);
    expect(diag.dist).toBeLessThan(w.dist * 1.15); // diagonal not faster
    expect(diag.dx).toBeGreaterThan(1); expect(diag.dz).toBeLessThan(-1);
    const gentle = run(0, .25), full = run(0, 1);
    expect(gentle.dist).toBeLessThan(full.dist * .4);
    expect(gentle.dist).toBeGreaterThan(.4);
  });
  it('kayak and Mara only work at Saltwake; jetty footing only where a jetty stands', () => {
    const g = new AdventureGame(5);
    g.travelTo('bushland'); // stand point is within entry range of the kayak landmark
    g.toggleKayak();
    expect(g.mode).toBe('foot');
    expect(g.kayakTransition).toBeNull();
    expect(g.message).toMatch(/Saltwake/);
    g.talk();
    expect(g.talked).toBe(false);
    // Ross Creek stand point shares the jetty deck coordinates, but no
    // jetty is drawn there, so it must not grant deck footing/height.
    g.travelTo('ross-creek-wall');
    expect(g.onJetty).toBe(false);
    expect(walkable(JETTY.x, 0, 0, false, LANDMARKS.kayak, false)).toBe(false);
    expect(walkable(JETTY.x, 0, 0, false, LANDMARKS.kayak, true)).toBe(true);
    g.travelTo('strand-jetty');
    expect(g.onJetty).toBe(true);
  });
  it('travel clears transient cast/fight input state', () => {
    const g = new AdventureGame(5);
    g.phase = 'charging'; g.power = .8; g.twitch = true; g.reel = true; g.noise = 1;
    g.travelTo('balgal');
    expect(g.phase).toBe('roam');
    expect(g.power).toBe(0);
    expect(g.twitch).toBe(false);
    expect(g.reel).toBe(false);
    expect(g.noise).toBe(0);
    expect(g.lure).toBeNull();
    expect(g.fight).toBeNull();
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
  it('noise and shadow raise fear as a per-second rate, not per frame', () => {
    const fearAfter = (dt: number) => {
      const rng = makeRng(4), clock = makeClock(17), fish = spawnShoal(rng, clock.tide);
      const a = fish.find((f) => f.kind.name === 'Bream')!;
      const senses = { noiseX: a.x + 4, noiseZ: a.z, noise: 1.2, shadowX: a.x + 4, shadowZ: a.z, shadow: 1 };
      for (let t = 0; t < .3; t += dt) stepFish(fish, dt, clock, null, senses, rng);
      return a.fear;
    };
    const slow = fearAfter(1 / 10), fast = fearAfter(1 / 60);
    expect(slow).toBeGreaterThan(.15);
    // The old per-frame addition saturated fear to 1.6 at any frame rate.
    expect(Math.abs(slow - fast)).toBeLessThan(.35);
    expect(fast).toBeLessThan(1.2);
    const rng = makeRng(4), clock = makeClock(17), fish = spawnShoal(rng, clock.tide);
    const a = fish.find((f) => f.kind.name === 'Bream')!;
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

describe('jetty deck and fish realism', () => {
  it('deck is walkable inside the rails, ramp joins the shore, sides stay blocked', () => {
    expect(onJetty(JETTY.x, 0)).toBe(true);
    expect(walkable(JETTY.x, -2, 0, false)).toBe(true);
    expect(walkable(JETTY.x, JETTY.zSouth + .9, 0, false)).toBe(true);
    // Off the side is channel water, not footing.
    expect(walkable(JETTY.x + 2.2, 0, 0, false)).toBe(false);
    expect(walkable(JETTY.x - 2.2, 0, 0, false)).toBe(false);
    expect(surfaceY(JETTY.x, 0)).toBe(JETTY.deckY);
    const ramp = surfaceY(JETTY.x, JETTY.zSouth + .9);
    expect(ramp).toBeLessThan(JETTY.deckY);
    expect(ramp).toBeGreaterThan(ground(JETTY.x, JETTY.zSouth + .9) - .01);
    expect(habitat(JETTY.x + 2, 0, 0)).toBe('jetty');
  });
  it('a walker can reach the jetty end and leave again on foot', () => {
    const g = new AdventureGame(7);
    const dt = 1 / 30;
    const walkTo = (tx: number, tz: number) => {
      for (let t = 0; t < 40 && Math.hypot(tx - g.x, tz - g.z) > .4; t += dt) {
        g.yaw = Math.atan2(tx - g.x, tz - g.z);
        const bx = g.x, bz = g.z;
        g.steer(0, 1, dt); g.step(dt);
        if (Math.hypot(g.x - bx, g.z - bz) < 1e-6) break;
      }
      return Math.hypot(tx - g.x, tz - g.z) <= .6;
    };
    expect(walkTo(-12, 9)).toBe(true);
    expect(walkTo(JETTY.x, -1.8)).toBe(true);
    expect(g.onJetty).toBe(true);
    expect(g.message).toMatch(/jetty/i);
    expect(walkTo(-12, 12)).toBe(true);
    expect(walkTo(-10, 16)).toBe(true);
    expect(g.onJetty).toBe(false);
  });
  it('structure fish hold at the piles and no quest jack spawns there', () => {
    const fish = spawnShoal(makeRng(7), 0);
    const nearJetty = fish.filter((f) => Math.hypot(f.homeX - JETTY.x, f.homeZ - 2) < 5);
    expect(nearJetty.some((f) => f.kind.name === 'Bream')).toBe(true);
    expect(nearJetty.some((f) => f.kind.name === 'Minnow')).toBe(true);
    expect(fish.filter((f) => f.kind.name === 'Mangrove Jack').every((f) => f.homeX > 10)).toBe(true);
  });
  it('every kind maps to a real credited photo and a believable length', () => {
    for (const kind of Object.values(KINDS)) {
      expect(kind.photo).toMatch(/\.jpg$/);
      expect(kind.credit.length).toBeGreaterThan(3);
      expect(kind.latin.length).toBeGreaterThan(3);
      expect(lengthCm(kind, kind.kg)).toBe(Math.round(kind.size * 100));
      expect(lengthCm(kind, kind.kg * 8)).toBeGreaterThan(lengthCm(kind, kind.kg));
    }
  });
  it('casting from the deck lands the lure in structure water', () => {
    const g = new AdventureGame(7);
    g.x = JETTY.x; g.z = -1.8; g.yaw = Math.PI / 2; // flick east along the piles
    g.castStart();
    for (let t = 0; t < 1.3 && g.power < .14; t += 1 / 30) g.step(1 / 30);
    g.castRelease();
    expect(g.lure).not.toBeNull();
    expect(g.lure!.x).toBeGreaterThan(JETTY.x + 2);
    expect(Math.hypot(g.lure!.x - g.x, g.lure!.z - g.z)).toBeLessThan(8);
    expect(depthAt(g.lure!.x, g.lure!.z, g.clock.tide)).toBeGreaterThan(.5);
  });
});

describe('Townsville locations', () => {
  it('defines the named spots with lawful-adjacent labels and credits', () => {
    const names = LOCATIONS.map((l) => l.name).join(' | ');
    for (const want of ['Rockpool', 'Strand Jetty', 'Ross River Weirs', 'Balgal Beach', 'Bushland Beach', 'Breakwater Marina', 'Saltwake']) {
      expect(names).toContain(want);
    }
    for (const l of LOCATIONS) {
      expect(l.description.length).toBeGreaterThan(30);
      expect(l.safety.length).toBeGreaterThan(20);
      expect(l.imageCredit.length).toBeGreaterThan(10);
      for (const g of l.spawn) expect(KINDS[g.name]).toBeDefined();
    }
    // Restricted structures are labelled as adjacent lawful spots.
    expect(locationById('kissing-point').description).toMatch(/swimming/i);
    expect(locationById('ross-creek-wall').safety).toMatch(/60 m/);
    expect(locationById('ross-weirs').safety).toMatch(/SIPS/);
    expect(locationById('ross-weirs').safety).toMatch(/spillway/i);
  });
  it('each location has a distinct visual identity and honest picker image', () => {
    const identities = LOCATIONS.map((l) => [l.visual.vegetation, l.visual.backdrop, l.visual.groundTint, l.waterTint].join(':'));
    expect(new Set(identities).size).toBe(LOCATIONS.length);
    // Mara/kayak/estuary detail belong only to Saltwake; jetty model only
    // where there is a jetty. Mangroves only in the estuary.
    for (const l of LOCATIONS) {
      const estuary = l.id === 'saltwake';
      expect(l.visual.showMara, l.id).toBe(estuary);
      expect(l.visual.showKayak, l.id).toBe(estuary);
      expect(l.visual.showEstuaryDetail, l.id).toBe(estuary);
      expect(l.visual.showJetty, l.id).toBe(estuary || l.id === 'strand-jetty');
      if (!estuary) expect(l.visual.vegetation, l.id).not.toBe('mangrove');
    }
    // Picker photos must match their label: the Strand beach/Magnetic
    // Island photo showed no jetty, so Strand is an illustrated card and
    // Balgal is the only verified place photo.
    expect(locationById('strand-jetty').image).toBeNull();
    expect(locationById('strand-jetty').imageCredit).toMatch(/Illustrated card/);
    expect(LOCATIONS.filter((l) => l.image).map((l) => l.id)).toEqual(['balgal']);
    for (const l of LOCATIONS) if (l.image) expect(l.imageCredit).toMatch(/CC BY/);
  });
  it('travel resets state, keeps journal, and stands on dry footing', () => {
    const g = new AdventureGame(7);
    g.journal.push({ name: 'Bream', kg: .8, cm: 38, place: 'Saltwake Estuary', sky: '', latin: '', habitat: '', fact: '', photo: 'bream.jpg', credit: '' });
    for (const l of LOCATIONS) {
      g.travelTo(l.id);
      expect(g.location.id).toBe(l.id);
      expect(g.phase).toBe('roam');
      expect(g.mode).toBe('foot');
      expect(g.journal.length).toBe(1);
      expect(g.fish.length).toBeGreaterThan(10);
      expect(walkable(g.x, g.z, g.clock.tide, false, LANDMARKS.kayak, l.visual.showJetty, l.id === 'ross-creek-wall'), l.id).toBe(true);
    }
  });
  it('cast, strike, fight and land works at jetty, rocks, beach, weir and breakwater', () => {
    const play = (id: string) => {
      const g = new AdventureGame(11);
      g.travelTo(id);
      const dt = 1 / 30;
      for (let cast = 0; cast < 14 && g.journal.length === 0; cast++) {
        g.castStart();
        for (let t = 0; t < 1.3 && g.power < .3; t += dt) g.step(dt);
        g.castRelease();
        let presentT = 0, twitchAt = .8, biteWait: number | null = null;
        while (g.phase !== 'roam' && g.phase !== 'landed' && g.time < 400) {
          if (g.phase === 'present') {
            presentT += dt;
            g.reel = (presentT % 1.4) < .7;
            if (presentT >= twitchAt) { g.twitch = true; twitchAt += 1.2; }
          } else if (g.phase === 'bite') {
            biteWait = (biteWait ?? 0) + dt; g.reel = false;
            if (biteWait >= .35) g.strike();
          } else if (g.phase === 'fight' && g.fight) {
            g.reel = g.fight.tension < g.fight.limit * .75 && !g.fight.jumping;
            g.drag = g.fight.limit * (g.fight.jumping ? .35 : .55);
            if (g.fight.dist < 3.1 && g.fight.stamina < .36) g.net();
          }
          g.step(dt);
        }
        g.reel = false;
      }
      return g;
    };
    for (const id of ['strand-jetty', 'kissing-point', 'balgal', 'bushland', 'ross-weirs', 'ross-creek-wall']) {
      const g = play(id);
      expect(g.journal.length, id).toBeGreaterThan(0);
      expect(g.journal[0]!.place).toBe(locationById(id).name);
    }
  });
});

describe('fight duration', () => {
  it('a barramundi fight ends in tens of seconds, not a minute-long winch', () => {
    const f = startFight(KINDS.Barramundi, 5.6, 20, { fire: 1, grit: 1, flash: .8, cunning: 1 });
    const rng = makeRng(7);
    let maxDist = 0;
    for (let i = 0; i < 30 * 120 && !f.result; i++) {
      stepFight(f, { reel: f.tension < f.limit * .75 && !f.jumping, drag: f.limit * (f.jumping ? .35 : .55), net: f.dist < 3.1 && f.stamina < .36 }, 1 / 30, rng);
      maxDist = Math.max(maxDist, f.dist);
    }
    expect(f.result).toBe('landed');
    expect(f.t).toBeLessThan(45);
    expect(maxDist).toBeLessThan(34);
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
  it('free play from spawn reaches strike, fight and landing without debug help', () => {
    // Player model: walk to Mara, talk, cast at 45% power, slow retrieve
    // with twitches, strike after 0.35 s, fight on drag/reel, net when
    // close and tired. No debugCatchJack, no moved fish or lure.
    const g = new AdventureGame(7);
    const dt = 1 / 30;
    const walkTo = (tx: number, tz: number) => {
      for (let t = 0; t < 30 && Math.hypot(tx - g.x, tz - g.z) > .4; t += dt) {
        g.yaw = Math.atan2(tx - g.x, tz - g.z);
        const bx = g.x, bz = g.z;
        g.steer(0, 1, dt); g.step(dt);
        if (Math.hypot(g.x - bx, g.z - bz) < 1e-6) break;
      }
    };
    walkTo(LANDMARKS.mara.x, LANDMARKS.mara.z); g.talk();
    expect(g.talked).toBe(true);
    walkTo(-10, 12.5); g.yaw = Math.PI;
    let bites = 0, hookups = 0, followed = false;
    for (let cast = 0; cast < 8 && g.journal.length === 0; cast++) {
      g.castStart();
      for (let t = 0; t < 1.3 && g.power < .45; t += dt) g.step(dt);
      g.castRelease();
      let presentT = 0, twitchAt = .8, biteWait: number | null = null;
      while (g.phase !== 'roam' && g.phase !== 'landed' && g.time < 240) {
        if (g.phase === 'present') {
          presentT += dt;
          g.reel = (presentT % 1.4) < .7;
          if (presentT >= twitchAt) { g.twitch = true; twitchAt += 1.2; }
        } else if (g.phase === 'bite') {
          if (biteWait === null) { biteWait = 0; bites++; }
          biteWait += dt; g.reel = false;
          if (biteWait >= .35) { g.strike(); if ((g.phase as string) === 'fight') hookups++; }
        } else if (g.phase === 'fight' && g.fight) {
          g.reel = g.fight.tension < g.fight.limit * .75 && !g.fight.jumping;
          g.drag = g.fight.limit * (g.fight.jumping ? .35 : .55);
          if (g.fight.dist < 3.1 && g.fight.stamina < .36) g.net();
        }
        g.step(dt);
        if (g.message.includes('following the lure')) followed = true;
      }
      g.reel = false;
      if (g.phase === 'landed') break;
    }
    expect(bites).toBeGreaterThan(0);
    expect(hookups).toBeGreaterThan(0);
    expect(followed).toBe(true);
    expect(g.journal.length).toBeGreaterThan(0);
  });
  it('looking under while stationary finds the drain', () => {
    const g = new AdventureGame(5);
    g.x = LANDMARKS.drain.x - 4; g.z = LANDMARKS.drain.z + 3; g.under = true;
    g.step(1 / 30);
    expect(g.foundDrain).toBe(true);
  });
  it('fight prompt names the net window and jump', () => {
    const g = new AdventureGame(5);
    g.phase = 'fight';
    g.fight = startFight(KINDS.Bream, .8, 8, { fire: 1, grit: 1, flash: 1, cunning: 1 });
    expect(fightPrompt(g)).toMatch(/reel/i);
    g.fight.dist = 2.5; g.fight.stamina = .2;
    expect(fightPrompt(g)).toMatch(/net/i);
    g.fight.stamina = .8; g.fight.jumping = true;
    expect(fightPrompt(g)).toMatch(/jumping/i);
    g.phase = 'bite';
    expect(fightPrompt(g)).toMatch(/strike/i);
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
    g.clock.hour = 10;
    g.clock.tide = Math.sin((10 / 12.42) * Math.PI * 2);
    g.x = LANDMARKS.kayak.x - 1.45; g.z = LANDMARKS.kayak.z - .2; g.yaw = Math.PI / 2;
    g.toggleKayak();
    expect(g.mode).toBe('kayak');
    expect(g.kayakTransition?.kind).toBe('enter');
    // No snap to the seat: the fisher is still beside the hull at toggle time.
    expect(Math.hypot(g.x - g.kayakX, g.z - g.kayakZ)).toBeGreaterThan(1.4);
    g.step(.42);
    const midpointDistance = Math.hypot(g.x - g.kayakX, g.z - g.kayakZ);
    expect(midpointDistance).toBeGreaterThan(.4);
    expect(midpointDistance).toBeLessThan(1.1);
    g.step(.5);
    expect(g.kayakTransition).toBeNull();
    expect(g.x).toBeCloseTo(g.kayakX, 5);
    expect(g.z).toBeCloseTo(g.kayakZ, 5);
    expect(g.yaw).toBeCloseTo(Math.PI, 5);
    expect(walkable(LANDMARKS.kayak.x, LANDMARKS.kayak.z, g.clock.tide, true)).toBe(true);
    const before = g.z;
    let largestStep = 0;
    let previousZ = g.z;
    for (let i = 0; i < 300 && depthAt(g.x, g.z, g.clock.tide) <= .25; i++) {
      g.steer(0, 1, 1 / 30);
      largestStep = Math.max(largestStep, Math.abs(g.z - previousZ));
      previousZ = g.z;
    }
    expect(g.z).toBeLessThan(before);
    expect(largestStep).toBeLessThan(.12);
    expect(depthAt(g.x, g.z, g.clock.tide)).toBeGreaterThan(.25);
    expect(depthAt(g.x, g.z, g.clock.tide)).toBeLessThan(.7);
    expect(g.kayakX).toBeCloseTo(g.x, 5);
    expect(g.kayakZ).toBeCloseTo(g.z, 5);
  });
  it('entry requires walking to the kayak and exit leaves it where it was', () => {
    const g = new AdventureGame(5);
    g.clock.hour = 10;
    g.clock.tide = Math.sin((10 / 12.42) * Math.PI * 2);
    g.toggleKayak();
    expect(g.mode).toBe('foot');
    expect(g.message).toMatch(/walk to the kayak/i);
    // Sit in the shallows away from the original landmark, then step out.
    g.mode = 'kayak';
    g.x = g.kayakX = 5.8;
    g.z = g.kayakZ = 13.8;
    g.yaw = g.kayakYaw = Math.PI;
    g.toggleKayak();
    expect(g.mode).toBe('foot');
    expect(g.kayakTransition?.kind).toBe('exit');
    expect(g.kayakX).toBe(5.8);
    expect(g.kayakZ).toBe(13.8);
    g.step(.8);
    expect(g.kayakTransition).toBeNull();
    expect(Math.hypot(g.x - g.kayakX, g.z - g.kayakZ)).toBeGreaterThan(.6);
    expect(depthAt(g.x, g.z, g.clock.tide)).toBeLessThanOrEqual(.08);
    // The kayak did not teleport back to the spit landmark.
    expect(g.kayakZ).toBe(13.8);
    expect(Math.hypot(g.kayakX - LANDMARKS.kayak.x, g.kayakZ - LANDMARKS.kayak.z)).toBeGreaterThan(1.5);
    // Re-entry from beside the left kayak works.
    g.toggleKayak();
    expect(g.mode).toBe('kayak');
    g.step(.9);
    expect(g.x).toBeCloseTo(5.8, 5);
    expect(g.z).toBeCloseTo(13.8, 5);
  });
  it('a beached kayak slides downhill to water but not across dry sand', () => {
    const g = new AdventureGame(5);
    g.clock.hour = 10;
    g.clock.tide = Math.sin((10 / 12.42) * Math.PI * 2);
    g.x = g.kayakX = LANDMARKS.kayak.x;
    g.z = g.kayakZ = LANDMARKS.kayak.z;
    g.yaw = g.kayakYaw = Math.PI / 2; // bow east, along the dry beach
    g.mode = 'kayak';
    const startX = g.x;
    for (let i = 0; i < 60; i++) g.steer(0, 1, 1 / 30);
    expect(Math.abs(g.x - startX)).toBeLessThan(.2);
    g.yaw = g.kayakYaw = Math.PI; // bow north, downhill to the water
    for (let i = 0; i < 120 && depthAt(g.x, g.z, g.clock.tide) <= .08; i++) g.steer(0, 1, 1 / 30);
    expect(depthAt(g.x, g.z, g.clock.tide)).toBeGreaterThan(.08);
  });
  it('deep water refuses exit instead of standing the fisher in it', () => {
    const g = new AdventureGame(5);
    g.mode = 'kayak';
    g.x = g.kayakX = 0;
    g.z = g.kayakZ = 0;
    g.yaw = g.kayakYaw = Math.PI;
    g.toggleKayak();
    expect(g.mode).toBe('kayak');
    expect(g.kayakTransition).toBeNull();
    expect(g.message).toMatch(/too deep/i);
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
    expect(g.x).toBeLessThan(xAfterS); // A is screen-left facing the water
    const xAfterA = g.x;
    for (let i = 0; i < 20; i++) g.steer(1, 0, 1 / 30);
    expect(g.yaw).toBeCloseTo(yawAfterW, 5);
    expect(g.x).toBeGreaterThan(xAfterA); // D is screen-right
  });
});

describe('mysterious stranger (Task 11)', () => {
  const evening = () => {
    const g = new AdventureGame(5);
    g.clockPaused = true;
    g.clock.hour = 18.5;
    g.x = STRANGER.x + 2; g.z = STRANGER.z + 1;
    return g;
  };
  it('only appears at dusk/night at Saltwake, on dry footing clear of spawn', () => {
    expect(strangerPresent(12, 'saltwake')).toBe(false);
    expect(strangerPresent(17.24, 'saltwake')).toBe(false);
    expect(strangerPresent(17.25, 'saltwake')).toBe(true);
    expect(strangerPresent(23.9, 'saltwake')).toBe(true);
    expect(strangerPresent(5.74, 'saltwake')).toBe(true);
    expect(strangerPresent(5.75, 'saltwake')).toBe(false);
    expect(strangerPresent(20, 'balgal')).toBe(false);
    expect(walkable(STRANGER.x, STRANGER.z, 0, false)).toBe(true);
    expect(Math.hypot(STRANGER.x - LANDMARKS.spawn.x, STRANGER.z - LANDMARKS.spawn.z)).toBeGreaterThan(8);
    expect(Math.hypot(STRANGER.x - LANDMARKS.mara.x, STRANGER.z - LANDMARKS.mara.z)).toBeGreaterThan(9);
  });
  it('talk range, first-meeting reward once only, then rotating lore', () => {
    const g = evening();
    expect(g.strangerPresent).toBe(true);
    expect(g.strangerNear).toBe(true);
    expect(fightPrompt(g)).toMatch(/stranger/i);
    const lure0 = g.skill.lure;
    g.talk();
    expect(g.strangerSeen).toBe(true);
    expect(g.strangerReward).toBe(true);
    expect(g.notes).toHaveLength(1);
    expect(g.notes[0]).toMatch(/brass lure/i);
    expect(g.skill.lure).toBeCloseTo(lure0 + .5);
    expect(g.message).toMatch(/mysterious stranger/i);
    const first = g.message;
    g.talk();
    expect(g.notes).toHaveLength(1); // reward never repeats
    expect(g.skill.lure).toBeCloseTo(lure0 + .5);
    expect(g.message).not.toBe(first);
    expect(g.message).toMatch(/^Stranger:/);
    const lines = new Set([g.message]);
    for (let i = 0; i < STRANGER_LINES.length; i++) { g.talk(); lines.add(g.message); }
    expect(lines.size).toBe(STRANGER_LINES.length); // full rotation, no repeats in a cycle
  });
  it('cannot be talked to by day, from the kayak, or at other locations; Mara quest untouched', () => {
    const day = evening(); day.clock.hour = 12;
    day.talk();
    expect(day.strangerSeen).toBe(false);
    const kayak = evening(); kayak.mode = 'kayak';
    expect(kayak.strangerNear).toBe(false);
    const away = evening(); away.travelTo('balgal'); away.clock.hour = 20;
    away.x = STRANGER.x; away.z = STRANGER.z;
    expect(away.strangerPresent).toBe(false);
    away.talk();
    expect(away.strangerSeen).toBe(false);
    // Seen/reward survive travel, and Mara still starts her quest.
    const g = evening(); g.talk();
    g.travelTo('balgal'); g.travelTo('saltwake');
    expect(g.strangerSeen).toBe(true);
    expect(g.notes).toHaveLength(1);
    g.x = LANDMARKS.mara.x; g.z = LANDMARKS.mara.z; g.clock.hour = 12;
    g.talk();
    expect(g.talked).toBe(true);
    expect(g.quest.done).toBe(false);
  });
  it('prompts once per evening on approach and hints from afar before first meeting', () => {
    const g = evening();
    g.step(1 / 30);
    expect(g.message).toMatch(/lantern/i);
    g.say('other');
    g.step(1 / 30);
    expect(g.message).toBe('other'); // not repeated every frame
    const far = evening(); far.x = LANDMARKS.spawn.x; far.z = LANDMARKS.spawn.z;
    far.talk();
    expect(far.message).toMatch(/lantern glows/i);
    expect(far.talked).toBe(false);
  });
});
