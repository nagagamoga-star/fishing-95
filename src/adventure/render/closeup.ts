/**
 * Close-up readability tweaks for the mangrove jack and kayak (Task 5).
 * Material and transform adjustments only — no new models or assets.
 * Kept as data so tests can pin the invariants without a renderer.
 */
export const JACK_CLOSEUP = {
  /** Eye/iris/white meshes were a tiny dot at the snout; no eye band read. */
  eyeScale: 1.65,
  /** Dorsal/anal fins read as a solid sail; settle them toward the body. */
  dorsalScaleY: 0.8,
  analScaleY: 0.85,
  pectoralScale: 1.25,
  finOpacity: 0.74,
  finColor: 0xa84a30,
  bodyRoughness: 0.38,
  bodyMetalness: 0.02,
  /** Finer scale sheet so scales read as scales, not blotches. */
  scaleRepeat: [9, 4] as const,
  /** Dark gill cover / rim gives the jack its eye-band read. */
  gillColor: 0x6e3524,
  gillRimColor: 0x4a241c,
  irisColor: 0xd9a441,
} as const;

export const KAYAK_CLOSEUP = {
  /** Hull was a glossy featureless orange slab from the side. */
  hullColor: 0xc96a38,
  hullRoughness: 0.34,
  /** Deck slightly darker than the hull side so the edge reads. */
  deckColor: 0xb85c34,
  deckRoughness: 0.42,
  /** Wetline band darker again, like a water-stained lower hull. */
  wetColor: 0x8a4a2e,
  wetRoughness: 0.28,
  /** Seat/backrest teal against the orange deck. */
  seatColor: 0x31565e,
  seatRoughness: 0.7,
  backrestScaleY: 1.15,
  /** Paddle was pale and hairline-thin at play distance. */
  paddleColor: 0x8a6a42,
  paddleRoughness: 0.55,
  paddleThickness: 1.85,
} as const;
