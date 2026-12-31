# Fishing 95 (v2)

A Windows 95 flavoured fishing game set in a fictionalised North Queensland.
TypeScript (strict), Phaser 4, Vite, Vitest, Playwright.

    npm ci
    npm run dev        # local play
    npm test           # simulation tests, no browser needed
    npm run build      # type-check and build to dist/
    npm run e2e        # browser tests (after: npx playwright install chromium)
    npm run single      # one self-contained HTML file in dist-single/

## Deploying
The repo currently serves `index.html` directly. v2 needs a build, so in GitHub:
Settings > Pages > Source > **GitHub Actions**, then push to `main`.
Do this on a branch first if you want to keep v1 live while you try it.

## Controls
Hold CAST (or Space) and release. Twitch: T. Net: N. Rod direction: arrow keys.

See `docs/` for architecture, decisions, save migration, design and what is not done.
