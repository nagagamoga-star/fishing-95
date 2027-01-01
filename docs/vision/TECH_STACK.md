# Tech stack

The experience is a 3D estuary you can walk, with water, weather, and many fish agents, played in a phone browser and shipped as static files on GitHub Pages. That rules the choice.

## What we evaluated

| Option | Fit for Saltwake | Phone / Pages | Verdict |
|---|---|---|---|
| Stay Canvas 2D | Fine for the classic pond, weak for walking a world and dipping under | Excellent | Keep for V3.7 only |
| 2.5D / isometric | Readable, cheaper | Good | Too small for the fantasy |
| **Three.js + TypeScript + Vite** | Full 3D, custom water, already in the repo for Island Bay | Good if we budget draw calls | **Recommend** |
| Babylon.js | Strong engine, larger runtime | Good | Heavier than we need |
| PlayCanvas | Solid web engine | Good | Extra editor/runtime; little gain |
| Godot 4 web export | Real engine, great tools | WASM download is large; phone start-up and GitHub Pages caching hurt | Revisit only if we leave the browser-first constraint |
| Phaser 4 | 2D framework; V3 already left it | Excellent | Wrong dimension |
| PixiJS | Fast 2D | Excellent | Wrong dimension |

WebGPU is the future path. Phones and CI still need WebGL. Three.js can grow into WebGPU without a rewrite of the game rules.

## Why Three.js

- Already a dependency (`three` 0.188, MIT). Island Bay proved 3D can sit beside the single-file classic game.
- Tiny enough for a phone if we write our own water and skip a pile of addons.
- Headless sim stays in TypeScript; renderer stays replaceable — the architecture V3 already got right.
- Playwright can smoke-test it with SwiftShader.
- Static build, no backend.

Godot would buy an editor and a physics suite. It would cost a large first download, a second language, and a harder Pages story. The owner and his kids play on phones. First load matters more than editor comfort.

## Bundle and phone budget

- Adventure is a **separate entry** (`/adventure/`), not stuffed into the classic `index.html`.
- Three.js is the only runtime dependency.
- Cap `devicePixelRatio` at 1.5, fewer mangroves and fish on small screens.
- No physics engine in the prototype: heightfield walking and a custom line model are enough.
- Audio stays synthesised Web Audio, as in V3.

Target: adventure JS gzip well under 1 MB; playable at 30 fps on a mid phone.

## Simulation architecture

Keep the V3 rule: **sim never touches the DOM**.

```
  input -> AdventureGame.step(dt) -> state
                                      |
                                   renderer / HUD / audio
```

Fish AI, line tension, clock, and quests are unit-tested without WebGL.

## Testing

- Vitest: steering, senses, tension/break, tide and time of day, quest completion
- Playwright: `/adventure/` loads, canvas appears, a catch can be landed
- Existing V3 tests stay green
- `npm test` remains the CI gate

## Deploy

`main` still builds the classic `index.html` and `/3d/`. After this work it also copies `/adventure/`. The live V3.7 URL does not change.

## Later, not now

Rapier if boats and bodies need real contacts. three-mesh-bvh if collision meshes grow. WebGPU water when phone support is boringly reliable. Online journals only after the solo estuary is excellent.
