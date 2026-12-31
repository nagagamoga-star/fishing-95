# Architecture

    data/     species, tackle, locations, rules, progression (plain typed tables)
    core/     seeded random numbers, finite state machine
    sim/      environment, ecosystem, casting, lure, fight, game (no DOM, no Phaser)
    persist/  save schema, migration, IndexedDB + localStorage
    render/   Phaser scene: reads the game, never changes it
    audio/    synthesised sound and voice
    ui/       Windows 95 shell and input

`Game` is the only owner of game state. The UI calls its methods, then `drain()`s
events to drive sound, effects and messages. Phases are an explicit FSM:
ready > charging > flying > present > bite > fight > landed.

The simulation runs on fixed steps with a seeded generator, so tests are repeatable.
The ecosystem uses a spatial hash, pooled fish and quarter-rate updates for far fish.

To add a species, location or challenge, add a row in `src/data`.
