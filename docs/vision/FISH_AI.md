# Fish that behave like animals

A bite is the end of a decision, not a die roll. Each fish is an agent with a body, senses, a mind, and a personality.

## Architecture

```
  SENSES                 MIND                    BODY
  sight / noise /   ->   utility scores    ->   steering + swim
  shadow / lure          pick a behaviour       habitat clamp
         ^                      |
         |                      v
      MEMORY  <---------  interest, fear, hunger
```

**Steering (Reynolds boids, plus fishing).** Schooling fish use separation, alignment, and cohesion. Every fish also steers for habitat, cover, and personal space.

**Utility AI, not a giant tree.** Each tick the fish scores flee, hide, school, hunt, feed, investigate, rest. Highest score wins. Personalities tilt the scores: a cunning jack hides sooner; a fiery barra commits harder.

**Senses.**

| Sense | What it notices | Typical response |
|---|---|---|
| Sight | Lure action, prey, predator silhouette | Investigate or hunt |
| Noise | Splash, wading, motor, rain | Fear, leave the bank |
| Shadow | Angler or boat passing over | Drop deeper, stop feeding |
| Smell / vibration | Bait soak, jig thump (later) | Slow approach |

Murky water shortens sight and makes vibration matter more.

**Memory.** Fear decays. A bank that was hammered stays nervous for a while. A fish that followed a lure and was not struck becomes harder to fool (prototype: interest falls if the lure goes dead).

**Personality.** Fire, grit, cunning, flash — already in the V3 ecosystem — stay. They change both the take and the fight.

## From interest to strike

```
  unaware -> notice -> follow -> commit -> strike
                 \         \
                  lose      refuse (wrong lure, too fast, too loud)
```

Interest rises when:

- the technique is one the species eats
- the lure is at a liked depth and speed
- the fish is hungry and the water is "on"
- the presentation has action

Interest falls when the lure is still, the angler is loud, or a shadow crosses the lie.

A strike happens only after interest crosses a threshold **and** the fish is close enough to eat. Tests can prove a worked lure draws a strike and a noisy bank does not.

## Predators, prey, territory

- Bait school, flee from hunt, regroup
- Predators hunt when hungry; a successful hunt is a surface boil
- Territorial fish challenge rivals near home cover
- Prey hide in the nearest structure

The player is another large animal: shadow and noise first, lure second.

## Fights

The hooked fish keeps its personality. Flashy fish jump. Cunning fish run for roots. Gritty fish last. The fight model reads those traits; it does not pick a random "difficulty".

## Rare and legendary fish

A legend is a real agent with a condition gate: place, tide, light, weather, lure. If the gate is closed, the fish is simply not in that water. If it is open, you still have to find it and fish for it.

## What the prototype shows

Visible minnow schools, bream, barra as predator, jack on the roots, hunt and flee, spook from splash and shadow, lure interest from presentation, strike from behaviour.
