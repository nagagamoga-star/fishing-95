/** Visible fish agents: boids + utility minds + senses. Bites come from interest, not a catch table. */
import { activity, type Clock } from './clock';
import { clamp, hypot2, wrapAngle } from './math';
import type { Rng } from './rng';
import { KINDS, type Fish, type Kind, type Mind, type Tech } from './species';
import { coverNear, depthAt, ground, waterY } from './terrain';

export interface Lure {
  x: number; z: number; depth: number; tech: Tech; action: number; speed: number;
}
export interface Senses {
  noiseX: number; noiseZ: number; noise: number;
  shadowX: number; shadowZ: number; shadow: number;
  /** Phase 6 bounded weather/bait bite-interest modifier (0.90..1.14). */
  biteModifier?: number;
}

const trait = (rng: Rng) => .75 + rng() * .5;

export function spawnShoal(rng: Rng, tide: number): Fish[] {
  const list: { name: string; n: number; x: number; z: number }[] = [
    { name: 'Minnow', n: 12, x: 4, z: 10 },
    // Bait schools in the jetty shade, bream holding around the piles,
    // a flathead on the sand beside the deck, a barra patrolling the end.
    // No jack here: Mara's quest fish stays at the east drain.
    { name: 'Minnow', n: 6, x: -10.6, z: 2 },
    { name: 'Bream', n: 8, x: -11.2, z: 2.5 },
    { name: 'Flathead', n: 3, x: 8, z: 14 },
    { name: 'Flathead', n: 1, x: -9.5, z: -1 },
    { name: 'Barramundi', n: 3, x: -4, z: -4 },
    { name: 'Barramundi', n: 1, x: -14.5, z: -4.5 },
    { name: 'Mangrove Jack', n: 3, x: 22, z: -18 },
  ];
  const fish: Fish[] = [];
  let id = 1;
  for (const g of list) {
    const kind = KINDS[g.name]!;
    for (let i = 0; i < g.n; i++) {
      const x = g.x + (rng() - .5) * (kind.school ? 8 : 10);
      const z = g.z + (rng() - .5) * (kind.school ? 8 : 10);
      fish.push(makeFish(id++, kind, x, z, tide, rng));
    }
  }
  return fish;
}

export function spawnFromTable(list: { name: string; n: number; x: number; z: number }[], rng: Rng, tide: number, idStart = 1000): Fish[] {
  const fish: Fish[] = [];
  let id = idStart;
  for (const g of list) {
    const kind = KINDS[g.name]!;
    for (let i = 0; i < g.n; i++) {
      const x = g.x + (rng() - .5) * (kind.school ? 8 : 10);
      const z = g.z + (rng() - .5) * (kind.school ? 8 : 10);
      fish.push(makeFish(id++, kind, x, z, tide, rng));
    }
  }
  return fish;
}

export function makeFish(id: number, kind: Kind, x: number, z: number, tide: number, rng: Rng): Fish {
  const y = Math.min(waterY(tide) - .15, ground(x, z) + kind.depth * .45);
  return {
    id, kind, x, y, z, vx: 0, vz: 0, yaw: rng() * Math.PI * 2, mind: kind.school ? 'school' : 'roam',
    hunger: .4 + rng() * .5, fear: 0, interest: 0, homeX: x, homeZ: z,
    fire: trait(rng), grit: trait(rng), cunning: trait(rng), flash: trait(rng), alive: true,
    turnRate: 0, swimPhase: rng() * Math.PI * 2,
  };
}

function nearest(fish: Fish[], self: Fish, pred: (o: Fish) => boolean, range: number): Fish | undefined {
  let best: Fish | undefined, gap = range;
  for (const o of fish) {
    if (o === self || !o.alive || !pred(o)) continue;
    const d = hypot2(o.x - self.x, o.z - self.z);
    if (d < gap) { gap = d; best = o; }
  }
  return best;
}

