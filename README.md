# Fishing 95 🎣

A simple retro idle fishing game in a Windows 95-style desktop. Cast your line,
reel the instant the bobber dips (faster reactions earn up to double coins),
sell your catch, complete the fish collection, and buy upgrades — including
auto fishers that keep earning while the game is closed (up to 8 hours, half rate).

**Play:** https://nagagamoga-star.github.io/fishing-95/

## Version 1.1.2

- **Sound effects** synthesised live with WebAudio (no audio files):
  cast whoosh, splash, bite alert, reel clicks, catch jingle (bigger for
  rare-or-better), coin sound on purchases, unlock fanfare, button clicks
- **Voice-over** via speech synthesis (Australian voice when available):
  "Fish on! Reel!", catch announcements, spot unlocks and the offline
  earnings summary
- Sound and voice toggles in the Options window, saved with your progress

## Version 1.1

- Faithful Windows 95 look: teal desktop, beveled windows, blue-gradient
  title bars, status bar, Start taskbar with clock
- Pond scene with fisher on a dock, sun, hills and swimming fish shadows
- Splash ripples and droplet particles on cast, bite and catch;
  sparkle burst on rare-or-better catches; floating coin text and catch card
- **3 fishing spots:** Sunnyvale Pond (free), Ross River (500 coins) and
  The Strand (2,000 coins) — each with its own backdrop and fish weighting
- 12 species to collect, from Minnow to the mythic Pond Leviathan
  (North Queensland flavour: Barramundi, Mangrove Jack, Coral Trout…)
- Tackle shop: Better Rod (new rod name each level, starting with the
  Bent Stick), Fancy Bait, Auto Fisher, Lucky Lure
- Idle and offline earnings with an Auto Fisher report dialog
- Fishing log, options window with reset, reduced-motion support,
  no horizontal overflow on phones

Progress saves in your browser's local storage (v1.0 saves are migrated
automatically). No build step, no dependencies, no external assets —
plain HTML, CSS and JavaScript in a single `index.html`.

## Roadmap

- **v2.0:** more effects and a 3D version.
