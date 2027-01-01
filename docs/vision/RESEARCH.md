# Research

Lessons from games, then open-source projects checked on GitHub on 1 January 2027. Licences and dates come from the repository pages, not from memory. We take ideas freely. We take code only when the licence is clear and the fit is real.

## Games (study, do not copy)

**Fishing Planet.** Species, tackle, and location knowledge matter. Lesson: a fish is a set of preferences. Do not copy the lobby, the store, or the spreadsheet UI.

**Ultimate Fishing Simulator.** Rod bend, line, and fight cameras sell the catch. Lesson: the fight is a physical scene. Keep our own tension model.

**Dredge.** A small boat, a chart that fills in, a coast with a mood. Lesson: exploration and unease can sit beside fishing. Saltwake stays warmer, but the chart-as-reward is right.

**Dave the Diver.** Looking under the surface is a second game that feeds the first. Lesson: dip under to read the estuary. Do not copy the restaurant loop.

**Stardew Valley.** Collection, daily rhythm, people who remember you. Lesson: journal and NPCs make a quiet day feel complete.

**Minecraft.** A world you walk, with biomes and night. Lesson: freedom and landmarks. Keep fishing as the verb that matters.

**Subnautica.** Underwater readability, depth colour, the thrill of a shape in the murk. Lesson: water is a volume, not a plane.

**theHunter: Call of the Wild.** Animals with senses; noise and wind matter; tracking is play. Lesson: splash and shadow are part of fishing.

**No Man's Sky.** A sky, weather, and a horizon that promise more water. Lesson: atmosphere and a map that grows. Do not copy procedural everything for the first estuary.

## Open-source table

| Project | URL | Licence | Last activity (repo) | Quality | Use |
|---|---|---|---|---|---|
| three.js | https://github.com/mrdoob/three.js | MIT | pushed 2027-01-01 | Production library, huge ecosystem | **Code** (already a dependency) |
| Three.js Water addon | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Water.js | MIT (part of three.js) | ships with three.js | Solid planar reflection; extra pass is costly on phones | **Ideas**; prototype uses a cheaper original shader |
| Babylon.js | https://github.com/BabylonJS/Babylon.js | Apache-2.0 | pushed 2026-12-30 | Full engine, active | Ideas / alternative, not adopted |
| PlayCanvas engine | https://github.com/playcanvas/engine | MIT | pushed 2026-12-25 | Active web engine | Ideas / alternative, not adopted |
| Godot | https://github.com/godotengine/godot | MIT | pushed 2026-12-27 | Full engine, web export exists | Ideas; not for this Pages prototype |
| Phaser | https://github.com/phaserjs/phaser | MIT | pushed 2026-12-31 | Mature 2D | Not for Saltwake 3D |
| PixiJS | https://github.com/pixijs/pixijs | MIT | pushed 2026-12-23 | Mature 2D renderer | Not for Saltwake 3D |
| Cocos Engine | https://github.com/cocos/cocos-engine | GitHub SPDX `NOASSERTION` (topics mention MIT) | pushed 2026-12-17 | Large engine | Ideas only until licence is read in full |
| jbouny/ocean | https://github.com/jbouny/ocean | MIT | pushed 2017-10-18 | Classic FFT ocean demo, unmaintained | Ideas only |
| jeantimex/threejs-water | https://github.com/jeantimex/threejs-water | MIT (LICENSE file; GitHub SPDX other) | pushed 2026-09-07 | Impressive pool sim, heavy for phones | Ideas only |
| hughsk/boids | https://github.com/hughsk/boids | MIT (LICENSE.md) | pushed 2019-05-18 | Small, clear JS boids | Ideas; we write our own 3D steering |
| VivianMenard/boids | https://github.com/VivianMenard/boids | MIT | pushed 2025-12-28 | Unity fish + predator demo | Ideas only (Unity/C#) |
| tunneln/foids | https://github.com/tunneln/foids | **No licence file** | pushed 2017-01-22 | Tiny three.js boids toy | Ideas only; do not copy code |
| Rapier | https://github.com/dimforge/rapier | Apache-2.0 | pushed 2026-11-01 | Serious physics | Later, if boats need it. Old `rapier.js` repo is archived |
| cannon-es | https://github.com/pmndrs/cannon-es | MIT | pushed 2024-01-06 | Usable JS physics, slowing | Ideas; not needed yet |
| matter-js | https://github.com/liabru/matter-js | MIT | pushed 2026-09-30 | Strong 2D physics | Wrong dimension |
| verlet-js | https://github.com/subprotocol/verlet-js | MIT (LICENSE text) | pushed 2019-10-18 | Clear Verlet ropes | Ideas for line sag later |
| three-mesh-bvh | https://github.com/gkjohnson/three-mesh-bvh | MIT | pushed 2027-01-01 | Fast mesh queries | Later, if collision meshes grow |
| FastNoiseLite | https://github.com/Auburn/FastNoiseLite | MIT | pushed 2026-10-17 | Portable noise | Ideas; prototype uses a tiny value noise |
| SebLague Hydraulic-Erosion | https://github.com/SebLague/Hydraulic-Erosion | MIT | pushed 2024-01-04 | Unity terrain study | Ideas for later coasts |
| Tone.js | https://github.com/Tonejs/Tone.js | MIT | pushed 2026-12-31 | Music framework | Not needed; V3 synth is enough |
| Howler.js | https://github.com/goldfire/howler.js | MIT | pushed 2025-11-23 | Playback helper | Not needed without audio files |

## What we actually drew on

- **three.js (MIT)** — renderer, scene graph, materials. Code dependency.
- **Reynolds boids** — separation, alignment, cohesion. Ideas, implemented here.
- **V3.7 Fishing 95** — species tables, personality, fight lessons, synth audio, headless sim. Existing project code.
- Water, noise, and rope repos above — ideas only. No third-party water or boids source was pasted in.

## What we refused

Unlicensed demo code. Unity projects as a web runtime. FFT oceans and planar reflections on the first phone build. A second engine while V3.7 still has to deploy unchanged.
