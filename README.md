# Fishing 95 🎣

A retro Windows 95-style fishing game with a realistic pond scene. Pick your
tackle, hold to cast, work the lure, strike when a fish hits, and fight it to
the net. Complete the fish collection, unlock new spots, and earn coins.

**Play:** https://nagagamoga-star.github.io/fishing-95/

Progress saves in your browser's local storage (older saves are upgraded
automatically). The game ships as one self-contained `index.html` with no
external files (fish photos embedded as data URIs).

## Changing the game

**Do not edit `index.html` by hand.** It is generated from `src/`, and the deploy
stops if the two do not match: run `npm run build` and commit `index.html` with
every change, including a new voice.

    npm ci
    npm run dev        # local play
    npm test           # game tests
    npm run build      # regenerate index.html, then commit it with src/
    npm run e2e        # browser tests (after: npx playwright install chromium)

Pushing to `main` tests and deploys. See `docs/` for the design and decisions.

## Version 3.7

- New **3D Bay** icon in the menu opens Island Bay in 3D, with the same announcer and sounds. **2D game** brings you back.

## Version 3.6

- **New announcer voice:** the recorded big-game announcer now uses the
  "Hype Storyteller" voice Naga picked — passionate sports-commentary energy
  for cheers, bites, facts and read-aloud. Same 964 phrases, same settings;
  nothing else changes. The recordings are stored as base64 text in
  `src/assets/voice/announcer.b64.0`–`.2` so they can be updated through
  text-only tooling with size limits; the old `announcer.bin` is no longer
  used.

## Version 3.5

- The helper voice is now a recorded announcer, so it sounds the same on every phone instead of using the phone's own robotic voice. 964 short clips are packed inside `index.html`; nothing is fetched from anywhere else.
- The recordings sit at the end of the page, so the game opens before they have finished downloading.
- Options still lists the phone's own voices. The How to Play guide, and phones that cannot play the recordings, use the phone voice.
- Voice made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). Scripts to record it again are in `scripts/voice/`.

## Version 3.4

- **The helper is now a big-game announcer:** deep, unhurried and theatrical, with a dramatic
  pause before the punchline, and warm underneath. Everyday fish get a friendly call, rare fish
  a stadium roar, legends a grand final, and the Leviathan a hush... then an explosion.
- New calls for nibbles, bites, misses, records, new species, facts and arriving at a place.
- Automatic voice choice now prefers the deepest natural Australian voice on the device.
  Shop, map and message read-aloud uses the same voice, calmer.

## Version 3.3

- **A livelier helper voice:** a cheerful Aussie fishing mate. Lines are spoken a phrase at a
  time with real pauses, questions rise, good news lifts, and numbers are said as words.
  Better automatic voice choice; your own pick in Settings still wins.
- **Puns and facts:** more cheers, with fish jokes, bigger for rarer fish. A true fact comes
  with every new species and about one catch in three, and each place has facts of its own.
  Sources: [docs/FACTS.md](docs/FACTS.md).
- **Sound bites:** casts and splashes that grow with distance, a deeper bite alert for rare
  fish, a strike thunk, drag clicks that speed up with the pull, fanfares by rarity, coins,
  records, shop, unlock and travel sounds. All synthesised; still no audio files.
- **Settings:** effects volume, and very quiet background water, breeze and birds that suit
  each place, with their own switch.

## Version 3.2.1

- Fixed: a spot could run out of fish if you stayed there with one technique. Fish now
  come and go, so a long session stays as lively as a fresh one.

## Version 3.2

- **Real fish photos:** caught fish show a real photo of the species on the
  catch card and in the Fish Collection (uncaught fish stay silhouettes;
  the fictional Pond Leviathan keeps its drawn art). Photos are from
  [Wikimedia Commons](https://commons.wikimedia.org/) under free licences —
  see [assets/fish/CREDITS.md](assets/fish/CREDITS.md) for authors and
  licences. Photos are embedded in `index.html` as base64 data URIs
  (512px, JPEG q72) so the single file works anywhere. If a photo fails
  to load, the drawn art shows instead. Each photo shows its photographer and
  licence, with full credits in the Guide.
- **More natural helper voice:** the voice picker in Settings lists your
  device's English voices, best first (Australian and natural/neural voices
  preferred), and remembers your choice. Calmer pitch and pacing, more
  varied cheers and encouragement.

## Version 3.1

- Helper voice cheers you on, reads cards and shop items aloud, and gives
  hints — for players who can't read yet. Big on-screen captions too.
- Detailed drawn fish portraits on the catch card and in the collection.

## Version 3.0

- Realistic layered pond scene inside the Windows 95 shell: sky, hills,
  treeline, sun glitter, underwater light shafts, swimming fish, fisher on
  the dock. Conditions (time, wind, water temperature, moon phase) affect
  the scene and the fishing.
- Hold-to-cast with angle/aim, tackle box (technique, lure size, rod, reel,
  line, leader, hook, knot), strike timing, and a proper fish fight with
  tension, drag, jumps and runs.
- 21 species including North Queensland favourites (Barramundi, Mangrove
  Jack, Coral Trout, Spanish Mackerel…) and fictional legends.
- Sound effects synthesised live with WebAudio (no audio files) and
  voice-over via speech synthesis.

## Earlier

- **1.1.2:** sound effects and voice-over, toggles in Options.
- **1.1:** faithful Windows 95 look, splash effects, unlockable spots
  (Sunnyvale Pond, Ross River, The Strand), 12 species, tackle shop,
  idle/offline earnings.
- **1.0:** first idle fishing version.

## Roadmap

- **v2.0 line:** more effects and a 3D version (the 3.x realistic scene
  came first).

## 3D Island Bay

Island Bay drawn in real 3D with Three.js, on the same rules as the main game. It is its own page (`/3d/`), opened with the **3D Bay** icon, so the main `index.html` stays a single file and carries no 3D code. Still a test: it keeps its own save (`fishing95-bay-3d-test`) and never touches your main progress. Code: `src/bay.html`, `src/bay.ts`, `src/render3d/`. `npm run build` writes it to `dist/3d/`.

## Saltwake adventure prototype

The classic Windows 95 game is unchanged. A separate playable prototype of the fishing adventure lives at `/adventure/` after `npm run build`. Walk Saltwake Estuary, take the kayak, look under the water, cast, fight, and fill a journal. Vision and research: `docs/vision/`. Code: `src/adventure/`. Local play: `npm run dev:adventure`.

### Saltwake build

Required tools: Node 22, npm, and a browser for `npm run e2e` (`npx playwright install chromium`). The adventure zip is written in Node; a system `zip` binary is not required. Blender is only needed to regenerate models, not to build the game.

```
npm ci
npm test
npm run build
npm run preview
```

`npm run build` typechecks, rebuilds the classic `index.html`, the 3D bay, and `dist/adventure/`, writes `dist-single/saltwake-adventure.zip`, then checks that the adventure page and required models and WebP textures are present. CI runs the same check and fails if any of those files are missing.

Texture compression, when regenerating art:

```
python3 scripts/compress-adventure-assets.py
```

That needs Python 3 and Pillow. Phones load `assets/tex/phone/*.webp`. Desktop loads `assets/tex/*.webp`. The JPEG and PNG originals are not shipped; restore them from git history before regenerating WebP files.

Model compression, when regenerating GLBs:

```
npm install --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
node scripts/compress-adventure-models.mjs
```

The playable build already ships the compressed models. `npm run build` does not need gltf-transform.

HDRIs can be halved for download size with `python3 scripts/downsample-hdri.py`. Blender is only needed to regenerate models.
