# Decisions

| Decision | Why | Cost |
|---|---|---|
| Phaser 4 for the water scene only | Scene loop, scaling, WebGL with canvas fallback | Large bundle (about 440 KB gzipped) |
| HTML for windows and controls | Accessible, readable on phones, keeps the Win95 look | Two rendering layers |
| Simulation free of Phaser and DOM | Testable headless; renderer replaceable | UI polls state |
| Own FSM and RNG, no libraries | A few lines each | None of note |
| Drawn vector fish, no image assets | Original, tiny, scales | Less detail than artwork |
| Synthesised audio | No licensing, no downloads | Ambience is simple |
| Graphics redrawn each frame, no shaders | Works on any phone | No true water refraction |
| Real Qld limits, simplified | Teaches measuring and release | Goes out of date: see rules.ts |
