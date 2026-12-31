# Fishing 95 V3.0

A Windows 95 flavoured fishing game set in a fictionalised North Queensland.
TypeScript (strict), Canvas 2D, Vite, Vitest, Playwright. No runtime libraries.

`index.html` at the repo root is the whole game in one self-contained file. It is generated:
edit `src/`, then run `npm run build`.

    npm ci
    npm run dev        # local play
    npm test           # simulation tests, no browser needed
    npm run build      # type-check and regenerate index.html
    npm run e2e        # browser tests (after: npx playwright install chromium)

## Deploying
Pushing to `main` runs the tests, checks that `index.html` matches `src/`, and deploys that one file to Pages.

## Controls
Hold CAST (or Space) and release. Twitch: T. Net: N. Rod direction: arrow keys.

See `docs/` for architecture, decisions, save migration, design and what is not done.

## Changelog
### V3.0
- Realistic Pond.exe scene, drawn entirely in Canvas 2D: soft clouds, hazy hills and tree line,
  moving reflections, sun glitter, light shafts, caustics and drifting particles.
- Every species has its own profile, fins and markings, and swims with a body wave.
- New fisher, timber dock and boats; the rod bends under load and the line sags.
- The scene follows game time, wind, rain, moon and water clarity.
- Landing a fish plays a short slow-motion leap, and the catch card shows it dripping.
- Phaser removed. The game is one self-contained file again (about 185 KB).
- Gameplay, economy, species data, sounds and saves are unchanged from v2.

### v2.0
- TypeScript rebuild with ecosystem, eight locations, career, journal and save migration.
