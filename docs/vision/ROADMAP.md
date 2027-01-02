# Roadmap

Each milestone ends in something you can play, and tests that say so.

## M0 — Classic game stays live

**Playable:** V3.7 at `/`, Island Bay at `/3d/`.  
**Tests:** existing Vitest suite.  
**Status:** already true on `main`. This work must not break it.

## M1 — Saltwake Estuary prototype (this PR)

**Playable:** `/adventure/` — walk the spit, take the kayak, watch fish, look under, cast, fight, journal, Mara's jack quest. Day moves; rain arrives. Phone and desktop.  
**Tests:** adventure unit tests; Playwright load + catch; V3 tests still pass.  
**Outcome:** the new fantasy is real, even if the estuary is one bay.

## M2 — Fishing depth

**Playable:** three techniques, knot tying, species-specific fights, snags in roots, a second tide state that changes where bait sits.  
**Tests:** technique preference, knot as weakest link, snag loss.  
**Outcome:** knowledge beats mashing reel.

## M3 — Wider estuary

**Playable:** creek arm, night fishing, a tinny, two more NPCs, chart discovery, save/load.  
**Tests:** save isolation from V3, night activity, discovery flags.  
**Outcome:** a session has a route, not a single bank.

## M4 — Region two

**Playable:** river or reef edge reached by boat, new species, a legend with a condition gate.  
**Tests:** legend absent when the gate is closed.  
**Outcome:** the map promise is kept.

## M5 — Career

**Playable:** skills that change play, licences, a tournament, conservation quest, crafting a leader.  
**Tests:** skill effects, licence gate, release reputation.  
**Outcome:** weeks of progression.

## M6 — Feel

**Playable:** better water, spatial audio, wildlife, phone performance pass, reduced motion.  
**Tests:** frame-time budget on a mid phone profile; no audio without a tap.  
**Outcome:** it feels like a place.

## M7 — Optional online

**Playable:** shared rumour board or ghost rivals, still static-first.  
**Tests:** game remains fully playable offline.  
**Outcome:** only after solo Saltwake is excellent.

## Next after this PR

M2: techniques and fights that feel like different fish, still inside Saltwake Estuary.
