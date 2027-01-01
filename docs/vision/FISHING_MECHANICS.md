# Fishing that rewards skill

Chance still exists — a fish can miss, a knot can be the weak link — but the player's hands and knowledge dominate.

## Cast

Hold to load the rod, release to throw.

- Power, rod match, lure weight, and wind set distance
- Aim sets line
- A sloppy overcharge or mismatched lure sprays the cast
- Landing on timber snags; landing beside it is the skill
- The splash is noise. A heavy lure on a quiet flat costs fish

The prototype uses hold-to-cast, a visible arc, splash noise, and snag on the jetty or roots.

## Presentation

After the splash the lure is a small animal you drive:

| Technique | What good work looks like |
|---|---|
| Soft plastic | Twitch, pause, let it sink — hits on the drop |
| Hard body | Steady swim, pause to float |
| Surface | Twitch, pause; wait after the boof |
| Live / dead bait | Leave it; strike on the run, not the nibble |
| Jig | Rhythm near the bottom |

Fish read action, depth, and speed. A dead lure is almost invisible.

## Rod, line, drag

```
  fish pull  -->  rod bend  -->  line tension  -->  drag slips or holds
                      |                |
                   shock absorb    weakest link
                                   (line / knot / leader / hook)
```

- **Tension** is the number that matters. Too high, the weak link fails. Too low, the hook throws.
- **Drag** caps tension. Too tight on light line snaps you. Too loose and a barra takes the mangroves.
- **Rod flex** soaks shock from jumps and head-shakes.
- **Reel** gains line only when drag is holding and the fish is not jumping.
- **Knot** is a real strength multiplier. A poor knot is the first thing to go.

The prototype fight: hold to reel, drag slider, tension bar, breakage, slack throws, net when the fish is close and tired.

## Environment in the fight

Current adds pull. Structure is a race: turn the fish or get snagged. Rain and low light change how well you see the line, not the physics underneath.

## Knowledge over luck

A skilled angler:

- casts past the lie, not on top of it
- matches lure to species and depth
- keeps quiet on the flats
- sets drag under the knot
- drops the rod on a jump
- nets a tired fish, not a green one

Assist can widen windows for kids. It should never be the only way to land a fish.

## What we keep from V3.7

The existing fight, lure, and cast modules are the right shape: headless, tested, personality-aware. Saltwake extends them into world space (x, z, depth) instead of a single distance-from-the-jetty axis.
