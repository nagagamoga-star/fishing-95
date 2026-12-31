# Decisions

| Decision | Why | Cost |
|---|---|---|
| Canvas 2D scene, no engine (V3.0, replaces Phaser) | One small self-contained file | We own resizing and quality scaling |
| HTML for windows and controls | Accessible, readable on phones, keeps the Win95 look | Two rendering layers |
| Simulation free of the DOM | Testable headless; renderer replaceable | UI polls state |
| Own FSM and RNG, no libraries | A few lines each | None of note |
| Drawn vector fish, no image assets | Original, tiny, scales | Less detail than artwork |
| Synthesised audio | No licensing, no downloads | Ambience is simple |
| Scenery painted once, relit when the light changes; fish drawn as bent sprites | Detail without per-frame cost | No true water refraction |
| Barramundi, flathead and some others have rounded or square tails | True to the species | Not every tail is forked |
| Real Qld limits, simplified | Teaches measuring and release | Goes out of date: see rules.ts |
