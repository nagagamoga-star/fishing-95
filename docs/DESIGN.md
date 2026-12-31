# Design

**Colour.** Desktop teal #0b6e72, face grey #c0c0c0, title gradient #000080 to #1084d0.
Water and sky come from each location, shifted by time, weather and murk.
Line colour signals tension: white, amber, red.

**Type.** Tahoma / MS Sans Serif stack. 13 px body, 15 px for primary actions.

**Icons.** Emoji on desktop icons (first pass; custom pixel icons are a future job).

**Components.** Window, titlebar, raised button, pressed toggle, inset panel,
progress bar, card, log entry, taskbar.

**HUD.** Time, weather and wind, tide, moon, fishing quality or event. In a fight:
tension bar with weakest link, distance, fish condition, rod direction, drag.

**Mobile.** One column, 52 px primary buttons, hold-to-act for cast and reel,
windows open full screen and pause the water.

**Animation.** Motion carries information (jumps, rod bend, line tension, ripples).
Everything decorative stops with reduced motion.

**Audio.** Water and wind beds scale with conditions; birds by day, insects by night;
drag and reel clicks during a fight; a heartbeat for big fish. Sound and Voice help toggle separately.

**Voice help.** One line at a time: bite alert, then results, then information, then hints.
Every spoken line is also shown as text. Cheers never repeat until the whole set has been used.
Misses get encouragement, never teasing.

**Fish portraits.** One painter in `src/render/portrait.ts` with a row of shape, fins, colour and
markings per species. Fictional fish glow; real ones follow their field marks.