export function stepFish(fish: Fish[], dt: number, clock: Clock, lure: Lure | null, senses: Senses, rng: Rng): { strike?: Fish; boil?: { x: number; z: number } } {
  const tide = clock.tide;
  const act = activity(clock) * (senses.biteModifier ?? 1);
  let strike: Fish | undefined;
  let boil: { x: number; z: number } | undefined;

  for (const a of fish) {
    if (!a.alive) continue;
    a.hunger = clamp(a.hunger + dt * .04 * act, 0, 1);
    a.fear = Math.max(0, a.fear - dt * .18);

    // Fear is a rate per second. Adding it per frame saturated every fish
    // near a splash or shadow to 1.6 within a few frames at any frame rate,
    // so the lure was worked through fleeing fish for seconds afterwards.
    const noiseD = hypot2(a.x - senses.noiseX, a.z - senses.noiseZ);
    if (senses.noise > 0 && noiseD < 9) a.fear = clamp(a.fear + dt * 4 * senses.noise * (1 - noiseD / 9) * a.cunning, 0, 1.6);
    const shD = hypot2(a.x - senses.shadowX, a.z - senses.shadowZ);
    if (senses.shadow > 0 && shD < 5.5) a.fear = clamp(a.fear + dt * 3 * senses.shadow * (1 - shD / 5.5) * .8, 0, 1.6);

    const prey = a.kind.role === 'predator' && a.hunger > .45
      ? nearest(fish, a, (o) => o.kind.role === 'bait' && o.kind.size < a.kind.size * .5, 9) : undefined;
    const threat = a.kind.role !== 'predator'
      ? nearest(fish, a, (o) => o.kind.role === 'predator' && o.mind === 'hunt', 7) : undefined;

    let mind: Mind = a.kind.school ? 'school' : 'roam';
    let tx = a.homeX, tz = a.homeZ, pace = .55;

    if (a.fear > .38) {
      mind = 'flee'; tx = a.x + (a.x - senses.noiseX); tz = a.z + (a.z - senses.noiseZ); pace = 1.7;
    } else if (threat) {
      mind = 'hide'; tx = a.homeX; tz = a.homeZ; pace = 1.35;
    } else if (prey) {
      mind = 'hunt'; tx = prey.x; tz = prey.z; pace = 1.25;
      if (hypot2(prey.x - a.x, prey.z - a.z) < 1.1) {
        prey.alive = false; a.hunger = 0; boil = { x: a.x, z: a.z };
      }
    } else if (a.kind.territorial && coverNear(a.x, a.z) > .3) {
      // Hold station in the drain/root cover, nose into the tide flow,
      // finning against it instead of wandering off the structure.
      mind = 'hide'; pace = .42;
      tx = a.homeX - clock.flow * 1.4; tz = a.homeZ;
    } else if (a.kind.role === 'forager' && a.hunger > .55) {
      mind = 'feed'; pace = .35;
      tx = a.homeX + Math.sin(a.swimPhase * .35 + a.id) * 1.6 - clock.flow;
      tz = a.homeZ + Math.cos(a.swimPhase * .29 + a.id * 1.7) * 1.6;
    } else if (act < .55) {
      mind = 'rest'; pace = .2;
    }

    /* boids for schoolers */
    if (a.kind.school && mind !== 'flee') {
      let cx = 0, cz = 0, ax = 0, az = 0, sx = 0, sz = 0, n = 0;
      for (const o of fish) {
        if (o === a || !o.alive || o.kind !== a.kind) continue;
        const dx = o.x - a.x, dz = o.z - a.z, d = hypot2(dx, dz);
        if (d > 7) continue;
        n++; cx += o.x; cz += o.z; ax += o.vx; az += o.vz;
        if (d < 1.15 && d > .001) { sx -= dx / d; sz -= dz / d; }
      }
      if (n) {
        tx = tx * .25 + (cx / n) * .75 + sx * 2.2;
        tz = tz * .25 + (cz / n) * .75 + sz * 2.2;
        a.vx += (ax / n - a.vx) * dt * 1.4;
        a.vz += (az / n - a.vz) * dt * 1.4;
      }
    }

    /* lure interest from behaviour */
    if (lure && a.fear < .4 && a.kind.role !== 'bait') {
      const liked = a.kind.likes.includes(lure.tech);
      const gap = hypot2(a.x - lure.x, a.z - lure.z);
      const sense = (7 + lure.action * 5) * (1 - clock.turbidity * .45) * (.55 + .45 * clock.light);
      const depthOk = 1 - Math.min(1, Math.abs(lure.depth - a.kind.depth) * .7);
      if (liked && gap < sense && depthOk > .2) {
        a.interest += dt * lure.action * depthOk * act * (.45 + a.hunger) * .85 / a.cunning;
        if (a.interest > .28) {
          mind = 'investigate'; pace = 1.05;
          // Circle the lure at a cautious offset that tightens as interest
          // builds, so approach/nibble reads as inspection, not a beeline.
          const orbit = clamp(2.4 - a.interest * 1.5, .55, 2.4);
          const oa = a.swimPhase * .22 + a.id * 2.39;
          tx = lure.x + Math.cos(oa) * orbit; tz = lure.z + Math.sin(oa) * orbit;
          if (a.interest > .82) { tx = lure.x; tz = lure.z; pace = 1.3; }
        }
        if (a.interest > 1 && gap < 1.7) { a.interest = 0; a.hunger = 0; strike = a; }
      } else a.interest = Math.max(0, a.interest - dt * .25);
    } else a.interest = Math.max(0, a.interest - dt * .22);

    a.mind = mind;
    // Burst-and-coast: predators and fleeing fish surge then glide;
    // schoolers pulse gently. Flathead rest still, then ambush-burst.
    const burst = mind === 'flee' || mind === 'hunt' ? 1
      : a.kind.name === 'Flathead' && mind !== 'investigate' ? (Math.sin(a.swimPhase * .5 + a.id) > .86 ? 1.5 : .12)
      : .82 + .28 * Math.sin(a.swimPhase * .6 + a.id * 1.31);
    const speed = a.kind.speed * pace * burst;
    const dx = tx - a.x, dz = tz - a.z, d = hypot2(dx, dz) || 1;
    const accel = mind === 'flee' || mind === 'hunt' ? 4.2 : 2.4;
    a.vx += ((dx / d) * Math.min(speed, d) - a.vx) * Math.min(1, dt * accel);
    a.vz += ((dz / d) * Math.min(speed, d) - a.vz) * Math.min(1, dt * accel);
    a.x += a.vx * dt; a.z += a.vz * dt;
    /* stay in water that fits */
    for (let k = 0; k < 3 && depthAt(a.x, a.z, tide) < .2; k++) {
      a.x += (a.homeX - a.x) * .35; a.z += (a.homeZ - a.z) * .35;
    }
    const bed = ground(a.x, a.z);
    const surface = waterY(tide) - .12;
    // Flathead settle onto the sand; others hold their depth band.
    const wantY = a.kind.name === 'Flathead' && mind !== 'investigate' && mind !== 'flee'
      ? clamp(bed + .1, bed + .08, surface)
      : clamp(surface - a.kind.depth * .35, bed + .12, surface);
    a.y += (wantY - a.y) * Math.min(1, dt * 2);
    const swimSpeed = hypot2(a.vx, a.vz);
    a.swimPhase += dt * (1.2 + swimSpeed * 2.4);
    if (swimSpeed > .05) {
      // Turn-rate-limited heading: fish arc into turns (banking reads
      // from turnRate) instead of snapping yaw to velocity each frame.
      const wantYaw = Math.atan2(a.vx, a.vz);
      const maxTurn = (mind === 'flee' ? 3.4 : 2.1) * dt;
      const delta = clamp(wrapAngle(wantYaw - a.yaw), -maxTurn, maxTurn);
      a.yaw += delta;
      a.turnRate += ((dt > 0 ? delta / dt : 0) - a.turnRate) * Math.min(1, dt * 6);
    } else a.turnRate *= Math.max(0, 1 - dt * 4);
  }

  /* respawn eaten bait so the estuary stays alive */
  for (const a of fish) {
    if (a.alive || a.kind.role !== 'bait') continue;
    a.alive = true; a.fear = 0; a.hunger = .3;
    a.x = a.homeX + (rng() - .5) * 4; a.z = a.homeZ + (rng() - .5) * 4;
  }

  return { strike, boil };
}

export function scare(fish: Fish[], x: number, z: number, strength: number): void {
  for (const a of fish) {
    const d = hypot2(a.x - x, a.z - z);
    if (d < 10) a.fear = clamp(a.fear + strength * (1 - d / 10) * a.cunning, 0, 1.6);
  }
}
